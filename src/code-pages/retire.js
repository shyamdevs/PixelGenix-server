// Removes retired code sections from a page that was edited in Design Studio,
// without touching any other section (so visual edits and ordering are kept).
const componentOf = section =>
  String((section?.blocks || []).find(block => block?.type === "code")?.props?.component || "");

/**
 * @param sections  current design sections of the target page
 * @param ownedIds  section ids this code page contributed earlier
 * @param retired   code component names that must disappear (e.g. ["ppc-hero"])
 * @returns { sections, removedIds } - removedIds is empty when nothing matched
 */
export function retireSections(sections, ownedIds = [], retired = []) {
  const owned = new Set(ownedIds);
  const gone = new Set(retired);
  const removed = sections.filter(section => owned.has(section.id) && gone.has(componentOf(section)));
  if (!removed.length) return { sections, removedIds: [] };
  const removedIds = removed.map(section => section.id);
  return { sections: sections.filter(section => !removedIds.includes(section.id)), removedIds };
}