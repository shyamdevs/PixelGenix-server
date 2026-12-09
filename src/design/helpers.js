import { randomUUID } from "node:crypto";

export const str = (value, max) => String(value ?? "").slice(0, max);
export const num = (value, min, max, fallback) => {
  const n = Number(value);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};
export const oneOf = (value, list, fallback) => (list.includes(value) ? value : fallback);
export const pid = value => String(value || "").replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 80);
export const hex = value => (/^#[0-9a-fA-F]{6}$/.test(String(value || "")) ? value : "");
export const uid = value => str(value || randomUUID(), 80).replace(/[^a-zA-Z0-9_-]/g, "") || randomUUID();
export const safeUrl = value => {
  const text = String(value || "").trim();
  return /^https?:\/\//i.test(text) || text.startsWith("/uploads/") ? text.slice(0, 2000) : "";
};
export const safeLink = value => {
  const text = String(value || "").trim();
  return /^https?:\/\//i.test(text) || (text.startsWith("/") && !text.startsWith("//")) ? text.slice(0, 1000) : "";
};
export const cleanMedia = (value, kind) => ({
  kind: kind || (value?.kind === "video" ? "video" : "image"),
  source: value?.source === "upload" ? "upload" : "url",
  url: safeUrl(value?.url),
});
export const cleanSpace = value => {
  const s = value && typeof value === "object" ? value : {};
  return { t: num(s.t, 0, 300, 0), r: num(s.r, 0, 300, 0), b: num(s.b, 0, 300, 0), l: num(s.l, 0, 300, 0) };
};
export const list = (value, max) => (Array.isArray(value) ? value.filter(item => item && typeof item === "object").slice(0, max) : []);

export const EASINGS = ["ease-out", "cubic-bezier(.22,1,.36,1)", "ease-in-out", "linear"];
export const PRESETS = ["none", "fadeIn", "fadeUp", "fadeDown", "slideLeft", "slideRight", "zoomIn", "blurIn", "flipUp", "wipe", "pullDown"];
export const HOVERS = ["none", "lift", "scale", "glow"];
export function cleanAnim(value = {}) {
  const a = value && typeof value === "object" ? value : {};
  return {
    preset: oneOf(a.preset, PRESETS, "none"), duration: num(a.duration, 100, 3000, 700), delay: num(a.delay, 0, 3000, 0),
    easing: oneOf(a.easing, EASINGS, EASINGS[1]), trigger: oneOf(a.trigger, ["scroll", "load"], "scroll"),
    once: a.once !== false, hover: oneOf(a.hover, HOVERS, "none"), hoverBg: hex(a.hoverBg), hoverFg: hex(a.hoverFg),
  };
}
