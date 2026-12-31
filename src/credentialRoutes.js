import { Router } from "express";
import mongoose from "mongoose";
import { randomBytes, createHash } from "node:crypto";
import { requireAdmin } from "./auth.js";
import {
  details,
  notes,
  grades,
  signature,
  normalize,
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
    res.json({ records: await Model.find().sort({ updatedAt: -1 }).lean() }),
  ),
);
routes.post(
  admin,
  requireAdmin,
  run(async (req, res) => {
    const b = req.body || {},
      data = Object.fromEntries(
        fields.map((k) => [k, typeof b[k] === "string" ? b[k].trim() : ""]),
      );
    data.reg = normalize(data.reg);
    data.ratings = b.ratings;
    for (let i = 0; i < 3; i++) {
      const message = validate(data, i);
      if (message) return res.status(400).json({ message });
    }
    if (b.revision === undefined) {
      const record = await Model.create({
        ...data,
        _id: data.reg,
        key: randomBytes(24).toString("hex"),
        active: true,
        revision: 1,
      });
      return res.status(201).json({ record });
    }
    if (!Number.isSafeInteger(b.revision) || typeof b.active !== "boolean")
      return res.status(400).json({ message: "Invalid version." });
    const record = await Model.findOneAndUpdate(
      { _id: data.reg, revision: b.revision },
      { $set: { ...data, active: b.active }, $inc: { revision: 1 } },
      { new: true },
    );
    if (!record)
      return res
        .status(409)
        .json({ message: "Record changed. Refresh before editing." });
    res.json({ record });
  }),
);
routes.post(
  "/intern-credentials/verify",
  run(async (req, res) => {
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
    const record =
      typeof key === "string" &&
      /^[a-f0-9]{48}$/.test(key) &&
      typeof reg === "string" &&
      reg.length <= 40 &&
      (await Model.findOne({ _id: normalize(reg), key, active: true })
        .select([...fields, "ratings", "-_id"].join(" "))
        .lean());
    if (!record)
      return res
        .status(404)
        .json({
          message:
            "No active certificate matches this QR and registration number.",
        });
    res.json({ record });
  }),
);
export default routes;
