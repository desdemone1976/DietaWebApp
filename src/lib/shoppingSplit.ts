const SKIP_PHRASE_PATTERNS = [
  /\bcon\b/i,
  /\ball[aoe]?\b/i,
  /\bagli\b/i,
  /\bai\b/i,
  /\bsenza\b/i,
  /\btipo\b/i,
  /\bin\s+(?:padella|forno|umido|bianco|olio|acqua|salsa|insalata)\b/i,
];

const ADJECTIVE_ONLY = new Set([
  'fresco',
  'fresca',
  'freschi',
  'fresche',
  'cotto',
  'cotta',
  'cotti',
  'cotte',
  'crudo',
  'cruda',
  'crudi',
  'crude',
  'grigliato',
  'grigliata',
  'grigliati',
  'grigliate',
  'bollito',
  'bollita',
  'bolliti',
  'bollite',
  'lesso',
  'lessa',
  'lessi',
  'lesse',
  'misto',
  'mista',
  'misti',
  'miste',
  'bio',
  'biologico',
  'biologica',
  'biologici',
  'biologiche',
  'integrale',
  'integrali',
  'light',
  'magro',
  'magra',
  'magri',
  'magre',
  'stagione',
  'piacere',
  'vapore',
]);

const SKIP_PAIR_TERMS = new Set(['sale', 'pepe']);

function capitalizeFirst(value: string): string {
  const clean = value.replace(/\s+/g, ' ').trim();
  if (!clean) return '';
  return clean.charAt(0).toUpperCase() + clean.slice(1);
}

/**
 * Splits compound Italian food labels like "Zucchine e fagiolini" or
 * "Carote, zucchine e finocchi" into individual food names so quantities
 * can be divided equally and merged with existing shopping list rows.
 */
export function splitCompoundFoodName(rawName: string): string[] {
  const trimmed = rawName.replace(/\s+/g, ' ').trim();
  if (!trimmed) return [];

  // Only attempt splitting if an explicit Italian conjunction "e" / "ed" is present
  if (!/\s+(?:e|ed)\s+/i.test(trimmed)) {
    return [trimmed];
  }

  // Skip prepared dish descriptions like "Petto di pollo con zucchine e patate"
  if (SKIP_PHRASE_PATTERNS.some((re) => re.test(trimmed))) {
    return [trimmed];
  }

  const rawParts = trimmed
    .split(/\s*,\s*|\s+(?:e|ed)\s+/i)
    .map((p) => p.trim())
    .filter(Boolean);

  if (rawParts.length < 2 || rawParts.length > 4) {
    return [trimmed];
  }

  for (const part of rawParts) {
    const lower = part.toLowerCase();
    if (part.length < 3) return [trimmed];
    if (/^\d/.test(part)) return [trimmed];
    if (ADJECTIVE_ONLY.has(lower)) return [trimmed];
    if (SKIP_PAIR_TERMS.has(lower)) return [trimmed];
  }

  return rawParts.map(capitalizeFirst);
}

export function normalizeShoppingKey(name: string, unit: string): string {
  return `${name.replace(/\s+/g, ' ').trim().toLowerCase()}|${unit.replace(/\s+/g, ' ').trim().toLowerCase()}`;
}

export function roundShoppingQty(qty: number): number {
  return Math.round(qty * 10) / 10;
}

export function isCompoundFoodName(name: string): boolean {
  return splitCompoundFoodName(name).length > 1;
}
