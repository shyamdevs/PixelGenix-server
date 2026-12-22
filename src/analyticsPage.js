import { createKit } from "./code-pages/builders.js";
const parts = [
  ["services", "Analytics services"],
  ["outcomes", "Business outcomes"],
  ["process", "Data science process"],
  ["tools", "Technologies and tools"],
  ["industries", "Industry solutions"],
  ["cases", "Projects and case studies"],
  ["why", "Why choose Pixelgenix"],
  ["faq", "Analytics FAQ"],
  ["cta", "Data wave CTA"],
];
export function analyticsMenu(menu) {
  for (const top of menu) {
    for (const item of [top, ...(top.items || [])]) {
      if (
        ![item.id, item.slug, item.label].some((s) =>
          /^datascience(?:and)?analytics?(?:services?|page)?$/.test(
            String(s)
              .toLowerCase()
              .replace(/[^a-z0-9]/g, ""),
          ),
        )
      )
        continue;
      const content = (item.pageContent ??= {});
      if (content.dsInitialized) continue;
      const design = (content.design ??= { version: 1, popups: [] });
      const list = (design.sections ??= []);
      if (!list.some((s) => s.blocks?.some((b) => b.props?.component === "analytics-part"))) {
        const { section, code } = createKit("pg-analytics");
        for (const [part, name] of parts)
          list.push(
            section(name, { paddingY: 0, paddingX: 0, maxWidth: 2400 }, [
              code({ component: "analytics-part", values: { part } }, { anim: "none" }),
            ]),
          );
      }
      content.dsInitialized = true;
    }
  }
  return menu;
}
