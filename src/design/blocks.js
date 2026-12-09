import { str, num, oneOf, hex, uid, pid, safeLink, cleanMedia, cleanSpace, list } from "./helpers.js";

const align = v => oneOf(v, ["left", "center", "right"], "left");
const height = v => (String(v) === "auto" ? "auto" : String(num(v, 60, 1000, 320)));
const items = (value, max, fn) => list(value, max).map(item => ({ id: uid(item.id), ...fn(item) }));

const buttonSize = p => ({
  fontSize: num(p.fontSize, 10, 32, 14), padX: num(p.padX, 0, 160, p.variant === "ghost" ? 4 : 24), padY: num(p.padY, 0, 80, 12),
  radius: num(p.radius, 0, 60, 12), height: num(p.height, 0, 200, 0), width: num(p.width, 0, 900, 0), fullWidth: Boolean(p.fullWidth),
});

const cardLook = p => ({ cardBg: hex(p.cardBg), hoverFx: oneOf(p.hoverFx, ["none", "lift", "scale", "glow"], "lift"), hoverBg: hex(p.hoverBg), hoverFg: hex(p.hoverFg), hoverBadge: hex(p.hoverBadge) });

/** Values of a React+Tailwind "code section": only plain text, numbers, booleans and media objects are stored. */
const codeValues = value => Object.fromEntries(Object.entries(value && typeof value === "object" ? value : {}).slice(0, 60).map(([key, v]) => [pid(key).slice(0, 40),
  typeof v === "boolean" ? v : typeof v === "number" && Number.isFinite(v) ? v : typeof v === "string" ? str(v, 4000) : v && typeof v === "object" ? cleanMedia(v) : null]).filter(([key, v]) => key && v !== null));

const FIELD_TYPES = ["text", "email", "tel", "textarea", "select", "checkbox"];
const formField = i => {
  const type = oneOf(i.type, FIELD_TYPES, "text");
  return { label: str(i.label, 100) || "Field", type, placeholder: str(i.placeholder, 160), required: Boolean(i.required), half: Boolean(i.half),
    options: type === "select" ? (Array.isArray(i.options) ? i.options : []).slice(0, 30).map(o => str(o, 100).trim()).filter(Boolean) : [] };
};

const cleaners = {
  form: p => ({ formName: str(p.formName, 100) || "Contact form", submitLabel: str(p.submitLabel, 60) || "Send message", successTitle: str(p.successTitle, 120), successText: str(p.successText, 400),
    showLabels: p.showLabels !== false, cols: num(p.cols, 1, 2, 1), radius: num(p.radius, 0, 40, 12), btnBg: hex(p.btnBg), btnFg: hex(p.btnFg), btnFull: p.btnFull !== false,
    fieldBg: hex(p.fieldBg), fieldFg: hex(p.fieldFg), fieldBorder: hex(p.fieldBorder), labelColor: hex(p.labelColor), btnAlign: align(p.btnAlign),
    items: items(p.items, 20, formField) }),
  code: p => ({ component: pid(p.component), values: codeValues(p.values) }),
  heading: p => ({ text: str(p.text, 500), level: oneOf(p.level, ["h1", "h2", "h3", "h4"], "h2"), size: num(p.size, 16, 110, 48), align: align(p.align), weight: num(p.weight, 400, 900, 800), color: hex(p.color) }),
  text: p => ({ text: str(p.text, 6000), size: num(p.size, 12, 30, 17), align: align(p.align), color: hex(p.color), maxWidth: num(p.maxWidth, 280, 1400, 720) }),
  image: p => ({ media: cleanMedia(p.media), alt: str(p.alt, 200), radius: num(p.radius, 0, 60, 20), height: height(p.height), fit: oneOf(p.fit, ["cover", "contain", "fill"], "cover"), shadow: p.shadow !== false, width: num(p.width, 20, 100, 100), align: oneOf(p.align, ["left", "center", "right"], "center") }),
  video: p => ({ media: cleanMedia(p.media), radius: num(p.radius, 0, 60, 20), height: height(p.height), fit: oneOf(p.fit, ["cover", "contain", "fill"], "cover"), width: num(p.width, 20, 100, 100), align: oneOf(p.align, ["left", "center", "right"], "center") }),
  button: p => ({ ...buttonSize(p), arrow: p.arrow !== false, bg: hex(p.bg), fg: hex(p.fg), hoverBg: hex(p.hoverBg), hoverFg: hex(p.hoverFg), label: str(p.label, 80), href: safeLink(p.href), variant: oneOf(p.variant, ["solid", "outline", "ghost"], "solid"), align: align(p.align), newTab: Boolean(p.newTab) }),
  spacer: p => ({ height: num(p.height, 0, 400, 48) }),
  divider: () => ({}),
  badge: p => ({ text: str(p.text, 80), align: align(p.align), color: hex(p.color), bg: hex(p.bg) }),
  steps: p => ({ ...cardLook(p), cols: num(p.cols, 1, 4, 3), shape: oneOf(p.shape, ["square", "circle"], "square"), showTag: p.showTag !== false, items: items(p.items, 12, i => ({ number: str(i.number, 6), tag: str(i.tag, 40), title: str(i.title, 120), text: str(i.text, 700), color: hex(i.color), hoverColor: hex(i.hoverColor), numColor: hex(i.numColor), tagColor: hex(i.tagColor), popupId: pid(i.popupId) })) }),
  quote: p => ({ text: str(p.text, 800), author: str(p.author, 100) }),
  cards: p => ({ ...cardLook(p), cols: num(p.cols, 1, 4, 3), imgFit: oneOf(p.imgFit, ["cover", "contain", "fill"], "cover"), imgHeight: num(p.imgHeight, 0, 800, 176), imgPosition: oneOf(p.imgPosition, ["center", "top", "bottom", "left", "right"], "center"), imgBg: hex(p.imgBg), imgPad: num(p.imgPad, 0, 80, 0), items: items(p.items, 24, i => ({ fit: oneOf(i.fit, ["", "cover", "contain", "fill"], ""), title: str(i.title, 120), text: str(i.text, 700), href: safeLink(i.href), popupId: pid(i.popupId), media: cleanMedia(i.media) })) }),
  stats: p => ({ countUp: p.countUp !== false, countDuration: num(p.countDuration, 300, 8000, 2000), items: items(p.items, 8, i => ({ value: str(i.value, 30), label: str(i.label, 80) })) }),
};

export function cleanBlock(block) {
  const type = Object.hasOwn(cleaners, block.type) ? block.type : null;
  if (!type) return null;
  const props = block.props && typeof block.props === "object" ? block.props : {};
  return { id: uid(block.id), type, col: num(block.col, 0, 3, 0), space: cleanSpace(block.space), popupId: pid(block.popupId), props: cleaners[type](props) };
}
