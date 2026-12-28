import { createKit } from "./code-pages/builders.js";
const parts = [
  ["intro", "What can we build together?"],
  ["goals", "Where do you want to start?"],
  ["directory", "Explore our services."],
  ["story", "One product, from sketch to shipment."],
  ["industries", "Built around your industry."],
  ["process", "How we work together."],
  ["why", "Why PixelGenix?"],
  ["options", "Choose how we work together."],
  ["faq", "Frequently asked questions."],
  ["brief", "Build a project brief."],
  ["contact", "Have a project in mind?"],
];
export function paradeMenu(menu) {
  for (const item of menu) {
    if (
      ![item.id, item.slug, item.label].some((s) =>
        /^(?:allservices?|allourservices|ourservices|services)$/.test(
          String(s)
            .toLowerCase()
            .replace(/[^a-z0-9]/g, ""),
        ),
      )
    )
      continue;
    const content = (item.pageContent ??= {});
    if (content.paradeExpanded) continue;
    const design = (content.design ??= { version: 1, popups: [] });
    const list = (design.sections ??= []);
    const key = (s) =>
      s.blocks?.find((b) => b.props?.component === "parade-part")?.props?.values
        ?.part;
    const { section, code } = createKit("pg-services-expanded");
    const upgrading = content.paradeInitialized;
    for (const [i, [part, name]] of parts.entries()) {
      const layer = section(
        name,
        { paddingY: 0, paddingX: 0, maxWidth: 2400 },
        [
          code(
            { component: "parade-part", values: { part } },
            { anim: "none" },
          ),
        ],
      );
      if (
        list.some((s) => key(s) === part) ||
        (upgrading && ["intro", "directory", "contact"].includes(part))
      )
        continue;
      const next = list.findIndex((s) =>
        parts.slice(i + 1).some(([k]) => k === key(s)),
      );
      list.splice(next < 0 ? list.length : next, 0, layer);
    }
    content.paradeExpanded = true;
    content.paradeInitialized = true;
  }
  return menu;
}
