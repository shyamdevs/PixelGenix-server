import { createHmac, timingSafeEqual } from "node:crypto";
import { Purchase, TemplateSub, Video } from "./models/learning.js";

const fail = (res, status, message) => {
  res.status(status).json({ message });
  return null;
};
const orderID = (x) =>
  typeof x === "string" && /^order_[A-Za-z0-9]{1,80}$/.test(x);
const paymentID = (x) =>
  typeof x === "string" && /^pay_[A-Za-z0-9]{1,80}$/.test(x);
const validDays = (d) =>
  Number.isFinite(d) &&
  d > 0 &&
  Number.isFinite(new Date(Date.now() + 86400000 * d).getTime());
function signed(secret, data, sig) {
  if (!secret || typeof sig !== "string" || !/^[a-f0-9]{64}$/i.test(sig))
    return false;
  return timingSafeEqual(
    createHmac("sha256", secret).update(data).digest(),
    Buffer.from(sig, "hex"),
  );
}
async function gateway(path, res, body) {
  const { RAZORPAY_KEY_ID: key, RAZORPAY_KEY_SECRET: secret } = process.env;
  if (!key || !secret) return fail(res, 503, "Payments are not configured.");
  try {
    const reply = await fetch("https://api.razorpay.com/v1/" + path, {
      method: body ? "POST" : "GET",
      redirect: "error",
      signal: AbortSignal.timeout(8000),
      headers: {
        "Content-Type": "application/json",
        Authorization:
          "Basic " + Buffer.from(key + ":" + secret).toString("base64"),
      },
      ...(body ? { body: JSON.stringify(body) } : {}),
    });
    if (reply.ok) {
      const result = await reply.json();
      if (result && typeof result === "object") return result;
    }
  } catch {}
  return fail(
    res,
    502,
    "Payment service unavailable. Check your purchase history before paying again.",
  );
}
export async function newOrder(res, amount, days) {
  const paise = Math.round(amount * 100);
  if (!Number.isSafeInteger(paise) || paise < 100 || !validDays(days))
    return fail(res, 400, "Check the price and access period.");
  const order = await gateway("orders", res, {
    amount: paise,
    currency: "INR",
  });
  if (!order) return null;
  if (!orderID(order.id) || order.amount !== paise || order.currency !== "INR")
    return fail(res, 502, "Unable to confirm the order.");
  return order;
}
// Both Checkout and webhook delivery use this same one-way transition.
// A duplicate never extends the entitlement, including after expiry.
async function activate(Model, row, payment, res, eventId) {
  if (
    payment.order_id !== row.orderId ||
    !paymentID(payment.id) ||
    payment.currency !== "INR" ||
    payment.amount !== Math.round(row.amount * 100) ||
    !Number.isSafeInteger(payment.amount) ||
    payment.amount <= 0
  )
    return fail(res, 400, "Payment details do not match the order.");
  if (
    payment.status !== "captured" ||
    payment.captured !== true ||
    payment.amount_refunded > 0
  )
    return fail(
      res,
      409,
      "Payment not confirmed. Check your purchases before paying again.",
    );
  if (row.paid)
    return row.paymentId && row.paymentId !== payment.id
      ? fail(res, 409, "Order already processed.")
      : row;
  const days =
    row.days ??
    (Model === Purchase
      ? (await Video.findById(row.video))?.accessDays
      : undefined);
  if (!validDays(days))
    return fail(res, 409, "Check the access period with support.");
  const now = new Date();
  const saved = await Model.findOneAndUpdate(
    {
      _id: row._id,
      orderId: row.orderId,
      student: row.student,
      amount: row.amount,
      paid: false,
    },
    {
      $set: {
        paid: true,
        paymentId: payment.id,
        paidAt: now,
        expiresAt: new Date(+now + 86400000 * days),
        ...(Model === TemplateSub ? { startsAt: now } : {}),
        ...(eventId ? { eventId } : {}),
      },
    },
    { new: true, runValidators: true },
  );
  if (saved) return saved;
  return (
    (await Model.findOne({
      _id: row._id,
      paid: true,
      paymentId: payment.id,
    })) || fail(res, 409, "Order state changed. Refresh purchases.")
  );
}
export async function verifyCheckout(Model, req, res) {
  const {
    razorpay_order_id: orderId,
    razorpay_payment_id: paymentId,
    razorpay_signature: sig,
  } = req.body || {};
  if (!process.env.RAZORPAY_KEY_SECRET || !process.env.RAZORPAY_KEY_ID)
    return fail(res, 503, "Payments are not configured.");
  if (!orderID(orderId) || !paymentID(paymentId))
    return fail(res, 400, "Invalid payment reference.");
  const row = await Model.findOne({ orderId, student: req.student.sub });
  if (
    !row ||
    !signed(process.env.RAZORPAY_KEY_SECRET, row.orderId + "|" + paymentId, sig)
  )
    return fail(res, 400, "Payment could not be verified.");
  const payment = await gateway("payments/" + paymentId, res);
  if (!payment) return null;
  if (payment.id !== paymentId)
    return fail(res, 400, "Unexpected payment reference.");
  return activate(Model, row, payment, res);
}
export async function webhook(req, res, next) {
  try {
    const key = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!key || key === process.env.RAZORPAY_KEY_SECRET)
      return fail(res, 503, "Webhook is not configured.");
    if (
      !Buffer.isBuffer(req.body) ||
      !signed(key, req.body, req.get("x-razorpay-signature"))
    )
      return fail(res, 400, "Invalid webhook signature.");
    let event;
    try {
      event = JSON.parse(req.body.toString("utf8"));
    } catch {
      return fail(res, 400, "Invalid webhook.");
    }
    if (!["payment.captured", "order.paid"].includes(event?.event))
      return res.sendStatus(204);
    const entity = event.payload?.payment?.entity;
    if (!paymentID(entity?.id) || !orderID(entity?.order_id))
      return fail(res, 400, "Invalid payment event.");
    const query = { orderId: entity.order_id };
    const course = await Purchase.findOne(query);
    const row = course || (await TemplateSub.findOne(query));
    if (!row) return res.sendStatus(204);
    if (row.paid) return res.sendStatus(204);
    const payment = await gateway("payments/" + entity.id, res);
    if (!payment) return;
    if (payment.id !== entity.id) return fail(res, 400, "Payment mismatch.");
    const saved = await activate(
      course ? Purchase : TemplateSub,
      row,
      payment,
      res,
      req.get("x-razorpay-event-id")?.slice(0, 160),
    );
    if (saved) res.sendStatus(204);
  } catch (e) {
    next(e);
  }
}
