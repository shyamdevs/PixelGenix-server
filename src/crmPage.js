import { createKit } from "./code-pages/builders.js";
const parts = [
  ["services", "Our CRM Development Services"],
  ["features", "Essential CRM Features & Modules"],
  ["automation", "CRM Automation & Integrations"],
  ["dashboard", "CRM Dashboard & Business Analytics"],
  ["industries", "CRM Solutions for Different Industries"],
  ["process", "Our CRM Development Process"],
  ["projects", "Featured CRM Projects"],
  ["why", "Why Choose Pixelgenix?"],
  ["faq", "Frequently Asked Questions"],
  ["cta", "Ready to build your CRM?"],
];
export function crmMenu(menu) {
  for (const top of menu) {
    for (const item of [top, ...(top.items || [])]) {
      if (
        ![item.id, item.slug, item.label].some((s) =>
          /^(?:crm(?:software|solutions?|development|services)?|customerrelationshipmanagement)(?:services?|page)?$/.test(
            String(s)
              .toLowerCase()
              .replace(/[^a-z0-9]/g, ""),
          ),
        )
      )
        continue;
      const content = (item.pageContent ??= {});
      if (content.crmInitialized) continue;
      const design = (content.design ??= { version: 1, popups: [] });
      const list = (design.sections ??= []);
      if (!list.some((s) => s.blocks?.some((b) => b.props?.component === "crm-part"))) {
        const { section, code } = createKit("pg-crm");
        for (const [part, name] of parts)
          list.push(
            section(name, { paddingY: 0, paddingX: 0, maxWidth: 2400 }, [
              code({ component: "crm-part", values: { part } }, { anim: "none" }),
            ]),
          );
      }
      content.crmInitialized = true;
    }
  }
  return menu;
}
