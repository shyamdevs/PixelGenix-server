// About Us page, written as a code page (same idea as the Digital Marketing / SEO pages).
// On server start it is injected into the admin page whose slug/name contains "about" (usually "About Us"),
// and each part becomes its own section in Admin > About Us > Design Studio. Visual edits are kept on later syncs.
// The team members come from the "Team members" tab of that page, not from this file.
import { definePage } from "../builders.js";

const parts = [
  ["about-hero", "About — Video hero & numbers"],
  ["about-story", "About — Pinned story (years)"],
  ["about-services", "About — What we do"],
  ["about-values", "About — Mission, vision & values"],
  ["about-team", "About — Our team"],
  ["about-process", "About — How we work"],
  ["about-cta", "About — Final call to action"],
  ["about-blogs", "About — Latest articles"],
  ["about-faq", "About — FAQ"],
];

export default definePage({
  label: "About Us page",
  slug: "about-us-page",
  target: "about-us",       // exact slug if it exists ...
  targetIncludes: "about",  // ... otherwise the first menu/page whose slug or name contains "about"
  build: ({ section, code }) => {
    const make = ([component, name]) => section(name, { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white", anim: "none" }, [
      code({ component }, { anim: "none" }),
    ]);
    const sections = parts.map(make);
    // Ids come from a running counter, so the reviews part is built LAST: every older part keeps its id (an inserted part in the
    // middle would take over the id of the one after it). It is then moved to sit just before "Latest articles".
    const at = parts.findIndex(([component]) => component === "about-blogs");
    sections.splice(at < 0 ? sections.length : at, 0, make(["about-reviews", "About — Client reviews"]));
    // The founder hero is built after the reviews for the same reason, then moved to sit just above "Our team".
    const teamAt = sections.findIndex(item => item.name === "About — Our team");
    sections.splice(teamAt < 0 ? sections.length : teamAt, 0, make(["about-founder", "About — Founder hero"]));
    return { sections, popups: [] };
  },
});
