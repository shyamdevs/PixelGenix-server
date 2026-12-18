// Plans created before the "Online price" fields existed only have text like price "₹999" and the feature "5 template downloads per month".
// These helpers read the numbers from that text, so such plans can be bought without the admin re-typing anything.
// An explicit amount / download limit set in the admin always wins.
export function planAmount(plan) {
  if (Number(plan?.amount) > 0) return Number(plan.amount);
  const text = String(plan?.price || "");
  if (!/₹|rs\.?|inr/i.test(text) && !/^\s*[\d,]+(\.\d+)?\s*$/.test(text)) return 0; // "$16.50" and the like are not rupees
  const found = /([\d,]+(?:\.\d+)?)/.exec(text);
  const value = found ? Number(found[1].replace(/,/g, "")) : 0;
  return value > 0 && value <= 1_000_000 ? value : 0;
}
export function planLimit(plan) {
  if (Number(plan?.downloadLimit) > 0) return Number(plan.downloadLimit);
  for (const line of plan?.features || []) { const found = /(\d+)\s+template\s+downloads?/i.exec(line); if (found) return Number(found[1]); }
  return 0; // unlimited
}
export const planDays = plan => (Number(plan?.durationDays) > 0 ? Number(plan.durationDays) : 30);
