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

adminMessages.get("/", async (req, res, next) => {
  try {
    const filter = {};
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
      Message.countDocuments({ read: false }), Message.countDocuments({}),
    ]);
    res.set("Cache-Control", "no-store");
    res.json({ messages: messages.map(item => ({ ...item, id: String(item._id), _id: undefined, ip: undefined })), unread, total });
  } catch (error) { next(error); }
});

adminMessages.get("/unread-count", async (_req, res, next) => {
  try { res.set("Cache-Control", "no-store"); res.json({ unread: await Message.countDocuments({ read: false }) }); }
  catch (error) { next(error); }
});

adminMessages.post("/mark-all-read", async (_req, res, next) => {
  try { await Message.updateMany({ read: false }, { $set: { read: true } }); res.json({ ok: true }); }
  catch (error) { next(error); }
});

const validId = (req, res, next) => (mongoose.isValidObjectId(req.params.id) ? next() : res.status(404).json({ message: "Message not found." }));

adminMessages.patch("/:id", validId, async (req, res, next) => {
  try {
    const found = await Message.findByIdAndUpdate(req.params.id, { $set: { read: Boolean(req.body?.read) } }, { new: true }).lean();
    if (!found) return res.status(404).json({ message: "Message not found." });
    res.json({ ok: true });
  } catch (error) { next(error); }
});

adminMessages.delete("/:id", validId, async (req, res, next) => {
  try {
    const found = await Message.findByIdAndDelete(req.params.id).lean();
    if (!found) return res.status(404).json({ message: "Message not found." });
    res.json({ ok: true });
  } catch (error) { next(error); }
});
