/**
 * KOBA skin store: the master table of Rust Console skins.
 *
 * Staff keep it current from the staff dashboard (one at a time, or a CSV/JSON import), usually after the Thursday shop
 * rotation. There is no official API, so every entry is curated. The public store and the Kit Builder read the same list.
 *
 * Each skin belongs to a base item from the KOBA item catalogue (by shortname), which also decides its store category.
 */
import { randomUUID } from "node:crypto";

export const SKIN_GENERATIONS = ["both", "new", "old"] as const;
export type SkinGeneration = (typeof SKIN_GENERATIONS)[number];

export type SkinEntry = {
  id: string;
  /** The console catalog / skin ID used in game, when known. */
  skinId: string;
  name: string;
  /** Base item shortname from the KOBA catalogue, e.g. rifle.ak. */
  item: string;
  generation: SkinGeneration;
  /** YYYY-MM-DD, or "" when unknown. */
  releasedAt: string;
  /** YYYY-MM-DD of the last time it was in the in-game shop, or "". */
  lastSeenAt: string;
  /** https:// address, /uploads/ path or /skin-images/<id>.webp; empty shows the base item's picture. */
  image: string;
  tags: string[];
  hidden: boolean;
  createdAt: number;
  updatedAt: number;
  updatedBy: string;
};

/** The store's four browse categories, from the catalogue's finer ones. */
export const STORE_CATEGORIES = [
  { id: "weapons", label: "Weapons" },
  { id: "clothing", label: "Clothing" },
  { id: "tools", label: "Tools" },
  { id: "items", label: "Items" },
] as const;
export function storeCategory(catalogCategory: string) {
  if (catalogCategory === "weapons") return "weapons";
  if (catalogCategory === "clothing" || catalogCategory === "armor") return "clothing";
  if (catalogCategory === "tools") return "tools";
  return "items";
}

export class SkinError extends Error {}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const clean = (value: unknown, max: number) => String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
const date = (value: unknown, label: string) => {
  const text = clean(value, 10);
  if (!text) return "";
  if (!DATE.test(text) || Number.isNaN(Date.parse(`${text}T00:00:00Z`))) throw new SkinError(`${label} must be a date like 2026-11-26.`);
  return text;
};

type CatalogItem = { shortname: string; name: string; category: string; image?: string };

/** Checks and tidies one skin from a form or an import row. `existing` keeps the ID and creation time on an edit. */
export function normalizeSkin(input: any, catalog: Map<string, CatalogItem>, actor: string, existing?: SkinEntry, now = Date.now()): SkinEntry {
  const name = clean(input?.name, 80);
  if (!name) throw new SkinError("Give the skin a name.");
  const item = clean(input?.item ?? input?.base_item_shortname ?? input?.shortname, 48).toLowerCase();
  if (!catalog.has(item)) throw new SkinError(`"${item || "(empty)"}" is not an item in the KOBA catalogue. Use its shortname, like rifle.ak.`);
  const skinId = clean(input?.skinId ?? input?.skin_id ?? input?.catalog_id, 24);
  if (skinId && !/^\d{1,20}$/.test(skinId)) throw new SkinError("The skin ID must be numbers only.");
  const generationText = clean(input?.generation, 12).toLowerCase().replace(/[^a-z]/g, "");
  const generation = (({ newgen: "new", oldgen: "old", both: "both", new: "new", old: "old", "": "both" }) as Record<string, SkinGeneration>)[generationText];
  if (!generation) throw new SkinError("Generation must be both, new or old.");
  const image = clean(input?.image ?? input?.image_url, 500);
  if (image && !/^https:\/\/[^\s"'<>]+$/i.test(image) && !/^\/uploads\/[a-f0-9]{40}\.(?:png|jpg|webp|gif)$/.test(image) && !/^\/skin-images\/\d{1,20}\.webp$/.test(image)) {
    throw new SkinError("The picture must be an https:// address, an uploaded image or a /skin-images/ picture.");
  }
  const tags = (Array.isArray(input?.tags) ? input.tags : String(input?.tags ?? "").split(/[,;|]/))
    .map((tag: unknown) => clean(tag, 24).toLowerCase().replace(/^#/, ""))
    .filter(Boolean)
    .slice(0, 8);
  return {
    id: existing?.id ?? `sk-${randomUUID().slice(0, 12)}`,
    skinId,
    name,
    item,
    generation,
    releasedAt: date(input?.releasedAt ?? input?.release_date ?? input?.released, "Release date"),
    lastSeenAt: date(input?.lastSeenAt ?? input?.last_seen_date ?? input?.last_seen, "Last seen"),
    image,
    tags: [...new Set(tags)] as string[],
    hidden: Boolean(input?.hidden === true || input?.hidden === "true"),
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
    updatedBy: clean(actor, 60),
  };
}

/** Splits one CSV line, honouring "quoted, values" and "" escapes. */
function csvLine(line: string) {
  const out: string[] = [];
  let value = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quoted) {
      if (char === '"' && line[index + 1] === '"') {
        value += '"';
        index += 1;
      } else if (char === '"') quoted = false;
      else value += char;
    } else if (char === '"') quoted = true;
    else if (char === ",") {
      out.push(value);
      value = "";
    } else value += char;
  }
  out.push(value);
  // Undo the ' that the staff export puts in front of cells a spreadsheet would treat as formulas.
  return out.map((cell) => cell.trim().replace(/^'(?=[=+\-@])/, ""));
}

/** Rows from a JSON array or a CSV with a header row (name, item, skin_id, generation, release_date, last_seen_date, image, tags). */
export function parseSkinImport(text: string): any[] {
  const source = String(text ?? "").trim();
  if (!source) throw new SkinError("The import is empty.");
  if (source.startsWith("[") || source.startsWith("{")) {
    let parsed: any;
    try {
      parsed = JSON.parse(source);
    } catch {
      throw new SkinError("That JSON could not be read.");
    }
    const rows = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.skins) ? parsed.skins : null;
    if (!rows) throw new SkinError("The JSON must be a list of skins, or { \"skins\": [...] }.");
    return rows;
  }
  // Lines starting with # are notes (the template's examples), never skins.
  const lines = source.split(/\r?\n/).filter((line) => line.trim() && !line.trim().startsWith("#"));
  if (!lines.length) throw new SkinError("The CSV has no header row.");
  const header = csvLine(lines[0]).map((cell) => cell.toLowerCase().replace(/\s+/g, "_"));
  if (!header.includes("name")) throw new SkinError("The CSV needs a header row with at least name and item.");
  if (lines.length < 2) throw new SkinError("The CSV has a header row but no skins. Lines starting with # are examples and are skipped.");
  return lines.slice(1).map((line) => Object.fromEntries(csvLine(line).map((cell, index) => [header[index] ?? `col${index}`, cell])));
}

/** What the public store and the Kit Builder see. */
export function publicSkin(entry: SkinEntry, catalog: Map<string, CatalogItem>) {
  const base = catalog.get(entry.item);
  return {
    id: entry.id,
    skinId: entry.skinId,
    name: entry.name,
    item: entry.item,
    itemName: base?.name ?? entry.item,
    category: storeCategory(base?.category ?? ""),
    generation: entry.generation,
    releasedAt: entry.releasedAt,
    lastSeenAt: entry.lastSeenAt,
    image: entry.image || base?.image || "",
    ownImage: Boolean(entry.image),
    tags: entry.tags,
  };
}
