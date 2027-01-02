import {
  saveDocuments,
  readDocuments,
  discardNewDocuments,
} from "./storage.js";
import { status, allowed, wrong } from "./attempts.js";
import { Router } from "express";
import mongoose from "mongoose";
import { randomBytes, createHash } from "node:crypto";
import { requireAdmin } from "./auth.js";
import { limit } from "./security.js";
import {
  details,
  notes,
  grades,
  signature,
  registration,
  validate,
} from "./credentialFields.mjs";
const routes = Router();
const fields = Object.keys({ ...details, ...notes, ...grades, ...signature });
const Model =
  mongoose.models.InternCredential ||
  mongoose.model(
    "InternCredential",
    new mongoose.Schema(
      {
        ...Object.fromEntries(fields.map((k) => [k, String])),
        _id: String,
        ratings: [String],
        key: String,
        active: Boolean,
        revision: Number,
        photo: { type: mongoose.Schema.Types.Mixed, default: null },
        attachment: { type: mongoose.Schema.Types.Mixed, default: null },
      },
      { timestamps: true },
    ),
  );
// Mongo TTL counters apply across serverless instances.
const Hits =
  mongoose.models.CredentialHit ||
  mongoose.model(
    "CredentialHit",
    new mongoose.Schema({
      _id: String,
      count: Number,
      expires: { type: Date, expires: 0 },
    }),
  );
const run = (fn) => async (req, res) => {
  res.set("Cache-Control", "private, no-store");
  try {
    await fn(req, res);
  } catch (e) {
    if (e.code === 11000)
      return res
        .status(409)
        .json({ message: "Registration number already exists." });
    res
      .status(503)
      .json({ message: "Certificate service unavailable. Please try again." });
  }
};
const admin = "/admin/intern-credentials";
routes.get(
  admin,
  requireAdmin,
  run(async (req, res) =>
    res.json({
      records: await Model.find()
        .select("-attachment.data -photo.data")
        .sort({ updatedAt: -1 })
        .lean(),
    }),
  ),
);
routes.post(
  admin + "/file",
  requireAdmin,
  run(async (req, res) => {
    const { reg, revision } = req.body || {};
    const record =
      typeof reg === "string" &&
      Number.isSafeInteger(revision) &&
      (await Model.findOne({ _id: registration(reg), revision })
        .select("attachment photo")
        .lean());
    if (record) await readDocuments(record);
    if (!record?.attachment?.data && !record?.photo?.data)
      return res
        .status(404)
        .json({ message: "Certificate changed. Refresh the list." });
    res.json({ attachment: record.attachment, photo: record.photo });
  }),
);
function checkedFile(f) {
  if (
    !f ||
    typeof f.name !== "string" ||
    !f.name ||
    f.name.length > 180 ||
    typeof f.data !== "string" ||
    !f.data.length ||
    f.data.length > 4194304
  )
    return;
  const bytes = Buffer.from(f.data, "base64");
  if (bytes.toString("base64") !== f.data) return;
  const hex = bytes.subarray(0, 12).toString("hex");
  const ext =
    f.type === "application/pdf" &&
    hex.startsWith("255044462d") &&
    bytes.subarray(-4096).includes("%%EOF")
      ? "pdf"
      : f.type === "image/jpeg" && hex.startsWith("ffd8ff")
        ? "jpg"
        : f.type === "image/png" && hex.startsWith("89504e470d0a1a0a")
          ? "png"
          : f.type === "image/webp" &&
              hex.startsWith("52494646") &&
              hex.endsWith("57454250")
            ? "webp"
            : null;
  if (!ext) return;
  return {
    name:
      f.name
        .replace(/[^a-zA-Z0-9 ._-]/g, "_")
        .replace(/\.[^.]*$/, "")
        .slice(0, 170) +
      "." +
      ext,
    type: f.type,
    data: f.data,
  };
}
routes.post(
  admin,
  requireAdmin,
  run(async (req, res) => {
    const b = req.body || {},
      data = Object.fromEntries(
        fields.map((k) => [k, typeof b[k] === "string" ? b[k].trim() : ""]),
      );
    data.reg = registration(b.reg);
    data.ratings = b.ratings;
    if (b.photo === null) data.photo = null;
    else if (b.photo !== undefined) {
      const jpeg = b.photo?.data;
      const bytes =
        typeof jpeg === "string" && jpeg.length <= 180000
          ? Buffer.from(jpeg, "base64")
          : null;
      if (
        !bytes ||
        bytes.length < 5 ||
        bytes.toString("base64") !== jpeg ||
        !jpeg.startsWith("/9j/") ||
        bytes.readUInt16BE(bytes.length - 2) !== 0xffd9
      )
        return res.status(400).json({
          message: "Invalid intern photo. Please choose another image.",
        });
      data.photo = { data: jpeg, present: true };
    }
    if (b.attachment === null) data.attachment = null;
    else if (b.attachment !== undefined) {
      data.attachment = checkedFile(b.attachment);
      if (!data.attachment)
        return res.status(400).json({
          message:
            "Invalid certificate. Upload PDF, JPG, PNG or WebP up to 3 MB.",
        });
    }
    for (let i = 0; i < 3; i++) {
      const message = validate(data, i);
      if (message) return res.status(400).json({ message });
    }
    if (
      b.revision !== undefined &&
      (!Number.isSafeInteger(b.revision) || typeof b.active !== "boolean")
    )
      return res.status(400).json({ message: "Invalid version." });
    await saveDocuments(data);
    if (b.revision === undefined) {
      const record = await Model.create({
        ...data,
        _id: data.reg,
        key: randomBytes(24).toString("hex"),
        active: true,
        revision: 1,
      }).catch(async (err) => {
        if (err.code === 11000) await discardNewDocuments(data);
        throw err;
      });
      return res.status(201).json({ record: await readDocuments(record) });
    }

    const record = await Model.findOneAndUpdate(
      { _id: data.reg, revision: b.revision },
      { $set: { ...data, active: b.active }, $inc: { revision: 1 } },
      { new: true },
    );
    if (!record) {
      await discardNewDocuments(data);
      return res
        .status(409)
        .json({ message: "Record changed. Refresh before editing." });
    }
    res.json({ record: await readDocuments(record) });
  }),
);
routes.post(
  "/intern-credentials/status",
  limit("certificate-status", 90, 5),
  run(status),
);
routes.post(
  "/intern-credentials/verify",
  run(async (req, res) => {
    const id = await allowed(req, res);
    if (!id) return;
    const now = Date.now();
    const _id = createHash("sha256")
      .update(String(req.ip) + "|" + Math.floor(now / 600000))
      .digest("hex");
    const hit = await Hits.findOneAndUpdate(
      { _id },
      {
        $inc: { count: 1 },
        $setOnInsert: { expires: new Date(now + 1200000) },
      },
      { new: true, upsert: true },
    );
    if (hit.count > 30)
      return res
        .status(429)
        .json({ message: "Too many attempts. Try again in 10 minutes." });
    const { key, reg } = req.body || {};
    // A direct check only confirms status. A QR request must match its own key.
    const direct = key === "";
    if (
      (!direct && (typeof key !== "string" || !/^[a-f0-9]{48}$/.test(key))) ||
      typeof reg !== "string" ||
      !reg.trim() ||
      reg.length > 40
    )
      return res.status(400).json({
        message: "Check the link and enter a registration number.",
      });
    const record = await Model.findOne({
      _id: registration(reg),
      ...(direct ? {} : { key }),
      active: true,
    })
      .select(
        direct
          ? "reg -_id"
          : [...fields, "ratings", "attachment", "photo", "-_id"].join(" "),
      )
      .lean();
    if (!record || record.reg !== registration(reg)) {
      return wrong(id, res);
    }
    if (!(await allowed(req, res))) return;
    if (direct) return res.json({ verified: true, reg: record.reg });
    res.json({ record: await readDocuments(record) });
  }),
);
export default routes;
