import { createKit } from "./code-pages/builders.js";
const parts = [
  ["story", "Cloud / Domain / Hosting"],
  ["services", "From domain to deployment."],
  ["domain", "Try your name on the web."],
  ["hosting", "Where should your site live?"],
  ["process", "Your path to launch."],
  ["faq", "Frequently asked questions"],
  ["cta", "Ready to go live?"],
];
export function altitudeMenu(menu) {
  for (const top of menu) {
    for (const item of [top, ...(top.items || [])]) {
      if (
        ![item.id, item.slug, item.label].some((s) =>
          /^(?:cloud(?:and)?(?:domain(?:and)?)?(?:web)?hosting(?:services?)?|clouddomain|cloudservices|domainhosting|cloud|hosting)$/.test(
            String(s)
              .toLowerCase()
              .replace(/[^a-z0-9]/g, ""),
          ),
        )
      )
        continue;
      const content = (item.pageContent ??= {});
      if (content.altitudeInitialized) continue;
      const design = (content.design ??= { version: 1, popups: [] });
      const list = (design.sections ??= []);
      if (!list.some((s) => s.blocks?.some((b) => b.props?.component === "altitude-part"))) {
        const { section, code } = createKit("pg-altitude");
        for (const [part, name] of parts)
          list.push(
            section(name, { paddingY: 0, paddingX: 0, maxWidth: 2400 }, [
              code({ component: "altitude-part", values: { part } }, { anim: "none" }),
            ]),
          );
      }
      content.altitudeInitialized = true;
    }
  }
  return menu;
}
