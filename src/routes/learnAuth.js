import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { createHash, randomInt } from "node:crypto";
import { Student, PendingSignup, ChatHistory } from "../models/learning.js";
import Message from "../models/Message.js";
import passwordReset from "./passwordReset.js";
import { mailReady, sendVerificationCode } from "../mailer.js";
export const sign = (data, expiresIn) => jwt.sign(data, process.env.JWT_SECRET, { expiresIn });
export const read = token => { try { return jwt.verify(token, process.env.JWT_SECRET); } catch { return null; } };
export async function student(req, res, next) {
  const user = read((req.headers.authorization || "").slice(7));
  if (user?.role !== "student") return res.status(401).json({ message: "Please sign in." });
  try {
    if (!(await Student.exists({ _id: user.sub, blocked: { $ne: true }, deletedAt: null }))) return res.status(401).json({ message: "This account is not active." });
    req.student = user; next();
  } catch (error) { next(error); }
}
// The 10 built-in avatars (drawn in the client: client/src/components/Avatar.jsx). A new account must pick one of them or upload a photo.
const AVATAR_IDS = Array.from({ length: 10 }, (_, i) => `a${i + 1}`);
// The browser shrinks the chosen photo to a small JPEG (about 256px) before sending it, so it is stored right in the student record.
const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_PHOTO_CHARS = 400_000;
const profile = user => ({
  name: user.name || "",
  avatar: user.photo ? { kind: "photo", src: user.photo } : user.avatarId ? { kind: "avatar", id: user.avatarId } : null,
});
const router = Router();
const cleanEmail = value => String(value || "").trim().toLowerCase();
const hashCode = (email, code) => createHash("sha256").update(`${email}:${code}:${process.env.JWT_SECRET}`).digest("hex");
const CODE_MINUTES = 10, RESEND_SECONDS = 30, MAX_ATTEMPTS = 5;
const showCodeInDev = !process.env.VERCEL && process.env.NODE_ENV !== "production"; // no SMTP while developing: the code is printed in the server console and returned so you can test

router.use("/forgot", passwordReset);

// The site polls this so a deleted or blocked user is signed out right away.
router.get("/status", async (req, res, next) => {
  try {
    const session = read((req.headers.authorization || "").slice(7));
    if (session?.role !== "student") return res.json({ state: "gone" });
    const user = await Student.findById(session.sub).select("blocked deletedAt deleteReason");
    if (!user) return res.json({ state: "gone" });
    if (user.blocked) return res.json({ state: "blocked" });
    if (user.deletedAt) return res.json({ state: "deleted", reason: user.deleteReason, recoverToken: sign({ sub: session.sub, role: "recover" }, "30m") });
    res.json({ state: "active" });
  } catch (error) { next(error); }
});

// The browser of a user who asked for recovery polls this with its "watch" token.
router.get("/recovery-status", async (req, res, next) => {
  try {
    const proof = read((req.headers.authorization || "").slice(7));
    if (proof?.role !== "recoverwatch") return res.json({ state: "expired" });
    const user = await Student.findById(proof.sub).select("blocked deletedAt");
    if (!user) return res.json({ state: "expired" });
    res.json({ state: !user.blocked && !user.deletedAt ? "recovered" : "pending" });
  } catch (error) { next(error); }
});

// A deleted user asks the admin to restore the account; the request lands in Admin > Messages.
router.post("/recover-request", async (req, res, next) => {
  try {
    const proof = read(String(req.body?.recoverToken || ""));
    const who = proof?.role === "recover" ? { _id: proof.sub } : { email: cleanEmail(req.body?.email) };
    const user = await Student.findOne({ ...who, deletedAt: { $ne: null }, blocked: { $ne: true } });
    if (!user || (proof?.role !== "recover" && !(await bcrypt.compare(String(req.body?.password || ""), user.hash)))) return res.status(401).json({ message: "Please sign in again." });
    const { email } = user;
    if (!(await Message.exists({ email, formName: "Account recovery", read: false })))
      await Message.create({ channel: "contact", formName: "Account recovery", name: user.name, email, phone: user.phone, answers: [{ label: "Request", value: "Please recover my account." }] });
    // "watch" lets the browser ask later whether the admin has recovered the account (it cannot be used to log in).
    res.json({ ok: true, watch: sign({ sub: String(user._id), role: "recoverwatch" }, "30d") });
  } catch (error) { next(error); }
});

// Step 1 of sign-up: email the visitor a 6-digit code.
router.post("/register/start", async (req, res, next) => {
  try {
    const email = cleanEmail(req.body?.email);
    if (!/^\S+@\S+\.\S+$/.test(email)) return res.status(400).json({ message: "Enter a valid email address." });
    if (await Student.exists({ email, $or: [{ deletedAt: null }, { blocked: true }] })) return res.status(409).json({ message: "This email already has an account. Try logging in." });
    if (!mailReady() && !showCodeInDev) return res.status(503).json({ message: "Email sending is not set up yet." });
    const old = await PendingSignup.findOne({ email });
    const wait = old?.lastSentAt ? RESEND_SECONDS - Math.floor((Date.now() - old.lastSentAt) / 1000) : 0;
    if (wait > 0) return res.status(429).json({ message: `Please wait ${wait}s before asking for a new code.`, resendIn: wait });
    const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
    await PendingSignup.findOneAndUpdate({ email }, { codeHash: hashCode(email, code), attempts: 0, lastSentAt: new Date(), expiresAt: new Date(Date.now() + CODE_MINUTES * 60_000) }, { upsert: true });
    if (mailReady()) await sendVerificationCode(email, code);
    else console.log(`[sign-up] SMTP not configured. Verification code for ${email}: ${code}`);
    res.json({ ok: true, resendIn: RESEND_SECONDS, ...(!mailReady() && showCodeInDev ? { devCode: code } : {}) });
  } catch (error) { next(error); }
});

// Step 2: check the code. A correct code returns a short-lived proof that the final "register" call must carry.
router.post("/register/verify", async (req, res, next) => {
  try {
    const email = cleanEmail(req.body?.email), code = String(req.body?.code || "").replace(/\D/g, "");
    const pending = await PendingSignup.findOne({ email });
    if (!pending || pending.expiresAt < new Date()) return res.status(400).json({ message: "This code has expired. Ask for a new one.", expired: true });
    if (pending.attempts >= MAX_ATTEMPTS) return res.status(429).json({ message: "Too many wrong tries. Ask for a new code.", attemptsLeft: 0 });
    if (code.length !== 6 || pending.codeHash !== hashCode(email, code)) {
      pending.attempts += 1; await pending.save();
      const attemptsLeft = Math.max(0, MAX_ATTEMPTS - pending.attempts);
      return res.status(400).json({ message: attemptsLeft ? `Wrong code - ${attemptsLeft} attempt${attemptsLeft === 1 ? "" : "s"} left` : "Too many wrong tries. Ask for a new code.", attemptsLeft });
    }
    res.json({ proof: sign({ email, purpose: "email-verified" }, "30m") });
  } catch (error) { next(error); }
});

router.post("/:mode(login|register)", async (req, res, next) => {
  try {
    const email = cleanEmail(req.body?.email), password = String(req.body?.password || "");
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8) return res.status(400).json({ message: "Enter a valid email and a password of 8+ characters." });
    let user = await Student.findOne({ email });
    if (req.params.mode === "register") {
      const name = String(req.body?.name || "").trim().slice(0, 60);
      const photo = String(req.body?.photo || ""), avatarId = String(req.body?.avatarId || "");
      if (!name) return res.status(400).json({ message: "Please enter your name." });
      if (photo && (photo.length > MAX_PHOTO_CHARS || !PHOTO.test(photo))) return res.status(400).json({ message: "That photo could not be used. Try a smaller JPG, PNG or WebP image." });
      if (!photo && !AVATAR_IDS.includes(avatarId)) return res.status(400).json({ message: "Upload a profile photo or choose one of the avatars." });
      const proof = read(String(req.body?.proof || ""));
      if (proof?.purpose !== "email-verified" || proof.email !== email) return res.status(403).json({ message: "Please verify your email first." });
      // A deleted (not blocked) account is removed for good once its owner signs up again with a verified email.
      if (user && (user.blocked || !user.deletedAt)) return res.status(409).json({ message: "This email already has an account." });
      if (user) { await ChatHistory.deleteOne({ student: String(user._id) }); await user.deleteOne(); }
      user = await Student.create({ email, hash: await bcrypt.hash(password, 10), name, ...(photo ? { photo } : { avatarId }) });
      await PendingSignup.deleteOne({ email });
    } else if (!user || !(await bcrypt.compare(password, user.hash))) return res.status(401).json({ message: "Wrong email or password." });
    if (user.blocked) return res.status(403).json({ message: "Your account has been blocked by the admin." });
    if (user.deletedAt) return res.status(403).json({ code: "ACCOUNT_DELETED", message: "Your account has been deleted by the admin.", reason: user.deleteReason });
    res.json({ token: sign({ sub: String(user._id), email, role: "student" }, "7d"), email, ...profile(user) });
  } catch (error) { next(error); }
});
export default router;
