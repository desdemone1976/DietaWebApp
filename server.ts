import 'dotenv/config';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import express from 'express';
import type { Request, Response } from 'express';
import {
  addCustomRecipe,
  addCustomShoppingItem,
  addFoodAlternative,
  addMeasurement,
  addShoppingItem,
  authenticateUser,
  clearShoppingList,
  createUser,
  deleteCustomShoppingItem,
  deleteMeasurement,
  deleteRecipe,
  deleteShoppingItem,
  deleteUser,
  generateShoppingListSnapshot,
  getAppState,
  getUserRecordById,
  hideShoppingItem,
  importDietBundle,
  isValidUserId,
  linkMealRecipe,
  listUsers,
  normalizeShoppingListItems,
  renameUser,
  reorderShoppingItems,
  resetShoppingItemChecks,
  swapFoodAlternative,
  toggleCustomShoppingItem,
  toggleMealDone,
  toggleShoppingCheck,
  toggleShoppingItem,
  updateGoalWeight,
  updateRecipeDetails,
  updateUserPin,
  verifyUserSession,
} from './server/db.ts';
import {
  extractRecipeDetailsFromUrl,
  generateRecipeFromMeal,
  searchWebRecipes,
  suggestFoodAlternatives,
} from './server/ai.ts';
import { inferCategory, parseDietImportPayload } from './server/importParser.ts';
import type { RecipeSourceType } from './src/types/diet.ts';

const app = express();
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

app.use(express.json({ limit: '5mb' }));

function cleanString(value: unknown, maxLen = 160): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLen) : '';
}

function cleanOptionalNumber(value: unknown): number | null {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : null;
}

function cleanSafeUrl(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return trimmed.slice(0, 500);
    }
  } catch {
    return undefined;
  }
  return undefined;
}

function inferSourceType(rawType: unknown, sourceUrl?: string): RecipeSourceType {
  if (rawType === 'web' || rawType === 'youtube' || rawType === 'ai' || rawType === 'manual') {
    return rawType;
  }
  if (sourceUrl) {
    return /youtube\.com|youtu\.be/i.test(sourceUrl) ? 'youtube' : 'web';
  }
  return 'manual';
}

function extractBearerToken(req: Request): string | undefined {
  const authHeader = req.header('Authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const tok = authHeader.slice(7).trim();
    if (tok) return tok;
  }
  return undefined;
}

async function resolveRequestUser(req: Request, res: Response): Promise<string | null> {
  const rawUserId = req.header('X-User-Id');
  const candidateId = rawUserId && rawUserId.trim() ? rawUserId.trim() : 'default';

  if (!isValidUserId(candidateId)) {
    res.status(400).json({ error: 'Identificativo profilo non valido.' });
    return null;
  }

  const record = await getUserRecordById(candidateId);
  if (!record) {
    res.status(404).json({ error: 'Profilo non trovato.', userNotFound: true });
    return null;
  }

  if (record.pinHash) {
    const token = extractBearerToken(req);
    const valid = await verifyUserSession(record.id, token);
    if (!valid) {
      res.status(401).json({
        error: 'Inserisci il PIN per accedere a questo profilo.',
        requirePin: true,
        userId: record.id,
      });
      return null;
    }
  }

  return record.id;
}

// =========================================================================
// Gestione profili utente
// =========================================================================

app.get('/api/users', async (_req: Request, res: Response) => {
  try {
    const users = await listUsers();
    res.json({ users });
  } catch (err) {
    console.error('Errore elenco utenti:', err);
    res.status(500).json({ error: 'Impossibile caricare i profili utente.' });
  }
});

app.post('/api/users', async (req: Request, res: Response) => {
  try {
    const name = cleanString(req.body?.name, 100);
    if (!name) {
      res.status(400).json({ error: 'Inserisci il nome del profilo.' });
      return;
    }
    const pin = typeof req.body?.pin === 'string' ? req.body.pin.trim() : '';
    const seedSample = Boolean(req.body?.seedSample);
    const { user, token } = await createUser({ name, pin: pin || undefined, seedSample });
    const users = await listUsers();
    res.status(201).json({ user, token, users });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Impossibile creare il profilo.' });
  }
});

app.post('/api/users/select', async (req: Request, res: Response) => {
  try {
    const userId = cleanString(req.body?.userId, 64);
    if (!isValidUserId(userId)) {
      res.status(400).json({ error: 'Profilo non valido.' });
      return;
    }
    const pin = typeof req.body?.pin === 'string' ? req.body.pin : undefined;
    const { user, token } = await authenticateUser(userId, pin);
    res.json({ user, token });
  } catch (err) {
    const status = (err as { statusCode?: number }).statusCode === 401 ? 401 : 400;
    res.status(status).json({ error: (err as Error).message || 'Accesso al profilo non riuscito.' });
  }
});

app.put('/api/users/:id', async (req: Request, res: Response) => {
  try {
    const targetId = cleanString(req.params.id, 64);
    if (!isValidUserId(targetId)) {
      res.status(400).json({ error: 'Profilo non valido.' });
      return;
    }
    const record = await getUserRecordById(targetId);
    if (!record) {
      res.status(404).json({ error: 'Profilo non trovato.' });
      return;
    }
    if (record.pinHash) {
      const token = extractBearerToken(req);
      const valid = await verifyUserSession(targetId, token);
      if (!valid) {
        res.status(401).json({ error: 'Sblocca il profilo con il PIN prima di modificarlo.', requirePin: true });
        return;
      }
    }

    let updatedUser = {
      id: record.id,
      name: record.name,
      hasPin: Boolean(record.pinHash),
      createdAt: record.createdAt,
    };
    let nextToken: string | null | undefined;

    if (typeof req.body?.name === 'string' && req.body.name.trim()) {
      updatedUser = await renameUser(targetId, cleanString(req.body.name, 100));
    }

    if (req.body?.removePin === true) {
      const result = await updateUserPin(targetId, null);
      updatedUser = result.user;
      nextToken = null;
    } else if (typeof req.body?.pin === 'string' && req.body.pin.trim()) {
      const result = await updateUserPin(targetId, req.body.pin.trim());
      updatedUser = result.user;
      nextToken = result.token;
    }

    const users = await listUsers();
    res.json({ user: updatedUser, token: nextToken, users });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Impossibile aggiornare il profilo.' });
  }
});

app.delete('/api/users/:id', async (req: Request, res: Response) => {
  try {
    const targetId = cleanString(req.params.id, 64);
    if (!isValidUserId(targetId)) {
      res.status(400).json({ error: 'Profilo non valido.' });
      return;
    }
    const record = await getUserRecordById(targetId);
    if (!record) {
      res.status(404).json({ error: 'Profilo non trovato.' });
      return;
    }
    if (record.pinHash) {
      const token = extractBearerToken(req);
      const valid = await verifyUserSession(targetId, token);
      if (!valid) {
        res.status(401).json({ error: 'Sblocca il profilo con il PIN prima di eliminarlo.', requirePin: true });
        return;
      }
    }
    await deleteUser(targetId);
    const users = await listUsers();
    res.json({ users });
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Impossibile eliminare il profilo.' });
  }
});

// =========================================================================
// Stato piano e dati per utente attivo
// =========================================================================

app.get('/api/state', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const state = await getAppState(userId);
    res.json(state);
  } catch (err) {
    console.error('Errore lettura stato:', err);
    res.status(500).json({ error: 'Impossibile caricare i dati del piano.' });
  }
});

app.post('/api/import', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const bundle = parseDietImportPayload(req.body);
    const state = await importDietBundle(userId, bundle);
    res.json(state);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'JSON non valido.' });
  }
});

app.get('/api/export', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const state = await getAppState(userId);
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="nutripiano-piano-dieta.json"');
    res.send(
      JSON.stringify(
        {
          piano: {
            nome: state.plan.name,
            descrizione: state.plan.goalNote,
            target_kcal: state.plan.targetKcal,
            target_proteine: state.plan.targetProtein,
            target_carboidrati: state.plan.targetCarbs,
            target_grassi: state.plan.targetFat,
            peso_obiettivo: state.plan.goalWeightKg,
          },
          giorni: state.days.map((d) => ({
            giorno: d.label,
            note: d.focusNote ?? '',
            pasti: d.meals.map((m) => ({
              tipo: m.mealType,
              titolo: m.title,
              orario: m.scheduledTime,
              note: m.notes ?? '',
              alimenti: m.foods.map((f) => ({
                nome: f.name,
                categoria: f.category,
                quantita: f.quantity,
                unita: f.unit,
                kcal: f.kcal,
                proteine: f.protein,
                carboidrati: f.carbs,
                grassi: f.fat,
                alternative: f.alternatives.map((a) => ({
                  nome: a.name,
                  categoria: a.category,
                  quantita: a.quantity,
                  unita: a.unit,
                  kcal: a.kcal,
                  proteine: a.protein,
                  carboidrati: a.carbs,
                  grassi: a.fat,
                  origine: a.origin ?? 'json',
                })),
              })),
            })),
          })),
          ricette: state.recipes.map((r) => ({
            titolo: r.title,
            tipo: r.mealType,
            tempo_minuti: r.prepMinutes,
            difficolta: r.difficulty,
            porzioni: r.servings,
            kcal: r.kcal,
            proteine: r.protein,
            carboidrati: r.carbs,
            grassi: r.fat,
            fonte_tipo: r.sourceType ?? 'manual',
            fonte_url: r.sourceUrl ?? null,
            descrizione: r.description,
            ingredienti: r.ingredients.map((i) => ({
              nome: i.name,
              quantita: i.quantity,
              unita: i.unit,
              categoria: i.category,
            })),
            procedimento: r.steps,
          })),
          misurazioni: state.measurements.map((m) => ({
            data: m.recordedOn,
            peso_kg: m.weightKg,
            vita_cm: m.waistCm,
            fianchi_cm: m.hipsCm,
            petto_cm: m.chestCm,
            braccio_cm: m.armCm,
            coscia_cm: m.thighCm,
            note: m.notes,
          })),
        },
        null,
        2
      )
    );
  } catch (err) {
    console.error('Errore export JSON:', err);
    res.status(500).json({ error: 'Impossibile esportare il piano.' });
  }
});

app.get('/api/schema-sql', (_req: Request, res: Response) => {
  const schemaPath = path.resolve(process.cwd(), 'database', 'schema.sql');
  if (!fs.existsSync(schemaPath)) {
    res.status(404).json({ error: 'File schema.sql non trovato.' });
    return;
  }
  res.setHeader('Content-Type', 'text/sql; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="schema.sql"');
  res.sendFile(schemaPath);
});

app.post('/api/foods/:foodId/swap', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const foodId = cleanString(req.params.foodId, 64);
    const alternativeId = req.body?.alternativeId ? cleanString(req.body.alternativeId, 64) : null;
    const dateKey = cleanString(req.body?.dateKey, 16);
    if (!foodId) {
      res.status(400).json({ error: 'ID alimento mancante.' });
      return;
    }
    const state = await swapFoodAlternative(userId, foodId, alternativeId, dateKey);
    res.json(state);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Sostituzione non riuscita.' });
  }
});

app.post('/api/foods/:foodId/alternatives', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const foodId = cleanString(req.params.foodId, 64);
    const name = cleanString(req.body?.name, 160);
    if (!foodId || !name) {
      res.status(400).json({ error: 'Inserisci il nome dell’alimento alternativo.' });
      return;
    }
    const quantity = Math.max(0.1, Number(req.body?.quantity) || 100);
    const unit = cleanString(req.body?.unit, 24) || 'g';
    const kcal = Math.max(0, Number(req.body?.kcal) || 0);
    const protein = Math.max(0, Number(req.body?.protein) || 0);
    const carbs = Math.max(0, Number(req.body?.carbs) || 0);
    const fat = Math.max(0, Number(req.body?.fat) || 0);
    const origin = req.body?.origin === 'ai' ? 'ai' : 'manual';
    const activateDateKey = cleanString(req.body?.activateDateKey, 16) || undefined;

    const state = await addFoodAlternative(
      userId,
      foodId,
      {
        name,
        quantity,
        unit,
        kcal,
        protein,
        carbs,
        fat,
        category: inferCategory(name, req.body?.category),
        origin,
      },
      activateDateKey
    );
    res.json(state);
  } catch (err) {
    res.status(400).json({ error: (err as Error).message || 'Impossibile aggiungere l’alternativa.' });
  }
});

app.post('/api/meals/:mealId/toggle-done', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const mealId = cleanString(req.params.mealId, 64);
    const dateKey = cleanString(req.body?.dateKey, 16);
    const state = await toggleMealDone(userId, mealId, dateKey);
    res.json(state);
  } catch (err) {
    console.error('Errore aggiornamento pasto:', err);
    res.status(500).json({ error: 'Impossibile aggiornare il pasto.' });
  }
});

app.post('/api/meals/:mealId/recipe', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const mealId = cleanString(req.params.mealId, 64);
    const dateKey = cleanString(req.body?.dateKey, 16);
    const recipeId = req.body?.recipeId ? cleanString(req.body.recipeId, 64) : null;
    if (!mealId) {
      res.status(400).json({ error: 'ID pasto mancante.' });
      return;
    }
    const state = await linkMealRecipe(userId, mealId, recipeId, dateKey);
    res.json(state);
  } catch (err) {
    console.error('Errore collegamento ricetta:', err);
    res.status(500).json({ error: 'Impossibile collegare la ricetta.' });
  }
});

// Gemini AI endpoints (server-side only)
app.post('/api/ai/alternatives', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const foodName = cleanString(req.body?.foodName, 160);
    if (!foodName) {
      res.status(400).json({ error: 'Nome alimento mancante.' });
      return;
    }
    const suggestions = await suggestFoodAlternatives({
      foodName,
      quantity: Math.max(0.1, Number(req.body?.quantity) || 100),
      unit: cleanString(req.body?.unit, 24) || 'g',
      kcal: Math.max(0, Number(req.body?.kcal) || 0),
      protein: Math.max(0, Number(req.body?.protein) || 0),
      carbs: Math.max(0, Number(req.body?.carbs) || 0),
      fat: Math.max(0, Number(req.body?.fat) || 0),
      query: cleanString(req.body?.query, 200) || undefined,
    });
    res.json({ suggestions });
  } catch (err) {
    console.error('Errore AI alternative:', err);
    res.status(500).json({ error: (err as Error).message || 'Impossibile cercare alternative con AI.' });
  }
});

app.post('/api/ai/recipe', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const mealId = cleanString(req.body?.mealId, 64);
    const mealType = cleanString(req.body?.mealType, 40) || 'Pranzo';
    const dateKey = cleanString(req.body?.dateKey, 16);
    const foodsRaw = Array.isArray(req.body?.foods) ? req.body.foods : [];
    if (foodsRaw.length === 0) {
      res.status(400).json({ error: 'Nessun alimento fornito per la ricetta.' });
      return;
    }

    const foods = foodsRaw.map((f: Record<string, unknown>) => ({
      name: cleanString(f?.name, 140),
      quantity: Math.max(0.1, Number(f?.quantity) || 1),
      unit: cleanString(f?.unit, 24) || 'g',
      kcal: Math.max(0, Number(f?.kcal) || 0),
      protein: Math.max(0, Number(f?.protein) || 0),
      carbs: Math.max(0, Number(f?.carbs) || 0),
      fat: Math.max(0, Number(f?.fat) || 0),
    }));

    const generated = await generateRecipeFromMeal({
      mealType,
      foods,
      preference: cleanString(req.body?.preference, 200) || undefined,
    });

    const { recipeId } = await addCustomRecipe(userId, {
      ...generated,
      sourceType: 'ai',
      imageUrl: undefined,
    });

    const state = mealId
      ? await linkMealRecipe(userId, mealId, recipeId, dateKey)
      : await getAppState(userId);

    res.json({ state, recipeId });
  } catch (err) {
    console.error('Errore AI ricetta:', err);
    res.status(500).json({ error: (err as Error).message || 'Impossibile creare la ricetta con AI.' });
  }
});

app.post('/api/ai/search-recipes', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const query = cleanString(req.body?.query, 240);
    if (!query) {
      res.status(400).json({ error: 'Inserisci gli ingredienti o il piatto da cercare.' });
      return;
    }
    const mealType = cleanString(req.body?.mealType, 40) || undefined;
    const rawSourceFilter = req.body?.sourceFilter;
    const sourceFilter: 'all' | 'youtube' | 'web' =
      rawSourceFilter === 'youtube' || rawSourceFilter === 'web' ? rawSourceFilter : 'all';
    const result = await searchWebRecipes({ query, mealType, sourceFilter });
    res.json(result);
  } catch (err) {
    console.error('Errore ricerca web ricette:', err);
    res.status(500).json({ error: (err as Error).message || 'Impossibile cercare ricette sul web.' });
  }
});

app.post('/api/ai/extract-recipe', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const safeUrl = cleanSafeUrl(req.body?.url);
    if (!safeUrl) {
      res.status(400).json({ error: 'Inserisci un link web o YouTube valido (http/https).' });
      return;
    }
    const title = cleanString(req.body?.title, 160) || undefined;
    const extracted = await extractRecipeDetailsFromUrl({ url: safeUrl, title });
    res.json({ extracted });
  } catch (err) {
    console.error('Errore estrazione ricetta da URL:', err);
    res.status(500).json({
      error: (err as Error).message || 'Impossibile estrarre ingredienti e procedimento dal link.',
    });
  }
});

app.post('/api/shopping/toggle', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const itemKey = cleanString(req.body?.itemKey, 191);
    const isChecked = Boolean(req.body?.isChecked);
    if (!itemKey) {
      res.status(400).json({ error: 'Chiave prodotto mancante.' });
      return;
    }
    const state = await toggleShoppingCheck(userId, itemKey, isChecked);
    res.json(state);
  } catch (err) {
    console.error('Errore spunta spesa:', err);
    res.status(500).json({ error: 'Impossibile aggiornare la lista.' });
  }
});

app.post('/api/shopping/custom', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const name = cleanString(req.body?.name, 140);
    const quantity = Math.max(0.1, Number(req.body?.quantity) || 1);
    const unit = cleanString(req.body?.unit, 24) || 'pz';
    if (!name) {
      res.status(400).json({ error: 'Inserisci il nome del prodotto.' });
      return;
    }
    const category = inferCategory(name, req.body?.category);
    const state = await addCustomShoppingItem(userId, { name, quantity, unit, category });
    res.json(state);
  } catch (err) {
    console.error('Errore aggiunta prodotto:', err);
    res.status(500).json({ error: 'Impossibile aggiungere il prodotto.' });
  }
});

app.post('/api/shopping/custom/:id/toggle', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const id = cleanString(req.params.id, 64);
    const state = await toggleCustomShoppingItem(userId, id);
    res.json(state);
  } catch (err) {
    console.error('Errore toggle prodotto:', err);
    res.status(500).json({ error: 'Impossibile aggiornare il prodotto.' });
  }
});

app.delete('/api/shopping/custom/:id', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const id = cleanString(req.params.id, 64);
    const state = await deleteCustomShoppingItem(userId, id);
    res.json(state);
  } catch (err) {
    console.error('Errore eliminazione prodotto:', err);
    res.status(500).json({ error: 'Impossibile rimuovere il prodotto.' });
  }
});

app.post('/api/shopping/reset', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const state = await resetShoppingItemChecks(userId);
    res.json(state);
  } catch (err) {
    console.error('Errore reset lista:', err);
    res.status(500).json({ error: 'Impossibile azzerare le spunte.' });
  }
});

app.post('/api/shopping/hide', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const itemKey = cleanString(req.body?.itemKey, 191);
    if (!itemKey) {
      res.status(400).json({ error: 'Chiave prodotto mancante.' });
      return;
    }
    const state = await hideShoppingItem(userId, itemKey);
    res.json(state);
  } catch (err) {
    console.error('Errore rimozione prodotto:', err);
    res.status(500).json({ error: 'Impossibile rimuovere il prodotto dalla lista.' });
  }
});

app.post('/api/shopping/generate', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const rawKeys = Array.isArray(req.body?.dateKeys)
      ? req.body.dateKeys.map((k: unknown) => cleanString(k, 16)).filter(Boolean)
      : undefined;
    const state = await generateShoppingListSnapshot(userId, rawKeys);
    res.json(state);
  } catch (err) {
    console.error('Errore generazione lista:', err);
    res.status(500).json({ error: 'Impossibile generare la lista della spesa.' });
  }
});

app.delete('/api/shopping', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const state = await clearShoppingList(userId);
    res.json(state);
  } catch (err) {
    console.error('Errore cancellazione lista:', err);
    res.status(500).json({ error: 'Impossibile cancellare la lista della spesa.' });
  }
});

app.post('/api/shopping/items', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const name = cleanString(req.body?.name, 140);
    const quantity = Math.max(0.1, Number(req.body?.quantity) || 1);
    const unit = cleanString(req.body?.unit, 24) || 'pz';
    if (!name) {
      res.status(400).json({ error: 'Inserisci il nome del prodotto.' });
      return;
    }
    const category = inferCategory(name, req.body?.category);
    const source = req.body?.source === 'plan' ? 'plan' : 'custom';
    const state = await addShoppingItem(userId, { name, quantity, unit, category, source });
    res.json(state);
  } catch (err) {
    console.error('Errore aggiunta voce spesa:', err);
    res.status(500).json({ error: 'Impossibile aggiungere il prodotto.' });
  }
});

app.post('/api/shopping/items/:id/toggle', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const id = cleanString(req.params.id, 64);
    const state = await toggleShoppingItem(userId, id);
    res.json(state);
  } catch (err) {
    console.error('Errore toggle voce spesa:', err);
    res.status(500).json({ error: 'Impossibile aggiornare il prodotto.' });
  }
});

app.delete('/api/shopping/items/:id', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const id = cleanString(req.params.id, 64);
    const state = await deleteShoppingItem(userId, id);
    res.json(state);
  } catch (err) {
    console.error('Errore eliminazione voce spesa:', err);
    res.status(500).json({ error: 'Impossibile rimuovere il prodotto.' });
  }
});

app.post('/api/shopping/reorder', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const orderedIds = Array.isArray(req.body?.orderedIds)
      ? req.body.orderedIds.map((id: unknown) => cleanString(id, 64)).filter(Boolean)
      : [];
    if (orderedIds.length === 0) {
      res.status(400).json({ error: 'Ordine non valido.' });
      return;
    }
    const state = await reorderShoppingItems(userId, orderedIds);
    res.json(state);
  } catch (err) {
    console.error('Errore riordino spesa:', err);
    res.status(500).json({ error: 'Impossibile salvare il nuovo ordine.' });
  }
});

app.post('/api/shopping/normalize', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const state = await normalizeShoppingListItems(userId);
    res.json(state);
  } catch (err) {
    console.error('Errore divisione/unione spesa:', err);
    res.status(500).json({ error: 'Impossibile dividere e sommare le voci composte.' });
  }
});

app.post('/api/measurements', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const weightKg = Number(req.body?.weightKg);
    if (!Number.isFinite(weightKg) || weightKg < 20 || weightKg > 350) {
      res.status(400).json({ error: 'Inserisci un peso valido (20–350 kg).' });
      return;
    }
    const rawDate = cleanString(req.body?.recordedOn, 16);
    const recordedOn = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? rawDate : new Date().toISOString().slice(0, 10);
    const state = await addMeasurement(userId, {
      recordedOn,
      weightKg: Math.round(weightKg * 10) / 10,
      waistCm: cleanOptionalNumber(req.body?.waistCm),
      hipsCm: cleanOptionalNumber(req.body?.hipsCm),
      chestCm: cleanOptionalNumber(req.body?.chestCm),
      armCm: cleanOptionalNumber(req.body?.armCm),
      thighCm: cleanOptionalNumber(req.body?.thighCm),
      notes: cleanString(req.body?.notes, 240),
    });
    res.json(state);
  } catch (err) {
    console.error('Errore salvataggio misura:', err);
    res.status(500).json({ error: 'Impossibile salvare la misurazione.' });
  }
});

app.delete('/api/measurements/:id', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const id = cleanString(req.params.id, 64);
    const state = await deleteMeasurement(userId, id);
    res.json(state);
  } catch (err) {
    console.error('Errore eliminazione misura:', err);
    res.status(500).json({ error: 'Impossibile eliminare la misurazione.' });
  }
});

app.put('/api/settings/goal', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const goalWeightKg = cleanOptionalNumber(req.body?.goalWeightKg);
    const state = await updateGoalWeight(userId, goalWeightKg);
    res.json(state);
  } catch (err) {
    console.error('Errore aggiornamento obiettivo:', err);
    res.status(500).json({ error: 'Impossibile aggiornare il peso obiettivo.' });
  }
});

app.post('/api/recipes', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const title = cleanString(req.body?.title, 160);
    if (!title) {
      res.status(400).json({ error: 'Inserisci il titolo della ricetta.' });
      return;
    }
    const mealType = cleanString(req.body?.mealType, 40) || 'Pranzo';
    const ingredientsRaw = Array.isArray(req.body?.ingredients) ? req.body.ingredients : [];
    const stepsRaw = Array.isArray(req.body?.steps) ? req.body.steps : [];
    const sourceUrl = cleanSafeUrl(req.body?.sourceUrl);
    const sourceType = inferSourceType(req.body?.sourceType, sourceUrl);

    const { state, recipeId } = await addCustomRecipe(userId, {
      title,
      mealType,
      prepMinutes: Math.max(1, Math.round(Number(req.body?.prepMinutes) || 15)),
      difficulty:
        req.body?.difficulty === 'Veloce' || req.body?.difficulty === 'Media' ? req.body.difficulty : 'Facile',
      servings: Math.max(1, Math.round(Number(req.body?.servings) || 1)),
      kcal: Math.max(0, Number(req.body?.kcal) || 0),
      protein: Math.max(0, Number(req.body?.protein) || 0),
      carbs: Math.max(0, Number(req.body?.carbs) || 0),
      fat: Math.max(0, Number(req.body?.fat) || 0),
      imageUrl: cleanSafeUrl(req.body?.imageUrl),
      sourceType,
      sourceUrl,
      description:
        cleanString(req.body?.description, 400) ||
        (sourceType === 'youtube'
          ? 'Video ricetta salvata da YouTube.'
          : sourceType === 'web'
            ? 'Ricetta salvata dal web.'
            : 'Ricetta personale aggiunta al piano.'),
      ingredients: ingredientsRaw
        .map((i: { name?: unknown; quantity?: unknown; unit?: unknown }) => {
          const name = cleanString(i?.name, 140);
          if (!name) return null;
          return {
            name,
            quantity: Math.max(0.1, Number(i?.quantity) || 100),
            unit: cleanString(i?.unit, 24) || 'g',
            category: inferCategory(name),
          };
        })
        .filter((x: unknown) => x !== null),
      steps: stepsRaw.map((s: unknown) => cleanString(s, 500)).filter(Boolean),
    });

    const linkMealId = cleanString(req.body?.linkMealId, 64);
    const linkDateKey = cleanString(req.body?.linkDateKey, 16);
    const finalState = linkMealId
      ? await linkMealRecipe(userId, linkMealId, recipeId, linkDateKey)
      : state;

    res.json({ state: finalState, recipeId });
  } catch (err) {
    console.error('Errore salvataggio ricetta:', err);
    res.status(500).json({ error: 'Impossibile salvare la ricetta.' });
  }
});

app.delete('/api/recipes/:id', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const id = cleanString(req.params.id, 64);
    if (!id) {
      res.status(400).json({ error: 'ID ricetta mancante.' });
      return;
    }
    const state = await deleteRecipe(userId, id);
    res.json(state);
  } catch (err) {
    console.error('Errore eliminazione ricetta:', err);
    res.status(500).json({ error: 'Impossibile eliminare la ricetta.' });
  }
});

app.post('/api/recipes/:id/extract', async (req: Request, res: Response) => {
  try {
    const userId = await resolveRequestUser(req, res);
    if (!userId) return;
    const id = cleanString(req.params.id, 64);
    if (!id) {
      res.status(400).json({ error: 'ID ricetta mancante.' });
      return;
    }
    const current = await getAppState(userId);
    const target = current.recipes.find((r) => r.id === id);
    if (!target) {
      res.status(404).json({ error: 'Ricetta non trovata.' });
      return;
    }
    const safeUrl = cleanSafeUrl(target.sourceUrl);
    if (!safeUrl) {
      res.status(400).json({ error: 'Questa ricetta non ha un link web o YouTube valido.' });
      return;
    }
    const extracted = await extractRecipeDetailsFromUrl({ url: safeUrl, title: target.title });
    const state = await updateRecipeDetails(userId, id, {
      description: extracted.description || target.description,
      prepMinutes: extracted.prepMinutes ?? target.prepMinutes,
      ingredients: extracted.ingredients.length > 0 ? extracted.ingredients : target.ingredients,
      steps: extracted.steps.length > 0 ? extracted.steps : target.steps,
    });
    res.json({ state, extracted });
  } catch (err) {
    console.error('Errore estrazione ricetta salvata:', err);
    res.status(500).json({
      error: (err as Error).message || 'Impossibile estrarre i dettagli dal link della ricetta.',
    });
  }
});

async function startServer() {
  const httpServer = http.createServer(app);

  if (isProduction) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const disableHmr = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: disableHmr ? false : undefined,
        ws: disableHmr ? false : { server: httpServer },
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`NutriPiano Web attiva su http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Errore avvio server:', err);
  process.exit(1);
});
