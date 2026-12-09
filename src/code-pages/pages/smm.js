// Social Media Marketing page sections.
// These sections are injected into the existing Digital Market -> SMM submenu
// and become independently visible in that page's Design Studio -> Layers.
import { definePage } from "../builders.js";

export default definePage({
  label: "Social Media Marketing sections",
  slug: "smm-page-sections",
  target: "smm",
  build: ({ section, code }) => ({
    sections: [
      section("SMM Hero", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "smm-hero" }, { anim: "none" }),
      ]),
      section("SMM Impact Metrics", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "smm-impact" }, { anim: "none" }),
      ]),
      section("Why Brands Struggle", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "smm-challenges" }, { anim: "none" }),
      ]),
      section("Six Core SMM Services", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "smm-services" }, { anim: "none" }),
      ]),
      section("Platform Mastery", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "smm-platforms" }, { anim: "none" }),
      ]),
      section("Five-Stage SMM Growth Process", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "smm-process" }, { anim: "none" }),
      ]),
      section("SMM Case Studies", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "smm-case-studies" }, { anim: "none" }),
      ]),
      section("SMM Frequently Asked Questions", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "smm-faq" }, { anim: "none" }),
      ]),
      section("SMM Final Call to Action", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "smm-final-cta" }, { anim: "none" }),
      ]),
    ],
  }),
});
