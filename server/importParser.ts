import crypto from 'node:crypto';
import type {
  BodyMeasurement,
  DietDay,
  DietFood,
  DietMeal,
  DietPlan,
  FoodAlternative,
  FoodCategory,
  Recipe,
  RecipeIngredient,
} from '../src/types/diet.ts';

const VALID_CATEGORIES: FoodCategory[] = [
  'Ortofrutta',
  'Carne e Pesce',
  'Latticini e Uova',
  'Cereali e Pane',
  'Legumi e Dispensa',
  'Grassi e Frutta Secca',
  'Altro',
];

const FALLBACK_IMAGES: Record<string, string> = {
  colazione: '/src/assets/images/meal_colazione_bowl_1797966683992.jpg',
  spuntino: '/src/assets/images/meal_spuntino_avocado_1797966685777.jpg',
  merenda: '/src/assets/images/meal_colazione_bowl_1797966683992.jpg',
  pranzo: '/src/assets/images/meal_pranzo_pollo_1797966686058.jpg',
  cena: '/src/assets/images/meal_cena_salmone_1797966685674.jpg',
};

function makeId(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(4).toString('hex')}`;
}

function asString(value: unknown, fallback = '', maxLen = 250): string {
  if (typeof value !== 'string') return fallback;
  return value.trim().slice(0, maxLen);
}

function asNumber(value: unknown, fallback = 0): number {
  const num = Number(value);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round(num * 100) / 100;
}

function sanitizeImageUrl(url: unknown, mealType: string, title: string): string {
  if (typeof url === 'string') {
    const trimmed = url.trim();
    if (trimmed.startsWith('/src/assets/images/')) {
      return trimmed;
    }
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        return trimmed;
      }
    } catch {
      // ignore invalid URL and choose culinary fallback below
    }
  }
  const haystack = `${mealType} ${title}`.toLowerCase();
  if (haystack.includes('pasta') || haystack.includes('penne') || haystack.includes('farro')) {
    return '/src/assets/images/meal_pranzo_pasta_1797966685938.jpg';
  }
  if (haystack.includes('zuppa') || haystack.includes('vellutata') || haystack.includes('ceci') || haystack.includes('lenticch')) {
    return '/src/assets/images/meal_cena_zuppa_1797966685873.jpg';
  }
  if (haystack.includes('salmone') || haystack.includes('pesce') || haystack.includes('orata')) {
    return '/src/assets/images/meal_cena_salmone_1797966685674.jpg';
  }
  if (haystack.includes('avocado') || haystack.includes('toast') || haystack.includes('uov')) {
    return '/src/assets/images/meal_spuntino_avocado_1797966685777.jpg';
  }
  if (haystack.includes('yogurt') || haystack.includes('colazion') || haystack.includes('porridge') || haystack.includes('avena')) {
    return '/src/assets/images/meal_colazione_bowl_1797966683992.jpg';
  }
  if (haystack.includes('pollo') || haystack.includes('riso') || haystack.includes('tacchino')) {
    return '/src/assets/images/meal_pranzo_pollo_1797966686058.jpg';
  }
  const key = mealType.toLowerCase();
  return FALLBACK_IMAGES[key] ?? '/src/assets/images/meal_pranzo_pollo_1797966686058.jpg';
}

export function inferCategory(name: string, provided?: unknown): FoodCategory {
  if (typeof provided === 'string') {
    const exact = VALID_CATEGORIES.find((c) => c.toLowerCase() === provided.trim().toLowerCase());
    if (exact) return exact;
  }
  const n = name.toLowerCase();
  if (/pollo|tacchino|salmone|merluzzo|orata|tonno|sgombro|bresaola|carne|pesce|manzo|vitello|gamber/.test(n)) {
    return 'Carne e Pesce';
  }
  if (/yogurt|skyr|ricotta|uov|album|latte|feta|fiocchi di latte|parmigiano|mozzarella|formagg/.test(n)) {
    return 'Latticini e Uova';
  }
  if (/riso|pasta|penne|fusilli|pane|avena|farro|quinoa|gallette|fette|segale|orzo|patat/.test(n)) {
    return 'Cereali e Pane';
  }
  if (/ceci|lenticch|fagioli|tofu|hummus|piselli|tempeh|soia/.test(n)) {
    return 'Legumi e Dispensa';
  }
  if (/olio|noc|mandorl|pinol|arachid|semi|burro di|nocciole/.test(n)) {
    return 'Grassi e Frutta Secca';
  }
  if (/pomodor|zucchin|asparag|broccol|melanzan|insalat|avocado|mela|kiwi|lampon|mirtill|frutti|banana|verdur|spinaci|limon|carot/.test(n)) {
    return 'Ortofrutta';
  }
  return 'Altro';
}

function getObj(val: unknown): Record<string, unknown> | null {
  return val && typeof val === 'object' && !Array.isArray(val) ? (val as Record<string, unknown>) : null;
}

function pick(obj: Record<string, unknown>, keys: string[]): unknown {
  for (const key of keys) {
    if (key in obj && obj[key] !== undefined && obj[key] !== null) {
      return obj[key];
    }
  }
  return undefined;
}

function parseMacro(obj: Record<string, unknown>) {
  const nested = getObj(pick(obj, ['macro', 'macros', 'valori_nutrizionali', 'nutrienti']));
  const src = nested ?? obj;
  const protein = asNumber(pick(src, ['protein', 'proteine', 'prot', 'p', 'protein_g']), 0);
  const carbs = asNumber(pick(src, ['carbs', 'carboidrati', 'carb', 'c', 'carbs_g']), 0);
  const fat = asNumber(pick(src, ['fat', 'grassi', 'lipidi', 'f', 'fat_g']), 0);
  const rawKcal = pick(src, ['kcal', 'calorie', 'calories', 'cal']);
  const kcal = rawKcal !== undefined ? asNumber(rawKcal, 0) : Math.round(protein * 4 + carbs * 4 + fat * 9);
  return { kcal, protein, carbs, fat };
}

function parseAlternative(raw: unknown): FoodAlternative | null {
  const obj = getObj(raw);
  if (!obj) return null;
  const name = asString(pick(obj, ['name', 'nome', 'alimento', 'food']), '', 160);
  if (!name) return null;
  const macros = parseMacro(obj);
  return {
    id: makeId('alt'),
    name,
    category: inferCategory(name, pick(obj, ['category', 'categoria', 'reparto'])),
    quantity: asNumber(pick(obj, ['quantity', 'quantita', 'quantità', 'qty', 'grammi']), 100),
    unit: asString(pick(obj, ['unit', 'unita', 'unità']), 'g', 24),
    ...macros,
  };
}

function parseFood(raw: unknown): DietFood | null {
  const obj = getObj(raw);
  if (!obj) return null;
  const name = asString(pick(obj, ['name', 'nome', 'alimento', 'food']), '', 160);
  if (!name) return null;
  const macros = parseMacro(obj);
  const rawAlts = pick(obj, ['alternatives', 'alternative', 'sostituzioni', 'swaps']);
  const alternatives = Array.isArray(rawAlts)
    ? rawAlts.map(parseAlternative).filter((a): a is FoodAlternative => a !== null)
    : [];

  return {
    id: makeId('food'),
    name,
    category: inferCategory(name, pick(obj, ['category', 'categoria', 'reparto'])),
    quantity: asNumber(pick(obj, ['quantity', 'quantita', 'quantità', 'qty', 'grammi']), 100),
    unit: asString(pick(obj, ['unit', 'unita', 'unità']), 'g', 24),
    ...macros,
    alternatives,
    activeAlternativeId: null,
  };
}

function parseMeal(raw: unknown, idx: number): DietMeal | null {
  const obj = getObj(raw);
  if (!obj) return null;
  const mealType = asString(pick(obj, ['mealType', 'meal_type', 'tipo', 'nome', 'meal']), `Pasto ${idx + 1}`, 40);
  const rawFoods = pick(obj, ['foods', 'alimenti', 'items', 'ingredienti']);
  const foods = Array.isArray(rawFoods)
    ? rawFoods.map(parseFood).filter((f): f is DietFood => f !== null)
    : [];
  const title = asString(
    pick(obj, ['title', 'titolo', 'piatto', 'ricetta_titolo']),
    foods.length > 0 ? foods.slice(0, 2).map((f) => f.name).join(' e ') : mealType,
    160
  );

  return {
    id: makeId('meal'),
    mealType,
    title,
    scheduledTime: asString(pick(obj, ['scheduledTime', 'scheduled_time', 'orario', 'time']), '', 16),
    imageUrl: sanitizeImageUrl(pick(obj, ['imageUrl', 'image_url', 'foto', 'image']), mealType, title),
    notes: asString(pick(obj, ['notes', 'note', 'indicazioni']), '', 500),
    isDone: false,
    foods,
  };
}

function parseRecipe(raw: unknown): Recipe | null {
  const obj = getObj(raw);
  if (!obj) return null;
  const title = asString(pick(obj, ['title', 'titolo', 'name', 'nome']), '', 160);
  if (!title) return null;
  const mealType = asString(pick(obj, ['mealType', 'meal_type', 'tipo', 'pasto']), 'Pranzo', 40);
  const macros = parseMacro(obj);
  const rawIng = pick(obj, ['ingredients', 'ingredienti']);
  const ingredients: RecipeIngredient[] = Array.isArray(rawIng)
    ? rawIng
        .map((item) => {
          if (typeof item === 'string') {
            return {
              name: item.trim().slice(0, 140),
              quantity: 1,
              unit: 'q.b.',
              category: inferCategory(item),
            };
          }
          const io = getObj(item);
          if (!io) return null;
          const name = asString(pick(io, ['name', 'nome', 'alimento']), '', 140);
          if (!name) return null;
          return {
            name,
            quantity: asNumber(pick(io, ['quantity', 'quantita', 'quantità', 'qty']), 100),
            unit: asString(pick(io, ['unit', 'unita', 'unità']), 'g', 24),
            category: inferCategory(name, pick(io, ['category', 'categoria'])),
          };
        })
        .filter((i): i is RecipeIngredient => i !== null)
    : [];

  const rawSteps = pick(obj, ['steps', 'procedimento', 'istruzioni', 'instructions']);
  const steps = Array.isArray(rawSteps)
    ? rawSteps.map((s) => asString(s, '', 600)).filter(Boolean)
    : [];

  const diffRaw = asString(pick(obj, ['difficulty', 'difficolta', 'difficoltà']), 'Facile', 24).toLowerCase();
  const difficulty: Recipe['difficulty'] =
    diffRaw === 'veloce' ? 'Veloce' : diffRaw === 'media' ? 'Media' : 'Facile';

  return {
    id: makeId('rec'),
    title,
    mealType,
    prepMinutes: Math.max(1, Math.round(asNumber(pick(obj, ['prepMinutes', 'prep_minutes', 'tempo', 'tempo_minuti']), 20))),
    difficulty,
    servings: Math.max(1, Math.round(asNumber(pick(obj, ['servings', 'porzioni']), 1))),
    ...macros,
    imageUrl: sanitizeImageUrl(pick(obj, ['imageUrl', 'image_url', 'foto', 'image']), mealType, title),
    description: asString(pick(obj, ['description', 'descrizione']), 'Ricetta bilanciata preparata con gli alimenti del piano.', 400),
    ingredients,
    steps,
  };
}

function parseMeasurement(raw: unknown): BodyMeasurement | null {
  const obj = getObj(raw);
  if (!obj) return null;
  const weightKg = asNumber(pick(obj, ['weightKg', 'weight_kg', 'peso', 'peso_kg', 'weight']), 0);
  if (weightKg <= 0) return null;
  const dateRaw = asString(pick(obj, ['recordedOn', 'recorded_on', 'data', 'date']), new Date().toISOString().slice(0, 10), 16);
  const recordedOn = /^\d{4}-\d{2}-\d{2}$/.test(dateRaw) ? dateRaw : new Date().toISOString().slice(0, 10);
  const opt = (keys: string[]) => {
    const v = pick(obj, keys);
    if (v === undefined || v === null || v === '') return null;
    const n = asNumber(v, 0);
    return n > 0 ? n : null;
  };
  return {
    id: makeId('m'),
    recordedOn,
    weightKg,
    waistCm: opt(['waistCm', 'waist_cm', 'vita', 'vita_cm']),
    hipsCm: opt(['hipsCm', 'hips_cm', 'fianchi', 'fianchi_cm']),
    chestCm: opt(['chestCm', 'chest_cm', 'petto', 'petto_cm']),
    armCm: opt(['armCm', 'arm_cm', 'braccio', 'braccio_cm']),
    thighCm: opt(['thighCm', 'thigh_cm', 'coscia', 'coscia_cm']),
    notes: asString(pick(obj, ['notes', 'note']), '', 250),
  };
}

export interface ParsedImportBundle {
  plan: DietPlan;
  days: DietDay[];
  recipes: Recipe[];
  measurements: BodyMeasurement[];
}

export function parseDietImportPayload(payload: unknown): ParsedImportBundle {
  const root = getObj(payload);
  if (!root) {
    throw new Error('Il file JSON deve contenere un oggetto valido.');
  }

  const planObj = getObj(pick(root, ['plan', 'piano', 'meta'])) ?? root;
  const rawDays = pick(root, ['days', 'giorni', 'settimana', 'week']);
  if (!Array.isArray(rawDays) || rawDays.length === 0) {
    throw new Error('Nessun giorno trovato nel JSON (attesa chiave "giorni" o "days").');
  }

  const days: DietDay[] = rawDays
    .map((d, idx): DietDay | null => {
      const obj = getObj(d);
      if (!obj) return null;
      const rawMeals = pick(obj, ['meals', 'pasti']);
      const meals = Array.isArray(rawMeals)
        ? rawMeals.map((m, mIdx) => parseMeal(m, mIdx)).filter((m): m is DietMeal => m !== null)
        : [];
      return {
        id: makeId('day'),
        dayIndex: idx,
        label: asString(pick(obj, ['label', 'giorno', 'day', 'name', 'nome']), `Giorno ${idx + 1}`, 48),
        focusNote: asString(pick(obj, ['focusNote', 'focus_note', 'note', 'nota', 'allenamento']), '', 200),
        meals,
      };
    })
    .filter((d): d is DietDay => d !== null && d.meals.length > 0);

  if (days.length === 0) {
    throw new Error('I giorni presenti nel JSON non contengono pasti validi.');
  }

  const targetObj = getObj(pick(planObj, ['target', 'obiettivi', 'macro_target'])) ?? planObj;
  const plan: DietPlan = {
    id: makeId('plan'),
    name: asString(pick(planObj, ['name', 'nome', 'title', 'titolo']), 'Piano alimentare importato', 140),
    goalNote: asString(pick(planObj, ['goalNote', 'goal_note', 'descrizione', 'obiettivo', 'note']), 'Piano importato da JSON', 240),
    targetKcal: Math.max(800, Math.round(asNumber(pick(targetObj, ['targetKcal', 'target_kcal', 'kcal', 'calorie', 'calories']), 1950))),
    targetProtein: asNumber(pick(targetObj, ['targetProtein', 'target_protein', 'proteine', 'protein']), 130),
    targetCarbs: asNumber(pick(targetObj, ['targetCarbs', 'target_carbs', 'carboidrati', 'carbs']), 200),
    targetFat: asNumber(pick(targetObj, ['targetFat', 'target_fat', 'grassi', 'fat']), 65),
    goalWeightKg: (() => {
      const v = pick(planObj, ['goalWeightKg', 'goal_weight_kg', 'peso_obiettivo', 'target_weight']);
      const n = asNumber(v, 0);
      return n > 20 ? n : null;
    })(),
    createdAt: new Date().toISOString(),
  };

  const rawRecipes = pick(root, ['recipes', 'ricette']);
  const recipes = Array.isArray(rawRecipes)
    ? rawRecipes.map(parseRecipe).filter((r): r is Recipe => r !== null)
    : [];

  const rawMeasurements = pick(root, ['measurements', 'misurazioni', 'progressi']);
  const measurements = Array.isArray(rawMeasurements)
    ? rawMeasurements.map(parseMeasurement).filter((m): m is BodyMeasurement => m !== null)
    : [];

  return { plan, days, recipes, measurements };
}
