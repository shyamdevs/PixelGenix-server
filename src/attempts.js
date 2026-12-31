import mongoose from "mongoose";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
const DAY = 86400000,
  LIMIT = 5;
const Attempts =
  mongoose.models.InternAttempt ||
  mongoose.model(
    "InternAttempt",
    new mongoose.Schema({
      _id: String,
      failures: [Number],
      until: Number,
      version: Number,
      expires: { type: Date, expires: 0 },
    }),
  );
function sign(id) {
  return createHmac("sha256", process.env.JWT_SECRET)
    .update("pg:intern-device:" + id)
    .digest("hex");
}
function valid(t) {
  return (
    typeof t === "string" &&
    /^[a-f0-9]{112}$/.test(t) &&
    timingSafeEqual(Buffer.from(sign(t.slice(0, 48))), Buffer.from(t.slice(48)))
  );
}
function state(row, now) {
  const locked = row?.until > now;
  const failures = (row?.failures || []).filter((time) => time > now - DAY);
  return {
    remaining: locked ? 0 : LIMIT - failures.length,
    limit: LIMIT,
    retryAfter: locked ? Math.ceil((row.until - now) / 1000) : 0,
  };
}
export async function status(req, res) {
  let device = req.body?.device;
  if (!valid(device)) {
    const id = randomBytes(24).toString("hex");
    device = id + sign(id);
  }
  const row = await Attempts.findById(device.slice(0, 48)).lean();
  return res.json({ device, ...state(row, Date.now()) });
}
function locked(res, info) {
  res.set("Retry-After", String(info.retryAfter));
  return res
    .status(429)
    .json({
      ...info,
      code: "DEVICE_LOCKED",
      message:
        "Verification is locked on this browser for 24 hours after five incorrect attempts.",
    });
}
export async function allowed(req, res) {
  const device = req.body?.device;
  if (!valid(device)) {
    res
      .status(400)
      .json({
        code: "DEVICE_MISSING",
        message: "Refresh the verification page to continue.",
      });
    return null;
  }
  const id = device.slice(0, 48);
  const info = state(await Attempts.findById(id).lean(), Date.now());
  if (info.retryAfter) {
    locked(res, info);
    return null;
  }
  return id;
}
export async function wrong(id, res) {
  // Version checks prevent parallel requests from overwriting each other's failures.
  for (let i = 0; i < 10; i++) {
    const row = await Attempts.findById(id).lean();
    const now = Date.now();
    if (row?.until > now) return locked(res, state(row, now));
    const failures = [...(row?.failures || []).filter((t) => t > now - DAY), now];
    const next = {
      failures,
      until: failures.length >= LIMIT ? now + DAY : 0,
      expires: new Date(now + DAY),
      version: (row?.version || 0) + 1,
    };
    if (row) {
      const saved = await Attempts.updateOne(
        { _id: id, version: row.version },
        { $set: next },
      );
      if (!saved.matchedCount) continue;
    } else {
      try {
        await Attempts.create({ _id: id, ...next });
      } catch (e) {
        if (e.code === 11000) continue;
        throw e;
      }
    }
    const info = state(next, now);
    if (info.retryAfter) return locked(res, info);
    return res
      .status(404)
      .json({
        ...info,
        code: "NO_MATCH",
        message:
          "Registration number does not match. Check uppercase and lowercase letters.",
      });
  }
  return res.status(503).json({ message: "Please retry in a moment." });
}
