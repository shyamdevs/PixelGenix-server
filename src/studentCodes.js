import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
export const activeStudent = { blocked: { $ne: true }, deletedAt: null };
export const versionOf = (user) => user.authVersion || null;
export function validEmail(email) {
  return (
    typeof email === "string" &&
    email.length <= 254 &&
    !/[,;<>:\x22\\()[\]]/.test(email) &&
    /^[^@\s\x00-\x1f\x7f]+@[^@\s\x00-\x1f\x7f]+\.[^@\s\x00-\x1f\x7f]+$/.test(
      email,
    )
  );
}
function digest(purpose, email, user, code) {
  return createHmac("sha256", process.env.JWT_SECRET)
    .update(
      JSON.stringify([
        "pg-otp-v2",
        purpose,
        email,
        user ? String(user._id) : null,
        user ? versionOf(user) : null,
        code,
      ]),
    )
    .digest("hex");
}
export async function issue(Model, slot, purpose, email, user, send) {
  const now = Date.now(),
    code = String(randomInt(1000000)).padStart(6, "0");
  const codeHash = digest(purpose, email, user, code);
  let row;
  try {
    row = await Model.findOneAndUpdate(
      {
        email: slot,
        $or: [
          { lastSentAt: { $lte: new Date(now - 30000) } },
          { lastSentAt: null },
        ],
      },
      {
        $set: {
          codeHash,
          attempts: 0,
          lastSentAt: new Date(now),
          expiresAt: new Date(now + 600000),
        },
      },
      { upsert: true, new: true },
    );
  } catch (e) {
    if (e.code === 11000) return null;
    throw e;
  }
  try {
    if (send) await send(code);
  } catch {
    await Model.deleteOne({ _id: row._id, codeHash });
    throw Error("Delivery unavailable");
  }
  return send ? {} : { devCode: code };
}
export async function redeem(Model, slot, purpose, email, user, code) {
  if (typeof code !== "string" || !/^\d{6}$/.test(code)) return false;
  const pending = await Model.findOneAndUpdate(
    { email: slot, expiresAt: { $gt: new Date() }, attempts: { $lt: 5 } },
    { $inc: { attempts: 1 } },
    { new: true },
  );
  if (!pending || !pending.codeHash || pending.codeHash.length !== 64)
    return false;
  if (
    !timingSafeEqual(
      Buffer.from(pending.codeHash),
      Buffer.from(digest(purpose, email, user, code)),
    )
  )
    return false;
  return !!(await Model.findOneAndDelete({
    _id: pending._id,
    codeHash: pending.codeHash,
    expiresAt: { $gt: new Date() },
  }));
}
export async function publicReply(res, start, extra) {
  await pause(Math.max(0, 900 - (Date.now() - start)));
  return res.json({ ok: true, resendIn: 30, ...extra });
}
