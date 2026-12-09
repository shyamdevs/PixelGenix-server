import MenuConfig from "./models/MenuConfig.js";

/** Return the complete editable navigation stored in MongoDB. */
export async function readMenu() {
  const config = await MenuConfig.findOne({ key: "primary" })
    .select({ items: 1, _id: 0 })
    .lean();
  return config?.items ?? [];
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

  return config?.items ?? [];
}
