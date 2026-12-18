import companyInfo from "./companyInfo.js";
import MenuConfig from "../models/MenuConfig.js";
import { Course, ClassMenu, Video, Student, Purchase, TemplateSub, TemplateOwn, ClassDownload } from "../models/learning.js";
import { planAmount, planLimit, planDays } from "../templatePricing.js";

/* What the AI assistant may know.
   1) siteKnowledge(): everything a visitor can read on the website (pages, services, projects, templates and plans, about, courses, videos ...).
      Only whitelisted text fields are read, so links to source files, ids, passwords, admin data and user counts can never get in.
   2) userContext(): the signed-in person's OWN account data. Nobody else's. */
const on = x => x && x.enabled !== false;
const clip = (text, n) => (String(text).length > n ? `${String(text).slice(0, n)}…` : String(text));

// The only keys whose text is read when walking page content (design blocks, cards, sections ...).
const KEEP = new Set(["title", "name", "label", "heading", "subtitle", "description", "desc", "text", "body", "summary", "shortInfo", "role", "bio", "author",
  "question", "answer", "detail", "details", "price", "period", "priceLabel", "badge", "tag", "value", "caption", "quote", "client", "category", "year", "tagline",
  "intro", "about", "location", "excerpt", "unit", "company", "degree", "institute", "rating", "eyebrow", "note", "address", "phone", "hours", "features", "tags",
  "skills", "points", "steps", "items", "cards", "blocks", "props", "sections", "fields", "values", "popups", "metrics", "facts"]);
function walk(value, out, key = "") {
  if (typeof value === "string") {
    const text = value.replace(/==|__/g, "").replace(/\s+/g, " ").trim();
    if (text.length > 1 && !/^(https?:|data:|\/|#)/i.test(text)) out.push(clip(text, 700));
  } else if (typeof value === "number" && KEEP.has(key)) out.push(String(value));
  else if (Array.isArray(value)) value.forEach(item => walk(item, out, key));
  else if (value && typeof value === "object") {
    if (value.enabled === false || value.published === false) return;
    for (const [k, v] of Object.entries(value)) if (KEEP.has(k)) walk(v, out, k);
  }
}
const textOf = (value, limit = 3000) => { const out = []; walk(value, out); return clip([...new Set(out)].join(" | "), limit); };
const line = (label, value) => (value && String(value).trim() ? `${label}: ${String(value).trim()}\n` : "");

export function pageText(page, path) {
  const c = page.pageContent || {};
  let out = `\n### PAGE: ${page.label}${path}\n`;
  out += line("Title", c.title) + line("Subtitle", c.subtitle) + line("About", clip(c.description || "", 800)) + line("Text", clip(c.body || "", 1200));
  if (c.cards?.length) out += line("Cards", textOf(c.cards, 1500));
  if (c.sections?.length) out += line("Sections", textOf(c.sections, 2500));
  if (c.design) out += line("Page content", textOf(c.design, 5000));
  for (const key of ["services", "industries", "packages", "whatWeDo"]) if (c[key]?.length) out += line(key[0].toUpperCase() + key.slice(1), textOf(c[key], 2500));
  if (c.projects?.length) out += line("Projects", textOf(c.projects, 2500));

  // Projects page
  const projectMenus = c.projectMenus || [];
  (c.projectItems || []).slice(0, 80).forEach(p => {
    out += `PROJECT: ${p.title}${p.client ? ` (client: ${p.client})` : ""}${p.category ? `, ${p.category}` : ""}${p.year ? `, ${p.year}` : ""}${projectMenus.find(m => m.id === p.menuId) ? `, group: ${projectMenus.find(m => m.id === p.menuId).label}` : ""}. ${p.summary || ""} ${clip(p.description || "", 500)}${p.tags?.length ? ` Tags: ${p.tags.join(", ")}.` : ""}${p.liveUrl ? ` Live: ${p.liveUrl}` : ""}${p.metrics?.length ? ` Results: ${textOf(p.metrics, 300)}` : ""}\n`;
  });

  // Templates page: templates, plans. The source-file link (downloadUrl) is never read.
  const tMenus = c.templateMenus || [];
  if (tMenus.length) out += `TEMPLATE CATEGORIES: ${tMenus.map(m => `${m.label} (${(c.templates || []).filter(t => t.menuId === m.id).length} templates)`).join(", ")}\n`;
  (c.templates || []).slice(0, 150).forEach(t => {
    out += `TEMPLATE: ${t.title} [category: ${tMenus.find(m => m.id === t.menuId)?.label || "-"}]. ${clip(t.description || "", 400)}${t.features?.length ? ` Features: ${t.features.join(", ")}.` : ""}${t.tags?.length ? ` Tags: ${t.tags.join(", ")}.` : ""}${t.liveUrl ? ` Live preview: ${t.liveUrl}` : ""}\n`;
  });
  (c.templatePlans || []).forEach(p => {
    const amount = planAmount(p), limit = planLimit(p);
    out += `TEMPLATE PACK (plan): ${p.name}${p.badge ? ` [${p.badge}]` : ""}: ${p.description || ""} Price: ${amount ? `Rs ${amount}` : p.price} ${p.period || ""} for ${planDays(p)} days. Downloads: ${limit ? `${limit} templates` : "unlimited templates"}. Includes: ${(p.features || []).join("; ")}.\n`;
  });
  if (c.templateSettings?.licenseText) out += line("Template license", c.templateSettings.licenseText);

  // Videos page, freelancers, team, story, reviews, gallery, blogs
  const vMenus = c.videoMenus || [];
  (c.videos || []).slice(0, 60).forEach(v => { out += `VIDEO: ${v.title}${vMenus.find(m => m.id === v.menuId) ? ` [${vMenus.find(m => m.id === v.menuId).label}]` : ""}. ${clip(v.description || "", 250)}\n`; });
  (c.freelancers || []).slice(0, 40).forEach(f => { out += `FREELANCER: ${f.name}, ${f.role}${f.location ? `, ${f.location}` : ""}. Skills: ${(f.skills || []).join(", ")}. ${f.intro || ""}${f.projects?.length ? ` Projects: ${f.projects.map(p => p.title).join(", ")}.` : ""}\n`; });
  const people = [c.founder, ...(c.founders || []), ...(c.team || [])].filter(p => p?.name);
  if (people.length) out += `TEAM: ${people.map(p => `${p.name}${p.role ? ` (${p.role})` : ""}${p.bio ? `: ${clip(p.bio, 200)}` : ""}`).join("; ")}\n`;
  if (c.story?.length) out += line("Company story", textOf(c.story, 2000));
  if (c.reviews?.length) out += line("Customer reviews", textOf(c.reviews.slice(0, 8), 1500));
  if (c.googleReviews?.length) out += line("Google reviews", c.googleReviews.slice(0, 6).map(r => `${r.author}: ${clip(r.text || r.comment || "", 160)}`).join(" | "));
  if (c.partners?.length) out += line("Partners", c.partners.map(p => p.name).filter(Boolean).join(", "));
  if (c.gallery?.length) out += line("Gallery", textOf(c.gallery.slice(0, 30), 800));
  const posts = (c.blogs || []).filter(b => b.published !== false);
  posts.filter(b => b.kind !== "faq").slice(0, 20).forEach(b => { out += `BLOG: ${b.title}${b.category ? ` [${b.category}]` : ""}. ${clip(b.excerpt || "", 220)}\n`; });
  posts.filter(b => b.kind === "faq").slice(0, 30).forEach(b => { out += `FAQ: ${b.title} ${clip(b.content || b.excerpt || "", 400)}\n`; });
  return out;
}

let cache = { at: 0, text: "" };
export async function siteKnowledge() {
  if (Date.now() - cache.at < 5 * 60_000 && cache.text) return cache.text;
  const [config, courses, videos, classMenus] = await Promise.all([
    MenuConfig.findOne({ key: "primary" }).select({ items: 1, _id: 0 }).lean(),
    Course.find().select("name category languages page").lean(),
    Video.find().select("title description tags language category access price accessDays menuId").lean(),
    ClassMenu.find().lean(),
  ]);
  let text = "";
  text += companyInfo;
  text += "\n\nWEBSITE PAGES (menu > page)\n";
  for (const menu of (config?.items || []).filter(on)) {
    text += pageText(menu, ` (menu /menu/${menu.slug || ""})`);
    for (const child of (menu.items || []).filter(on)) text += pageText(child, ` (under ${menu.label})`);
  }
  text += "\nCOURSES (Courses page)\n" + courses.map(c => `COURSE: ${c.name} (${c.category === "it" ? "IT" : "Non-IT"}; languages: ${(c.languages || []).join(", ") || "-"}). ${textOf(c.page, 500)}`).join("\n");
  text += "\n\nCLASS VIDEOS (Videos / classes that students can buy or watch)\n" + videos.map(v => `CLASS: ${v.title} [${classMenus.find(m => String(m._id) === v.menuId)?.label || (v.category === "it" ? "IT" : "Non-IT")}]${v.language ? `, ${v.language}` : ""}: ${v.access === "paid" ? `paid, Rs ${v.price}, access for ${v.accessDays || "?"} days` : "free"}. ${clip(v.description || "", 200)}${v.tags?.length ? ` Tags: ${v.tags.join(", ")}.` : ""}`).join("\n");
  cache = { at: Date.now(), text: text.slice(0, 90_000) };
  return cache.text;
}

const day = value => (value ? new Date(value).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) : "-");

/** The signed-in person's own data. Never includes the password hash, OTPs, tokens or anything about other users. */
export async function userContext(studentId) {
  const user = await Student.findOne({ _id: studentId, blocked: { $ne: true }, deletedAt: null }).select("name email phone gender city website bio").lean();
  if (!user) return "";
  const [purchases, subs, owned, downloads] = await Promise.all([
    Purchase.find({ student: studentId, paid: true }).sort({ _id: -1 }).lean(),
    TemplateSub.find({ student: studentId, paid: true }).sort({ _id: -1 }).lean(),
    TemplateOwn.find({ student: studentId }).sort({ createdAt: -1 }).lean(),
    ClassDownload.find({ student: studentId }).sort({ last: -1 }).lean(),
  ]);
  const videos = await Video.find({ _id: { $in: [...purchases.map(p => p.video), ...downloads.map(d => d.video)] } }).select("title").lean();
  const titleOf = id => videos.find(v => String(v._id) === String(id))?.title || "a class that was removed";
  const now = new Date();
  const active = subs.find(s => s.expiresAt > now);
  const used = active ? owned.filter(o => o.sub === String(active._id)).length : 0;
  return `THE SIGNED-IN PERSON (their own account; they may ask about it)
Name: ${user.name || "-"} | Email: ${user.email} | Phone: ${user.phone || "not added"} | Gender: ${user.gender || "not added"} | City: ${user.city || "not added"} | Website: ${user.website || "not added"} | About: ${user.bio || "not added"}
Classes bought (${purchases.length}): ${purchases.map(p => `${titleOf(p.video)} (Rs ${p.amount ?? "-"}, bought ${day(p._id.getTimestamp())}, access until ${day(p.expiresAt)}${p.expiresAt < now ? " - expired" : ""})`).join("; ") || "none yet"}
Classes downloaded to watch offline (${downloads.length}): ${downloads.map(d => `${titleOf(d.video)} (${d.count || 1} time${(d.count || 1) === 1 ? "" : "s"}, last ${day(d.last)})`).join("; ") || "none yet"}
Template packs bought (${subs.length}): ${subs.map(s => `${s.planName} (Rs ${s.amount}, bought ${day(s._id.getTimestamp())}, valid until ${day(s.expiresAt)}${s.expiresAt < now ? " - ended" : " - active"})`).join("; ") || "none yet"}
Active template pack: ${active ? `${active.planName}, ${active.downloadLimit > 0 ? `${used} of ${active.downloadLimit} template downloads used` : "unlimited downloads"}, valid until ${day(active.expiresAt)}` : "none"}
Templates downloaded (${owned.length}): ${owned.map(o => `${o.title} [${o.menuLabel || "-"}]`).join("; ") || "none yet"}`;
}
