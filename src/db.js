import "dotenv/config";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import mongoose from "mongoose";
import MenuConfig from "./models/MenuConfig.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const seedFile = path.resolve(here, "../data/menu.json");

/** Connect to MongoDB and seed the initial navigation once for a new database. */
export async function connectDatabase() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error(
      "MONGODB_URI is missing. Add your local MongoDB or MongoDB Atlas connection string to server/.env."
    );
  }

  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  console.log(`MongoDB connected: ${mongoose.connection.name}`);

  const existingConfig = await MenuConfig.exists({ key: "primary" });
  if (!existingConfig) {
    const seed = JSON.parse(await fs.readFile(seedFile, "utf8"));
    await MenuConfig.create({ key: "primary", items: seed });
    console.log(`Seeded ${seed.length} top-level menu entries into MongoDB.`);
  }
}
