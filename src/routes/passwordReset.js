import { Router } from "express";
import bcrypt from "bcryptjs";
import {
  issue,
  redeem,
  publicReply,
  activeStudent,
  validEmail,
} from "../studentCodes.js";
import { randomUUID } from "node:crypto";
import { Student, PendingReset } from "../models/learning.js";
import { mailReady, sendVerificationCode } from "../mailer.js";
import { sign, read } from "./learnAuth.js";

const router = Router();
const devMode =
  !process.env.VERCEL &&
  process.env.NODE_ENV === "development" &&
  process.env.ALLOW_LOCAL_OTP === "1";
const cleanEmail = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();
const route = (path, handler) =>
  router.post(path, (req, res, next) =>
    handler(req, res, cleanEmail(req.body?.email)).catch(next),
  );

route("/start", async (req, res, email) => {
  if (!validEmail(email))
    return res.status(400).json({ message: "Enter a valid email address." });
  const ready = mailReady();
  if (!ready && !devMode)
    return res.status(503).json({ message: "Email delivery is unavailable." });
  const start = Date.now();
  const user = await Student.findOne({ email, ...activeStudent });
  let extra;
  if (user) {
    try {
      extra = await issue(
        PendingReset,
        email,
        "reset",
        email,
        user,
        ready ? (code) => sendVerificationCode(email, code, "reset") : null,
      );
    } catch {
      console.warn("Password reset delivery unavailable");
    }
  }
  return publicReply(res, start, extra);
});
route("/verify", async (req, res, email) => {
  const user =
    validEmail(email) && (await Student.findOne({ email, ...activeStudent }));
  if (
    !user ||
    !(await redeem(PendingReset, email, "reset", email, user, req.body?.code))
  )
    return res
      .status(400)
      .json({
        message: "Invalid or expired code. Request a new code if needed.",
      });
  res.json({
    proof: sign(
      {
        email,
        purpose: "password-reset",
        sub: String(user._id),
        v: user.authVersion || null,
      },
      "10m",
    ),
  });
});
route("/reset", async (req, res, email) => {
  const password = String(req.body?.password || ""),
    proof = read(String(req.body?.proof || ""));
  if (password.length < 8 || Buffer.byteLength(password) > 72)
    return res
      .status(400)
      .json({
        message:
          "Password must be at least 8 characters and at most 72 UTF-8 bytes.",
      });
  const user = await Student.findOne({ email, ...activeStudent });
  if (
    !user ||
    proof?.purpose !== "password-reset" ||
    proof.email !== email ||
    proof.sub !== String(user._id) ||
    proof.v !== (user.authVersion || null)
  )
    return res
      .status(403)
      .json({ message: "This reset session has expired. Start again." });
  const changed = await Student.updateOne(
    {
      _id: user._id,
      email,
      hash: user.hash,
      authVersion: proof.v,
      ...activeStudent,
    },
    {
      $set: {
        hash: await bcrypt.hash(password, 10),
        authVersion: randomUUID(),
      },
    },
  );
  if (!changed.modifiedCount)
    return res
      .status(403)
      .json({ message: "Reset session expired. Start again." });
  res.json({ ok: true });
});

export default router;
