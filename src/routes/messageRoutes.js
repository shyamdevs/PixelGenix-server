import { randomUUID } from "node:crypto";
import { Router } from "express";
import mongoose from "mongoose";
import Message from "../models/Message.js";
import { requireAdmin } from "../auth.js";

const text = (value, max) => String(value ?? "").replace(/\u0000/g, "").trim().slice(0, max);
const CHANNELS = ["popup", "form", "contact"];
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/* ---- tiny in-memory rate limit: 8 submissions / 10 minutes per IP ---- */
const hits = new Map();
function limited(ip) {
  const now = Date.now(), windowMs = 10 * 60 * 1000;
  const list = (hits.get(ip) || []).filter(time => now - time < windowMs);
  list.push(now); hits.set(ip, list);
  if (hits.size > 5000) for (const [key, times] of hits) if (!times.some(time => now - time < windowMs)) hits.delete(key);
  return list.length > 8;
}

/** Public: a visitor submits a form (Design Studio form block, popup form, contact form). */
export const publicMessages = Router();
publicMessages.post("/messages", async (req, res, next) => {
  try {
    const body = req.body && typeof req.body === "object" ? req.body : {};
    if (body.website) return res.status(201).json({ ok: true }); // honeypot: bots fill hidden fields, pretend success
    const ip = text(req.ip, 80);
    if (limited(ip)) return res.status(429).json({ message: "Too many messages sent. Please try again in a few minutes." });
    const answers = (Array.isArray(body.answers) ? body.answers : []).slice(0, 40)
      .map(item => ({ label: text(item?.label, 120), value: text(Array.isArray(item?.value) ? item.value.join(", ") : item?.value, 5000), kind: text(item?.kind, 20) }))
      .filter(item => item.label && item.value);
    if (!answers.length) return res.status(400).json({ message: "Please fill in the form before sending." });
    const pick = kind => answers.find(item => item.kind === kind)?.value || "";
    const email = text(body.email || pick("email"), 200);
    if (email && !EMAIL.test(email)) return res.status(400).json({ message: "Please enter a valid email address." });
    const name = text(body.name || answers.find(item => /name/i.test(item.label))?.value, 160);
    await Message.create({
      channel: CHANNELS.includes(body.channel) ? body.channel : "form",
      formName: text(body.formName, 120), popupName: text(body.popupName, 120), pagePath: text(body.pagePath, 300),
      name, email, phone: text(body.phone || pick("tel"), 60),
      answers: answers.map(({ label, value }) => ({ label, value })), ip,
    });
    res.status(201).json({ ok: true });
  } catch (error) { next(error); }
});

/** Admin: read and manage received messages. */
export const adminMessages = Router();
adminMessages.use(requireAdmin);

async function trashMessages(ids, res) {
  const batch = randomUUID();
  const until = new Date(Date.now() + 5000);
  const result = await Message.updateMany(
    { _id: { $in: [...new Set(ids)] }, trashUntil: null },
    { $set: { trashUntil: until, trashBatch: batch } }, { timestamps: false }
  );
  if (!result.modifiedCount) return res.status(404).json({ message: "Messages no longer available. Refresh the inbox." });
  return res.json({ ok: true, deleted: result.modifiedCount, batch, remaining: Math.max(0, until.getTime() - Date.now()) });
}

adminMessages.post("/undo", async (req, res, next) => {
  const batch = req.body?.batch;
  if (typeof batch !== "string" || !/^[0-9a-f-]{36}$/.test(batch)) return res.status(400).json({ message: "Invalid undo request." });
  try {
    const result = await Message.updateMany(
      { trashBatch: batch, trashUntil: { $gt: new Date() } },
      { $unset: { trashBatch: 1, trashUntil: 1 } }, { timestamps: false }
    );
    if (!result.modifiedCount) return res.status(410).json({ message: "Undo expired or already used." });
    res.json({ restored: result.modifiedCount });
  } catch (error) { next(error); }
});

adminMessages.post(["/trash", "/bulk-delete"], async (req, res, next) => {
  const ids = req.body?.ids;
  if (!Array.isArray(ids) || !ids.length || ids.length > 200 ||
      !ids.every(id => typeof id === "string" && /^[a-f0-9]{24}$/i.test(id))) {
    return res.status(400).json({ message: "Select between 1 and 200 valid messages." });
  }
  try {
    await trashMessages(ids, res);
  } catch (error) { next(error); }
});

adminMessages.get("/", async (req, res, next) => {
  try {
    // Also clean up on hosts that disable automatic TTL index creation.
    await Message.deleteMany({ trashUntil: { $lte: new Date() } });
    const filter = { trashUntil: null };
    if (CHANNELS.includes(req.query.channel)) filter.channel = req.query.channel;
    // "User" tab = Talk-to-a-human tickets; they are kept out of "Contact".
    if (req.query.channel === "user") filter.formName = /^Support ticket /;
    if (req.query.channel === "contact") filter.formName = { $not: /^Support ticket / };
    if (req.query.unread === "1") filter.read = false;
    const search = text(req.query.q, 80);
    if (search) {
      const rx = new RegExp(search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
      filter.$or = [{ name: rx }, { email: rx }, { phone: rx }, { formName: rx }, { popupName: rx }, { "answers.value": rx }];
    }
    const limit = Math.min(200, Math.max(1, Number(req.query.limit) || 100));
    const [messages, unread, total] = await Promise.all([
      Message.find(filter).sort({ createdAt: -1 }).limit(limit).lean(),
      Message.countDocuments({ trashUntil: null, read: false }), Message.countDocuments({ trashUntil: null }),
    ]);
    res.set("Cache-Control", "no-store");
    res.json({ messages: messages.map(item => ({ ...item, id: String(item._id), _id: undefined, ip: undefined })), unread, total });
  } catch (error) { next(error); }
});

adminMessages.get("/unread-count", async (_req, res, next) => {
  try { res.set("Cache-Control", "no-store"); res.json({ unread: await Message.countDocuments({ trashUntil: null, read: false }) }); }
  catch (error) { next(error); }
});

adminMessages.post("/mark-all-read", async (_req, res, next) => {
  try { await Message.updateMany({ trashUntil: null, read: false }, { $set: { read: true } }); res.json({ ok: true }); }
  catch (error) { next(error); }
});

const validId = (req, res, next) => (mongoose.isValidObjectId(req.params.id) ? next() : res.status(404).json({ message: "Message not found." }));

adminMessages.patch("/:id", validId, async (req, res, next) => {
  try {
    const found = await Message.findOneAndUpdate({ _id: req.params.id, trashUntil: null }, { $set: { read: Boolean(req.body?.read) } }, { new: true }).lean();
    if (!found) return res.status(404).json({ message: "Message not found." });
    res.json({ ok: true });
  } catch (error) { next(error); }
});

adminMessages.delete("/:id", validId, async (req, res, next) => {
  try {
    await trashMessages([req.params.id], res);
  } catch (error) { next(error); }
});
