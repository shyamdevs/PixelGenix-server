import { Router } from "express";
import { readMenu } from "../store.js";
import { syncCodePages } from "../code-pages/sync.js";
const router = Router();
const slugify = value => String(value || "page").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100) || "page";

router.get("/menu", async (_req, res, next) => {
  try {
    await syncCodePages().catch(error => console.error("[code-pages] sync failed:", error.message)); // no-op unless a page file changed, so no restart is needed
    const menu = await readMenu();
    res.set("Cache-Control", "no-store");
    res.json(menu.filter(item => item.enabled !== false).sort((a, b) => a.order - b.order).map(item => ({
      ...item, slug: item.slug || slugify(item.label), href: `/menu/${item.slug || slugify(item.label)}`,
      items: (item.items || []).filter(child => child.enabled !== false).sort((a, b) => a.order - b.order).map(child => ({
        ...child, slug: child.slug || slugify(child.label), href: `/services/${child.slug || slugify(child.label)}`,
      })),
    })));
  } catch (error) { next(error); }
});

router.get("/pages/:slug", async (req, res, next) => {
  try {
    await syncCodePages().catch(error => console.error("[code-pages] sync failed:", error.message));
    const menu = await readMenu();
    const parent = menu.find(item => item.enabled !== false && (item.slug || slugify(item.label)) === req.params.slug);
    const child = menu.flatMap(item => item.items || []).find(item => item.enabled !== false && (item.slug || slugify(item.label)) === req.params.slug);
    const page = parent ? { ...parent, pageType: "menu" } : child ? { ...child, pageType: "submenu" } : null;
    if (!page) return res.status(404).json({ message: "Page not found." });
    res.set("Cache-Control", "no-store");
    const pageContent = page.pageContent || {};
    // Drafts never reach the public site.
    if (Array.isArray(pageContent.blogs)) pageContent.blogs = pageContent.blogs.filter(post => post.published !== false);
    res.json({ id: page.id, label: page.label, slug: page.slug || slugify(page.label), pageType: page.pageType, pageContent });
  } catch (error) { next(error); }
});
export default router;
