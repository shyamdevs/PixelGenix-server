import { createKit } from "./code-pages/builders.js";
const parts = [
  ["services", "Software Programming Services"],
  ["solutions", "What We Can Develop"],
  ["tools", "Programming Technologies & Tools"],
  ["workflow", "Our Programming Workflow"],
  ["industries", "Industries We Serve"],
  ["projects", "Featured Programming Projects"],
  ["faq", "Frequently Asked Questions"],
  ["cta", "Have an Idea? Let's Turn It Into Working Software."],
];
export function softwareMenu(menu) {
  for (const top of menu) {
    for (const item of [top, ...(top.items || [])]) {
      if (
        ![item.id, item.slug, item.label].some((s) =>
          /^(?:software(?:and)?programming|softwaredevelopment(?:and)?programming|programming)(?:services?|page)?$/.test(
            String(s)
              .toLowerCase()
              .replace(/[^a-z0-9]/g, ""),
          ),
        )
      )
        continue;
      const content = (item.pageContent ??= {});
      if (content.swInitialized) continue;
      const design = (content.design ??= { version: 1, popups: [] });
      const list = (design.sections ??= []);
      if (!list.some((s) => s.blocks?.some((b) => b.props?.component === "programming-part"))) {
        const { section, code } = createKit("pg-software");
        for (const [part, name] of parts)
          list.push(
            section(name, { paddingY: 0, paddingX: 0, maxWidth: 2400 }, [
              code({ component: "programming-part", values: { part } }, { anim: "none" }),
            ]),
          );
      }
      content.swInitialized = true;
    }
  }
  return menu;
}
