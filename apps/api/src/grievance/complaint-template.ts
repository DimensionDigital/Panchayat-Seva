import {
  blocks,
  districts,
  gramPanchayats,
  grievanceCategories,
  villages,
  type GrievanceCategory,
} from "../demo/synthetic-data";

export type TemplateField =
  | "category"
  | "district"
  | "block"
  | "gp"
  | "village"
  | "description";

export interface ParsedComplaintTemplate {
  category?: GrievanceCategory;
  districtId?: string;
  blockId?: string;
  gpId?: string;
  villageId?: string;
  districtName?: string;
  blockName?: string;
  gpName?: string;
  villageName?: string;
  description?: string;
  missing: TemplateField[];
  ambiguous: TemplateField[];
  invalid: TemplateField[];
}

export function cleanPlaceName(raw: string): string {
  return raw.replace(/\s+/g, " ").trim();
}

const FIELD_ALIASES: Record<TemplateField, string[]> = {
  category: ["category", "complaint category", "ଶ୍ରେଣୀ", "ଅଭିଯୋଗ ଶ୍ରେଣୀ"],
  district: ["district", "ଜିଲ୍ଲା"],
  block: ["block", "ବ୍ଲକ"],
  gp: ["gram panchayat", "panchayat", "gp", "ଗ୍ରାମ ପଞ୍ଚାୟତ", "ପଞ୍ଚାୟତ"],
  village: ["village", "ଗାଁ", "ଗ୍ରାମ"],
  description: ["description", "problem", "complaint", "ବିବରଣୀ", "ସମସ୍ୟା"],
};

const CATEGORY_ALIASES: Record<GrievanceCategory, string[]> = {
  drinking_water: ["drinking water", "water", "ପାନୀୟ ଜଳ", "ଜଳ"],
  rural_infrastructure: ["rural infrastructure", "infrastructure", "road", "ଗ୍ରାମୀଣ ଭିତ୍ତିଭୂମି", "ରାସ୍ତା"],
  scheme_complaint: ["scheme complaint", "scheme", "ଯୋଜନା ଅଭିଯୋଗ", "ଯୋଜନା"],
  sanitation: ["sanitation", "drain", "ପରିମଳ", "ନାଳ"],
  other: ["other", "ଅନ୍ୟ"],
};

function normalize(value: string): string {
  return value
    .normalize("NFKC")
    .toLowerCase()
    .replace(/[:：]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractLabeledFields(text: string): Partial<Record<TemplateField, string>> {
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const found: Partial<Record<TemplateField, string>> = {};
  let current: TemplateField | undefined;
  const buffer: string[] = [];

  const flush = () => {
    if (!current) return;
    const value = buffer.join("\n").trim();
    if (value) found[current] = value;
    buffer.length = 0;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (!line) {
      if (current === "description") buffer.push("");
      continue;
    }
    const matched = matchLabelLine(line);
    if (matched) {
      flush();
      current = matched.field;
      if (matched.value) buffer.push(matched.value);
      continue;
    }
    if (current) buffer.push(line);
  }
  flush();
  return found;
}

function matchLabelLine(line: string): { field: TemplateField; value: string } | null {
  const normalized = normalize(line);
  for (const field of Object.keys(FIELD_ALIASES) as TemplateField[]) {
    for (const alias of FIELD_ALIASES[field]) {
      const prefix = normalize(alias);
      if (normalized === prefix) return { field, value: "" };
      if (normalized.startsWith(`${prefix} `) || normalized.startsWith(`${prefix}-`)) {
        return { field, value: line.slice(alias.length).replace(/^[\s:：-]+/, "").trim() };
      }
    }
  }
  return null;
}

function matchCategory(raw: string | undefined): GrievanceCategory | "ambiguous" | undefined {
  if (!raw?.trim()) return undefined;
  const needle = normalize(raw);
  const hits = (grievanceCategories as readonly GrievanceCategory[]).filter((id) =>
    CATEGORY_ALIASES[id].some((alias) => needle === normalize(alias) || needle.includes(normalize(alias))),
  );
  if (hits.length === 1) return hits[0];
  if (hits.length > 1) return "ambiguous";
  return undefined;
}

export function resolvePlace<T extends { id: string; nameEn: string; nameOr: string; listTitleEn?: string; listTitleOr?: string }>(
  raw: string | undefined,
  items: T[],
): { id?: string; name?: string; status: "ok" | "missing" | "ambiguous" | "invalid" } {
  const name = cleanPlaceName(raw ?? "");
  if (!name) return { status: "missing" };
  if (name.length < 2 || name.length > 80) return { status: "invalid", name };
  const needle = normalize(name);
  const hits = items.filter((item) => {
    const candidates = [item.nameEn, item.nameOr, item.listTitleEn, item.listTitleOr]
      .filter(Boolean)
      .map((value) => normalize(String(value)));
    return candidates.some((value) => value === needle || value.includes(needle) || needle.includes(value));
  });
  if (hits.length === 1) return { id: hits[0].id, name, status: "ok" };
  if (hits.length > 1) return { name, status: "ambiguous" };
  return { name, status: "ok" };
}

/** Deterministic labeled-template parser. Catalog IDs are attached only on a unique match. */
export function parseComplaintTemplate(text: string): ParsedComplaintTemplate {
  const labeled = extractLabeledFields(text);
  const missing: TemplateField[] = [];
  const ambiguous: TemplateField[] = [];
  const invalid: TemplateField[] = [];

  const categoryMatch = matchCategory(labeled.category);
  let category: GrievanceCategory | undefined;
  if (!labeled.category?.trim()) missing.push("category");
  else if (categoryMatch === "ambiguous") ambiguous.push("category");
  else if (!categoryMatch) invalid.push("category");
  else category = categoryMatch;

  const district = resolvePlace(labeled.district, districts);
  let districtId: string | undefined;
  let districtName: string | undefined;
  if (district.status === "missing") missing.push("district");
  else if (district.status === "ambiguous") ambiguous.push("district");
  else if (district.status === "invalid") invalid.push("district");
  else {
    districtId = district.id;
    districtName = district.name;
  }

  const blockPool = districtId ? blocks.filter((item) => item.districtId === districtId) : [];
  const block = resolvePlace(labeled.block, blockPool);
  let blockId: string | undefined;
  let blockName: string | undefined;
  if (block.status === "missing") missing.push("block");
  else if (block.status === "ambiguous") ambiguous.push("block");
  else if (block.status === "invalid") invalid.push("block");
  else {
    blockId = block.id;
    blockName = block.name;
  }

  const gpPool = blockId ? gramPanchayats.filter((item) => item.blockId === blockId) : [];
  const gp = resolvePlace(labeled.gp, gpPool);
  let gpId: string | undefined;
  let gpName: string | undefined;
  if (gp.status === "missing") missing.push("gp");
  else if (gp.status === "ambiguous") ambiguous.push("gp");
  else if (gp.status === "invalid") invalid.push("gp");
  else {
    gpId = gp.id;
    gpName = gp.name;
  }

  const villagePool = gpId ? villages.filter((item) => item.gramPanchayatId === gpId) : [];
  const village = resolvePlace(labeled.village, villagePool);
  let villageId: string | undefined;
  let villageName: string | undefined;
  if (village.status === "missing") missing.push("village");
  else if (village.status === "ambiguous") ambiguous.push("village");
  else if (village.status === "invalid") invalid.push("village");
  else {
    villageId = village.id;
    villageName = village.name;
  }

  const description = labeled.description?.trim();
  if (!description || description.length < 15) missing.push("description");
  else if (description.length > 800) invalid.push("description");

  return {
    category,
    districtId,
    blockId,
    gpId,
    villageId,
    districtName,
    blockName,
    gpName,
    villageName,
    description: description && description.length >= 15 && description.length <= 800 ? description : undefined,
    missing,
    ambiguous,
    invalid,
  };
}

export function firstTemplateProblem(parsed: ParsedComplaintTemplate): TemplateField | null {
  return parsed.invalid[0] ?? parsed.ambiguous[0] ?? parsed.missing[0] ?? null;
}
