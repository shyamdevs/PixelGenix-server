import { paradeMenu } from "./paradePage.js";
import { forgeMenu } from "./forgePage.js";
import { apexMenu } from "./apexPage.js";
import { altitudeMenu } from "./altitudePage.js";
import { relayMenu } from "./relayPage.js";
import { shieldMenu } from "./shieldPage.js";
import { crmMenu } from "./crmPage.js";
import { softwareMenu } from "./softwarePage.js";
import { analyticsMenu } from "./analyticsPage.js";
import MenuConfig from "./models/MenuConfig.js";

// The whole menu (every page's content) is one MongoDB document, and every public request reads it.
// A few seconds of in-memory cache per server instance removes that repeated read; any write clears it at once.
const MENU_TTL = Number(process.env.MENU_CACHE_MS ?? 5000);
let cached = null;
let cachedAt = 0;
let inflight = null;

/** Return the complete editable navigation stored in MongoDB. */
export async function readMenu({ fresh = false } = {}) {
  if (!fresh && cached && Date.now() - cachedAt < MENU_TTL) return cached;
  if (!fresh && inflight) return inflight; // concurrent requests share one read
  inflight = MenuConfig.findOne({ key: "primary" })
    .select({ items: 1, _id: 0 })
    .lean()
    .then(config => { cached = paradeMenu(forgeMenu(apexMenu(altitudeMenu(relayMenu(shieldMenu(crmMenu(softwareMenu(analyticsMenu(config?.items ?? []))))))))); cachedAt = Date.now(); return cached; })
    .finally(() => { inflight = null; });
  return inflight;
}

/** Replace the navigation document in one MongoDB update. */
export async function writeMenu(menu) {
  const config = await MenuConfig.findOneAndUpdate(
    { key: "primary" },
    { $set: { items: menu } },
    {
      upsert: true,
      new: true,
      runValidators: true,
      setDefaultsOnInsert: true,
      projection: { items: 1, _id: 0 },
    }
  ).lean();

  cached = paradeMenu(forgeMenu(apexMenu(altitudeMenu(relayMenu(shieldMenu(crmMenu(softwareMenu(analyticsMenu(config?.items ?? [])))))))));
  cachedAt = Date.now();
  return cached;
}
