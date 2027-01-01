import {newOrder,verifyCheckout} from "../payments.js";
import {videoOnDisk,sendVideo} from "../storage.js";
import { Router } from "express";
import { createHash } from "node:crypto";
import { ClassMenu, Course, Video, Purchase, Student } from "../models/learning.js";
import { student, sign, read } from "./learnAuth.js";
const router = Router();
const wrap = fn => (req, res, next) => fn(req, res).catch(next);
const find = async id => ({ video: await Video.findById(id) });
const owned = (studentId, video) => Purchase.findOne({ student: studentId, video, paid: true, expiresAt: { $gt: new Date() } });
const ticket = (video,user) => sign({ ...(video.access === "paid" ? { sub: user.sub, version: user.version || null } : {}), video: String(video._id), role: "play" }, "30m");

// Public catalogue lists: shared by every visitor, so the CDN can keep them for a short while (admin edits show up within ~30s).
const publicList = (res, data) => { res.set("Cache-Control", "public, max-age=0, s-maxage=30, stale-while-revalidate=300"); res.json(data); };
router.get("/courses", wrap(async (_req, res) => publicList(res, await Course.find().select("-videos").lean())));
router.get("/class-menus", wrap(async (_req, res) => publicList(res, await ClassMenu.find().sort({ order: 1, _id: 1 }).lean())));
router.get("/videos", wrap(async (_req, res) => publicList(res, await Video.find().select("-publicId -format").lean())));
router.post("/play/:id", wrap(async (req, res) => {
  const { video } = await find(req.params.id);
  if (!video) return res.status(404).json({ message: "Video not found." });
  const user = read((req.headers.authorization || "").slice(7));
  if (video.access === "paid" && !(user?.role === "student" && await Student.exists({ _id: user.sub, authVersion: user.version || null, blocked: { $ne: true }, deletedAt: null }) && await owned(user.sub, req.params.id)))
    return res.status(402).json({ message: "Buy this video to watch it." });
  res.json({ ticket: ticket(video,user) });
}));
router.get("/my", student, wrap(async (req, res) =>
  res.json(await Purchase.find({ student: req.student.sub, paid: true, expiresAt: { $gt: new Date() } }).select("video expiresAt").lean())));
router.post("/order/:id", student, wrap(async (req, res) => {
  const { video } = await find(req.params.id);
  const { RAZORPAY_KEY_ID: key, RAZORPAY_KEY_SECRET: secret } = process.env;
  if (video?.access !== "paid") return res.status(404).json({ message: "Paid video not found." });
  if (!key || !secret) return res.status(503).json({ message: "Payments are not set up yet." });
  const order = await newOrder(res,video.price,video.accessDays);
  if (!order) return;
  await Purchase.create({ student: req.student.sub, video: req.params.id, orderId: order.id, paid: false, amount: video.price, days: video.accessDays });
  res.json({ key, order_id: order.id, amount: order.amount });
}));
router.post("/verify", student, wrap(async (req, res) => {
  const purchase = await verifyCheckout(Purchase,req,res);
  if (!purchase) return;
  // the bill, so the site can type it out right after the payment succeeds
  const { video: bought } = await find(purchase.video);
  res.json({ expiresAt: purchase.expiresAt, payment: { id: String(purchase._id), orderId: purchase.orderId, date: purchase._id.getTimestamp(), expiresAt: purchase.expiresAt, title: bought?.title || "Video", amount: purchase.amount ?? bought?.price ?? 0 } });
}));
// The real Cloudinary URL stays on the server; the browser only gets 1 MB pieces.
router.get("/stream", wrap(async (req, res) => {
  const data = read(req.query.t);
  const dest = req.headers["sec-fetch-dest"];
  if (data?.role !== "play" || (dest && dest !== "video")) return res.sendStatus(403);
  const { video } = await find(data.video);
  if (!video) return res.sendStatus(404);
  if (video.access === "paid" && (!data.sub || !(await Student.exists({ _id: data.sub, authVersion: data.version || null, blocked: { $ne: true }, deletedAt: null })) || !(await owned(data.sub, data.video)))) return res.sendStatus(403);
  if(videoOnDisk(video))return sendVideo(video,req,res);
  const path = `${video.publicId}.${video.format}`;
  const sig = createHash("sha1").update(path + process.env.CLOUDINARY_API_SECRET).digest("base64url").slice(0, 8);
  const start = Number(/bytes=(\d+)/.exec(req.headers.range || "")?.[1] || 0);
  const part = await fetch(`https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME}/video/authenticated/s--${sig}--/${path}`,
    { headers: { Range: `bytes=${start}-${start + 1048575}` } });
  if (part.status !== 206) return res.sendStatus(502);
  res.status(206).set({ "Content-Type": `video/${video.format}`, "Content-Range": part.headers.get("content-range"),
    "Accept-Ranges": "bytes", "Cache-Control": "no-store" }).send(Buffer.from(await part.arrayBuffer()));
}));
export default router;

