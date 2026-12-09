// Adds the native Design Studio social growth audit popup to the existing SMM submenu.
import { definePage } from "../builders.js";

export default definePage({
  label: "SMM audit popup",
  slug: "smm-lead",
  target: "smm",
  build: ({ section, code, popup }) => ({
    sections: [],
    popups: [
      popup("audit-form", {
        id: "pixelgenix-shared-audit-form",
        name: "Social Media Growth Audit",
        size: "lg",
        radius: 24,
        overlay: 62,
        showClose: true,
        closeOnOverlay: true,
        anim: "zoomIn",
        oncePerSession: false,
      }, [
        section("SMM audit request form", { paddingY: 0, paddingX: 0, maxWidth: 900, bg: "white" }, [
          code({ component: "marketing-audit-popup", values: {
            service: "Social Media Marketing (SMM)",
            title: "Let's turn your social attention into growth.",
            description: "Tell us about your channels and goals. We will use the details to shape a focused social media audit and growth discussion.",
            submitLabel: "Prepare my social audit request",
          } }, { anim: "none" }),
        ]),
      ]),
    ],
  }),
});
