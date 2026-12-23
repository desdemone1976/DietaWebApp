import { GoogleGenAI } from '@google/genai';
import type { FoodCategory, WebRecipeCandidate } from '../src/types/diet.ts';
import { inferCategory } from './importParser.ts';

let client: GoogleGenAI | null = null;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('Chiave Gemini non configurata sul server. Verifica Settings > Secrets.');
  }
  if (!client) {
    client = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });
  }
  return client;
}

export interface SuggestedAlternative {
  name: string;
  quantity: number;
  unit: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  category: FoodCategory;
  reason?: string;
}

export async function suggestFoodAlternatives(params: {
  foodName: string;
  quantity: number;
  unit: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  query?: string;
}): Promise<SuggestedAlternative[]> {
  const ai = getClient();
  const prompt = [
    `Trova 4 alternative nutrizionali equivalenti in italiano per l'alimento:`,
    `- ${params.foodName}: ${params.quantity} ${params.unit} (${params.kcal} kcal, P ${params.protein}g, C ${params.carbs}g, G ${params.fat}g).`,
    params.query ? `Preferenza dell'utente: "${params.query}".` : '',
    `Calcola la porzione equivalente in modo che calorie e macronutrienti siano simili.`,
    `Includi una breve nota in "reason" (es. "Simile apporto proteico, più leggero").`,
  ]
    .filter(Boolean)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction:
      'Sei un nutrizionista italiano preciso. Rispondi solo con dati realistici e coerenti con le tabelle nutrizionali italiane.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'array',
        items: {
          type: 'object',
          properties: {
            name: { type: 'string' },
            quantity: { type: 'number' },
            unit: { type: 'string' },
            kcal: { type: 'number' },
            protein: { type: 'number' },
            carbs: { type: 'number' },
            fat: { type: 'number' },
            reason: { type: 'string' },
          },
          required: ['name', 'quantity', 'unit', 'kcal', 'protein', 'carbs', 'fat'],
        },
      },
    },
  });

  const rawText = interaction.output_text?.trim() || '[]';
  const parsed = JSON.parse(rawText) as Array<{
    name: string;
    quantity: number;
    unit: string;
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    reason?: string;
  }>;

  return (Array.isArray(parsed) ? parsed : []).slice(0, 6).map((item) => ({
    name: String(item.name || '').trim(),
    quantity: Math.max(0.1, Math.round(Number(item.quantity || 100) * 10) / 10),
    unit: String(item.unit || 'g').trim().slice(0, 20),
    kcal: Math.max(0, Math.round(Number(item.kcal || 0))),
    protein: Math.max(0, Math.round(Number(item.protein || 0) * 10) / 10),
    carbs: Math.max(0, Math.round(Number(item.carbs || 0) * 10) / 10),
    fat: Math.max(0, Math.round(Number(item.fat || 0) * 10) / 10),
    category: inferCategory(String(item.name || '')),
    reason: item.reason ? String(item.reason).trim().slice(0, 140) : undefined,
  }));
}

export interface GeneratedRecipePayload {
  title: string;
  mealType: string;
  prepMinutes: number;
  difficulty: 'Facile' | 'Media' | 'Veloce';
  servings: number;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  description: string;
  ingredients: { name: string; quantity: number; unit: string; category: FoodCategory }[];
  steps: string[];
}

export async function generateRecipeFromMeal(params: {
  mealType: string;
  foods: { name: string; quantity: number; unit: string; kcal: number; protein: number; carbs: number; fat: number }[];
  preference?: string;
}): Promise<GeneratedRecipePayload> {
  const ai = getClient();
  const list = params.foods
    .map((f) => `- ${f.name}: ${f.quantity} ${f.unit} (${Math.round(f.kcal)} kcal, P ${f.protein}g, C ${f.carbs}g, G ${f.fat}g)`)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `Crea una ricetta gustosa, semplice e realistica per "${params.mealType}" usando esattamente questi alimenti e quantità:\n${list}\n${params.preference ? `Nota utente: ${params.preference}` : ''}`,
    system_instruction:
      'Sei uno chef italiano specializzato in cucina sana e bilanciata. Puoi aggiungere solo aromi, spezie, erbe o acqua q.b. senza alterare in modo rilevante i macro.',
    store: false,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          prepMinutes: { type: 'number' },
          difficulty: { type: 'string' },
          description: { type: 'string' },
          ingredients: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                quantity: { type: 'number' },
                unit: { type: 'string' },
              },
              required: ['name', 'quantity', 'unit'],
            },
          },
          steps: {
            type: 'array',
            items: { type: 'string' },
          },
        },
        required: ['title', 'prepMinutes', 'difficulty', 'description', 'ingredients', 'steps'],
      },
    },
  });

  const data = JSON.parse(interaction.output_text?.trim() || '{}') as {
    title?: string;
    prepMinutes?: number;
    difficulty?: string;
    description?: string;
    ingredients?: { name: string; quantity: number; unit: string }[];
    steps?: string[];
  };

  const totals = params.foods.reduce(
    (acc, f) => ({
      kcal: acc.kcal + (Number(f.kcal) || 0),
      protein: acc.protein + (Number(f.protein) || 0),
      carbs: acc.carbs + (Number(f.carbs) || 0),
      fat: acc.fat + (Number(f.fat) || 0),
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 }
  );

  const diffRaw = String(data.difficulty || 'Facile').toLowerCase();
  const difficulty: 'Facile' | 'Media' | 'Veloce' =
    diffRaw.includes('veloc') ? 'Veloce' : diffRaw.includes('medi') ? 'Media' : 'Facile';

  return {
    title: String(data.title || `Ricetta per ${params.mealType}`).trim().slice(0, 150),
    mealType: params.mealType,
    prepMinutes: Math.max(5, Math.round(Number(data.prepMinutes || 20))),
    difficulty,
    servings: 1,
    kcal: Math.round(totals.kcal),
    protein: Math.round(totals.protein * 10) / 10,
    carbs: Math.round(totals.carbs * 10) / 10,
    fat: Math.round(totals.fat * 10) / 10,
    description: String(data.description || 'Ricetta creata con gli alimenti del pasto.').trim().slice(0, 380),
    ingredients: (Array.isArray(data.ingredients) ? data.ingredients : params.foods).map((i) => ({
      name: String(i.name || '').trim().slice(0, 140),
      quantity: Math.max(0.1, Number(i.quantity) || 1),
      unit: String(i.unit || 'g').trim().slice(0, 24),
      category: inferCategory(String(i.name || '')),
    })),
    steps: (Array.isArray(data.steps) ? data.steps : [])
      .map((s) => String(s || '').trim().slice(0, 500))
      .filter(Boolean),
  };
}

export async function searchWebRecipes(params: {
  query: string;
  mealType?: string;
  sourceFilter?: 'all' | 'youtube' | 'web';
}): Promise<{ summary: string; sources: WebRecipeCandidate[] }> {
  const ai = getClient();
  const scopeHint =
    params.sourceFilter === 'youtube'
      ? 'Limita la ricerca a video ricette su YouTube.'
      : params.sourceFilter === 'web'
        ? 'Cerca su siti e blog di cucina (escludi YouTube).'
        : 'Cerca sia su siti di cucina affidabili che su YouTube.';

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: `Cerca ricette reali in italiano per preparare: ${params.query}${params.mealType ? ` (${params.mealType})` : ''}. ${scopeHint} Elenca brevemente 3-5 idee pratiche indicando le fonti trovate.`,
    tools: [{ type: 'google_search' }],
    store: false,
  });

  const summary = interaction.output_text?.trim() || '';
  const seen = new Set<string>();
  const sources: WebRecipeCandidate[] = [];

  for (const step of interaction.steps ?? []) {
    if (step.type === 'model_output') {
      for (const block of step.content ?? []) {
        if (block.type === 'text') {
          for (const ann of block.annotations ?? []) {
            if (ann.type === 'url_citation' && ann.url && !seen.has(ann.url)) {
              try {
                const parsed = new URL(ann.url);
                if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') continue;
                seen.add(ann.url);
                const isYoutube = /youtube\.com|youtu\.be/i.test(parsed.hostname);
                if (params.sourceFilter === 'youtube' && !isYoutube) continue;
                if (params.sourceFilter === 'web' && isYoutube) continue;
                sources.push({
                  title: String(ann.title || parsed.hostname.replace(/^www\./, '')).trim().slice(0, 140),
                  url: ann.url,
                  sourceType: isYoutube ? 'youtube' : 'web',
                });
              } catch {
                // skip invalid citation URL
              }
            }
          }
        }
      }
    }
  }

  return { summary, sources: sources.slice(0, 8) };
}

export interface ExtractedRecipeDetails {
  title?: string;
  description: string;
  prepMinutes?: number;
  ingredients: { name: string; quantity: number; unit: string; category: FoodCategory }[];
  steps: string[];
}

function parseLooseJson(raw: string): Record<string, unknown> {
  const cleaned = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace >= 0 && lastBrace > firstBrace) {
    return JSON.parse(cleaned.slice(firstBrace, lastBrace + 1)) as Record<string, unknown>;
  }
  return JSON.parse(cleaned) as Record<string, unknown>;
}

export async function extractRecipeDetailsFromUrl(params: {
  url: string;
  title?: string;
}): Promise<ExtractedRecipeDetails> {
  const parsedUrl = new URL(params.url);
  if (parsedUrl.protocol !== 'https:' && parsedUrl.protocol !== 'http:') {
    throw new Error('URL non valido.');
  }

  const ai = getClient();
  const prompt = [
    `Analizza questa ricetta${params.title ? ` ("${params.title}")` : ''} disponibile al link: ${params.url}`,
    `Cerca anche informazioni pubbliche su titolo, descrizione o trascrizione se si tratta di un video YouTube.`,
    `Restituisci ESCLUSIVAMENTE un oggetto JSON valido con questa struttura:`,
    `{`,
    `  "title": "titolo pulito della ricetta",`,
    `  "description": "riassunto breve in italiano (1-2 frasi)",`,
    `  "prepMinutes": 25,`,
    `  "ingredients": [{ "name": "Nome ingrediente", "quantity": 150, "unit": "g" }],`,
    `  "steps": ["Passaggio 1 riassunto chiaramente", "Passaggio 2..."]`,
    `}`,
    `Se un dato esatto non è reperibile dal link, ricostruisci una stima coerente basata sul titolo e segnala brevemente nella descrizione che è un riassunto indicativo.`,
  ].join('\n');

  const interaction = await ai.interactions.create({
    model: 'gemini-helium',
    input: prompt,
    system_instruction:
      'Sei un assistente culinario italiano. Rispondi esclusivamente con un oggetto JSON valido senza testo extra.',
    tools: [{ type: 'url_context' }, { type: 'google_search' }],
    store: false,
  });

  const rawText = interaction.output_text?.trim() || '{}';
  let data: Record<string, unknown>;
  try {
    data = parseLooseJson(rawText);
  } catch {
    throw new Error('Impossibile leggere automaticamente la struttura della ricetta da questo link.');
  }

  const rawIngredients = Array.isArray(data.ingredients) ? data.ingredients : [];
  const ingredients = rawIngredients
    .map((item) => {
      if (!item || typeof item !== 'object') return null;
      const io = item as Record<string, unknown>;
      const name = String(io.name || '').trim().slice(0, 140);
      if (!name) return null;
      const qty = Number(io.quantity);
      return {
        name,
        quantity: Number.isFinite(qty) && qty > 0 ? Math.round(qty * 10) / 10 : 1,
        unit: String(io.unit || 'q.b.').trim().slice(0, 24) || 'q.b.',
        category: inferCategory(name),
      };
    })
    .filter((x): x is { name: string; quantity: number; unit: string; category: FoodCategory } => x !== null);

  const rawSteps = Array.isArray(data.steps) ? data.steps : [];
  const steps = rawSteps
    .map((s) => String(s || '').trim().slice(0, 500))
    .filter(Boolean);

  const prepNum = Number(data.prepMinutes);
  return {
    title: typeof data.title === 'string' && data.title.trim() ? data.title.trim().slice(0, 150) : undefined,
    description:
      typeof data.description === 'string' && data.description.trim()
        ? data.description.trim().slice(0, 400)
        : 'Riassunto ricavato dal link della ricetta.',
    prepMinutes: Number.isFinite(prepNum) && prepNum > 0 ? Math.round(prepNum) : undefined,
    ingredients,
    steps,
  };
}
