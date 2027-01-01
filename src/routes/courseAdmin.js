import {useDisk} from "../storage.js";
import { Router } from "express";
import { createHash, randomUUID } from "node:crypto";
import { requireAdmin } from "../auth.js";
import { ClassMenu, Course, Video } from "../models/learning.js";
const router = Router();
router.use(requireAdmin);
const wrap = fn => (req, res, next) => fn(req, res).catch(next);
router.post("/sign", (_req, res) => {
  if(useDisk)return res.json({mode:"vps"});
  const { CLOUDINARY_CLOUD_NAME: name, CLOUDINARY_API_KEY: key, CLOUDINARY_API_SECRET: secret } = process.env;
  if (!name || !key || !secret) return res.status(503).json({ message: "Add the Cloudinary keys first." });
  const fields = { folder: "courses", public_id: randomUUID(), timestamp: Math.floor(Date.now() / 1000), type: "authenticated" };
  const signature = createHash("sha1").update(Object.entries(fields).map(([k, v]) => `${k}=${v}`).join("&") + secret).digest("hex");
  res.json({ url: `https://api.cloudinary.com/v1_1/${name}/video/upload`, fields: { ...fields, api_key: key, signature } });
});
const details = ({ name, category, languages, page }) => ({ name, category, languages, page });
router.post("/", wrap(async (req, res) => res.json(await Course.create(details(req.body)))));
router.put("/:id", wrap(async (req, res) => res.json(await Course.findByIdAndUpdate(req.params.id, details(req.body), { new: true, runValidators: true }))));
const keys = ["title", "language", "description", "tags", "poster", "menuId", "access", "price", "accessDays", "publicId", "format"];
const saveVideo = wrap(async (req, res) => {
  const data = Object.fromEntries(keys.filter(k => req.body[k] !== undefined).map(k => [k, req.body[k]]));
  if (data.publicId!==undefined && (typeof data.publicId!=="string"||! /^(courses|pg-vps)\/[a-zA-Z0-9_-]{1,128}$/.test(data.publicId)))return res.status(400).json({message:"Choose an uploaded class video."});
  if (data.format!==undefined&&!["mp4","webm"].includes(data.format))return res.status(400).json({message:"Choose MP4 or WebM."});
  if (data.access === "paid" && !(data.price >= 1 && data.accessDays >= 1)) return res.status(400).json({ message: "Paid classes need a price and access days." });
  if (!req.params.id && !data.publicId) return res.status(400).json({ message: "Upload the class video first." });
  res.json(req.params.id ? await Video.findByIdAndUpdate(req.params.id, data, { new: true, runValidators: true }) : await Video.create(data));
});
router.post("/videos", saveVideo);
router.put("/videos/:id", saveVideo);
router.delete("/videos/:id", wrap(async (req, res) => res.json(await Video.findByIdAndDelete(req.params.id))));
// Class menus (the sidebar of the Classes section on the Courses page)
const menuLabel = req => String(req.body?.label || "").trim().slice(0, 80);
router.post("/class-menus", wrap(async (req, res) => {
  const label = menuLabel(req);
  if (!label) return res.status(400).json({ message: "Please type a menu name." });
  const last = await ClassMenu.findOne().sort({ order: -1 }).lean();
  res.json(await ClassMenu.create({ label, order: (last?.order ?? -1) + 1 }));
}));
router.put("/class-menus/reorder", wrap(async (req, res) => {
  const ids = Array.isArray(req.body?.ids) ? req.body.ids : [];
  await ClassMenu.bulkWrite(ids.map((id, order) => ({ updateOne: { filter: { _id: id }, update: { order } } })));
  res.json({ ok: true });
}));
router.put("/class-menus/:id", wrap(async (req, res) => {
  const label = menuLabel(req);
  if (!label) return res.status(400).json({ message: "Please type a menu name." });
  res.json(await ClassMenu.findByIdAndUpdate(req.params.id, { label }, { new: true }));
}));
router.delete("/class-menus/:id", wrap(async (req, res) => {
  await Video.updateMany({ menuId: req.params.id }, { $unset: { menuId: 1 } });
  res.json(await ClassMenu.findByIdAndDelete(req.params.id));
}));
router.delete("/:id", wrap(async (req, res) => res.json(await Course.findByIdAndDelete(req.params.id))));
export default router;

