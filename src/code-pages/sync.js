import { readMenu, writeMenu } from "../store.js";
import { cleanDesign } from "../design/index.js";
import { listPageFiles, loadCodePages, hashOf, slugify } from "./loader.js";
import { retireSections } from "./retire.js";

let lastSignature = "";
let lastReport = { pages: [], errors: [] };
const pageOf = entry => entry?.pageContent || {};
const designOf = entry => cleanDesign(pageOf(entry).design);
const designHash = entry => hashOf(designOf(entry));
const hasSections = entry => Boolean(pageOf(entry).design?.sections?.length);
const contributionHash = (sections, popups) => hashOf({ sections, popups });
// Find the Digital Marketing page-part key inside a code-section block.
const digitalMarketingPartOf = section => {
  const block = (section?.blocks || []).find(item => item?.type === "code" && item?.props?.component === "digital-marketing-part");
  return String(block?.props?.values?.part || "");
};
// About Us page: the code component of a section, and the parts that were added to the code page later.
const codeComponentOf = section => String((section?.blocks || []).find(item => item?.type === "code")?.props?.component || "");
const NEW_ABOUT_PARTS = ["about-reviews", "about-blogs", "about-faq", "about-founder"];
/**
 * Repairs About sections that share one id (an older build gave the new reviews part the id of the articles part).
 * Every duplicated section gets the id its code part has in the code page now; its blocks take the code page's block ids.
 */
function repairAboutIds(sections, incomingSections) {
  const count = new Map();
  sections.forEach(section => count.set(section.id, (count.get(section.id) || 0) + 1));
  if (![...count.values()].some(total => total > 1)) return { sections, changed: false, ids: [] };
  const incomingOf = new Map(incomingSections.map(section => [codeComponentOf(section), section]));
  const taken = new Set(sections.filter(section => count.get(section.id) === 1).map(section => section.id));
  const ids = [];
  const fixed = sections.map(section => {
    if (count.get(section.id) === 1) return section;
    const incoming = incomingOf.get(codeComponentOf(section));
    let id = incoming && !taken.has(incoming.id) ? incoming.id : taken.has(section.id) ? "" : section.id;
    for (let n = 2; !id || taken.has(id); n += 1) id = `${section.id}-${codeComponentOf(section) || "copy"}${n > 2 ? `-${n}` : ""}`;
    taken.add(id); ids.push(id);
    const blocks = (section.blocks || []).map((block, i) => ({ ...block, id: incoming?.blocks?.[i]?.id || block.id }));
    return { ...section, id, blocks };
  });
  return { sections: fixed, changed: true, ids };
}
const targetSlugOf = definition => slugify(typeof definition.target === "string"
  ? definition.target : definition.target?.slug || definition.target?.page || "");

/** Finds a menu or submenu by slug, with seed-menu id/label fallbacks. */
const entryKey = entry => slugify(entry?.slug || entry?.id || entry?.label || "");
function locate(menu, slug) {
  const key = slugify(slug);
  for (const parent of menu) {
    if (entryKey(parent) === key) return { entry: parent, parent: null };
    const child = (parent.items || []).find(item => entryKey(item) === key);
    if (child) return { entry: child, parent };
  }
  return null;
}
/** Fallback for code pages that set `targetIncludes`: the first menu/page whose slug, id or name contains that word. */
function locateIncluding(menu, word) {
  const key = slugify(word);
  if (!key) return null;
  const has = entry => entryKey(entry).includes(key) || slugify(entry?.label).includes(key);
  for (const parent of menu) {
    if (has(parent)) return { entry: parent, parent: null };
    const child = (parent.items || []).find(has);
    if (child) return { entry: child, parent };
  }
  return null;
}
const locateTarget = (menu, definition) => locate(menu, targetSlugOf(definition)) || locateIncluding(menu, definition.targetIncludes);
const withCode = (entry, page) => ({
  ...entry,
  pageContent: {
    ...pageOf(entry), builderVersion: true, design: page.design,
    codeSource: { file: page.file, hash: page.hash },
  },
});
const replace = (menu, target, next) => {
  const key = typeof target === "string" ? slugify(target) : entryKey(target);
  return menu.map(parent => entryKey(parent) === key
    ? next
    : { ...parent, items: (parent.items || []).map(child => entryKey(child) === key ? next : child) });
};
const removeEntry = (menu, slug) => {
  const key = slugify(slug);
  return menu
    .filter(parent => entryKey(parent) !== key)
    .map((parent, order) => ({
      ...parent, order,
      items: (parent.items || []).filter(child => entryKey(child) !== key).map((child, childOrder) => ({ ...child, order: childOrder })),
    }));
};

function createEntry(menu, page) {
  const { def } = page;
  const parent = def.parent ? menu.find(item => entryKey(item) === slugify(def.parent)) : null;
  if (def.parent && !parent) console.warn(`[code-pages] ${page.file}: parent menu "${def.parent}" not found, page added as a top-level menu.`);
  const base = { id: `code-${def.slug}`, label: String(def.label).slice(0, 80), slug: def.slug, enabled: def.enabled !== false, pageContent: {} };
  if (parent) {
    const child = withCode({ ...base, href: `/services/${def.slug}`, order: (parent.items || []).length }, page);
    const items = [...(parent.items || [])];
    items.splice(Number.isInteger(def.position) ? Math.min(def.position, items.length) : items.length, 0, child);
    return menu.map(item => item.id === parent.id ? { ...item, type: "dropdown", items: items.map((entry, order) => ({ ...entry, order })) } : item);
  }
  const top = withCode({ ...base, type: def.menuType === "dropdown" ? "dropdown" : "link", href: `/menu/${def.slug}`, items: [] }, page);
  const list = [...menu];
  list.splice(Number.isInteger(def.position) ? Math.min(def.position, list.length) : list.length, 0, top);
  return list.map((entry, order) => ({ ...entry, order }));
}

/**
 * Adds a code page's built sections to an existing menu/submenu page. The
 * contribution stores its own IDs + baseline hash so later code syncs never
 * overwrite visual edits made in Design Studio.
 */
function createContributionTarget(menu, page) {
  const targetSlug = targetSlugOf(page.def);
  const parentSlug = slugify(page.def.parent || "");
  const parent = menu.find(item => entryKey(item) === parentSlug);
  if (!targetSlug || !parent) return null;

  const items = [...(parent.items || [])];
  const target = {
    id: targetSlug,
    label: String(page.def.targetLabel || page.def.label || targetSlug).slice(0, 80),
    slug: targetSlug,
    href: `/services/${targetSlug}`,
    enabled: page.def.targetEnabled !== false,
    order: items.length,
    pageContent: { builderVersion: true, design: { version: 1, sections: [], popups: [] }, codeContributions: [] },
  };
  items.splice(Number.isInteger(page.def.position) ? Math.min(page.def.position, items.length) : items.length, 0, target);
  return menu.map(item => entryKey(item) === parentSlug
    ? { ...item, type: "dropdown", items: items.map((child, order) => ({ ...child, order })) }
    : item);
}

function reconcileContribution(menu, page) {
  const targetSlug = targetSlugOf(page.def);
  let found = locateTarget(menu, page.def);
  if (!found && page.def.createTarget === true) {
    const seededMenu = createContributionTarget(menu, page);
    if (seededMenu) {
      const result = reconcileContribution(seededMenu, page);
      return { ...result, action: result.action === "injected" ? "created-target-and-injected" : result.action };
    }
  }
  if (!found) {
    console.warn(`[code-pages] ${page.file}: target page "${targetSlug || "(empty)"}" was not found; no menu item was created.`);
    return { menu, action: "missing-target", status: "missing-target" };
  }

  const { entry } = found;
  const currentPage = pageOf(entry);
  const design = designOf(entry);
  const contributions = Array.isArray(currentPage.codeContributions) ? currentPage.codeContributions : [];
  const existing = contributions.find(item => item.slug === page.def.slug);
  const incomingSections = page.design.sections || [];
  const incomingPopups = page.design.popups || [];
  const incomingHash = contributionHash(incomingSections, incomingPopups);
  const nextSectionIds = incomingSections.map(section => section.id);
  const nextPopupIds = incomingPopups.map(popup => popup.id);

  // Migration: older versions of a target-enabled code page may already exist
  // as a submenu. Move that page's current design into the target overview and
  // remove only the menu item that this exact code file originally created.
  const legacyPage = locate(menu, page.def.slug);
  const legacySource = legacyPage && pageOf(legacyPage.entry).codeSource;
  const shouldRemoveLegacy = Boolean(legacyPage && legacySource?.file === page.file && legacyPage.entry.slug !== entry.slug);
  const legacyDesign = shouldRemoveLegacy ? designOf(legacyPage.entry) : null;

  if (!existing) {
    const sectionsToInsert = legacyDesign?.sections?.length ? legacyDesign.sections : incomingSections;
    const popupsToInsert = legacyDesign?.popups?.length ? legacyDesign.popups : incomingPopups;
    const insertedSectionIds = sectionsToInsert.map(section => section.id);
    const insertedPopupIds = popupsToInsert.map(popup => popup.id);
    const replaceExisting = page.def.replaceExisting === true;
    const nextDesign = {
      ...design,
      // A deliberate one-time migration lets a complete redesigned page replace
      // the old overview instead of appearing underneath the legacy sections.
      sections: replaceExisting ? sectionsToInsert : [...design.sections, ...sectionsToInsert],
      popups: [...design.popups, ...popupsToInsert],
    };
    const record = {
      slug: page.def.slug, file: page.file, hash: incomingHash,
      sectionIds: insertedSectionIds, popupIds: insertedPopupIds,
    };
    const next = {
      ...entry,
      pageContent: {
        ...currentPage, builderVersion: true, design: nextDesign,
        codeContributions: replaceExisting ? [record] : [...contributions, record],
      },
    };
    const updatedMenu = replace(menu, entry, next);
    return {
      menu: shouldRemoveLegacy ? removeEntry(updatedMenu, page.def.slug) : updatedMenu,
      action: shouldRemoveLegacy ? "migrated" : "injected",
      status: legacyDesign && contributionHash(legacyDesign.sections, legacyDesign.popups) !== incomingHash ? "edited" : "synced",
    };
  }

  const ownedSections = design.sections.filter(section => existing.sectionIds?.includes(section.id));
  const ownedPopups = design.popups.filter(popup => existing.popupIds?.includes(popup.id));
  const currentHash = contributionHash(ownedSections, ownedPopups);
  if (existing.hash === incomingHash) {
    const cleanedMenu = shouldRemoveLegacy ? removeEntry(menu, page.def.slug) : menu;
    return { menu: cleanedMenu, action: shouldRemoveLegacy ? "removed-legacy-submenu" : "none", status: currentHash === existing.hash ? "synced" : "edited" };
  }
  if (currentHash !== existing.hash) {
    // Keep the user's visual edits and Layer ordering. When the Digital Marketing
    // code adds new independent sections, insert only the missing review/FAQ
    // layers, and replace the old sample testimonial layer rather than leaving
    // fabricated demo testimonials on the public page.
    if (page.def.slug === "digital-marketing-overview") {
      const ownedIds = new Set(existing.sectionIds || []);
      const ownedSections = design.sections.filter(section => ownedIds.has(section.id));
      const incomingPart = part => incomingSections.find(section => digitalMarketingPartOf(section) === part);
      const currentPart = part => ownedSections.find(section => digitalMarketingPartOf(section) === part);
      const legacyTestimonialsIndex = ownedSections.findIndex(section => digitalMarketingPartOf(section) === "testimonials");
      const currentPlatforms = currentPart("platforms");
      const currentPackages = currentPart("packages");
      const platformSection = currentPlatforms || incomingPart("platforms");
      const reviewSection = currentPart("reviews") || incomingPart("reviews");
      const faqSection = currentPart("faq") || incomingPart("faq");

      // Remove the old placeholder testimonial contribution and rebuild the
      // ordered set while leaving all other existing user-edited sections intact.
      const reorderedOwned = ownedSections.filter(section => !["testimonials", "platforms", "reviews", "faq"].includes(digitalMarketingPartOf(section)));
      if (platformSection && currentPackages) {
        const packageIndex = reorderedOwned.findIndex(section => digitalMarketingPartOf(section) === "packages");
        reorderedOwned.splice(packageIndex < 0 ? reorderedOwned.length : packageIndex + 1, 0, platformSection);
      } else if (platformSection) {
        reorderedOwned.push(platformSection);
      }

      // Put the new review and FAQ layers where the old testimonial layer sat;
      // if it no longer exists, insert them immediately before the CTA layer.
      const reviewAnchor = legacyTestimonialsIndex >= 0
        ? Math.min(legacyTestimonialsIndex, reorderedOwned.length)
        : Math.max(0, reorderedOwned.findIndex(section => digitalMarketingPartOf(section) === "cta") < 0
          ? reorderedOwned.length
          : reorderedOwned.findIndex(section => digitalMarketingPartOf(section) === "cta"));
      const newReviewLayers = [reviewSection, faqSection].filter(Boolean);
      reorderedOwned.splice(reviewAnchor, 0, ...newReviewLayers);

      const firstSectionIndex = design.sections.findIndex(section => ownedIds.has(section.id));
      const sectionsWithoutOwned = design.sections.filter(section => !ownedIds.has(section.id));
      sectionsWithoutOwned.splice(firstSectionIndex < 0 ? sectionsWithoutOwned.length : Math.min(firstSectionIndex, sectionsWithoutOwned.length), 0, ...reorderedOwned);
      const nextRecord = {
        ...existing,
        hash: incomingHash,
        sectionIds: reorderedOwned.map(section => section.id),
        popupIds: nextPopupIds,
      };
      const next = {
        ...entry,
        pageContent: {
          ...currentPage,
          builderVersion: true,
          design: { ...design, sections: sectionsWithoutOwned },
          codeContributions: contributions.map(item => item.slug === page.def.slug ? nextRecord : item),
        },
      };
      const updatedMenu = replace(menu, entry, next);
      return { menu: shouldRemoveLegacy ? removeEntry(updatedMenu, page.def.slug) : updatedMenu, action: "migrated-google-reviews-faq-preserving-edits", status: "edited" };
    }
    // The About page was edited in Design Studio, so it is not replaced. Only the parts added to the code page later
    // (latest articles, FAQ) are inserted, after the section that precedes them in the code, and every visual edit is kept.
    if (page.def.slug === "about-us-page") {
      const repaired = repairAboutIds(design.sections, incomingSections);
      const ownedIds = new Set([...(existing.sectionIds || []), ...repaired.ids]);
      const have = new Set(repaired.sections.filter(section => ownedIds.has(section.id)).map(codeComponentOf));
      const missing = incomingSections.filter(section => NEW_ABOUT_PARTS.includes(codeComponentOf(section)) && !have.has(codeComponentOf(section)));
      if (missing.length || repaired.changed) {
        const sections = [...repaired.sections];
        missing.forEach(section => {
          const before = incomingSections[incomingSections.findIndex(item => item.id === section.id) - 1];
          const prevAt = before ? sections.findIndex(item => ownedIds.has(item.id) && codeComponentOf(item) === codeComponentOf(before)) : -1;
          const lastOwned = sections.reduce((last, item, i) => (ownedIds.has(item.id) ? i : last), sections.length - 1);
          sections.splice(prevAt >= 0 ? prevAt + 1 : lastOwned + 1, 0, section);
          ownedIds.add(section.id);
        });
        const nextRecord = { ...existing, hash: incomingHash, sectionIds: [...ownedIds], popupIds: nextPopupIds };
        const next = {
          ...entry,
          pageContent: {
            ...currentPage, builderVersion: true, design: { ...design, sections },
            codeContributions: contributions.map(item => item.slug === page.def.slug ? nextRecord : item),
          },
        };
        return { menu: replace(menu, entry, next), action: repaired.changed ? "repaired-about-section-ids" : "added-new-about-sections", status: "edited" };
      }
    }
    // Page file lists `retire: [...]` components: drop only those sections, keep every other visual edit.
    const retired = retireSections(design.sections, existing.sectionIds, page.def.retire);
    if (retired.removedIds.length) {
      const nextRecord = {
        ...existing, hash: incomingHash,
        sectionIds: (existing.sectionIds || []).filter(id => !retired.removedIds.includes(id)),
      };
      const next = {
        ...entry,
        pageContent: {
          ...currentPage, builderVersion: true, design: { ...design, sections: retired.sections },
          codeContributions: contributions.map(item => item.slug === page.def.slug ? nextRecord : item),
        },
      };
      return { menu: replace(menu, entry, next), action: "retired-sections-preserving-edits", status: "edited" };
    }
    const cleanedMenu = shouldRemoveLegacy ? removeEntry(menu, page.def.slug) : menu;
    return { menu: cleanedMenu, action: shouldRemoveLegacy ? "removed-legacy-submenu" : "none", status: "code-changed" };
  }

  const firstSectionIndex = design.sections.findIndex(section => existing.sectionIds?.includes(section.id));
  const firstPopupIndex = design.popups.findIndex(popup => existing.popupIds?.includes(popup.id));
  const sectionsWithoutOld = design.sections.filter(section => !existing.sectionIds?.includes(section.id));
  const popupsWithoutOld = design.popups.filter(popup => !existing.popupIds?.includes(popup.id));
  sectionsWithoutOld.splice(firstSectionIndex < 0 ? sectionsWithoutOld.length : Math.min(firstSectionIndex, sectionsWithoutOld.length), 0, ...incomingSections);
  popupsWithoutOld.splice(firstPopupIndex < 0 ? popupsWithoutOld.length : Math.min(firstPopupIndex, popupsWithoutOld.length), 0, ...incomingPopups);
  const nextDesign = { ...design, sections: sectionsWithoutOld, popups: popupsWithoutOld };
  const nextRecord = {
    slug: page.def.slug, file: page.file, hash: incomingHash,
    sectionIds: nextSectionIds, popupIds: nextPopupIds,
  };
  const next = {
    ...entry,
    pageContent: {
      ...currentPage, builderVersion: true, design: nextDesign,
      codeContributions: contributions.map(item => item.slug === page.def.slug ? nextRecord : item),
    },
  };
  const updatedMenu = replace(menu, entry, next);
  return { menu: shouldRemoveLegacy ? removeEntry(updatedMenu, page.def.slug) : updatedMenu, action: shouldRemoveLegacy ? "migrated" : "updated", status: "synced" };
}

/** status: synced | edited | code-changed | conflict */
export function reconcile(menu, page) {
  if (page.def.target) return reconcileContribution(menu, page);
  const found = locate(menu, page.def.slug);
  if (!found) return { menu: createEntry(menu, page), action: "created", status: "synced" };
  const { entry } = found, source = pageOf(entry).codeSource;
  if (!source) {
    if (hasSections(entry)) return { menu, action: "skipped", status: "conflict" };
    return { menu: replace(menu, entry, withCode(entry, page)), action: "adopted", status: "synced" };
  }
  const edited = designHash(entry) !== source.hash;
  if (source.hash === page.hash) return { menu, action: "none", status: edited ? "edited" : "synced" };
  if (!edited) return { menu: replace(menu, entry, withCode(entry, page)), action: "updated", status: "synced" };
  return { menu, action: "none", status: "code-changed" };
}

/** Imports new/changed code pages into MongoDB. Cheap no-op when no page file changed. */
export async function syncCodePages({ force = false } = {}) {
  const signature = (await listPageFiles()).map(file => `${file.name}:${file.mtime}`).join("|");
  if (!force && signature === lastSignature) return lastReport;
  const { pages, errors } = await loadCodePages();
  let menu = await readMenu({ fresh: true }), dirty = false;
  const report = [];
  for (const page of pages) {
    const result = reconcile(menu, page);
    if (result.menu !== menu) { menu = result.menu; dirty = true; }
    if (result.action === "skipped") console.warn(`[code-pages] ${page.file}: slug "${page.def.slug}" already exists as a normal admin page with content, so it was left unchanged.`);
    else if (result.action !== "none") console.log(`[code-pages] ${page.file}: ${result.action} "${page.def.slug}"`);
    report.push({ slug: page.def.slug, file: page.file, action: result.action, status: result.status, target: page.def.target || null });
  }
  if (dirty) await writeMenu(menu);
  lastSignature = signature;
  lastReport = { pages: report, errors };
  return lastReport;
}

/** Explicitly replaces one code-owned page or contribution with its current source version. */
export async function resetFromCode(slug) {
  const { pages } = await loadCodePages();
  const page = pages.find(item => item.def.slug === slug);
  let menu = await readMenu({ fresh: true });
  if (!page) return null;

  if (page.def.target) {
    const found = locateTarget(menu, page.def);
    if (!found) return null;
    const entry = found.entry;
    const currentPage = pageOf(entry);
    const design = designOf(entry);
    const contributions = Array.isArray(currentPage.codeContributions) ? currentPage.codeContributions : [];
    const existing = contributions.find(item => item.slug === page.def.slug);
    const oldSectionIds = existing?.sectionIds || [];
    const oldPopupIds = existing?.popupIds || [];
    const incomingSections = page.design.sections || [];
    const incomingPopups = page.design.popups || [];
    const incomingHash = contributionHash(incomingSections, incomingPopups);
    const firstSectionIndex = design.sections.findIndex(section => oldSectionIds.includes(section.id));
    const firstPopupIndex = design.popups.findIndex(popup => oldPopupIds.includes(popup.id));
    const sections = design.sections.filter(section => !oldSectionIds.includes(section.id));
    const popups = design.popups.filter(popup => !oldPopupIds.includes(popup.id));
    sections.splice(firstSectionIndex < 0 ? sections.length : Math.min(firstSectionIndex, sections.length), 0, ...incomingSections);
    popups.splice(firstPopupIndex < 0 ? popups.length : Math.min(firstPopupIndex, popups.length), 0, ...incomingPopups);
    const record = {
      slug: page.def.slug, file: page.file, hash: incomingHash,
      sectionIds: incomingSections.map(section => section.id),
      popupIds: incomingPopups.map(popup => popup.id),
    };
    const next = {
      ...entry,
      pageContent: {
        ...currentPage, builderVersion: true,
        design: { ...design, sections, popups },
        codeContributions: existing
          ? contributions.map(item => item.slug === page.def.slug ? record : item)
          : [...contributions, record],
      },
    };
    menu = replace(menu, entry, next);
    await writeMenu(menu);
    lastSignature = "";
    return { design: next.pageContent.design, codeContributions: next.pageContent.codeContributions };
  }

  const found = locate(menu, slug);
  if (!found) return null;
  const next = withCode(found.entry, page);
  await writeMenu(replace(menu, found.entry, next));
  lastSignature = "";
  return { design: next.pageContent.design, codeSource: next.pageContent.codeSource };
}