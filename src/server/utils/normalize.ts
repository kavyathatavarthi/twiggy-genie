export const VALID_DIETS = ['veg', 'jain', 'eggetarian', 'nonveg'] as const;
export type DietType = (typeof VALID_DIETS)[number];

const ALLERGEN_ALIASES: Record<string, string> = {
  peanut: 'peanut',
  peanuts: 'peanut',
  groundnut: 'peanut',
  groundnuts: 'peanut',
  tree_nut: 'tree_nut',
  'tree nut': 'tree_nut',
  'tree nuts': 'tree_nut',
  treenut: 'tree_nut',
  treenuts: 'tree_nut',
  almond: 'tree_nut',
  almonds: 'tree_nut',
  cashew: 'tree_nut',
  cashews: 'tree_nut',
  walnut: 'tree_nut',
  walnuts: 'tree_nut',
  pistachio: 'tree_nut',
  nuts: 'tree_nut',
  dairy: 'dairy',
  milk: 'dairy',
  lactose: 'dairy',
  cheese: 'dairy',
  paneer: 'dairy',
  butter: 'dairy',
  ghee: 'dairy',
  gluten: 'gluten',
  wheat: 'gluten',
  soy: 'soy',
  soya: 'soy',
  soybean: 'soy',
  egg: 'egg',
  eggs: 'egg',
  shellfish: 'shellfish',
  'shell fish': 'shellfish',
  prawn: 'shellfish',
  prawns: 'shellfish',
  shrimp: 'shellfish',
  crab: 'shellfish',
  lobster: 'shellfish',
};

const CITY_ALIASES: Record<string, string> = {
  bengaluru: 'Bengaluru',
  bangalore: 'Bengaluru',
  blr: 'Bengaluru',
  mumbai: 'Mumbai',
  bombay: 'Mumbai',
  bom: 'Mumbai',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  ncr: 'Delhi',
  hyderabad: 'Hyderabad',
  hyd: 'Hyderabad',
  chennai: 'Chennai',
  madras: 'Chennai',
  pune: 'Pune',
};

export function normalizeAllergen(raw: string): string {
  const cleaned = raw.trim().toLowerCase().replace(/[-]+/g, ' ');
  return ALLERGEN_ALIASES[cleaned] ?? ALLERGEN_ALIASES[cleaned.replace(/\s+/g, '_')] ?? cleaned.replace(/\s+/g, '_');
}

export function normalizeAllergens(rawList: string[]): string[] {
  const set = new Set<string>();
  for (const item of rawList) {
    if (typeof item === 'string' && item.trim()) {
      set.add(normalizeAllergen(item));
    }
  }
  return Array.from(set).sort();
}

export function normalizeCity(raw?: string | null): string {
  if (!raw || !raw.trim()) return 'Bengaluru';
  const key = raw.trim().toLowerCase();
  return CITY_ALIASES[key] ?? raw.trim();
}

export function normalizeDiet(raw?: string | null): DietType {
  if (!raw) return 'nonveg';
  const key = raw.trim().toLowerCase();
  if (key === 'veg' || key === 'vegetarian' || key === 'pure veg') return 'veg';
  if (key === 'jain') return 'jain';
  if (key === 'eggetarian' || key === 'egg' || key === 'eggitarian') return 'eggetarian';
  if (key === 'nonveg' || key === 'non-veg' || key === 'non veg' || key === 'nonvegetarian') return 'nonveg';
  return 'nonveg';
}

export function parseAllergensJson(jsonStr: string | null | undefined): string[] | null {
  if (jsonStr == null || jsonStr === '') return null;
  try {
    const parsed = JSON.parse(jsonStr);
    if (!Array.isArray(parsed)) return null;
    return normalizeAllergens(parsed.filter((x): x is string => typeof x === 'string'));
  } catch {
    return null;
  }
}

