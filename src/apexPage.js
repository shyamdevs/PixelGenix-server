import { createKit } from "./code-pages/builders.js";
const parts = [
  ["story", "Game Development"],
  ["services", "Game development services"],
  ["platforms", "Choose your platform"],
  ["process", "How we build your game"],
  ["faq", "Frequently asked questions"],
  ["cta", "What will players do first?"],
];
export function apexMenu(menu) {
  for (const top of menu) {
    for (const item of [top, ...(top.items || [])]) {
      if (
        ![item.id, item.slug, item.label].some((s) =>
          /^(?:games?development(?:services?)?|gamedev|gamedevelopmentanddesign|gamedesignanddevelopment)$/.test(
            String(s)
              .toLowerCase()
              .replace(/[^a-z0-9]/g, ""),
          ),
        )
      )
        continue;
      const content = (item.pageContent ??= {});
      if (content.apexInitialized) continue;
      const design = (content.design ??= { version: 1, popups: [] });
      const list = (design.sections ??= []);
      if (!list.some((s) => s.blocks?.some((b) => b.props?.component === "apex-part"))) {
        const { section, code } = createKit("pg-apex");
        for (const [part, name] of parts)
          list.push(
            section(name, { paddingY: 0, paddingX: 0, maxWidth: 2400 }, [
              code({ component: "apex-part", values: { part } }, { anim: "none" }),
            ]),
          );
      }
      content.apexInitialized = true;
    }
  }
  return menu;
}
