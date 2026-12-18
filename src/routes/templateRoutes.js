import { Router } from "express";
import { createHmac } from "node:crypto";
import { TemplateSub, TemplateOwn } from "../models/learning.js";
import { readMenu } from "../store.js";
import { student } from "./learnAuth.js";
import { planAmount, planLimit, planDays } from "../templatePricing.js";

/* Website templates: a student buys a plan (Razorpay), then takes templates with it.
   Every template taken is saved in TemplateOwn and listed in Profile > Templates, in one folder per template menu.
   The source-file link of a template (downloadUrl) is only ever returned from here, after these checks. */
const router = Router();
const wrap = fn => (req, res, next) => fn(req, res).catch(next);
router.use(student);

// Templates, menus and plans of the Templates page(s), straight from the saved site content.
async function catalog() {
  const pages = (await readMenu()).flatMap(menu => [menu, ...(menu.items || [])]).map(page => page.pageContent).filter(c => c && (c.templates?.length || c.templatePlans?.length));
  return { templates: pages.flatMap(c => c.templates || []), menus: pages.flatMap(c => c.templateMenus || []), plans: pages.flatMap(c => c.templatePlans || []) };
}
const activePlan = studentId => TemplateSub.findOne({ student: studentId, paid: true, expiresAt: { $gt: new Date() } }).sort({ startsAt: -1 });
const planInfo = async sub => sub && ({ planId: sub.planId, planName: sub.planName, expiresAt: sub.expiresAt, limit: sub.downloadLimit || 0, used: await TemplateOwn.countDocuments({ sub: String(sub._id) }) });

// My plan + the templates I have taken.
router.get("/my", wrap(async (req, res) => {
  const [{ templates, menus }, sub, owned] = await Promise.all([catalog(), activePlan(req.student.sub), TemplateOwn.find({ student: req.student.sub }).sort({ createdAt: -1 }).lean()]);
  res.json({
    subscription: await planInfo(sub),
    owned: owned.map(item => {
      const live = templates.find(t => t.id === item.templateId);
      return { templateId: item.templateId, title: live?.title || item.title, image: live?.image?.url || item.image || "",
        menuLabel: menus.find(m => m.id === (live?.menuId || item.menuId))?.label || item.menuLabel || "Other templates", takenAt: item.createdAt, available: Boolean(live?.downloadUrl) };
    }),
  });
}));

// Start paying for a plan.
router.post("/order/:planId", wrap(async (req, res) => {
  const { plans } = await catalog();
  const plan = plans.find(p => p.id === req.params.planId);
  const amount = plan && planAmount(plan);
  if (!plan || !(amount > 0)) return res.status(404).json({ message: "This plan cannot be bought online yet." });
  const { RAZORPAY_KEY_ID: key, RAZORPAY_KEY_SECRET: secret } = process.env;
  if (!key || !secret) return res.status(503).json({ message: "Payments are not set up yet." });
  const current = await activePlan(req.student.sub);
  if (current?.planId === plan.id) return res.status(409).json({ message: `You already have the ${plan.name} plan.` });
  const reply = await fetch("https://api.razorpay.com/v1/orders", { method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Basic ${Buffer.from(`${key}:${secret}`).toString("base64")}` },
    body: JSON.stringify({ amount: Math.round(amount * 100), currency: "INR" }) });
  const order = await reply.json();
  if (!reply.ok) return res.status(502).json({ message: "Could not start the payment." });
  await TemplateSub.create({ student: req.student.sub, planId: plan.id, planName: plan.name, amount, orderId: order.id, paid: false, days: planDays(plan), downloadLimit: planLimit(plan) });
  res.json({ key, order_id: order.id, amount: order.amount });
}));

// Razorpay finished: check the signature and switch the plan on.
router.post("/verify", wrap(async (req, res) => {
  const { razorpay_order_id: orderId, razorpay_payment_id: paymentId, razorpay_signature: signature } = req.body || {};
  const expected = createHmac("sha256", process.env.RAZORPAY_KEY_SECRET || "").update(`${orderId}|${paymentId}`).digest("hex");
  const sub = expected === signature && await TemplateSub.findOne({ orderId: String(orderId), student: req.student.sub });
  if (!sub) return res.status(400).json({ message: "Payment could not be verified." });
  if (!sub.paid) {
    const now = new Date();
    Object.assign(sub, { paid: true, startsAt: now, expiresAt: new Date(now.getTime() + sub.days * 864e5) });
    await sub.save();
  }
  res.json({ subscription: await planInfo(sub), payment: { id: String(sub._id), orderId: sub.orderId, date: sub._id.getTimestamp(), expiresAt: sub.expiresAt, title: `${sub.planName} template pack`, amount: sub.amount, kind: "template" } });
}));

// Take a template with my plan. Taking the same one again costs nothing.
router.post("/claim/:id", wrap(async (req, res) => {
  const { templates, menus } = await catalog();
  const template = templates.find(t => t.id === req.params.id);
  if (!template) return res.status(404).json({ message: "Template not found." });
  const sub = await activePlan(req.student.sub);
  if (!sub) return res.status(402).json({ code: "NO_PLAN", message: "Choose a plan to download templates." });
  if (!template.downloadUrl) return res.status(404).json({ message: "The source files for this template are not uploaded yet. Please contact our team." });
  const already = await TemplateOwn.exists({ student: req.student.sub, templateId: template.id });
  if (!already) {
    if (sub.downloadLimit > 0 && await TemplateOwn.countDocuments({ sub: String(sub._id) }) >= sub.downloadLimit)
      return res.status(403).json({ code: "LIMIT", message: `You have used all ${sub.downloadLimit} downloads of your ${sub.planName} plan. Buy a bigger plan or wait for it to renew.` });
    await TemplateOwn.create({ student: req.student.sub, templateId: template.id, title: template.title, image: template.image?.url || "", menuId: template.menuId, menuLabel: menus.find(m => m.id === template.menuId)?.label || "", sub: String(sub._id) })
      .catch(error => { if (error.code !== 11000) throw error; }); // two clicks at once: the unique index keeps one row
  }
  res.json({ url: template.downloadUrl, added: !already, subscription: await planInfo(sub) });
}));

// Download a template I already have (my plan must still be active).
router.get("/download/:id", wrap(async (req, res) => {
  if (!(await TemplateOwn.exists({ student: req.student.sub, templateId: req.params.id }))) return res.status(404).json({ message: "This template is not in your account." });
  if (!(await activePlan(req.student.sub))) return res.status(402).json({ code: "NO_PLAN", message: "Your plan has ended. Buy a plan to download again." });
  const { templates } = await catalog();
  const url = templates.find(t => t.id === req.params.id)?.downloadUrl;
  if (!url) return res.status(404).json({ message: "The source files for this template are not available right now." });
  res.json({ url });
}));
export default router;
