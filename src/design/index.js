import { str, num, oneOf, hex, uid, cleanMedia, cleanAnim, list, PRESETS } from "./helpers.js";
import { cleanBlock } from "./blocks.js";


function cleanSection(section) {
  const blocks = list(section.blocks, 80).map(block => {
    const clean = cleanBlock(block);
    return clean && { ...clean, anim: cleanAnim(block.anim) };
  }).filter(Boolean);
  return {
    id: uid(section.id), name: str(section.name || "Section", 100), enabled: section.enabled !== false,
    columns: num(section.columns, 1, 4, 1), gap: num(section.gap, 0, 120, 24), paddingY: num(section.paddingY, 0, 320, 80),
    maxWidth: num(section.maxWidth, 320, 2400, 1200), valign: oneOf(section.valign, ["start", "center"], "start"),
    bg: oneOf(section.bg, ["white", "soft", "navy", "brand", "custom"], "white"), customBg: hex(section.customBg) || "#ffffff",
    tone: oneOf(section.tone, ["dark", "light"], "dark"), bgImage: cleanMedia(section.bgImage), paddingX: num(section.paddingX, 0, 400, 32), minHeight: num(section.minHeight, 0, 1200, 0),
    overlay: num(section.overlay, 0, 90, 40), anim: cleanAnim(section.anim), stagger: num(section.stagger, 0, 600, 0), blocks,
  };
}

const cleanPopup = popup => ({
  id: uid(popup.id), name: str(popup.name || "Popup", 80), size: oneOf(popup.size, ["sm", "md", "lg", "xl", "full"], "md"),
  bg: hex(popup.bg) || "#ffffff", radius: num(popup.radius, 0, 48, 24), overlay: num(popup.overlay, 0, 90, 55),
  showClose: popup.showClose !== false, closeOnOverlay: popup.closeOnOverlay !== false, anim: oneOf(popup.anim, PRESETS, "zoomIn"),
  autoOpen: num(popup.autoOpen, 0, 120, 0), oncePerSession: popup.oncePerSession !== false, sections: list(popup.sections, 12).map(cleanSection),
});

/** Saved "image + design.md" import source (the parsed result lives in Design Studio sections). */
export const cleanImport = value => ({ image: cleanMedia(value?.image, "image"), md: str(value?.md, 80000) });

/** Whitelists every Design Studio value so only known, safe settings reach MongoDB. */
export function cleanDesign(value) {
  const design = value && typeof value === "object" ? value : {};
  return { version: 1, sections: list(design.sections, 40).map(cleanSection), popups: list(design.popups, 12).map(cleanPopup) };
}

/** Remembers which code file a page came from (and the design it had on import) so Design Studio edits are never overwritten. */
export const cleanCodeSource = value => (value && typeof value === "object" && value.hash ? { file: str(value.file, 120), hash: str(value.hash, 40) } : null);
