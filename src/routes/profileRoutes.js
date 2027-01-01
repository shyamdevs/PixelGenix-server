import {saveAvatar,readAvatar} from "../storage.js";
import { Router } from "express";
import bcrypt from "bcryptjs";
import { randomUUID, createHash, randomInt } from "node:crypto";
import { Student, PendingReset } from "../models/learning.js";
import { mailReady, sendVerificationCode } from "../mailer.js";
import { student, sign } from "./learnAuth.js";

const router = Router();
const devMode = !process.env.VERCEL && process.env.NODE_ENV === "development" && process.env.ALLOW_LOCAL_OTP === "1";
const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const text = (value, max) => String(value ?? "").trim().slice(0, max);
const hash = value => createHash("sha256").update(`${value}:${process.env.JWT_SECRET}`).digest("hex");
const view = async u => ({ name: u.name || "", email: u.email, phone: u.phone || "", city: u.city || "", bio: u.bio || "", website: u.website || "", gender: u.gender || "",
  avatar: u.photo ? { kind: "photo", src: await readAvatar(u.photo) } : u.avatarId ? { kind: "avatar", id: u.avatarId } : null });
const fail = (res, message, status = 400) => res.status(status).json({ message });
const route = (method, path, handler) => router[method](path, student, async (req, res, next) => {
  try {
    const user = await Student.findById(req.student.sub);
    if (!user) return fail(res, "Please sign in.", 401);
    await handler(req.body || {}, res, user);
  } catch (error) { next(error); }
});

route("get", "/", async (_body, res, user) => res.json(await view(user)));

route("patch", "/", async (body, res, user) => {
  const digits = String(body.phone ?? "").replace(/\D/g, "").slice(-10);
  if (digits.length === 10 && await Student.exists({ blocked: true, phone: { $regex: digits.split("").join("\\D*") + "\\D*$" } })) return fail(res, "This phone number cannot be used.");
  if (body.name !== undefined) {
    if (!text(body.name, 60)) return fail(res, "Please enter your name.");
    user.name = text(body.name, 60);
  }
  for (const [key, max] of [["phone", 20], ["city", 60], ["bio", 150], ["website", 120], ["gender", 10]]) if (body[key] !== undefined) user[key] = text(body[key], max);
  if (body.photo) {
    if (String(body.photo).length > 400_000 || !PHOTO.test(body.photo)) return fail(res, "That photo could not be used.");
    user.photo = await saveAvatar(body.photo); user.avatarId = undefined;
  } else if (/^a([1-9]|10)$/.test(body.avatarId || "")) { user.avatarId = body.avatarId; user.photo = undefined; }
  await user.save();
  res.json(await view(user));
});

route("post", "/password", async (body, res, user) => {
  const next = String(body.password || "");
  if (!(await bcrypt.compare(String(body.current || ""), user.hash))) return fail(res, "Current password is wrong.");
  if (next.length < 8 || Buffer.byteLength(next) > 72) return fail(res, "Password must be at least 8 characters and at most 72 UTF-8 bytes.");
  user.authVersion = randomUUID();
  user.hash = await bcrypt.hash(next, 10);
  await user.save();
  res.json({ ok: true });
});

// Email change: confirm the password, then prove the new address with a code.
route("post", "/email/start", async (body, res, user) => {
  const email = text(body.email, 120).toLowerCase(), key = `change:${user._id}`;
  if (!/^\S+@\S+\.\S+$/.test(email)) return fail(res, "Enter a valid email address.");
  if (!(await bcrypt.compare(String(body.current || ""), user.hash))) return fail(res, "Current password is wrong.");
  if (await Student.exists({ email })) return fail(res, "This email is already in use.", 409);
  if (!mailReady() && !devMode) return fail(res, "Email sending is not set up yet.", 503);
  const old = await PendingReset.findOne({ email: key });
  if (old && Date.now() - old.lastSentAt < 30_000) return fail(res, "Please wait 30s before asking again.", 429);
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await PendingReset.findOneAndUpdate({ email: key }, { codeHash: hash(`${email}:${code}`), attempts: 0, lastSentAt: new Date(), expiresAt: new Date(Date.now() + 600_000) }, { upsert: true });
  if (mailReady()) await sendVerificationCode(email, code, "email");
  res.json({ ok: true, ...(!mailReady() ? { devCode: code } : {}) });
});

route("post", "/email/verify", async (body, res, user) => {
  const email = text(body.email, 120).toLowerCase(), key = `change:${user._id}`;
  const pending = await PendingReset.findOneAndUpdate({ email: key, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } }, { $inc: { attempts: 1 } }, { new: true });
  if (!pending) return fail(res, "Code expired or too many tries. Ask for a new one.");
  if (pending.codeHash !== hash(`${email}:${text(body.code, 6)}`)) return fail(res, "Wrong code.");
  if (await Student.exists({ email })) return fail(res, "This email is already in use.", 409);
  if (!(await PendingReset.findOneAndDelete({ _id: pending._id, codeHash: pending.codeHash }))) return fail(res, "Request a fresh code.");
  user.authVersion = randomUUID();
  user.email = email;
  await user.save();

  res.json({ ...await view(user), token: sign({ sub: String(user._id), email, role: "student", version: user.authVersion || null }, "7d") });
});

export default router;
