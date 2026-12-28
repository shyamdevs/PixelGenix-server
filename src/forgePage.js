import { createKit } from "./code-pages/builders.js";
const parts = [
  ["story", "ERP Solutions"],
  ["services", "One system for every team."],
  ["lab", "What changes when an order grows?"],
  ["industries", "Built around your industry."],
  ["process", "Your ERP rollout."],
  ["faq", "Frequently asked questions"],
  ["cta", "Where does work get stuck?"],
];
export function forgeMenu(menu) {
  for (const top of menu) {
    for (const item of [top, ...(top.items || [])]) {
      if (
        ![item.id, item.slug, item.label].some((s) =>
          /^(?:erp(?:software|system|development)?(?:solution|service)?s?|enterpriseresourceplanning(?:solutions?)?)$/.test(
            String(s)
              .toLowerCase()
              .replace(/[^a-z0-9]/g, ""),
          ),
        )
      )
        continue;
      const content = (item.pageContent ??= {});
      if (content.forgeInitialized) continue;
      const design = (content.design ??= { version: 1, popups: [] });
      const list = (design.sections ??= []);
      if (!list.some((s) => s.blocks?.some((b) => b.props?.component === "forge-part"))) {
        const { section, code } = createKit("pg-forge");
        for (const [part, name] of parts)
          list.push(
            section(name, { paddingY: 0, paddingX: 0, maxWidth: 2400 }, [
              code({ component: "forge-part", values: { part } }, { anim: "none" }),
            ]),
          );
      }
      content.forgeInitialized = true;
    }
  }
  return menu;
}
