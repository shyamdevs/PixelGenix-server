import test from "node:test";
import assert from "node:assert/strict";
import { createHmac, randomBytes } from "node:crypto";
import { once } from "node:events";
import express from "express";
import {
  requestShape,
  credentials,
  mediaSignature,
} from "../src/guardrails.js";
import { verifyCheckout, webhook, newOrder } from "../src/payments.js";
import { Purchase, TemplateSub } from "../src/models/learning.js";

function response() {
  return {
    statusCode: 200,
    status(v) {
      this.statusCode = v;
      return this;
    },
    json(v) {
      this.body = v;
      return this;
    },
    sendStatus(v) {
      this.statusCode = v;
    },
  };
}
const hmac = (key, data) =>
  createHmac("sha256", key).update(data).digest("hex");
test("authentication and upload validation", () => {
  for (const [fn, body] of [
    [credentials, { email: [] }],
    [credentials, { password: "a".repeat(257) }],
    [requestShape, [1]],
    [requestShape, { child: { constructor: true } }],
  ]) {
    const res = response();
    fn({ body }, res, () => assert.fail("unexpected acceptance"));
    assert.equal(res.statusCode, 400);
  }
  let passed = false;
  requestShape(
    { body: { answers: [{ label: "Project", value: "Hello" }] } },
    response(),
    () => (passed = true),
  );
  assert(passed);
  assert(!mediaSignature("image/png", Buffer.from("other")));
  assert(
    mediaSignature(
      "image/png",
      Buffer.from("89504e470d0a1a0a0000000d494844520000000100000001", "hex"),
    ),
  );
  assert(!mediaSignature("video/mp4", Buffer.alloc(32)));
});
test("checkout and webhook activate each order once", async (t) => {
  const secret = randomBytes(32).toString("hex"),
    hook = randomBytes(32).toString("hex");
  Object.assign(process.env, {
    RAZORPAY_KEY_ID: "test",
    RAZORPAY_KEY_SECRET: secret,
    RAZORPAY_WEBHOOK_SECRET: hook,
  });
  const orderId = "order_demo01",
    pid = "pay_demo01";
  const base = {
    id: pid,
    order_id: orderId,
    status: "captured",
    captured: true,
    amount: 12000,
    currency: "INR",
    amount_refunded: 0,
  };
  let payment = base,
    entry,
    writes = 0,
    model;
  const send = global.fetch;
  t.mock.method(global, "fetch", async (url, opts) => {
    assert.equal(new URL(url).hostname, "api.razorpay.com");
    return {
      ok: true,
      json: async () =>
        opts.method === "POST"
          ? { id: orderId, currency: "INR", amount: 12000 }
          : payment,
    };
  });
  for (const M of [Purchase, TemplateSub]) {
    t.mock.method(M, "findOne", async (q) =>
      model === M && Object.entries(q).every(([k, v]) => entry[k] === v)
        ? { ...entry }
        : null,
    );
    t.mock.method(M, "findOneAndUpdate", async (q, u) => {
      if (q.paid !== entry.paid) return null;
      Object.assign(entry, u.$set);
      writes++;
      return { ...entry };
    });
  }
  const create = (M) => {
    model = M;
    entry = {
      _id: "one",
      orderId,
      amount: 120,
      paid: false,
      student: "student",
      days: 30,
    };
    writes = 0;
  };
  const req = {
    student: { sub: "student" },
    body: {
      razorpay_order_id: orderId,
      razorpay_payment_id: pid,
      razorpay_signature: hmac(secret, orderId + "|" + pid),
    },
  };
  assert.equal((await newOrder(response(), 120, 30)).amount, 12000);
  assert.equal(await newOrder(response(), -1, 30), null);
  for (const M of [Purchase, TemplateSub]) {
    create(M);
    for (const patch of [
      { order_id: "order_other" },
      { amount: 11999 },
      { currency: "USD" },
      { status: "authorized" },
      { captured: false },
      { amount_refunded: 1 },
      { id: "pay_else" },
    ]) {
      payment = { ...base, ...patch };
      assert.equal(await verifyCheckout(M, req, response()), null);
    }
    payment = base;
    assert.equal(
      await verifyCheckout(
        M,
        { ...req, student: { sub: "another" } },
        response(),
      ),
      null,
    );
    assert.equal(
      await verifyCheckout(
        M,
        { ...req, body: { ...req.body, razorpay_signature: "bad" } },
        response(),
      ),
      null,
    );
    assert.equal(writes, 0);
    const [a, b] = await Promise.all([
      verifyCheckout(M, req, response()),
      verifyCheckout(M, req, response()),
    ]);
    assert.equal(writes, 1);
    assert(a.paid && b.paid);
    assert.equal(+a.expiresAt, +b.expiresAt);
  }
  const app = express();
  app.post(
    "/webhook",
    express.raw({ type: "application/json", limit: "256kb" }),
    webhook,
  );
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  const body = JSON.stringify(
    { event: "payment.captured", payload: { payment: { entity: base } } },
    null,
    2,
  );
  const deliver = (data) =>
    send("http://127.0.0.1:" + server.address().port + "/webhook", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-razorpay-signature": hmac(hook, body),
        "x-razorpay-event-id": "event1",
      },
      body: data,
    });
  for (const M of [Purchase, TemplateSub]) {
    create(M);
    assert.equal((await deliver(body + " ")).status, 400);
    assert.equal(writes, 0);
    assert.equal((await deliver(body)).status, 204);
    assert.equal((await deliver(body)).status, 204);
    assert((await verifyCheckout(M, req, response())).paid);
    assert.equal(writes, 1);
  }
});

test("VPS rejects media until scanner approves", async () => {
  const { scan, checkSpace } = await import("../src/guardrails.js");
  const { tmpdir } = await import("node:os");
  process.env.VPS_MIN_FREE_MB = "9999999999";
  await assert.rejects(checkSpace(tmpdir(), 1), { code: "PG_FULL" });
  process.env.VPS_CLAMSCAN_PATH = "relative";
  await assert.rejects(scan("ignored"), { code: "PG_SCAN" });
  if (process.platform === "linux") {
    process.env.VPS_CLAMSCAN_PATH = "/bin/false";
    await assert.rejects(scan("ignored"), { code: "PG_BLOCKED" });
    process.env.VPS_CLAMSCAN_PATH = "/bin/true";
    await scan("ignored");
  }
});
