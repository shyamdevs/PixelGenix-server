import { Router } from "express";
import mongoose from "mongoose";
import { requireAdmin } from "./auth.js";
const router = Router();
const Home =
  mongoose.models.AgencyHome ||
  mongoose.model(
    "AgencyHome",
    new mongoose.Schema({
      _id: String,
      content: mongoose.Schema.Types.Mixed,
      revision: Number,
    }),
  );
const fields = {
  services: ["title", "body"],
  industries: ["title", "body"],
  projects: ["title", "category", "body", "tech", "url", "image"],
  tools: ["title", "category"],
  achievements: ["title", "body"],
  testimonials: ["title", "body"],
};
function check(ok, message) {
  if (!ok) throw new Error(message);
}
export function validate(raw) {
  const clean = { highlights: {} };
  for (let i = 0; i < 4; i++) {
    const n = String(raw.highlights?.[i] ?? "").trim();
    if (n) {
      check(
        /^\d{1,9}(?:\.\d{1,2})?\+?$/.test(n),
        "Use a number such as 12 or 12+ for highlights.",
      );
      clean.highlights[i] = n;
    }
  }
  for (const [key, required] of Object.entries(fields)) {
    const rows = raw[key];
    check(
      Array.isArray(rows) &&
        rows.length <= ({ projects: 6, services: 8 }[key] || 100),
      "Check the number of entries in " + key,
    );
    const ids = new Set();
    clean[key] = rows.map((r) => {
      const item = {};
      for (const k of [
        "id",
        "title",
        "category",
        "body",
        "tech",
        "role",
        "url",
        "image",
      ]) {
        const v = String(r[k] ?? "").trim();
        check(
          v.length <=
            ({ body: 1000, url: 2000, image: 2000, tech: 300 }[k] || 160),
          "Shorten " + k + " in " + key,
        );
        if (v) item[k] = v;
      }
      check(
        item.id && !ids.has(item.id) && required.every((k) => item[k]),
        "Missing or duplicate entry in " + key,
      );
      ids.add(item.id);
      for (const link of [item.image, item.url].filter(Boolean)) {
        check(
          !/[\\\s]/.test(link) && /^(?:https?:\/\/[^/]|\/(?!\/))/i.test(link),
          "Enter a valid web address or local path.",
        );
        new URL(link, "https://example.org");
      }
      if (key === "projects")
        check(
          ["Websites", "Mobile Apps", "Software", "UI/UX"].includes(
            item.category,
          ),
          "Invalid project category",
        );
      if (key === "services" || key === "industries") {
        check(
          Number.isInteger(r.symbol) && r.symbol >= 0 && r.symbol < 8,
          "Select an icon",
        );
        item.symbol = r.symbol;
      }
      if (key === "testimonials") {
        const rating = String(r.rating ?? "").trim();
        const count = String(r.reviewCount ?? "").trim();
        const date = String(r.reviewDate ?? "").trim();
        if (rating) {
          check(/^[1-5]$/.test(rating), "Choose a rating from 1 to 5.");
          item.rating = rating;
        }
        if (count) {
          check(/^[1-9]\d{0,7}$/.test(count), "Enter a positive review count.");
          item.reviewCount = count;
        }
        if (date) {
          const stamp = Date.parse(date);
          check(/^\d{4}-\d{2}-\d{2}$/.test(date) && stamp <= Date.now() &&
            new Date(stamp).toISOString().slice(0,10) === date, "Check the review date.");
          item.reviewDate = date;
        }
      }
      return item;
    });
  }
  return clean;
}
router.get("/homepage", async (req, res, next) => {
  try {
    res.set("Cache-Control", "no-store");
    const page = await Home.findById("main").lean();
    res.json({ content: page?.content || {}, revision: page?.revision || 0 });
  } catch (e) {
    next(e);
  }
});
router.put("/admin/homepage", requireAdmin, async (req, res, next) => {
  let content;
  try {
    content = validate(req.body.content);
  } catch (e) {
    return res.status(400).json({ message: e.message });
  }
  const conflict = () =>
    res
      .status(409)
      .json({
        message: "Another editor saved changes. Refresh before publishing.",
      });
  try {
    const revision = req.body.revision;
    if (!Number.isSafeInteger(revision) || revision < 0) return conflict();
    const doc = await Home.findOneAndUpdate(
      { _id: "main", revision },
      { $set: { content }, $inc: { revision: 1 } },
      { upsert: revision === 0, new: true },
    ).lean();
    if (!doc) return conflict();
    res.json({ revision: doc.revision, content: doc.content });
  } catch (e) {
    if (e.code === 11000) return conflict();
    next(e);
  }
});
export async function homepageProjects() {
  const page = await Home.findById("main").select({"content.projects":1}).lean();
  return page?.content?.projects || [];
}
export default router;
