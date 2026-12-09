// Paid Advertising (PPC) service page. It creates the PPC submenu if missing,
// or contributes into the existing `ppc` submenu without creating a duplicate.
import { definePage } from "../builders.js";

export default definePage({
  label: "Paid Advertising (PPC)",
  slug: "ppc",
  target: "ppc",
  createTarget: true,
  parent: "digital-market",
  targetLabel: "Paid Advertising (PPC)",
  position: 4,
  build: ({ section, code, popup }) => ({
    sections: [
      section("PPC Campaign Monitor", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "navy" }, [
        code({ component: "ppc-ticker" }, { anim: "none" }),
      ]),
      section("PPC Hero & Attribution Telemetry", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "ppc-hero" }, { anim: "none" }),
      ]),
      section("PPC Performance Metrics", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "ppc-metrics" }, { anim: "none" }),
      ]),
      section("Paid Campaign Budget Leakage", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "ppc-budget-leakage" }, { anim: "none" }),
      ]),
      section("Six Core PPC Service Pillars", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "ppc-pillars" }, { anim: "none" }),
      ]),
      section("PPC Multi-Platform Execution Matrix", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "ppc-platform-matrix" }, { anim: "none" }),
      ]),
      section("Five-Stage Performance Ad Framework", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "ppc-framework" }, { anim: "none" }),
      ]),
      section("PPC Performance Case Studies", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "ppc-case-studies" }, { anim: "none" }),
      ]),
      section("Interactive ROAS Calculator", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "ppc-roas-calculator" }, { anim: "none" }),
      ]),
      section("PPC Frequently Asked Questions", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "ppc-faq" }, { anim: "none" }),
      ]),
      section("PPC Final Audit Call to Action", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component: "ppc-final-cta" }, { anim: "none" }),
      ]),
    ],
    popups: [
      popup("audit-form", {
        id: "pixelgenix-shared-audit-form",
        name: "Paid Advertising Audit Request",
        size: "lg",
        radius: 24,
        overlay: 62,
        showClose: true,
        closeOnOverlay: true,
        anim: "zoomIn",
        oncePerSession: false,
      }, [
        section("PPC audit request form", { paddingY: 0, paddingX: 0, maxWidth: 900, bg: "white" }, [
          code({ component: "marketing-audit-popup", values: {
            service: "Paid Advertising (PPC)",
            title: "Let's find the next growth opportunity in your ad accounts.",
            description: "Share your website, approximate budget and goals. We will use this information to frame a practical paid media audit discussion.",
            submitLabel: "Prepare my PPC audit request",
          } }, { anim: "none" }),
        ]),
      ]),
    ],
  }),
});
