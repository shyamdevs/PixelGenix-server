import { Router } from "express";
import { randomBytes } from "node:crypto";
import nodemailer from "nodemailer";
import MenuConfig from "../models/MenuConfig.js";
import Message from "../models/Message.js";
import { student, read } from "./learnAuth.js";
import { Course, Video, ChatHistory, Student } from "../models/learning.js";
import { mailReady } from "../mailer.js";

const router = Router();
const wrap = fn => (req, res, next) => fn(req, res).catch(next);
// The owner always comes from the login token, never from the request body.
router.get("/history", student, wrap(async (req, res) => res.json({ messages: (await ChatHistory.findOne({ student: req.student.sub }).lean())?.messages || [] })));
router.put("/history", student, wrap(async (req, res) => {
  const messages = (Array.isArray(req.body?.messages) ? req.body.messages : []).slice(-200)
    .map(x => ({ id: String(x?.id || "").slice(0, 60), role: x?.role === "user" ? "user" : "assistant", text: String(x?.text || "").slice(0, 4000) }));
  await ChatHistory.findOneAndUpdate({ student: req.student.sub }, { messages }, { upsert: true });
  res.json({ ok: true });
}));
router.delete("/history", student, wrap(async (req, res) => { await ChatHistory.deleteOne({ student: req.student.sub }); res.json({ ok: true }); }));

// Signed-in user: what the team already knows about them (from the account), so the chat only asks for what is missing.
router.get("/me", student, wrap(async (req, res) => {
  const u = await Student.findById(req.student.sub).select("name email phone").lean();
  res.json({ name: u?.name || "", email: u?.email || "", phone: u?.phone || "" });
}));

const hits = new Map(); // simple per-IP limit: 20 requests a minute
router.use((req, res, next) => {
  const now = Date.now(), list = (hits.get(req.ip) || []).filter(t => now - t < 60_000);
  if (list.length >= 20) return res.status(429).json({ message: "Too many messages. Please wait a minute." });
  hits.set(req.ip, [...list, now]); next();
});
const clean = list => (Array.isArray(list) ? list : []).slice(-12)
  .map(m => ({ role: m?.role === "assistant" ? "assistant" : "user", content: String(m?.text || "").slice(0, 1500) })).filter(m => m.content);
const on = x => x.enabled !== false;

async function knowledge() {
  const [config, courses, videos] = await Promise.all([MenuConfig.findOne({ key: "primary" }).lean(), Course.find().select("name category languages").lean(), Video.find().select("title access price").lean()]);
  const menus = (config?.items || []).filter(on).map(m => {
    const pages = (m.items || []).filter(on);
    const services = [m, ...pages].flatMap(p => (p.pageContent?.services || []).map(s => s.title || s.name)).filter(Boolean);
    return `${m.label}: ${pages.map(p => p.label).join(", ")}${services.length ? ` | services: ${services.join(", ")}` : ""}`;
  });
  return `WEBSITE MENUS AND SERVICES\n${menus.join("\n")}\nCOURSES\n${courses.map(c => `${c.name} (${c.category}; ${(c.languages || []).join("/")})`).join("\n")}\nVIDEOS\n${videos.map(v => `${v.title} (${v.access === "paid" ? `Rs ${v.price}` : "free"})`).join("\n")}`.slice(0, 12000);
}

router.post("/chat", async (req, res, next) => {
  try {
    const messages = clean(req.body?.messages);
    while (messages[0]?.role === "assistant") messages.shift();
    if (!messages.length) return res.status(400).json({ message: "Type a message." });
    if (!process.env.GEMINI_API_KEY) return res.status(503).json({ message: "The assistant is not set up yet." });
    const system = `You are the professional customer care assistant of PIXELGenix IT Solutions. Reply in the user's language (English, Hindi or Hinglish), briefly and politely, in plain text. Use only the data below for services, courses and prices; if it is not there, say you are not sure and offer the "Talk to a human" button. You cannot change or recover accounts yourself.\n\n${await knowledge()}`;
    const body = JSON.stringify({ systemInstruction: { parts: [{ text: system }] },
      contents: messages.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] })),
      generationConfig: { maxOutputTokens: 2000 } });
    let reply; // try the next model if one is missing, over quota or overloaded
    for (const model of [process.env.ASSISTANT_MODEL, "gemini-3.5-flash-lite", "gemini-flash-lite-latest"].filter(Boolean)) {
      reply = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, { method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY.trim() }, body });
      if (reply.ok || ![404, 429, 500, 503].includes(reply.status)) break;
    }
    const data = await reply.json();
    const text = (data.candidates?.[0]?.content?.parts || []).filter(p => !p.thought).map(p => p.text || "").join("");
    if (!reply.ok || !text) {
      console.error("[assistant]", JSON.stringify(data).slice(0, 500));
      return res.status(502).json({ message: reply.status === 429 ? "The free limit is reached. Please try again later." : "The assistant is busy. Try again.", ...(!process.env.VERCEL && process.env.NODE_ENV !== "production" ? { message: `Gemini error ${reply.status}: ${data.error?.message || "empty reply"}` } : {}) });
    }
    res.json({ text });
  } catch (error) { next(error); }
});

router.post("/handoff", async (req, res, next) => {
  try {
    const reason = String(req.body?.reason || "").trim().slice(0, 1000);
    if (!reason) return res.status(400).json({ message: "Please tell us the reason." });
    let name, email, phone, account = "Guest";
    const session = read((req.headers.authorization || "").slice(7));
    if (session?.role === "student") {
      // Signed-in user: name, email and phone come from the account, never from the request body.
      const u = await Student.findOne({ _id: session.sub, blocked: { $ne: true }, deletedAt: null });
      if (!u) return res.status(401).json({ message: "Please sign in again." });
      name = u.name || ""; email = u.email || "";
      phone = u.phone || "";
      if (!phone) {
        // Phone missing in the profile: the chat asked for it. Check it, then save it to the profile for next time.
        phone = String(req.body?.phone || "").trim().slice(0, 20);
        const digits = phone.replace(/\D/g, "");
        if (digits.length < 10 || digits.length > 15) return res.status(400).json({ message: "Please type a valid phone number (at least 10 digits)." });
        const last10 = digits.slice(-10);
        if (await Student.exists({ blocked: true, phone: { $regex: last10.split("").join("\\D*") + "\\D*$" } })) return res.status(400).json({ message: "This phone number cannot be used." });
        u.phone = phone; await u.save();
      }
      account = "Signed-in user";
    } else {
      name = String(req.body?.name || "").trim().slice(0, 160);
      email = String(req.body?.email || "").trim().slice(0, 200);
      phone = String(req.body?.phone || "").trim().slice(0, 60);
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ message: "Enter a valid email." });
    const token = `PG-${randomBytes(3).toString("hex").toUpperCase()}`;
    // Only the contact details and the reason are kept: the AI chat itself is not part of a ticket.
    await Message.create({ channel: "contact", formName: `Support ticket ${token}`, name, email, phone, answers: [{ label: "Reason", value: reason }, { label: "Account", value: account }] });
    let mailed = false;
    if (mailReady() && process.env.CARE_EMAIL) {
      const port = Number(process.env.SMTP_PORT || 465);
      const transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465, auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } });
      mailed = await transport.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to: process.env.CARE_EMAIL, replyTo: email, subject: `Support ticket ${token}`, text: `From: ${name} <${email}>\nPhone: ${phone}\nAccount: ${account}\nReason: ${reason}` }).then(() => true).catch(e => { console.error("[handoff]", e.message); return false; });
    }
    res.json({ token, mailed, email });
  } catch (error) { next(error); }
});
export default router;