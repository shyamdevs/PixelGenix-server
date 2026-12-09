// Enterprise SEO service page.
// This file is synced into the existing SEO submenu and becomes editable in
// Admin -> SEO -> Design Studio -> Layers.
import { definePage } from "../builders.js";

export default definePage({
  label: "SEO page sections",
  slug: "seo-page-sections",
  target: "seo", // inject into the existing Digital Market -> SEO submenu; do not create a duplicate
  build: ({ section, code }) => ({
    sections: [
      section("SEO Hero", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "seo-hero" }, { anim: "none" }),
      ]),
      section("SEO Impact & Statistics", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "seo-impact" }, { anim: "none" }),
      ]),
      section("SEO Challenges", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "seo-challenges" }, { anim: "none" }),
      ]),
      section("Enterprise SEO Services", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "seo-services" }, { anim: "none" }),
      ]),
      section("SEO Execution Process", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "seo-process" }, { anim: "none" }),
      ]),
      section("SEO Analytics Dashboard", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "seo-analytics" }, { anim: "none" }),
      ]),
      section("Why Choose PIXELGenix", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "seo-advantages" }, { anim: "none" }),
      ]),
      section("SEO Case Studies", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "seo-case-studies" }, { anim: "none" }),
      ]),
      section("SEO Frequently Asked Questions", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "seo-faq" }, { anim: "none" }),
      ]),
      section("SEO Final Call to Action", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "seo-final-cta" }, { anim: "none" }),
      ]),
    ],
  }),
});
