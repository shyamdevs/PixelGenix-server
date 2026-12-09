// Small "page DSL" for pages written in code. It builds exactly the same JSON that Design Studio saves,
// so a code page can be opened, edited, re-ordered and re-designed visually after it is imported.
const NO_SPACE = { t: 0, r: 0, b: 0, l: 0 };
const mediaOf = (value, kind = "image") => (typeof value === "string"
  ? { kind, source: "url", url: value } : { kind, source: "url", url: "", ...(value || {}) });
export const anim = (preset = "none") => ({ preset, duration: 700, delay: 0, easing: "cubic-bezier(.22,1,.36,1)", trigger: "scroll", once: true, hover: "none", hoverBg: "", hoverFg: "" });

const DEFAULTS = {
  heading: () => ({ text: "Your heading goes here", level: "h2", size: 48, align: "left", weight: 800, color: "" }),
  text: () => ({ text: "", size: 17, align: "left", color: "", maxWidth: 720 }),
  image: () => ({ media: mediaOf(""), alt: "", radius: 20, height: "auto", fit: "cover", shadow: true, width: 100, align: "center" }),
  video: () => ({ media: mediaOf("", "video"), radius: 20, height: "auto", fit: "cover", width: 100, align: "center" }),
  button: () => ({ label: "Get started", href: "/", variant: "solid", align: "left", newTab: false, fontSize: 14, padX: 24, padY: 12, radius: 12, height: 0, width: 0, fullWidth: false, arrow: true, bg: "", fg: "", hoverBg: "", hoverFg: "" }),
  spacer: () => ({ height: 48 }),
  divider: () => ({}),
  badge: () => ({ text: "HOW WE WORK", align: "center", color: "", bg: "" }),
  steps: () => ({ cols: 3, shape: "square", showTag: true, items: [] }),
  quote: () => ({ text: "", author: "" }),
  cards: () => ({ cols: 3, imgFit: "cover", imgHeight: 176, imgPosition: "center", imgBg: "", imgPad: 0, items: [] }),
  code: () => ({ component: "", values: {} }),
  stats: () => ({ countUp: true, countDuration: 2000, items: [] }),
};

/** Creates the builder functions for one page. Ids are deterministic (slug + counter) so re-runs give the same JSON. */
export function createKit(slug) {
  let n = 0;
  const id = kind => `${slug}-${kind}-${++n}`;
  const popupRef = key => `${slug}-popup-${key}`;
  const fixItems = (type, items = []) => items.map(entry => {
    const { popup, ...rest } = entry;
    const out = { id: id("item"), ...rest, ...(popup ? { popupId: popupRef(popup) } : {}) };
    if (type === "cards") out.media = mediaOf(entry.media);
    return out;
  });
  const block = type => (props = {}, opts = {}) => {
    const merged = { ...DEFAULTS[type](), ...props };
    if (props.media !== undefined) merged.media = mediaOf(props.media, type === "video" ? "video" : "image");
    if (Array.isArray(props.items)) merged.items = fixItems(type, props.items);
    return { id: id(type), type, col: opts.col ?? 0, space: { ...NO_SPACE, ...opts.space },
      ...(opts.popup ? { popupId: popupRef(opts.popup) } : {}), props: merged, anim: anim(opts.anim ?? "fadeUp") };
  };
  const section = (name = "Section", over = {}, blocks = []) => ({
    id: id("section"), name, enabled: true, columns: 1, gap: 24, paddingY: 80, paddingX: 32, minHeight: 0, maxWidth: 1200,
    valign: "start", bg: "white", customBg: "#ffffff", tone: "dark", overlay: 40, stagger: 0, ...over,
    bgImage: mediaOf(over.bgImage), anim: anim(over.anim ?? "none"), blocks,
  });
  const popup = (key, over = {}, sections = []) => ({
    id: popupRef(key), name: key, size: "md", bg: "#ffffff", radius: 24, overlay: 55, showClose: true,
    closeOnOverlay: true, anim: "zoomIn", autoOpen: 0, oncePerSession: true, ...over, sections,
  });
  const kit = { section, popup, popupRef };
  Object.keys(DEFAULTS).forEach(type => { kit[type] = block(type); });
  return kit;
}

/** Marks a file in code-pages/pages as a page. */
export const definePage = definition => definition;

/** Runs a page definition and returns the raw design JSON (sections + popups). */
export function buildDesign(definition) {
  const out = definition.build(createKit(definition.slug));
  const sections = Array.isArray(out) ? out : out?.sections || [];
  return { version: 1, sections, popups: Array.isArray(out) ? [] : out?.popups || [] };
}
