import { requestShape, credentials } from "./guardrails.js";
import {
  createHash,
  createHmac,
  randomBytes,
  scrypt,
  timingSafeEqual,
} from "node:crypto";
import { promisify } from "node:util";
import { isIP } from "node:net";
import mongoose from "mongoose";
const derive = promisify(scrypt);
const sha = (s) => createHash("sha256").update(s).digest("hex");
const minute = 60_000;
const ttl = 120 * minute;
const schema = new mongoose.Schema(
  { _id: String, expires: Date, count: Number, binding: String },
  { versionKey: false },
);
schema.index({ expires: 1 }, { expireAfterSeconds: 0 });
schema.index({ kind: 1, created: -1 });
const Records =
  mongoose.models.PgAccess || mongoose.model("PgAccess", schema, "pg_access");
const reject = (res, status, message) => res.status(status).json({ message });
function config() {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const hash = process.env.ADMIN_PASSWORD_HASH || "";
  const otp = process.env.ADMIN_TOTP_SECRET || "";
  if (
    !email ||
    !/^\S+@\S+\.\S+$/.test(email) ||
    !/^s1:[a-f0-9]{32}:[a-f0-9]{128}$/.test(hash) ||
    !/^[A-Z2-7]{32}$/.test(otp)
  )
    return null;
  return { email, hash, otp };
}
// RFC 6238: 20-byte secret, six digits, SHA-1, 30-second period.
export function totp(secret, counter) {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = Array.from(secret, (c) =>
    chars.indexOf(c).toString(2).padStart(5, "0"),
  ).join("");
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const mac = createHmac("sha1", key).update(msg).digest();
  return String(
    (mac.readUInt32BE(mac[19] & 15) & 0x7fffffff) % 1000000,
  ).padStart(6, "0");
}
export function limit(
  group,
  max,
  minutes,
  bucket = (req) => req.ip || req.socket.remoteAddress || "unknown",
) {
  return async (req, res, next) => {
    const now = Date.now(),
      until = new Date(now + minutes * minute);
    const id = "limit:" + group + ":" + sha(bucket(req));
    const expired = {
      $lte: [{ $ifNull: ["$expires", new Date(0)] }, new Date(now)],
    };
    try {
      const record = await Records.collection.findOneAndUpdate(
        { _id: id },
        [
          {
            $set: {
              count: {
                $cond: [expired, 1, { $add: [{ $ifNull: ["$count", 0] }, 1] }],
              },
              expires: { $cond: [expired, until, "$expires"] },
            },
          },
        ],
        { upsert: true, returnDocument: "after", includeResultMetadata: false },
      );
      const counter = record?.value ?? record;
      if (!Number.isFinite(counter?.count)) throw Error("Counter unavailable");
      if (counter.count > max) {
        res.set(
          "Retry-After",
          String(Math.max(1, Math.ceil((counter.expires - now) / 1000))),
        );
        return reject(res, 429, "Too many requests. Please try again later.");
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}
// ACCOUNT
import { randomInt, createCipheriv, createDecipheriv } from "node:crypto";
import { mailReady, sendVerificationCode, sendAdminAlert } from "./mailer.js";
const db = Records.collection;
const day = 86400000,
  id = () => randomBytes(32).toString("hex");
const key = () => {
  const hex = process.env.ADMIN_ENCRYPTION_KEY;
  if (!/^[0-9a-f]{64}$/i.test(hex || ""))
    throw Error("Missing admin encryption key");
  return Buffer.from(hex, "hex");
};
function seal(data) {
  const iv = randomBytes(12),
    cipher = createCipheriv("aes-256-gcm", key(), iv);
  const encrypted = Buffer.concat([
    cipher.update(data, "utf8"),
    cipher.final(),
  ]);
  return [iv, cipher.getAuthTag(), encrypted]
    .map((b) => b.toString("base64"))
    .join(".");
}
function open(data) {
  const [iv, tag, body] = data.split(".").map((b) => Buffer.from(b, "base64"));
  const cipher = createDecipheriv("aes-256-gcm", key(), iv);
  cipher.setAuthTag(tag);
  return Buffer.concat([cipher.update(body), cipher.final()]).toString();
}
async function account() {
  let a = await db.findOne({ _id: "owner" });
  if (!a) {
    const cfg = config();
    if (!cfg) throw Error("Missing admin bootstrap settings");
    await db.updateOne(
      { _id: "owner" },
      {
        $setOnInsert: {
          email: cfg.email,
          hash: cfg.hash,
          secret: seal(cfg.otp),
          version: id(),
          recovery: [],
        },
      },
      { upsert: true },
    );
    a = await db.findOne({ _id: "owner" });
  }
  return a;
}
const binding = (a) =>
  sha(a.version + ":" + (process.env.ADMIN_SESSION_VERSION || ""));
const safe = (fn) => (req, res, next) =>
  Promise.resolve(fn(req, res, next)).catch(next);
const authenticated = Symbol("admin");
const passwordOptions = { N: 131072, r: 8, p: 1, maxmem: 192 * 1024 * 1024 };
let busy = false;
async function passwordCheck(password, hash, res, replacement) {
  if (typeof password !== "string" || !password || password.length > 256) {
    reject(res, 400, "Enter your password.");
    return;
  }
  if (busy) {
    reject(res, 429, "Please retry in a moment.");
    return;
  }
  busy = true;
  try {
    const [, salt, digest] = hash.split(":");
    const actual = await derive(
      password,
      Buffer.from(salt, "hex"),
      64,
      passwordOptions,
    );
    if (!timingSafeEqual(actual, Buffer.from(digest, "hex"))) return false;
    if (!replacement) return true;
    const fresh = randomBytes(16);
    return (
      "s1:" +
      fresh.toString("hex") +
      ":" +
      (await derive(replacement, fresh, 64, passwordOptions)).toString("hex")
    );
  } finally {
    busy = false;
  }
}
const active = () => ({ $gt: new Date() });
function locked(res, until) {
  const seconds = Math.max(1, Math.ceil((until - Date.now()) / 1000));
  res.set("Retry-After", String(seconds));
  return res.status(429).json({
    message: "Five failed attempts. Sign-in locked for this browser.",
    seconds,
    remaining: 0,
  });
}
export function identify(req, res, next) {
  const device = req.body?.device;
  if (typeof device !== "string" || !/^[a-f0-9]{64}$/.test(device))
    return reject(res, 400, "Enable browser storage to continue.");
  req.guard = "device:" + sha(device);
  next();
}
export const browser = [
  identify,
  safe(async (req, res, next) => {
    const guard = await db.findOne({ _id: req.guard, expires: active() });
    if (guard?.count >= 5) return locked(res, guard.expires);
    next();
  }),
];
// The fifth failure starts a full day. Concurrent attempts cannot extend an active lock.
async function wrong(req, res, message = "Wrong code", field) {
  const now = new Date(),
    expired = { $lte: [{ $ifNull: ["$expires", new Date(0)] }, now] };
  const r = await db.findOneAndUpdate(
    { _id: req.guard },
    [
      {
        $set: {
          count: {
            $cond: [expired, 1, { $min: [6, { $add: ["$count", 1] }] }],
          },
        },
      },
      {
        $set: {
          expires: {
            $cond: [{ $lte: ["$count", 5] }, new Date(+now + day), "$expires"],
          },
          count: { $min: ["$count", 5] },
        },
      },
    ],
    { upsert: true, returnDocument: "after", includeResultMetadata: false },
  );
  await audit(
    req,
    r.count >= 5
      ? "Browser locked for 24 hours"
      : req.body?.otp !== undefined
        ? "Verification failed"
        : "Password check failed",
    true,
  );
  if (r.count >= 5) {
    await warnOnce(
      "locked",
      "Five failed checks triggered a 24-hour browser lock.",
    );
    return locked(res, r.expires);
  }
  return res
    .status(field || message === "Incorrect email or password." ? 401 : 403)
    .json({ field, message, remaining: 5 - r.count });
}
export const login = safe(async (req, res) => {
  const a = await account(),
    { email, password } = req.body;
  const valid = await passwordCheck(password, a.hash, res);
  if (res.headersSent) return;
  const field =
    typeof email !== "string" || email.trim().toLowerCase() !== a.email
      ? "email"
      : !valid
        ? "password"
        : null;
  if (field) {
    if (process.env.ADMIN_FIELD_ERRORS !== "true")
      return wrong(req, res, "Incorrect email or password.");
    return wrong(
      req,
      res,
      field === "email" ? "Incorrect admin email." : "Incorrect password.",
      field,
    );
  }
  const challenge = id();
  await db.insertOne({
    _id: "challenge:" + sha(challenge),
    agentHash: sha(agentFor(req)),
    binding: binding(a),
    guard: req.guard,
    expires: new Date(Date.now() + 5 * minute),
  });
  res.json({ challenge });
});
async function consume(secret, code) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return false;
  const step = Math.floor(Date.now() / 30000);
  const match = [step, step - 1, step + 1].find((t) =>
    timingSafeEqual(Buffer.from(totp(secret, t)), Buffer.from(code)),
  );
  if (!match) return false;
  try {
    await db.insertOne({
      _id: "otp:" + sha(secret + ":" + match),
      expires: new Date(Date.now() + 120000),
    });
    return true;
  } catch (e) {
    if (e.code === 11000) return "used";
    throw e;
  }
}
async function factor(req, res, a) {
  const { otp } = req.body;
  let ok;
  if (typeof otp === "string" && /^[a-f0-9]{24}$/i.test(otp)) {
    const digest = sha(otp.toLowerCase());
    ok = (
      await db.updateOne(
        { _id: "owner", version: a.version, recovery: digest },
        { $pull: { recovery: digest } },
      )
    ).modifiedCount;
  } else ok = await consume(open(a.secret), otp);
  if (ok === "used") {
    await wrong(req, res, "Code already used. Wait for a fresh code.");
    return false;
  }
  if (!ok) {
    await wrong(
      req,
      res,
      typeof otp === "string" && otp.length === 24
        ? "Invalid or already used recovery code."
        : "Incorrect authenticator code.",
    );
    return false;
  }
  await db.deleteOne({ _id: req.guard, count: { $lt: 5 } });
  const guard = await db.findOne({
    _id: req.guard,
    count: 5,
    expires: active(),
  });
  if (guard) {
    locked(res, guard.expires);
    return false;
  }
  return true;
}

const idleMs = 15 * minute;
const recent = () => ({ $gt: new Date(Date.now() - idleMs) });
const agentFor = (req) => (req.get("user-agent") || "Browser").slice(0, 280);
function plain(value) {
  return typeof value === "string"
    ? value
        .slice(0, 72)
        .replace(/[\x00-\x1f\x7f]/g, "")
        .trim()
    : "";
}
function context(req) {
  const ip = isIP(req.ip) ? req.ip.replace(/^::ffff:(?=\d+\.)/, "") : "";
  const prefix =
    process.env.VERCEL === "1"
      ? "x-vercel-ip-"
      : process.env.ADMIN_GEO_PROXY === "loopback" &&
          ["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(
            req.socket.remoteAddress,
          )
        ? "x-pg-geo-"
        : "";
  const read = (key) => {
    if (!prefix) return "";
    try {
      return plain(decodeURIComponent(req.get(prefix + key) || ""));
    } catch {
      return "";
    }
  };
  const location = [read("city"), read("country-region"), read("country")]
    .filter(Boolean)
    .join(", ");
  const { model, zone, language, screenSize } = req.body?.details || {};
  return {
    ip,
    location,
    deviceName: plain(req.body?.details?.deviceName).slice(0, 48),
    model: plain(model),
    zone: plain(zone),
    language: plain(language),
    screenSize: plain(screenSize),
  };
}
async function alertOwner(a, text) {
  if (!mailReady() || process.env.ADMIN_LOGIN_ALERTS !== "true") return;
  try {
    let timeout;
    try {
      await Promise.race([
        sendAdminAlert(a.email, text),
        new Promise((resolve) => {
          timeout = setTimeout(resolve, 2500);
        }),
      ]);
    } finally {
      clearTimeout(timeout);
    }
  } catch {
    console.warn("Admin notification delivery failed");
  }
}
// Keep secrets, raw request bodies, session IDs and login identifiers out of activity.
async function audit(req, label, warning = false) {
  try {
    const { ip, location } = context(req);
    await db.insertOne({
      _id: "audit:" + id(),
      kind: "activity",
      created: new Date(),
      expires: new Date(Date.now() + 30 * day),
      label,
      warning,
      privateContext: seal(JSON.stringify({ ip, location })),
    });
  } catch {
    console.warn("Admin activity write unavailable");
  }
}
function unpack(row) {
  if (!row.privateContext) return row.details || {};
  try {
    return JSON.parse(open(row.privateContext));
  } catch {
    return {};
  }
}
async function warnOnce(type, message) {
  if (process.env.ADMIN_LOGIN_ALERTS !== "true" || !mailReady()) return;
  try {
    await db.insertOne({
      _id: "notice:" + type + ":" + Math.floor(Date.now() / (30 * minute)),
      expires: new Date(Date.now() + day),
    });
    await alertOwner(
      await account(),
      message + " " + new Date().toISOString() + ". Review Account security.",
    );
  } catch (e) {
    if (e.code !== 11000) console.warn("Security notice unavailable");
  }
}
async function recentActivity() {
  try {
    const rows = await db
      .find({ kind: "activity", expires: active() })
      .sort({ created: -1 })
      .limit(30)
      .toArray();
    return rows.map((row) => {
      const { ip, location } = unpack(row);
      return {
        at: row.created,
        label: row.label,
        warning: row.warning,
        ip,
        location,
      };
    });
  } catch {
    return null;
  }
}
export const verify = safe(async (req, res) => {
  const c = req.body.challenge;
  const a = await account();
  const filter = {
    _id: "challenge:" + sha(typeof c === "string" ? c : ""),
    agentHash: sha(agentFor(req)),
    binding: binding(a),
    guard: req.guard,
    expires: active(),
  };
  const expired = () =>
    res
      .status(400)
      .json({ expired: true, message: "Verification expired. Sign in again." });
  if (!(await db.findOne(filter))) return expired();
  if (!(await factor(req, res, a))) return;
  if (!(await db.deleteOne({ ...filter, expires: active() })).deletedCount)
    return expired();
  const details = context(req);
  const trustedId =
    "seen:" + sha(req.guard + ":" + agentFor(req) + ":" + binding(a));
  const known = await db.findOne({ _id: trustedId, expires: active() });
  await db.updateOne(
    { _id: trustedId },
    { $set: { expires: new Date(Date.now() + 30 * day) } },
    { upsert: true },
  );
  const token = id(),
    expires = new Date(Date.now() + ttl);
  await db.insertOne({
    _id: "session:" + sha(token),
    kind: "session",
    binding: binding(a),
    expires,
    created: new Date(),
    agentHash: sha(agentFor(req)),
    lastSeen: new Date(),
    publicId: id(),
    privateContext: seal(JSON.stringify({ ...details, agent: agentFor(req) })),
    method: req.body.otp.length === 24 ? "Recovery code" : "Authenticator",
    guard: req.guard,
  });
  await audit(
    req,
    (known ? "Sign-in" : "New browser sign-in") +
      (req.body.otp.length === 24 ? " with recovery code" : ""),
    !known || req.body.otp.length === 24,
  );
  await alertOwner(
    a,
    [
      known ? "Successful admin sign-in" : "Sign-in from an unfamiliar browser",
      new Date().toISOString(),
      "IP " + (details.ip || "unavailable"),
      "Approximate area " + (details.location || "unavailable"),
      req.body.otp.length === 24 ? "Recovery code used" : "Authenticator used",
      "If this was unexpected, sign out everywhere from Account security and change your password.",
    ].join("\n"),
  );
  res.json({ token, expiresAt: expires, admin: { email: a.email } });
});
export const requireAdmin = safe(async (req, res, next) => {
  if (req[authenticated]) return next();
  res.set("Cache-Control", "private, no-store");
  const raw = req.headers.authorization || "";
  if (!/^Bearer [a-f0-9]{64}$/.test(raw))
    return reject(res, 401, "Please sign in.");
  const a = await account(),
    sid = "session:" + sha(raw.slice(7));
  const row = await db.findOne({
    _id: sid,
    kind: "session",
    binding: binding(a),
    expires: active(),
    lastSeen: recent(),
  });
  if (!row) return reject(res, 401, "Session expired. Sign in again.");
  const mismatch = row.agentHash !== sha(agentFor(req));
  const changedIP =
    process.env.ADMIN_STRICT_IP === "true" &&
    (!context(req).ip || unpack(row).ip !== context(req).ip);
  if (mismatch || changedIP) {
    const removed = await db.deleteOne({ _id: sid });
    if (removed.deletedCount) {
      await audit(
        req,
        mismatch
          ? "Session closed after browser change"
          : "Session closed after IP change",
        true,
      );
      await warnOnce(
        "session",
        "An admin session was revoked after a browser or network change.",
      );
    }
    return reject(res, 401, "Session closed. Sign in again.");
  }
  req[authenticated] = { sid, a, guard: row.guard };
  req.admin = { sub: a.email, role: "admin" };
  next();
});
export const logout = safe(async (req, res) => {
  await db.deleteOne({ _id: req[authenticated].sid });
  await audit(req, "Signed out");
  res.json({ ok: true });
});
export const overview = safe(async (req, res) => {
  const { a, sid } = req[authenticated];
  const rows = await db
    .find({
      kind: "session",
      binding: binding(a),
      expires: active(),
      lastSeen: recent(),
    })
    .sort({ created: -1 })
    .toArray();
  res.json({
    email: a.email,
    remaining: a.recovery.length,
    activity: await recentActivity(),
    sessions: rows.map((row) => {
      const { agent, ...details } = unpack(row);
      return {
        publicId: row.publicId,
        details,
        method: row.method,
        lastSeen: row.lastSeen,
        current: row._id === sid,
        created: row.created,
        agent: agent || "Browser",
        expires: row.expires,
      };
    }),
  });
});
export const presence = safe(async (req, res) => {
  const { sid, a } = req[authenticated];
  const session = {
    _id: sid,
    binding: binding(a),
    expires: active(),
    lastSeen: recent(),
    guard: req.guard,
  };
  if (req.body?.active === true) {
    const result = await db.updateOne(session, {
      $set: { lastSeen: new Date() },
    });
    if (!result.matchedCount) return reject(res, 401, "Session expired.");
  } else if (!(await db.findOne(session)))
    return reject(res, 401, "Session revoked.");
  res.json({ ok: true });
});
export const revoke = safe(async (req, res) => {
  const { sid, a } = req[authenticated];
  const key = req.body?.publicId;
  if (typeof key !== "string" || !/^[a-f0-9]{64}$/.test(key))
    return reject(res, 400, "Invalid session.");
  const row = await db.findOne({
    kind: "session",
    publicId: key,
    binding: binding(a),
  });
  if (!row || row._id === sid)
    return reject(res, 400, "Select another active session.");
  await db.deleteOne({ _id: row._id, binding: binding(a) });
  await audit(req, "Remote session revoked");
  res.json({ ok: true });
});
async function rotate(req, a, changes, res, reply = {}) {
  const r = await db.updateOne(
    { _id: "owner", version: a.version },
    { $set: { ...changes, version: id() } },
  );
  if (!r.modifiedCount)
    return reject(res, 401, "Session changed. Please sign in again.");
  await audit(
    req,
    changes.hash
      ? "Password changed"
      : changes.secret
        ? "Authenticator replaced"
        : changes.email
          ? "Email changed"
          : changes.recovery
            ? "Recovery codes regenerated"
            : "All sessions revoked",
  );
  await alertOwner(
    a,
    "Admin security settings or sessions changed at " +
      new Date().toISOString() +
      ". If this was unexpected, contact your site owner immediately.",
  );
  res.json({ signOut: true, ...reply });
}
export const change = safe(async (req, res) => {
  if (req.guard !== req[authenticated].guard)
    return reject(res, 403, "Sign in again on this browser.");
  const { a, sid } = req[authenticated];
  const { action, password, value } = req.body;
  if (
    !["email", "password", "authenticator", "recovery", "logoutAll"].includes(
      action,
    )
  )
    return reject(res, 400, "Choose a valid action.");
  if (action === "email") {
    if (
      typeof value !== "string" ||
      value.length > 254 ||
      !/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value) ||
      value.toLowerCase() === a.email
    )
      return reject(res, 400, "Enter a different valid email.");
    if (!mailReady()) return reject(res, 503, "Configure SMTP first.");
  }
  if (
    action === "password" &&
    (typeof value !== "string" ||
      Array.from(value).length < 8 ||
      value.length > 256 ||
      value === password)
  )
    return reject(res, 400, "Choose a different password of 8–256 characters.");
  const proof = await passwordCheck(
    password,
    a.hash,
    res,
    action === "password" ? value : null,
  );
  if (res.headersSent) return;
  if (!proof) return wrong(req, res, "Incorrect current password.");
  if (!(await factor(req, res, a))) return;
  if (action === "password") return rotate(req, a, { hash: proof }, res);
  if (action === "logoutAll") return rotate(req, a, {}, res);
  if (action === "recovery") {
    const codes = Array.from({ length: 10 }, () =>
      randomBytes(12).toString("hex"),
    );
    return rotate(req, a, { recovery: codes.map(sha) }, res, { codes });
  }
  const pending = id(),
    entry = {
      _id: "pending:" + sha(pending),
      sid,
      binding: binding(a),
      action,
      count: 0,
      expires: new Date(Date.now() + 10 * minute),
    };
  let uri;
  if (action === "email") {
    entry.email = value.toLowerCase();
    const code = String(randomInt(1000000)).padStart(6, "0");
    entry.proof = createHmac("sha256", key())
      .update(pending + code)
      .digest("hex");
    await sendVerificationCode(entry.email, code, "email");
  } else {
    const secret = Array.from(
      randomBytes(32),
      (n) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[n % 32],
    ).join("");
    entry.secret = seal(secret);
    uri =
      "otpauth://totp/PixelGenix:" +
      encodeURIComponent(a.email) +
      "?issuer=PixelGenix&secret=" +
      secret;
  }
  await db.insertOne(entry);
  res.json({ pending, uri });
});
export const confirm = safe(async (req, res) => {
  if (req.guard !== req[authenticated].guard)
    return reject(res, 403, "Sign in again on this browser.");
  const { a, sid } = req[authenticated],
    { pending, code } = req.body;
  if (
    typeof pending !== "string" ||
    typeof code !== "string" ||
    !/^\d{6}$/.test(code)
  )
    return reject(res, 400, "Enter six digits.");
  const filter = {
    _id: "pending:" + sha(pending),
    binding: binding(a),
    sid,
    expires: active(),
    count: { $lt: 5 },
  };
  const p = await db.findOneAndUpdate(
    filter,
    { $inc: { count: 1 } },
    { returnDocument: "after", includeResultMetadata: false },
  );
  if (!p) return reject(res, 400, "Verification expired. Start again.");
  const email = p.action === "email";
  const valid = email
    ? timingSafeEqual(
        Buffer.from(p.proof, "hex"),
        createHmac("sha256", key())
          .update(pending + code)
          .digest(),
      )
    : await consume(open(p.secret), code);
  if (valid !== true) {
    await audit(req, "Account change verification failed", true);
    return reject(
      res,
      403,
      "Incorrect code. " + (5 - p.count) + " attempts left.",
    );
  }
  if (!(await db.deleteOne({ _id: p._id, expires: active() })).deletedCount)
    return reject(res, 400, "Verification expired.");
  return rotate(
    req,
    a,
    email ? { email: p.email } : { secret: p.secret, recovery: [] },
    res,
  );
});
export function headers(req, res, next) {
  res.set({
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'self'",
    "X-Frame-Options": "SAMEORIGIN",
  });
  if (
    /^\/api\/(auth|admin|learn|intern-credentials)(\/|$)/i.test(req.path) ||
    req.headers.authorization
  )
    res.set("Cache-Control", "private, no-store");
  next();
}
export function protect(app, express) {
  app.use("/api/admin", requireAdmin);
  app.post(
    ["/api/learn/order/:id", "/api/learn/templates/order/:id"],
    limit("checkout", 30, 10),
  );
  app.post(
    ["/api/learn/verify", "/api/learn/templates/verify"],
    limit("payment-confirmations", 60, 10),
    express.json({ limit: "12kb", inflate: false }),
  );
  app.post(
    ["/api/admin/uploads/sign", "/api/admin/courses/sign"],
    limit("media-sign", 120, 10),
  );
  app.post(
    ["/api/admin/uploads/file", "/api/admin/uploads/class"],
    limit("disk-writes", 120, 10),
    (req, res, next) =>
      req.is("application/json")
        ? reject(res, 415, "Send binary media.")
        : next(),
  );
  app.use("/api/admin/design-ai", limit("design", 20, 10));
  app.post(
    "/api/intern-credentials/verify",
    express.json({ limit: "8kb", inflate: false }),
  );
  app.post(
    "/api/admin/uploads/sign",
    express.json({ limit: "8kb", inflate: false }),
  );
  app.post("/api/auth/login", limit("admin", 6, 15));
  app.post(
    ["/api/learn/auth/login", "/api/learn/auth/register"],
    limit("account", 20, 15),
  );
  app.post("/api/messages", limit("messages", 8, 10));
  app.post("/api/assistant/chat", limit("assistant", 30, 5));
  app.post(
    ["/api/assistant/handoff", "/api/learn/auth/recover-request"],
    limit("support", 6, 15),
  );
  app.post(
    [
      "/api/learn/auth/register/start",
      "/api/learn/auth/forgot/start",
      "/api/learn/profile/email/start",
    ],
    limit("mail", 8, 15),
  );
  app.post(
    [
      "/api/learn/auth/register/verify",
      "/api/learn/auth/forgot/verify",
      "/api/learn/auth/forgot/reset",
      "/api/learn/profile/password",
      "/api/learn/profile/email/verify",
    ],
    limit("checks", 20, 15),
  );
  app.use(
    "/api/admin/uploads",
    express.json({ limit: "140mb", inflate: false }),
  );
  app.use("/api/admin", express.json({ limit: "16mb", inflate: false }));
  app.use("/api/auth", express.json({ limit: "8kb", inflate: false }));
  app.use(express.json({ limit: "1mb", inflate: false }));
  app.use("/api", requestShape);
  app.use(["/api/auth", "/api/learn/auth", "/api/learn/profile"], credentials);
}
