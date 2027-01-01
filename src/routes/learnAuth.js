import { saveAvatar, readAvatar } from "../storage.js";
import { Router } from "express";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { issue, redeem, validEmail, publicReply } from "../studentCodes.js";
import { limit } from "../security.js";
import { randomUUID } from "node:crypto";
import { Student, PendingSignup, ChatHistory } from "../models/learning.js";
import Message from "../models/Message.js";
import passwordReset from "./passwordReset.js";
import { mailReady, sendVerificationCode } from "../mailer.js";
const validSecret = () =>
  process.env.JWT_SECRET &&
  Buffer.byteLength(process.env.JWT_SECRET) >= 32 &&
  process.env.JWT_SECRET !== "local-development-secret-change-me";
export const sign = (data, expiresIn) => {
  if (!validSecret())
    throw Error(
      "Configure a strong JWT_SECRET before enabling student authentication.",
    );
  return jwt.sign(data, process.env.JWT_SECRET, {
    expiresIn,
    algorithm: "HS256",
  });
};
export const read = (token) => {
  try {
    if (!validSecret()) return null;
    return jwt.verify(token, process.env.JWT_SECRET, { algorithms: ["HS256"] });
  } catch {
    return null;
  }
};
export async function student(req, res, next) {
  const user = read((req.headers.authorization || "").slice(7));
  if (user?.role !== "student")
    return res.status(401).json({ message: "Please sign in." });
  try {
    if (
      !(await Student.exists({
        _id: user.sub,
        authVersion: user.version || null,
        blocked: { $ne: true },
        deletedAt: null,
      }))
    )
      return res.status(401).json({ message: "This account is not active." });
    req.student = user;
    next();
  } catch (error) {
    next(error);
  }
}
// The 10 built-in avatars (drawn in the client: client/src/components/Avatar.jsx). A new account must pick one of them or upload a photo.
const AVATAR_IDS = Array.from({ length: 10 }, (_, i) => `a${i + 1}`);
// The browser shrinks the chosen photo to a small JPEG (about 256px) before sending it, so it is stored right in the student record.
const PHOTO = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/;
const MAX_PHOTO_CHARS = 400_000;
const profile = async (user) => ({
  name: user.name || "",
  avatar: user.photo
    ? { kind: "photo", src: await readAvatar(user.photo) }
    : user.avatarId
      ? { kind: "avatar", id: user.avatarId }
      : null,
});
const router = Router();
router.use((req, res, next) => {
  if (!validSecret())
    return res
      .status(503)
      .json({
        message: "Account sign-in is unavailable. Contact the site owner.",
      });
  next();
});
const cleanEmail = (value) =>
  String(value || "")
    .trim()
    .toLowerCase();
const bucket = (req) => cleanEmail(req.body?.email);
router.post("/login", limit("student-login", 15, 15, bucket));
router.post(
  ["/register/start", "/forgot/start"],
  limit("student-mail", 5, 15, bucket),
);
router.post(
  ["/register/verify", "/forgot/verify"],
  limit("student-code", 15, 15, bucket),
);
const showCodeInDev =
  !process.env.VERCEL &&
  process.env.NODE_ENV === "development" &&
  process.env.ALLOW_LOCAL_OTP === "1";

router.use("/forgot", passwordReset);

// The site polls this so a deleted or blocked user is signed out right away.
router.get("/status", async (req, res, next) => {
  try {
    const session = read((req.headers.authorization || "").slice(7));
    if (session?.role !== "student") return res.json({ state: "gone" });
    const user = await Student.findById(session.sub).select(
      "blocked deletedAt deleteReason authVersion",
    );
    if (!user || (user.authVersion || null) !== (session.version || null))
      return res.json({ state: "gone" });
    if (user.blocked) return res.json({ state: "blocked" });
    if (user.deletedAt)
      return res.json({
        state: "deleted",
        reason: user.deleteReason,
        recoverToken: sign(
          {
            sub: session.sub,
            role: "recover",
            version: user.authVersion || null,
          },
          "30m",
        ),
      });
    res.json({ state: "active" });
  } catch (error) {
    next(error);
  }
});

// The browser of a user who asked for recovery polls this with its "watch" token.
router.get("/recovery-status", async (req, res, next) => {
  try {
    const proof = read((req.headers.authorization || "").slice(7));
    if (proof?.role !== "recoverwatch") return res.json({ state: "expired" });
    const user = await Student.findById(proof.sub).select("blocked deletedAt");
    if (!user) return res.json({ state: "expired" });
    res.json({
      state: !user.blocked && !user.deletedAt ? "recovered" : "pending",
    });
  } catch (error) {
    next(error);
  }
});

// A deleted user asks the admin to restore the account; the request lands in Admin > Messages.
router.post("/recover-request", async (req, res, next) => {
  try {
    const proof = read(String(req.body?.recoverToken || ""));
    const who =
      proof?.role === "recover"
        ? { _id: proof.sub, authVersion: proof.version || null }
        : { email: cleanEmail(req.body?.email) };
    const user = await Student.findOne({
      ...who,
      deletedAt: { $ne: null },
      blocked: { $ne: true },
    });
    if (
      !user ||
      (proof?.role !== "recover" &&
        !(await bcrypt.compare(String(req.body?.password || ""), user.hash)))
    )
      return res.status(401).json({ message: "Please sign in again." });
    const { email } = user;
    if (
      !(await Message.exists({
        email,
        formName: "Account recovery",
        read: false,
      }))
    )
      await Message.create({
        channel: "contact",
        formName: "Account recovery",
        name: user.name,
        email,
        phone: user.phone,
        answers: [{ label: "Request", value: "Please recover my account." }],
      });
    // "watch" lets the browser ask later whether the admin has recovered the account (it cannot be used to log in).
    res.json({
      ok: true,
      watch: sign({ sub: String(user._id), role: "recoverwatch" }, "30d"),
    });
  } catch (error) {
    next(error);
  }
});

// Step 1 of sign-up: email the visitor a 6-digit code.
router.post("/register/start", async (req, res, next) => {
  try {
    const email = cleanEmail(req.body?.email);
    if (!validEmail(email))
      return res.status(400).json({ message: "Enter a valid email address." });
    const start = Date.now(),
      ready = mailReady();
    if (!ready && !showCodeInDev)
      return res
        .status(503)
        .json({ message: "Email delivery is unavailable." });
    const user = await Student.findOne({ email });
    let extra;
    if (!user || (user.deletedAt && !user.blocked)) {
      try {
        extra = await issue(
          PendingSignup,
          email,
          "signup",
          email,
          user,
          ready ? (code) => sendVerificationCode(email, code) : null,
        );
      } catch {
        console.warn("Registration delivery unavailable");
      }
    }
    return publicReply(res, start, extra);
  } catch (error) {
    next(error);
  }
});
router.post("/register/verify", async (req, res, next) => {
  try {
    const email = cleanEmail(req.body?.email);
    const user = await Student.findOne({ email });
    if (
      !validEmail(email) ||
      (user && (user.blocked || !user.deletedAt)) ||
      !(await redeem(
        PendingSignup,
        email,
        "signup",
        email,
        user,
        req.body?.code,
      ))
    )
      return res
        .status(400)
        .json({
          message:
            "Invalid or expired code. Check your email or try signing in.",
        });
    res.json({
      proof: sign(
        {
          email,
          purpose: "email-verified",
          previous: user ? String(user._id) : null,
          version: user?.authVersion || null,
        },
        "30m",
      ),
    });
  } catch (error) {
    next(error);
  }
});

router.post("/:mode(login|register)", async (req, res, next) => {
  try {
    const email = cleanEmail(req.body?.email),
      password = String(req.body?.password || "");
    if (!/^\S+@\S+\.\S+$/.test(email) || password.length < 8)
      return res
        .status(400)
        .json({
          message: "Enter a valid email and a password of 8+ characters.",
        });
    let user = await Student.findOne({ email });
    if (req.params.mode === "register") {
      if (Buffer.byteLength(password) > 72)
        return res
          .status(400)
          .json({ message: "Password must fit within 72 UTF-8 bytes." });
      const name = String(req.body?.name || "")
        .trim()
        .slice(0, 60);
      const photo = String(req.body?.photo || ""),
        avatarId = String(req.body?.avatarId || "");
      if (!name)
        return res.status(400).json({ message: "Please enter your name." });
      if (photo && (photo.length > MAX_PHOTO_CHARS || !PHOTO.test(photo)))
        return res
          .status(400)
          .json({
            message:
              "That photo could not be used. Try a smaller JPG, PNG or WebP image.",
          });
      if (!photo && !AVATAR_IDS.includes(avatarId))
        return res
          .status(400)
          .json({
            message: "Upload a profile photo or choose one of the avatars.",
          });
      const proof = read(String(req.body?.proof || ""));
      if (
        proof?.purpose !== "email-verified" ||
        proof.email !== email ||
        proof.previous !== (user ? String(user._id) : null) ||
        proof.version !== (user?.authVersion || null)
      )
        return res
          .status(403)
          .json({ message: "Please verify your email first." });
      // A deleted (not blocked) account is removed for good once its owner signs up again with a verified email.
      if (user && (user.blocked || !user.deletedAt))
        return res
          .status(409)
          .json({ message: "This email already has an account." });
      const storedPhoto = photo ? await saveAvatar(photo) : null;
      if (user) {
        const removed = await Student.deleteOne({
          _id: user._id,
          deletedAt: user.deletedAt,
          email,
          authVersion: proof.version,
          blocked: { $ne: true },
        });
        if (!removed.deletedCount)
          return res
            .status(409)
            .json({ message: "Account changed. Start again." });
        await ChatHistory.deleteOne({ student: String(user._id) });
      }
      user = await Student.create({
        email,
        authVersion: randomUUID(),
        hash: await bcrypt.hash(password, 10),
        name,
        ...(photo ? { photo: storedPhoto } : { avatarId }),
      });
    } else {
      const match = await bcrypt.compare(
        password,
        user?.hash ||
          "$2b$10$9qAbUrfBa7/JGScicqQXPOxYRQ3GYrRKkw9/nXZ8B8uWBJ5NQpZ4O",
      );
      if (!user || !match)
        return res.status(401).json({ message: "Wrong email or password." });
    }
    if (user.blocked)
      return res
        .status(403)
        .json({ message: "Your account has been blocked by the admin." });
    if (user.deletedAt)
      return res
        .status(403)
        .json({
          code: "ACCOUNT_DELETED",
          message: "Your account has been deleted by the admin.",
          reason: user.deleteReason,
        });
    res.json({
      token: sign(
        {
          sub: String(user._id),
          email,
          role: "student",
          version: user.authVersion || null,
        },
        "7d",
      ),
      email,
      ...(await profile(user)),
    });
  } catch (error) {
    next(error);
  }
});
export default router;
