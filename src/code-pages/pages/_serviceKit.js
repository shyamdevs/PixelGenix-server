// Shared builder for the 6 digital marketing sub-pages. Files starting with "_" are not imported as pages.
// No hero section on purpose: hero videos are added from Admin -> Design Studio.
import { definePage } from "../builders.js";

const PARTS = [
  ["Introduction", "service-intro"],
  ["Key Services", "service-offerings"],
  ["Process", "service-process"],
  ["What's Included", "service-details"],
  ["Call to Action", "service-cta"],
];

/**
 * label    : name used for the section layers + popup
 * slug     : unique id of this code contribution (NOT the menu slug)
 * target   : slug of the existing submenu page; targetIncludes = fallback word found in its slug/label
 * page     : content key (client: code-sections/service-pages/content/index.js)
 * popup    : { title, description, submitLabel } text of the audit request form
 */
export function servicePage({ label, slug, target, targetIncludes, page, popup: form }) {
  return definePage({
    label: `${label} sections`,
    slug,
    target,
    targetIncludes,
    build: ({ section, code, popup }) => ({
      sections: PARTS.map(([name, component]) => section(`${label} — ${name}`, { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white" }, [
        code({ component, values: { page } }, { anim: "none" }),
      ])),
      popups: [
        popup("audit-form", {
          id: "pixelgenix-shared-audit-form", name: `${label} Request`, size: "lg", radius: 24, overlay: 62,
          showClose: true, closeOnOverlay: true, anim: "zoomIn", oncePerSession: false,
        }, [
          section(`${label} request form`, { paddingY: 0, paddingX: 0, maxWidth: 900, bg: "white" }, [
            code({ component: "marketing-audit-popup", values: { service: label, ...form } }, { anim: "none" }),
          ]),
        ]),
      ],
    }),
  });
}
