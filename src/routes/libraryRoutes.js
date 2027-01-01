import {videoOnDisk,sendVideo} from "../storage.js";
import { Router } from "express";
import { createHash } from "node:crypto";
import { Readable } from "node:stream";
import { ClassMenu, Course, Video, Purchase, TemplateSub, ClassDownload } from "../models/learning.js";
import { student } from "./learnAuth.js";

const router = Router();
const wrap = fn => (req, res, next) => fn(req, res).catch(next);

// Whole video, for saving inside "My classes". Paid videos need an active purchase.
router.get("/offline/:id", student, wrap(async (req, res) => {
  const video = await Video.findById(req.params.id);
  if (!video) return res.status(404).json({ message: "Video not found." });
  const buy = video.access === "paid" && await Purchase.findOne({ student: req.student.sub, video: req.params.id, paid: true, expiresAt: { $gt: new Date() } });
  if (video.access === "paid" && !buy) return res.status(402).json({ message: "Buy this video first." });
  if (!video.publicId) return res.status(404).json({ message: "No video file uploaded for this class yet." });
  let file;
  if(!videoOnDisk(video)){
  const path = `${video.publicId}.${video.format}`;
  const sig = createHash("sha1").update(path + process.env.CLOUDINARY_API_SECRET).digest("base64url").slice(0, 8);
  file = await fetch(`https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/video/authenticated/s--${sig}--/${path}`);
  if (!file.ok) return res.status(502).json({ message: "Could not get the video." });
  }
  ClassDownload.updateOne({ student: req.student.sub, video: req.params.id }, { $inc: { count: 1 }, $set: { last: new Date() } }, { upsert: true }).catch(() => {}); // remembered for the assistant
  const menu = await ClassMenu.findById(video.menuId).catch(() => null);
  const info = { title: video.title, folder: menu?.label || "Other classes", expiresAt: buy ? buy.expiresAt : null };
  res.set({ "Content-Type": `video/${video.format}`, "Cache-Control": "no-store", "X-Video-Info": encodeURIComponent(JSON.stringify(info)), "Access-Control-Expose-Headers": "X-Video-Info" });
  if(videoOnDisk(video))return sendVideo(video,req,res,true);
  Readable.fromWeb(file.body).on("error", () => res.destroy()).pipe(res);
}));

// ?type=classes (default) = class bills, ?type=templates = template packs
router.get("/payments", student, wrap(async (req, res) => {
  if (req.query.type === "templates") {
    const plans = await TemplateSub.find({ student: req.student.sub, paid: true }).sort({ _id: -1 }).lean();
    return res.json(plans.map(p => ({ id: String(p._id), orderId: p.orderId, date: p._id.getTimestamp(), expiresAt: p.expiresAt, title: `${p.planName} template pack`, amount: p.amount || 0, kind: "template" })));
  }
  const list = await Purchase.find({ student: req.student.sub, paid: true }).sort({ _id: -1 }).lean();
  const videos = await Video.find({ _id: { $in: list.map(p => p.video) } }).select("title price").lean();
  res.json(list.map(p => {
    const video = videos.find(v => String(v._id) === p.video);
    return { id: String(p._id), orderId: p.orderId, date: p._id.getTimestamp(), expiresAt: p.expiresAt, title: video?.title || "Removed video", amount: p.amount ?? video?.price ?? 0 };
  }));
}));
router.get("/notifications", student, wrap(async (_req, res) => {
  const [videos, courses] = await Promise.all([Video.find().sort({ _id: -1 }).limit(15).select("title"), Course.find().sort({ _id: -1 }).limit(5).select("name")]);
  const item = (doc, title, body) => ({ id: String(doc._id), date: doc._id.getTimestamp(), title, body });
  res.json([...videos.map(v => item(v, "New class", v.title)), ...courses.map(c => item(c, "New course", c.name))].sort((a, b) => b.date - a.date).slice(0, 15));
}));
export default router;
