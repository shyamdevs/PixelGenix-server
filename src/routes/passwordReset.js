import { Router } from "express";
import bcrypt from "bcryptjs";
import { createHash, randomInt } from "node:crypto";
import { Student, PendingReset } from "../models/learning.js";
import { mailReady, sendVerificationCode } from "../mailer.js";
import { sign, read } from "./learnAuth.js";

const router = Router();
const CODE_MINUTES = 10, RESEND_SECONDS = 30, MAX_ATTEMPTS = 5;
const devMode = !process.env.VERCEL && process.env.NODE_ENV !== "production";
const cleanEmail = value => String(value || "").trim().toLowerCase();
const hashCode = (email, code) => createHash("sha256").update(`reset:${email}:${code}:${process.env.JWT_SECRET}`).digest("hex");
const route = (path, handler) => router.post(path, (req, res, next) => handler(req, res, cleanEmail(req.body?.email)).catch(next));

route("/start", async (req, res, email) => {
  if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ message: "Enter a valid email address." });
  if (!(await Student.exists({ email }))) return res.status(404).json({ message: "No account found with this email." });
  if (!mailReady() && !devMode) return res.status(503).json({ message: "Email sending is not set up yet." });
  const old = await PendingReset.findOne({ email });
  const wait = old?.lastSentAt ? RESEND_SECONDS - Math.floor((Date.now() - old.lastSentAt) / 1000) : 0;
  if (wait > 0) return res.status(429).json({ message: `Please wait ${wait}s before asking for a new code.`, resendIn: wait });
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await PendingReset.findOneAndUpdate({ email }, { codeHash: hashCode(email, code), attempts: 0, lastSentAt: new Date(), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) }, { upsert: true });
  if (mailReady()) await sendVerificationCode(email, code, "reset");
  else console.log(`[reset] Code for ${email}: ${code}`);
  res.json({ ok: true, resendIn: RESEND_SECONDS, ...(!mailReady() ? { devCode: code } : {}) });
});

route("/verify", async (req, res, email) => {
  // count the try first (atomic), so parallel requests cannot skip the limit
  const pending = await PendingReset.findOneAndUpdate({ email, expiresAt: { $gt: new Date() }, attempts: { $lt: MAX_ATTEMPTS } }, { $inc: { attempts: 1 } }, { new: true });
  if (!pending) return res.status(400).json({ message: "Code expired or too many tries. Ask for a new one." });
  if (pending.codeHash !== hashCode(email, String(req.body?.code || ""))) return res.status(400).json({ message: `Wrong code - ${MAX_ATTEMPTS - pending.attempts} tries left` });
  const user = await Student.findOne({ email });
  if (!user) return res.status(404).json({ message: "No account found with this email." });
  await PendingReset.deleteOne({ email });
  // "v" ties the proof to the old password, so it works only once
  res.json({ proof: sign({ email, purpose: "password-reset", v: user.hash.slice(-12) }, "10m") });
});

route("/reset", async (req, res, email) => {
  const password = String(req.body?.password || ""), proof = read(String(req.body?.proof || ""));
  if (password.length < 8 || password.length > 72) return res.status(400).json({ message: "Password must be 8 to 72 characters." });
  const user = await Student.findOne({ email });
  if (!user || proof?.purpose !== "password-reset" || proof.email !== email || proof.v !== user.hash.slice(-12))
    return res.status(403).json({ message: "This reset session has expired. Start again." });
  user.hash = await bcrypt.hash(password, 10);
  await user.save();
  res.json({ ok: true });
});

export default router;
