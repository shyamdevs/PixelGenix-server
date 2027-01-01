import { randomUUID } from "node:crypto";
import { readAvatar } from "../storage.js";
import { Router } from "express";
import { Student, Purchase, Video, TemplateSub } from "../models/learning.js";
import { requireAdmin } from "../auth.js";
import { mailReady, sendAccountRecovered } from "../mailer.js";

const router = Router();
router.use(requireAdmin);
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);
const safe = "-hash -authVersion";

router.get(
  "/",
  wrap(async (_req, res) =>
    res.json(
      await Student.find()
        .select(safe + " -photo -bio")
        .sort({ _id: -1 })
        .lean(),
    ),
  ),
);
router.get(
  "/:id",
  wrap(async (req, res) => {
    const user = await Student.findById(req.params.id).select(safe).lean();
    if (!user) return res.status(404).json({ message: "User not found." });
    const purchases = await Purchase.find({
      student: req.params.id,
      paid: true,
    })
      .sort({ _id: -1 })
      .lean();
    const videos = await Video.find({
      _id: { $in: purchases.map((p) => p.video) },
    })
      .select("title")
      .lean();
    const packs = await TemplateSub.find({ student: req.params.id, paid: true })
      .sort({ _id: -1 })
      .lean();
    res.json({
      user: { ...user, photo: await readAvatar(user.photo) },
      purchases: purchases.map((p) => ({
        ...p,
        title:
          videos.find((v) => String(v._id) === p.video)?.title ||
          "Removed video",
        date: p._id.getTimestamp(),
      })),
      templatePacks: packs.map((p) => ({
        _id: p._id,
        orderId: p.orderId,
        title: `${p.planName} template pack`,
        amount: p.amount || 0,
        date: p._id.getTimestamp(),
        expiresAt: p.expiresAt,
        kind: "template",
      })),
    });
  }),
);
// action: block | unblock | delete | recover
router.post(
  "/:id/:action",
  wrap(async (req, res) => {
    const reason = String(req.body?.reason || "")
      .trim()
      .slice(0, 500);
    if (req.params.action === "delete" && !reason)
      return res.status(400).json({ message: "Write a reason for deleting." });
    const change = {
      block: { blocked: true },
      unblock: { blocked: false },
      delete: { deletedAt: new Date(), deleteReason: reason },
      recover: { deletedAt: null, deleteReason: "" },
    }[req.params.action];
    if (!["block", "unblock", "delete", "recover"].includes(req.params.action))
      return res.status(400).json({ message: "Unknown account action." });
    if (["unblock", "recover"].includes(req.params.action))
      change.authVersion = randomUUID();
    const before = change
      ? await Student.findByIdAndUpdate(req.params.id, change)
      : null; // the document as it was before the change
    if (!before) return res.status(404).json({ message: "User not found." });
    // A deleted account was recovered: tell the user by email (the site also shows a popup to a user who is still on it).
    if (req.params.action === "recover" && before.deletedAt && mailReady())
      sendAccountRecovered(before.email, before.name).catch((e) =>
        console.error("[recover mail]", e.message),
      );
    res.json({ ok: true });
  }),
);
export default router;
