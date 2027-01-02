import { Router } from "express";
import mongoose from "mongoose";
import { requireAdmin } from "../auth.js";

const router = Router();
const defaults = {
  phone: "+919079001762",
  whatsapp: "+919079001762",
  message:
    "Hi PixelGenix! I’d like to know more about your services. Could you help me get started?",
};
const pattern = /^\+[1-9]\d{7,14}$/;
const number = { type: String, required: true, match: pattern };
const schema = new mongoose.Schema(
  {
    _id: String,
    phone: number,
    whatsapp: number,
    message: { type: String, required: true, maxlength: 1000 },
  },
  { versionKey: false },
);
const Contact =
  mongoose.models.TeamContact || mongoose.model("TeamContact", schema);

function normalize(value) {
  if (typeof value !== "string" || value.length > 40) return null;
  let digits = value.replace(/[\s().-]/g, "");
  if (/^\d{10}$/.test(digits)) digits = "91" + digits;
  if (!digits.startsWith("+")) digits = "+" + digits;
  return pattern.test(digits) ? digits : null;
}
router.get("/team-contact", async (_req, res, next) => {
  try {
    const saved = await Contact.findById("global")
      .select("phone whatsapp message -_id")
      .lean();
    res.set("Cache-Control", "no-store").json(saved || defaults);
  } catch (error) {
    next(error);
  }
});
router.put("/admin/team-contact", requireAdmin, async (req, res, next) => {
  try {
    const phone = normalize(req.body?.phone),
      whatsapp = normalize(req.body?.whatsapp);
    const message =
      typeof req.body?.message === "string" ? req.body.message.trim() : "";
    if (!phone || !whatsapp)
      return res
        .status(400)
        .json({
          message: "Enter valid phone and WhatsApp numbers with country codes.",
        });
    if (!message || message.length > 1000 || !message.isWellFormed())
      return res
        .status(400)
        .json({
          message: "Enter a WhatsApp message of up to 1,000 characters.",
        });
    const settings = { phone, whatsapp, message };
    await Contact.updateOne(
      { _id: "global" },
      { $set: settings },
      { upsert: true, runValidators: true },
    );
    res.set("Cache-Control", "no-store").json(settings);
  } catch (error) {
    next(error);
  }
});
export default router;
