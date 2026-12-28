import { createKit } from "./code-pages/builders.js";
const parts = [
  ["story", "IVR, WhatsApp & Voice Messaging"],
  ["services", "Communication services"],
  ["audience", "One update. The right audience."],
  ["industries", "Messages in context"],
  ["process", "From script to send"],
  ["faq", "Frequently asked questions"],
  ["cta", "Let\u2019s map your first conversation."],
];
export function relayMenu(menu) {
  for (const top of menu) {
    for (const item of [top, ...(top.items || [])]) {
      if (
        ![item.id, item.slug, item.label].some((s) =>
          /^(?:ivr[a-z0-9]*|interactivevoiceresponse[a-z0-9]*|whats(?:app|up)bulk[a-z0-9]*voice[a-z0-9]*)$/.test(
            String(s)
              .toLowerCase()
              .replace(/[^a-z0-9]/g, ""),
          ),
        )
      )
        continue;
      const content = (item.pageContent ??= {});
      if (content.relayInitialized) continue;
      const design = (content.design ??= { version: 1, popups: [] });
      const list = (design.sections ??= []);
      if (!list.some((s) => s.blocks?.some((b) => b.props?.component === "relay-part"))) {
        const { section, code } = createKit("pg-relay");
        for (const [part, name] of parts)
          list.push(
            section(name, { paddingY: 0, paddingX: 0, maxWidth: 2400 }, [
              code({ component: "relay-part", values: { part } }, { anim: "none" }),
            ]),
          );
      }
      content.relayInitialized = true;
    }
  }
  return menu;
}
