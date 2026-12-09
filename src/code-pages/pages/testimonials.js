// Testimonials are now part of the complete Digital Marketing overview code section.
// Keep this no-op contribution file for backward compatibility with existing deployments.
import { definePage } from "../builders.js";

export default definePage({
  label: "Testimonials (included in Digital Marketing overview)",
  slug: "testimonials",
  target: "digital-market",
  build: () => ({ sections: [], popups: [] }),
});
