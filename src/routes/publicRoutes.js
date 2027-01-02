import { Router } from "express";
import { readMenu } from "../store.js";
import { syncCodePages } from "../code-pages/sync.js";
import { planAmount } from "../templatePricing.js";
import { homepageProjects } from "../homeRoutes.js";
import { archiveMenu, isArchive } from "../projectArchive.js";
const router = Router();
const slugify = value => String(value || "page").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100) || "page";

// The source-file links of templates are for buyers only: visitors get a hasFile flag instead.
const scrub = content => {
  // Never mutate the shared menu cache or publish an entry without a publication flag.
  if (content?.blogs !== undefined) {
    const blogs = Array.isArray(content.blogs) ? content.blogs : [];
    content = { ...content, blogs: blogs.filter(post => post?.published === true) };
  }
 if(content?.shieldTools || content?.shieldProjects){
   content={...content};
   for(const key of ["shieldTools","shieldProjects"]) if(Array.isArray(content[key])) content[key]=content[key].filter(row=>row.approved===true)
 }
  if (!content || !(Array.isArray(content.templates) || Array.isArray(content.templatePlans))) return content;
  return { ...content,
    templates: (content.templates || []).map(({ downloadUrl, ...rest }) => ({ ...rest, hasFile: Boolean(downloadUrl) })),
    templatePlans: (content.templatePlans || []).map(plan => ({ ...plan, amount: planAmount(plan) })) }; // amount > 0 = the plan can be bought online
};

// Public, read-only pages: the CDN may keep an answer for a short while and refresh it in the background (admin edits show up within ~30s).
// max-age=0 makes the browser re-check every time with the ETag (a tiny 304 when nothing changed).
const PUBLIC_CACHE = "public, max-age=0, s-maxage=30, stale-while-revalidate=300";

router.get("/menu", async (req, res, next) => {
  try {
    await syncCodePages().catch(error => console.error("[code-pages] sync failed:", error.message)); // no-op unless a page file changed, so no restart is needed
    const full = req.query.full === "1";
    const menu = await readMenu({ fresh: full });
    // The navbar / footer only need labels and links. Every page's full content (designs, projects, blogs...) used to ride along on every
    // page load; it is now fetched per page from /pages/:slug. Add ?full=1 to get the old, complete answer.
    const publicMenu = full && menu.some(isArchive) ? archiveMenu(menu, await homepageProjects()) : menu;
    const content = value => (full ? scrub(value) : undefined);
    res.set("Cache-Control", full ? "no-store" : PUBLIC_CACHE);
    res.json(publicMenu.filter(item => item.enabled !== false).sort((a, b) => a.order - b.order).map(item => ({
      ...item, pageContent: content(item.pageContent), slug: item.slug || slugify(item.label), href: `/menu/${item.slug || slugify(item.label)}`,
      items: (item.items || []).filter(child => child.enabled !== false).sort((a, b) => a.order - b.order).map(child => ({
        ...child, pageContent: content(child.pageContent), slug: child.slug || slugify(child.label), href: `/services/${child.slug || slugify(child.label)}`,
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
    const contentPage = parent && isArchive(parent)
      ? archiveMenu(menu, await homepageProjects())[menu.indexOf(parent)]
      : page;
    const pageContent = scrub(contentPage.pageContent || {});
    res.set("Cache-Control", pageContent.blogs?.length ? "no-store" : PUBLIC_CACHE);
    res.json({ id: page.id, label: page.label, slug: page.slug || slugify(page.label), pageType: page.pageType, pageContent });
  } catch (error) { next(error); }
});
export default router;

