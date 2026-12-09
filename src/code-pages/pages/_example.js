// EXAMPLE CODE PAGE — copy this file to e.g. `seo-audit.js` (no underscore) and edit it.
// Files starting with "_" are ignored. Every other .js file in this folder becomes a page.
//
// After saving the file the page appears in: Admin sidebar -> Design Studio (visual) -> live site.
// From then on you can restyle it, drag sections up/down and change content visually in Design Studio.
import { definePage } from "../builders.js";

export default definePage({
  label: "SEO Audit",            // menu name shown in navbar + admin sidebar
  slug: "seo-audit",             // URL: /services/seo-audit (inside a menu) or /menu/seo-audit (top level)
  parent: "digital-market",      // slug of an existing menu to put it in. Remove this line for a top-level menu.
  position: 0,                   // optional: place at this index inside the menu (0 = first)
  // enabled: false,             // optional: hide from the navbar

  // `build` receives the block builders and returns the sections (top to bottom).
  build: ({ section, heading, text, button, image, badge, cards, steps, stats, quote, spacer, divider, popup }) => ({
    sections: [
      section("Hero", { columns: 2, paddingY: 100, bg: "soft", valign: "center", stagger: 120 }, [
        heading({ text: "Find what stops your site from ranking", level: "h1", size: 56 }),
        text({ text: "A complete technical + content audit with a clear, prioritised fix list." }),
        button({ label: "Book a free audit", href: "/", arrow: true }, { popup: "audit-form" }), // opens the popup below
        image({ media: "https://example.com/seo-hero.jpg", alt: "SEO audit report" }, { col: 1, anim: "slideLeft" }),
      ]),
      section("Process", { stagger: 120 }, [
        badge({ text: "HOW WE WORK" }),
        heading({ text: "Our 3-Step Audit", align: "center", size: 40 }),
        steps({ items: [
          { number: "01", tag: "CRAWL", title: "Technical crawl", text: "We scan every URL for errors." },
          { number: "02", tag: "REVIEW", title: "Content review", text: "We compare your pages with the top results." },
          { number: "03", tag: "REPORT", title: "Action plan", text: "You get a prioritised roadmap." },
        ] }),
      ]),
      section("Numbers", { bg: "navy", paddingY: 64 }, [
        stats({ items: [{ value: "200+", label: "Audits done" }, { value: "3.5x", label: "Avg. traffic growth" }, { value: "98%", label: "Clients stay" }] }),
      ]),
      section("Services", {}, [
        heading({ text: "What is included", align: "center", size: 42 }),
        cards({ cols: 3, items: [
          { title: "Technical SEO", text: "Speed, indexing, structured data.", media: "https://example.com/a.jpg" },
          { title: "On-page SEO", text: "Titles, headings, internal links.", media: "https://example.com/b.jpg" },
          { title: "Backlink check", text: "Find toxic and missing links.", media: "https://example.com/c.jpg", popup: "audit-form" },
        ] }),
      ]),
    ],
    // Optional popups. Open one from any button/card with `{ popup: "<key>" }` as shown above.
    popups: [
      popup("audit-form", { size: "md" }, [
        section("Audit popup", { paddingY: 40 }, [
          heading({ text: "Get your free audit", size: 32 }),
          text({ text: "Send us your website address and we will get back within 24 hours." }),
          button({ label: "Contact us", href: "/" }),
        ]),
      ]),
    ],
  }),
});
