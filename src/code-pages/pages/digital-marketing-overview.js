// Digital Market overview: the same React components are used by the live page and Design Studio.
// The first sync replaces old legacy sections once; subsequent syncs preserve visual edits.
import { definePage } from "../builders.js";

const parts = [
  ["hero", "Digital Marketing — Hero"],
  ["services", "Eight digital marketing services"],
  ["process", "Five-step marketing process"],
  ["metrics", "Marketing impact metrics"],
  ["industries", "Industries & why choose PIXELGenix"],
  ["projects", "Featured projects — dynamic project archive"],
  ["packages", "Digital marketing pricing packages"],
  ["platforms", "Partner & platform strip"],
  ["benefits", "Why work with PIXELGenix"],
  ["reviews", "Google reviews — Digital marketing"],
  ["faq", "Animated digital marketing FAQ"],
  ["cta", "Final growth call to action"],
];

export default definePage({
  label: "Digital Marketing overview",
  slug: "digital-marketing-overview",
  target: "digital-market",
  replaceExisting: true,
  build: ({ section, code }) => ({
    sections: parts.map(([part, name]) => section(name, {
      paddingY: 0,
      paddingX: 0,
      maxWidth: 2400,
      bg: "white",
      anim: "none",
    }, [
      code({ component: "digital-marketing-part", values: { part } }, { anim: "none" }),
    ])),
    popups: [],
  }),
});
