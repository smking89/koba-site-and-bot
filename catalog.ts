// The item catalogue shared by the dashboard and the public Kit Builder.
// `catalog.json` is generated from the user's Rust Console item database:
// 1,207 source rows, minus four rows whose shortnames contain spaces and
// therefore cannot be used in console kit commands.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

export type KitCatalogItem = {
  name: string;
  shortname: string;
  category: string;
  wear?: boolean;
  stack?: number;
  /** Local icon path, e.g. /assets/items/stone_hatchet.png. */
  image?: string;
};

type CatalogFile = {
  categories: { id: string; label: string }[];
  items: KitCatalogItem[];
};

const catalog = JSON.parse(
  readFileSync(fileURLToPath(new URL("./catalog.json", import.meta.url)), "utf8"),
) as CatalogFile;

export const KIT_CATEGORIES = catalog.categories;
export const KIT_CATALOG = catalog.items;

export const RUST_ITEMS = KIT_CATALOG.map((item) => item.name);
