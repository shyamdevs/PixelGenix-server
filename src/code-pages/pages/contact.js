// Contact Us page, written as a code page (same idea as the About Us page).
// On server start it is injected into the admin page whose slug/name contains "contact" (usually "Contact Us"),
// and it becomes a section in Admin > Contact Us > Design Studio. Visual edits are kept on later syncs.
// The "What is it about?" options come from the "What is it about? options" tab of that page, not from this file.
import { definePage } from "../builders.js";

export default definePage({
  label: "Contact Us page",
  slug: "contact-us-page",
  target: "contact-us",       // exact slug if it exists ...
  targetIncludes: "contact",  // ... otherwise the first menu/page whose slug or name contains "contact"
  build: ({ section, code }) => ({
    sections: [
      section("Contact — 3D handshake hero", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white", anim: "none" }, [
        code({ component: "contact-hero" }, { anim: "none" }),
      ]),
      section("Contact — Contact desk", { paddingY: 0, paddingX: 0, maxWidth: 2400, bg: "white", anim: "none" }, [
        code({ component: "contact-desk" }, { anim: "none" }),
      ]),
    ],
    popups: [],
  }),
});
