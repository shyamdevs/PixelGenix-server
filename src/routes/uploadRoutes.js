import {useDisk,provider,diskUpload} from "../storage.js";
import { Router } from "express";
import { createHash, randomUUID } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { requireAdmin } from "../auth.js";
const router = Router();
router.use(requireAdmin);
const uploadDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../uploads");
const extensions = { "image/jpeg": ".jpg", "image/png": ".png", "image/webp": ".webp", "image/gif": ".gif", "video/mp4": ".mp4", "video/webm": ".webm", "audio/mpeg": ".mp3", "audio/wav": ".wav", "audio/ogg": ".ogg" };
function validSignature(type, data) {
  if (type === "image/jpeg") return data.subarray(0, 3).equals(Buffer.from([255, 216, 255]));
  if (type === "image/png") return data.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"));
  if (type === "image/webp") return data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP";
  if (type === "image/gif") return ["GIF87a", "GIF89a"].includes(data.toString("ascii", 0, 6));
  if (type === "video/mp4") return data.toString("ascii", 4, 8) === "ftyp";
  if (type === "audio/mpeg") return data.toString("ascii", 0, 3) === "ID3" || (data[0] === 0xff && (data[1] & 0xe0) === 0xe0);
  if (type === "audio/wav") return data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WAVE";
  if (type === "audio/ogg") return data.toString("ascii", 0, 4) === "OggS";
  return data.subarray(0, 4).equals(Buffer.from("1a45dfa3", "hex"));
}
// Cloudinary storage: used automatically when CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET are set in .env.
// (Signed upload straight from the server through Cloudinary's REST API, so no extra npm package is needed.)
const cloud = () => {
  if(useDisk)return null;
  const { CLOUDINARY_CLOUD_NAME: name, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret } = process.env;
  return name && key && secret ? { name, key, secret, folder: process.env.CLOUDINARY_FOLDER || "pixelgenix" } : null;
};
async function uploadToCloudinary(c, buffer, type, extension) {
  const resource = type.startsWith("video/") || type.startsWith("audio/") ? "video" : "image"; // Cloudinary stores audio under the "video" resource type
  const timestamp = Math.floor(Date.now() / 1000);
  const publicId = randomUUID();
  const toSign = `folder=${c.folder}&public_id=${publicId}&timestamp=${timestamp}${c.secret}`;
  const form = new FormData();
  form.append("file", new Blob([buffer], { type }), `${publicId}${extension}`);
  form.append("api_key", c.key);
  form.append("timestamp", String(timestamp));
  form.append("folder", c.folder);
  form.append("public_id", publicId);
  form.append("signature", createHash("sha1").update(toSign).digest("hex"));
  const response = await fetch(`https://api.cloudinary.com/v1_1/${c.name}/${resource}/upload`, { method: "POST", body: form });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data.secure_url) throw Object.assign(new Error(data?.error?.message || "Cloudinary upload failed"), { cloudinary: true });
  return data.secure_url;
}
// Direct upload (needed on Vercel): the browser sends the file straight to Cloudinary, so it never goes through the server
// (Vercel functions reject request bodies above ~4.5 MB). This endpoint only returns a short signature.
const MAX_MB = type => (type.startsWith("video/") ? 100 : type.startsWith("audio/") ? 3 : 12);
router.post("/file",diskUpload(extensions,validSignature,MAX_MB))
router.post("/class",diskUpload(extensions,validSignature,MAX_MB,true))
router.post("/sign", (req, res) => {
  const type = String(req.body?.type || "").toLowerCase();
  if (!Object.hasOwn(extensions, type)) return res.status(415).json({ message: "Use JPG, PNG, WebP, GIF, MP4, WebM, MP3, WAV or OGG files." });
  const size = Number(req.body?.size || 0);
  if (!Number.isSafeInteger(size) || size < 1) return res.status(400).json({message:"Invalid file size."});
  if (size > MAX_MB(type) * 1024 * 1024) return res.status(413).json({ message: `File size must be below ${MAX_MB(type)} MB.` });
  const c = cloud();
  if(useDisk)return res.json({mode:"vps"})
  if(!c&&(provider==="cloudinary"||process.env.VERCEL==="1"||process.env.NODE_ENV==="production"))return res.status(503).json({message:"Configure Cloudinary or VPS storage."})
  if (!c) return res.json({ mode: "server" }); // no Cloudinary keys: the client falls back to the normal upload below
  const timestamp = Math.floor(Date.now() / 1000), publicId = randomUUID();
  const resource = type.startsWith("video/") || type.startsWith("audio/") ? "video" : "image";
  const toSign = `folder=${c.folder}&public_id=${publicId}&timestamp=${timestamp}${c.secret}`;
  res.json({
    mode: "cloudinary",
    url: `https://api.cloudinary.com/v1_1/${c.name}/${resource}/upload`,
    fields: { api_key: c.key, timestamp: String(timestamp), folder: c.folder, public_id: publicId, signature: createHash("sha1").update(toSign).digest("hex") },
    kind: type.startsWith("video/") ? "video" : type.startsWith("audio/") ? "audio" : "image",
  });
});
router.post("/", async (req, res, next) => {
  try {
    if(useDisk)return res.status(409).json({message:"Refresh the admin page to use VPS uploads."})
    if(!cloud()&&(provider==="cloudinary"||process.env.NODE_ENV==="production"))return res.status(503).json({message:"Storage configuration missing."})
    const type = String(req.body?.type || "").toLowerCase();
    const extension = Object.hasOwn(extensions, type) ? extensions[type] : null;
    if (!extension) return res.status(415).json({ message: "Use JPG, PNG, WebP, GIF, MP4, WebM, MP3, WAV or OGG files." });
    const encoded = String(req.body?.base64 || "").replace(/^data:[^;]+;base64,/, "");
    if (!encoded || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) return res.status(400).json({ message: "The uploaded file is invalid." });
    if (encoded.length > 4 * Math.ceil((MAX_MB(type) * 1024 * 1024) / 3)) return res.status(413).json({ message: "File too large." });
    const buffer = Buffer.from(encoded, "base64");
    const limit = type.startsWith("video/") ? 100 : type.startsWith("audio/") ? 3 : 12;
    if (buffer.length > limit * 1024 * 1024) return res.status(413).json({ message: `File size must be below ${limit} MB.` });
    if (!buffer.length) return res.status(400).json({ message: "The uploaded file is empty." });
    if (!validSignature(type, buffer)) return res.status(415).json({ message: "The file contents do not match the selected media type." });
    const kind = type.startsWith("video/") ? "video" : type.startsWith("audio/") ? "audio" : "image";
    const c = cloud();
    if (c) { // Cloudinary: nothing is written to the server disk
      try { return res.status(201).json({ url: await uploadToCloudinary(c, buffer, type, extension), kind }); }
      catch (error) { if (error.cloudinary) { return res.status(502).json({ message: "Media storage unavailable. Please try again." }); } throw error; }
    }
    if (process.env.VERCEL) return res.status(503).json({ message: "Uploads on Vercel need Cloudinary. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET in the Vercel environment variables and redeploy." });
    await fs.mkdir(uploadDir, { recursive: true });
    const fileName = `${randomUUID()}${extension}`;
    await fs.writeFile(path.join(uploadDir, fileName), buffer, { flag: "wx" });
    const base = (process.env.PUBLIC_API_ORIGIN || `${req.protocol}://${req.get("host")}`).replace(/\/$/, "");
    res.status(201).json({ url: `${base}/uploads/${fileName}`, kind });
  } catch (error) { next(error); }
});
export default router;
