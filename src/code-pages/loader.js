import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath, pathToFileURL } from "node:url";
import { cleanDesign } from "../design/index.js";
import { buildDesign } from "./builders.js";

export const PAGES_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "pages");
export const slugify = value => String(value || "").toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 100);
export const hashOf = value => createHash("sha1").update(JSON.stringify(value)).digest("hex").slice(0, 16);

/** Files starting with "_" (like _example.js) are ignored, so they can be copied as a starting point. */
export async function listPageFiles() {
  const names = (await fs.readdir(PAGES_DIR).catch(() => [])).filter(name => name.endsWith(".js") && !name.startsWith("_") && !name.startsWith("."));
  return Promise.all(names.sort().map(async name => ({ name, mtime: (await fs.stat(path.join(PAGES_DIR, name))).mtimeMs })));
}

/** Imports every page file (re-importing when the file changed) and builds its cleaned design. */
export async function loadCodePages() {
  const pages = [], errors = [];
  for (const file of await listPageFiles()) {
    try {
      const mod = await import(`${pathToFileURL(path.join(PAGES_DIR, file.name)).href}?v=${file.mtime}`);
      const def = mod.default;
      if (!def || typeof def.build !== "function" || !def.label) throw new Error("export default definePage({ label, build }) is required");
      const slug = slugify(def.slug || def.label);
      const design = cleanDesign(buildDesign({ ...def, slug }));
      pages.push({ file: file.name, def: { ...def, slug }, design, hash: hashOf(design) });
    } catch (error) { errors.push(`${file.name}: ${error.message}`); console.error(`[code-pages] ${file.name}: ${error.message}`); }
  }
  return { pages, errors };
}
