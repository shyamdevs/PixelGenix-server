import {scan,checkSpace,mediaSignature} from "./guardrails.js";
import "dotenv/config";
import fs from "node:fs/promises";
import { createWriteStream, createReadStream } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { randomUUID } from "node:crypto";
import { pipeline } from "node:stream/promises";
import { Transform } from "node:stream";
import express from "express";

const env = process.env;
export const provider =
  (env.STORAGE_PROVIDER || "").trim().toLowerCase() || "auto";
if (!["auto", "cloudinary", "vps"].includes(provider))
  throw Error("Invalid STORAGE_PROVIDER");
export const useDisk = provider === "vps";
export const legacyDir = fileURLToPath(new URL("../uploads/", import.meta.url));
const root =
  env.VERCEL === "1" && !useDisk ? undefined : env.VPS_STORAGE_DIR?.trim();
const publicDir = root && path.join(root, "public");
const privateDir = root && path.join(root, "private");
let origin;
if (useDisk && env.VERCEL === "1")
  throw Error(
    "VPS mode needs a persistent Express server, not a Vercel Function",
  );
if (useDisk && !root)
  throw Error("Set an absolute VPS_STORAGE_DIR outside the app");
if (root) {
  if (
    env.VERCEL === "1" ||
    !path.isAbsolute(root) ||
    path.resolve(root) === path.parse(root).root
  )
    throw Error("VPS_STORAGE_DIR requires persistent storage outside Vercel");
  const appRoot = path.resolve(legacyDir, "..");
  const dir = path.resolve(root);
  if (dir === appRoot || dir.startsWith(appRoot + path.sep))
    throw Error("Keep VPS_STORAGE_DIR outside the server project");
}
if (useDisk) {
  const url = new URL(env.PUBLIC_API_ORIGIN);
  if (
    url.pathname !== "/" ||
    url.search ||
    url.hash ||
    url.username ||
    url.password ||
    !(
      url.protocol === "https:" ||
      (url.protocol === "http:" &&
        ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname))
    )
  )
    throw Error("PUBLIC_API_ORIGIN must be an HTTPS origin without /api");
  origin = url.origin;
}
export function serveMedia(app) {
  if (root)
    app.use(
      "/uploads/vps",
      express.static(publicDir, {
        index: false,
        redirect: false,
        maxAge: "7d",
        immutable: true,
        dotfiles: "deny",
      }),
    );
  app.use(
    "/uploads",
    express.static(legacyDir, { index: false, maxAge: "7d", immutable: true }),
  );
}
const uuid =
  /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const pre = "pg-vps:";
function privateFile(key) {
  if (!privateDir || !uuid.test(key)) throw Error("Private file unavailable");
  return path.join(privateDir, key);
}
async function put(bytes) {
  const key = randomUUID();
  await fs.mkdir(privateDir, { recursive: true, mode: 0o700 });
  await checkSpace(privateDir,bytes.length)
  const file=privateFile(key)
  await fs.writeFile(file,bytes,{flag:"wx",mode:0o600})
  try{await scan(file)}catch(e){await fs.unlink(file).catch(()=>{});throw e}
  return pre + key;
}
async function get(value) {
  return fs.readFile(privateFile(value.slice(pre.length)));
}
export async function saveAvatar(value) {
  const [header, data] = String(value).split(",")
  const bytes=Buffer.from(data||"","base64")
  if(!mediaSignature(header.slice(5,-7),bytes.subarray(0,128))||bytes.toString("base64")!==data)throw Object.assign(Error("Photo format"),{code:"PG_MEDIA"})
  if (!useDisk) return value;
  return header + "," + (await put(bytes));
}
export async function readAvatar(value) {
  if (typeof value !== "string" || !value.includes("," + pre)) return value;
  const [header, ref] = value.split(",");
  return header + "," + (await get(ref)).toString("base64");
}
export async function saveDocuments(data) {
  if (!useDisk) return;
  for (const name of ["attachment", "photo"]) {
    const file = data[name];
    if (file?.data) file.data = await put(Buffer.from(file.data, "base64"));
  }
}
export async function discardNewDocuments(data) {
  if (!useDisk) return;
  for (const file of [data.attachment, data.photo]) {
    if (file?.data?.startsWith(pre))
      await fs.unlink(privateFile(file.data.slice(pre.length))).catch(() => {});
  }
}
export async function readDocuments(input) {
  const record = input.toObject ? input.toObject() : input;
  for (const name of ["attachment", "photo"]) {
    const file = record[name];
    if (file?.data?.startsWith(pre))
      file.data = (await get(file.data)).toString("base64");
  }
  return record;
}
export function videoOnDisk(video) {
  return (
    typeof video.publicId === "string" && video.publicId.startsWith("pg-vps/")
  );
}
export async function sendVideo(video, req, res, offline = false) {
  const key = video.publicId.slice(7);
  if (!privateDir || !uuid.test(key) || !["mp4", "webm"].includes(video.format))
    return res.sendStatus(404);
  const file = privateFile(key);
  const stat = await fs.stat(file).catch(() => null);
  if (!stat?.isFile() || !stat.size) return res.sendStatus(404);
  res.set({
    "Cache-Control": "private, no-store",
    "Content-Type": "video/" + video.format,
    "Accept-Ranges": "bytes",
  });
  let start = 0,
    end = stat.size - 1;
  if (!offline) {
    const ranges = req.range(stat.size);
    if (
      req.headers.range &&
      (!Array.isArray(ranges) || ranges.type !== "bytes" || ranges.length !== 1)
    )
      return res
        .status(416)
        .set("Content-Range", "bytes */" + stat.size)
        .end();
    if (Array.isArray(ranges)) ({ start, end } = ranges[0]);
    end = Math.min(end, start + 1048575);
    res
      .status(206)
      .set("Content-Range", "bytes " + start + "-" + end + "/" + stat.size);
  }
  res.set("Content-Length", String(end - start + 1));
  await pipeline(createReadStream(file, { start, end }), res).catch((err) => {
    if (!res.destroyed) throw err;
  });
}

export function diskUpload(extensions, validSignature, maxMB, course = false) {
  return async (req, res, next) => {
    if (!useDisk) return res.sendStatus(404);
    const type = req.get("content-type")?.split(";")[0].trim().toLowerCase();
    if (
      !Object.hasOwn(extensions, type) ||
      (course && !type.startsWith("video/"))
    )
      return res.status(415).json({ message: "Unsupported file type." });
    const size = Number(req.get("content-length")),
      limit = maxMB(type) * 1048576;
    if (!Number.isSafeInteger(size) || size < 1)
      return res
        .status(411)
        .json({ message: "Provide a file with a known size." });
    if (size > limit)
      return res.status(413).json({ message: "File too large." });
    const key = randomUUID(),
      name = key + extensions[type],
      tmp = path.join(privateDir, key + ".tmp");
    let received = 0,
      header = Buffer.alloc(0);
    try {
      await fs.mkdir(privateDir, { recursive: true, mode: 0o700 });
      if (!course) await fs.mkdir(publicDir, { recursive: true, mode: 0o700 });
      await checkSpace(privateDir,size);
      const meter = new Transform({
        transform(chunk, _, done) {
          received += chunk.length;
          if (received > limit || received > size)
            return done(Error("Upload overflow"));
          if (header.length < 128)
            header = Buffer.concat([
              header,
              chunk.subarray(0, 128 - header.length),
            ]);
          done(null, chunk);
        },
      });
      await pipeline(
        req,
        meter,
        createWriteStream(tmp, { flags: "wx", mode: 0o600 }),
      );
      if (received !== size || !validSignature(type, header))
        return res.status(415).json({ message: "Invalid media file." });
      await scan(tmp);
      await fs.rename(
        tmp,
        course ? privateFile(key) : path.join(publicDir, name),
      );
      return res
        .status(201)
        .json(
          course
            ? { public_id: "pg-vps/" + key, format: extensions[type].slice(1) }
            : {
                url: origin + "/uploads/vps/" + name,
                kind: type.split("/")[0],
              },
        );
    } catch (err) {
      if (!req.aborted && !res.destroyed) next(err);
    } finally {
      await fs.unlink(tmp).catch(() => {});
    }
  };
}

