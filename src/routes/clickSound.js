import { Router } from "express";
import mongoose from "mongoose";
import { requireAdmin } from "../auth.js";

const schema = new mongoose.Schema(
  {
    _id: String,
    enabled: Boolean,
    volume: { type: Number, min: 0, max: 1 },
    source: { type: String, enum: ["default", "upload", "url"] },
    url: { type: String, maxlength: 2048 },
  },
  { versionKey: false },
);
const Sound =
  mongoose.models.SiteClickSound || mongoose.model("SiteClickSound", schema);
const defaults = { enabled: true, volume: 1, source: "default", url: "" };
const router = Router();

function parseSound(body) {
  const { enabled, volume, source, url } = body || {};
  if (
    typeof enabled !== "boolean" ||
    !Number.isFinite(volume) ||
    volume < 0 ||
    volume > 1
  )
    return null;
  if (source === "default") return { ...defaults, enabled, volume };
  if (
    !["upload", "url"].includes(source) ||
    typeof url !== "string" ||
    url.length > 2048
  )
    return null;
  try {
    const link = new URL(url.trim());
    if (
      !["http:", "https:"].includes(link.protocol) ||
      link.username ||
      link.password ||
      link.href.length > 2048
    )
      return null;
    return { enabled, volume, source, url: link.href };
  } catch {
    return null;
  }
}

router.get("/click-sound", async (_req, res, next) => {
  try {
    const data = await Sound.findById("global").select("-_id").lean();
    res.set("Cache-Control", "no-store").json(data || defaults);
  } catch (err) {
    next(err);
  }
});

router.put("/admin/click-sound", requireAdmin, async (req, res, next) => {
  try {
    const sound = parseSound(req.body);
    if (!sound)
      return res
        .status(400)
        .json({ message: "Check the sound URL, source and volume." });
    await Sound.updateOne(
      { _id: "global" },
      { $set: sound },
      { upsert: true, runValidators: true },
    );
    res.json(sound);
  } catch (err) {
    next(err);
  }
});

export default router;
