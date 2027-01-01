import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { statfs } from "node:fs/promises";
import { isAbsolute } from "node:path";
const run = promisify(execFile);
export function requestShape(req, res, next) {
  const root = req.body;
  if (!root || Buffer.isBuffer(root)) return next();
  const bad = () => res.status(400).json({ message: "Invalid request data." });
  if (Array.isArray(root) || typeof root !== "object") return bad();
  const pending = [[root, 0]];
  let fields = 0;
  while (pending.length) {
    const [value, depth] = pending.pop();
    if (depth > 48) return bad();
    for (const key of Object.keys(value)) {
      if (
        ++fields > 150000 ||
        key === "__proto__" ||
        key === "prototype" ||
        key === "constructor" ||
        key.startsWith("$")
      )
        return bad();
      if (value[key] && typeof value[key] === "object")
        pending.push([value[key], depth + 1]);
    }
  }
  next();
}
export function credentials(req, res, next) {
  const payload = req.body || {};
  const rules = {
    email: 254,
    password: 256,
    current: 256,
    otp: 24,
    code: 32,
    challenge: 64,
    device: 64,
    pending: 64,
    proof: 4096,
    recoverToken: 4096,
    action: 32,
  };
  for (const [name, max] of Object.entries(rules)) {
    if (
      Object.hasOwn(payload, name) &&
      (typeof payload[name] !== "string" || payload[name].length > max)
    )
      return res.status(400).json({ message: "Check your sign-in details." });
  }
  next();
}
export async function checkSpace(dir, bytes) {
  const floor = Number(process.env.VPS_MIN_FREE_MB ?? 256);
  if (!Number.isSafeInteger(floor) || floor < 0)
    throw Error("Invalid VPS_MIN_FREE_MB");
  const stat = await statfs(dir);
  if (stat.bavail * stat.bsize < bytes + floor * 1048576)
    throw Object.assign(Error("Storage capacity"), { code: "PG_FULL" });
}
export async function scan(file) {
  const scanner = process.env.VPS_CLAMSCAN_PATH;
  if (!scanner) return;
  if (!isAbsolute(scanner))
    throw Object.assign(Error("Scanner path"), { code: "PG_SCAN" });
  try {
    await run(scanner, ["--no-summary", "--infected", file], {
      timeout: 45000,
      maxBuffer: 65536,
      windowsHide: true,
      shell: false,
    });
  } catch (err) {
    throw Object.assign(Error("Upload could not be approved"), {
      code: err.code === 1 ? "PG_BLOCKED" : "PG_SCAN",
    });
  }
}
export function mediaSignature(type, bytes) {
  const tag = (i, n) => bytes.toString("latin1", i, i + n);
  if (type === "image/jpeg")
    return (
      bytes.length >= 8 &&
      bytes[0] === 255 &&
      bytes[1] === 216 &&
      bytes[2] === 255
    );
  if (type === "image/png")
    return (
      bytes.length >= 24 &&
      bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex")) &&
      tag(12, 4) === "IHDR" &&
      bytes.readUInt32BE(16) > 0 &&
      bytes.readUInt32BE(20) > 0
    );
  if (type === "image/webp")
    return (
      tag(0, 4) === "RIFF" &&
      tag(8, 4) === "WEBP" &&
      ["VP8 ", "VP8L", "VP8X"].includes(tag(12, 4))
    );
  if (type === "image/gif")
    return bytes.length >= 13 && ["GIF87a", "GIF89a"].includes(tag(0, 6));
  if (type === "video/mp4") return bytes.length >= 12 && tag(4, 4) === "ftyp";
  if (type === "video/webm")
    return (
      bytes.length >= 8 &&
      bytes.subarray(0, 4).equals(Buffer.from("1a45dfa3", "hex")) &&
      tag(0, bytes.length).includes("webm")
    );
  if (type === "audio/mpeg")
    return (
      bytes.length >= 4 &&
      (tag(0, 3) === "ID3" || (bytes[0] === 255 && (bytes[1] & 224) === 224))
    );
  if (type === "audio/wav") return tag(0, 4) === "RIFF" && tag(8, 4) === "WAVE";
  return type === "audio/ogg" && tag(0, 4) === "OggS";
}
