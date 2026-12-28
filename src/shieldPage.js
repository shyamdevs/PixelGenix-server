import { createKit } from "./code-pages/builders.js";
const parts = [
  ["services", "Our Cybersecurity Services"],
  ["network", "Networking Solutions"],
  ["features", "Security Features & Protection Capabilities"],
  ["process", "Our Cybersecurity & Networking Process"],
  ["tools", "Technologies & Security Tools We Use"],
  ["industries", "Industries We Protect"],
  ["projects", "Featured Projects & Case Studies"],
  ["why", "Why Choose Pixelgenix?"],
  ["faq", "Frequently Asked Questions"],
  ["cta", "Let\u2019s secure your next connection."],
];
export function shieldMenu(menu) {
  for (const top of menu) {
    for (const item of [top, ...(top.items || [])]) {
      if (
        ![item.id, item.slug, item.label].some((s) =>
          /^(?:cybersecurity(?:and)?(?:networks?|networking)?|networking(?:and)?cybersecurity)(?:services?|solutions?|page)?$/.test(
            String(s)
              .toLowerCase()
              .replace(/[^a-z0-9]/g, ""),
          ),
        )
      )
        continue;
      const content = (item.pageContent ??= {});
      if (content.shieldInitialized) continue;
      const design = (content.design ??= { version: 1, popups: [] });
      const list = (design.sections ??= []);
      if (!list.some((s) => s.blocks?.some((b) => b.props?.component === "shield-part"))) {
        const { section, code } = createKit("pg-shield");
        for (const [part, name] of parts)
          list.push(
            section(name, { paddingY: 0, paddingX: 0, maxWidth: 2400 }, [
              code({ component: "shield-part", values: { part } }, { anim: "none" }),
            ]),
          );
      }
      content.shieldInitialized = true;
    }
  }
  return menu;
}
