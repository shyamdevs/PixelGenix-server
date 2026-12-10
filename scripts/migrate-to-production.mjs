// One-time migration: copy the site content you built locally (menu, pages, Design Studio sections, videos, ...) to your production MongoDB,
// and move every locally uploaded file (server/uploads/*) to Cloudinary, rewriting the URLs (http://localhost:5000/uploads/x.mp4 -> https://res.cloudinary.com/...).
//
//   1) dry run (changes nothing, shows what would happen):
//        node scripts/migrate-to-production.mjs "mongodb+srv://USER:PASS@cluster.mongodb.net/pixelgenix"
//   2) real run:
//        node scripts/migrate-to-production.mjs "mongodb+srv://USER:PASS@cluster.mongodb.net/pixelgenix" --apply
//
// Options:  --source="mongodb://..."  (default: MONGODB_URI from server/.env = your local database)
//           --with-messages           (also copy contact-form messages)
// Needs CLOUDINARY_CLOUD_NAME / CLOUDINARY_API_KEY / CLOUDINARY_API_SECRET in server/.env when uploaded files exist.
import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createHash, randomUUID } from "node:crypto";

const here = path.dirname(fileURLToPath(import.meta.url));
const uploadDir = path.resolve(here, "../uploads");
const MIME = { ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".webp": "image/webp", ".gif": "image/gif", ".mp4": "video/mp4", ".webm": "video/webm", ".mp3": "audio/mpeg", ".wav": "audio/wav", ".ogg": "audio/ogg" };
// any ".../uploads/<file.ext>" reference (full http URL or just /uploads/...), also inside longer text such as HTML
const UPLOAD_REF = /(?:https?:\/\/[^\s"'<>()]*?)?\/uploads\/([A-Za-z0-9._-]+\.[A-Za-z0-9]+)/g;

/** Walks any JSON value and replaces every local upload reference by whatever `resolve(fileName)` returns (null = keep as is). */
export async function rewriteUploads(node, resolve) {
  if (typeof node === "string") {
    const names = [...new Set([...node.matchAll(UPLOAD_REF)].map(m => m[1]))];
    if (!names.length) return node;
    const map = new Map();
    for (const name of names) map.set(name, await resolve(name));
    return node.replace(UPLOAD_REF, (whole, name) => map.get(name) || whole);
  }
  if (Array.isArray(node)) { const out = []; for (const item of node) out.push(await rewriteUploads(item, resolve)); return out; }
  if (node && typeof node === "object" && !(node instanceof Date) && node.constructor?.name !== "ObjectId") {
    const out = {};
    for (const [key, value] of Object.entries(node)) out[key] = await rewriteUploads(value, resolve);
    return out;
  }
  return node;
}

function cloudinaryConfig() {
  const name = process.env.CLOUDINARY_CLOUD_NAME, key = process.env.CLOUDINARY_API_KEY, secret = process.env.CLOUDINARY_API_SECRET;
  return name && key && secret ? { name, key, secret, folder: process.env.CLOUDINARY_FOLDER || "pixelgenix" } : null;
}

async function uploadToCloudinary(c, file) {
  const ext = path.extname(file).toLowerCase(), type = MIME[ext] || "application/octet-stream";
  const resource = type.startsWith("image/") ? "image" : "video"; // Cloudinary keeps audio under "video"
  const timestamp = Math.floor(Date.now() / 1000), publicId = randomUUID();
  const form = new FormData();
  form.append("file", new Blob([await fs.readFile(path.join(uploadDir, file))], { type }), `${publicId}${ext}`);
  form.append("api_key", c.key); form.append("timestamp", String(timestamp)); form.append("folder", c.folder); form.append("public_id", publicId);
  form.append("signature", createHash("sha1").update(`folder=${c.folder}&public_id=${publicId}&timestamp=${timestamp}${c.secret}`).digest("hex"));
  const res = await fetch(`https://api.cloudinary.com/v1_1/${c.name}/${resource}/upload`, { method: "POST", body: form });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.secure_url) throw new Error(data?.error?.message || `Cloudinary upload failed (${res.status})`);
  return data.secure_url;
}

async function main() {
  const { default: mongoose } = await import("mongoose");
  const args = process.argv.slice(2), apply = args.includes("--apply"), withMessages = args.includes("--with-messages");
  const target = args.find(a => /^mongodb(\+srv)?:\/\//.test(a)) || process.env.TARGET_MONGODB_URI;
  const source = (args.find(a => a.startsWith("--source=")) || "").slice(9) || process.env.MONGODB_URI;
  if (!target) throw new Error('Pass your production MongoDB connection string:  node scripts/migrate-to-production.mjs "mongodb+srv://..." [--apply]');
  if (!source) throw new Error("No source database: set MONGODB_URI in server/.env (your local database) or pass --source=...");
  if (source === target) throw new Error("Source and target are the same database.");

  console.log(apply ? "== REAL RUN ==" : "== DRY RUN (nothing is changed; add --apply to migrate) ==");
  const src = await mongoose.createConnection(source, { serverSelectionTimeoutMS: 10000 }).asPromise();
  const dst = await mongoose.createConnection(target, { serverSelectionTimeoutMS: 10000 }).asPromise();
  console.log(`source: ${src.name}   target: ${dst.name}`);

  const doc = await src.db.collection("menu_configs").findOne({ key: "primary" });
  if (!doc) throw new Error("No content found in the source database (collection menu_configs). Is --source / MONGODB_URI your LOCAL database?");

  const cloud = cloudinaryConfig();
  const cache = new Map(), missing = new Set(), found = new Set();
  const resolve = async name => {
    if (cache.has(name)) return cache.get(name);
    let url = null;
    try { await fs.access(path.join(uploadDir, name)); found.add(name); } catch { missing.add(name); cache.set(name, null); return null; }
    if (apply) {
      if (!cloud) throw new Error("Uploaded files were found but Cloudinary is not configured. Add CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY and CLOUDINARY_API_SECRET to server/.env and run again.");
      process.stdout.write(`  uploading ${name} ... `);
      url = await uploadToCloudinary(cloud, name);
      console.log("ok");
    }
    cache.set(name, url);
    return url;
  };

  const { _id, createdAt, updatedAt, ...content } = doc;
  const rewritten = await rewriteUploads(content, resolve);
  const leftovers = (JSON.stringify(rewritten).match(/https?:\/\/(?:localhost|127\.0\.0\.1)[^"\s]*/g) || []);

  console.log(`\nmenu entries: ${(content.items || []).length}`);
  console.log(`local uploaded files found in server/uploads: ${found.size}${apply ? " (moved to Cloudinary)" : ""}`);
  if (missing.size) console.log(`WARNING - referenced but not found in server/uploads (${missing.size}): ${[...missing].join(", ")}\n  -> run this on the computer that has your local server/uploads folder, or re-upload those files in the admin.`);
  if (leftovers.length) console.log(`WARNING - ${leftovers.length} link(s) still point to localhost, e.g. ${leftovers[0]}\n  -> they will not work on the live site; replace them in the admin.`);

  if (!apply) { console.log("\nDry run finished. Run again with --apply to copy everything."); await src.close(); await dst.close(); return; }

  const existing = await dst.db.collection("menu_configs").findOne({ key: "primary" });
  if (existing) {
    const backup = path.resolve(here, `../backup-target-menu-${Date.now()}.json`);
    await fs.writeFile(backup, JSON.stringify(existing, null, 2));
    console.log(`\nexisting content in the target was backed up to ${path.basename(backup)}`);
  }
  await dst.db.collection("menu_configs").replaceOne({ key: "primary" }, { ...rewritten, key: "primary", createdAt: createdAt || new Date(), updatedAt: new Date() }, { upsert: true });
  console.log("content copied to the target database.");

  if (withMessages) {
    const messages = await src.db.collection("messages").find({}).toArray();
    let n = 0;
    for (const m of messages) { const r = await dst.db.collection("messages").updateOne({ _id: m._id }, { $setOnInsert: m }, { upsert: true }); n += r.upsertedCount; }
    console.log(`contact messages copied: ${n} new of ${messages.length}`);
  }
  await src.close(); await dst.close();
  console.log("\nDone. Open your live website and the admin panel to check.");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main().catch(error => { console.error("\nFAILED:", error.message); process.exit(1); });
