// Adds the native Design Studio audit-request popup to the existing SEO submenu.
import { definePage } from "../builders.js";

export default definePage({
  label: "SEO audit popup",
  slug: "seo-lead",
  target: "seo",
  build: ({ section, code, popup }) => ({
    sections: [],
    popups: [
      popup("audit-form", {
        id: "pixelgenix-shared-audit-form",
        name: "SEO Audit Request",
        size: "lg",
        radius: 24,
        overlay: 62,
        showClose: true,
        closeOnOverlay: true,
        anim: "zoomIn",
        oncePerSession: false,
      }, [
        section("SEO audit request form", { paddingY: 0, paddingX: 0, maxWidth: 900, bg: "white" }, [
          code({ component: "marketing-audit-popup", values: {
            service: "Search Engine Optimization (SEO)",
            title: "Get a focused SEO growth audit.",
            description: "Share your website and goals. We will review the information you provide and help identify a practical next step for organic search growth.",
            submitLabel: "Prepare my SEO audit request",
          } }, { anim: "none" }),
        ]),
      ]),
    ],
  }),
});
