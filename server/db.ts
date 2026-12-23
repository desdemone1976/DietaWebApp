import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import mysql from 'mysql2/promise';
import type {
  AppState,
  BodyMeasurement,
  CustomShoppingItem,
  DietDay,
  DietFood,
  DietMeal,
  DietPlan,
  FoodAlternative,
  FoodCategory,
  Recipe,
  RecipeIngredient,
  RecipeSourceType,
  ShoppingListItem,
} from '../src/types/diet.ts';
import { getActiveFood } from '../src/types/diet.ts';
import {
  normalizeShoppingKey,
  roundShoppingQty,
  splitCompoundFoodName,
} from '../src/lib/shoppingSplit.ts';
import { inferCategory } from './importParser.ts';
import type { ParsedImportBundle } from './importParser.ts';
import { buildSampleState } from './sampleData.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const STORE_PATH = path.resolve(DATA_DIR, 'tavola-store.json');

let mariaPool: mysql.Pool | null = null;
let mariaInitPromise: Promise<boolean> | null = null;

function hasMariaConfig(): boolean {
  return Boolean(process.env.DB_HOST && process.env.DB_USER && process.env.DB_NAME);
}

function normalizeDateKey(raw?: string): string {
  if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) return raw;
  return new Date().toISOString().slice(0, 10);
}

async function ensureColumn(pool: mysql.Pool, table: string, column: string, definition: string): Promise<void> {
  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    `SELECT COUNT(*) AS cnt FROM information_schema.columns WHERE table_schema = DATABASE() AND table_name = ? AND column_name = ?`,
    [table, column]
  );
  if (Number(rows[0]?.cnt ?? 0) === 0) {
    await pool.query(`ALTER TABLE \`${table}\` ADD COLUMN \`${column}\` ${definition}`);
  }
}

async function initMariaDBSchema(pool: mysql.Pool): Promise<void> {
  const statements = [
    `CREATE TABLE IF NOT EXISTS diet_plans (
      id VARCHAR(64) NOT NULL,
      name VARCHAR(160) NOT NULL,
      goal_note VARCHAR(255) DEFAULT NULL,
      target_kcal INT DEFAULT NULL,
      target_protein DECIMAL(6,1) DEFAULT NULL,
      target_carbs DECIMAL(6,1) DEFAULT NULL,
      target_fat DECIMAL(6,1) DEFAULT NULL,
      goal_weight_kg DECIMAL(5,2) DEFAULT NULL,
      is_active TINYINT(1) NOT NULL DEFAULT 1,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS diet_days (
      id VARCHAR(64) NOT NULL,
      plan_id VARCHAR(64) NOT NULL,
      day_index INT NOT NULL,
      label VARCHAR(64) NOT NULL,
      focus_note VARCHAR(255) DEFAULT NULL,
      PRIMARY KEY (id),
      KEY idx_days_plan (plan_id, day_index),
      CONSTRAINT fk_days_plan FOREIGN KEY (plan_id) REFERENCES diet_plans (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS diet_meals (
      id VARCHAR(64) NOT NULL,
      day_id VARCHAR(64) NOT NULL,
      meal_order INT NOT NULL,
      meal_type VARCHAR(40) NOT NULL,
      title VARCHAR(160) NOT NULL,
      scheduled_time VARCHAR(16) DEFAULT NULL,
      image_url VARCHAR(512) DEFAULT NULL,
      notes TEXT DEFAULT NULL,
      is_done TINYINT(1) NOT NULL DEFAULT 0,
      PRIMARY KEY (id),
      KEY idx_meals_day (day_id, meal_order),
      CONSTRAINT fk_meals_day FOREIGN KEY (day_id) REFERENCES diet_days (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS diet_foods (
      id VARCHAR(64) NOT NULL,
      meal_id VARCHAR(64) NOT NULL,
      food_order INT NOT NULL,
      name VARCHAR(160) NOT NULL,
      category VARCHAR(64) NOT NULL DEFAULT 'Altro',
      quantity DECIMAL(8,2) NOT NULL DEFAULT 0,
      unit VARCHAR(32) NOT NULL DEFAULT 'g',
      kcal DECIMAL(7,1) NOT NULL DEFAULT 0,
      protein DECIMAL(6,1) NOT NULL DEFAULT 0,
      carbs DECIMAL(6,1) NOT NULL DEFAULT 0,
      fat DECIMAL(6,1) NOT NULL DEFAULT 0,
      active_alternative_id VARCHAR(64) DEFAULT NULL,
      PRIMARY KEY (id),
      KEY idx_foods_meal (meal_id, food_order),
      CONSTRAINT fk_foods_meal FOREIGN KEY (meal_id) REFERENCES diet_meals (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS food_alternatives (
      id VARCHAR(64) NOT NULL,
      food_id VARCHAR(64) NOT NULL,
      alt_order INT NOT NULL DEFAULT 0,
      name VARCHAR(160) NOT NULL,
      category VARCHAR(64) NOT NULL DEFAULT 'Altro',
      quantity DECIMAL(8,2) NOT NULL DEFAULT 0,
      unit VARCHAR(32) NOT NULL DEFAULT 'g',
      kcal DECIMAL(7,1) NOT NULL DEFAULT 0,
      protein DECIMAL(6,1) NOT NULL DEFAULT 0,
      carbs DECIMAL(6,1) NOT NULL DEFAULT 0,
      fat DECIMAL(6,1) NOT NULL DEFAULT 0,
      origin VARCHAR(16) NOT NULL DEFAULT 'json',
      PRIMARY KEY (id),
      KEY idx_alt_food (food_id, alt_order),
      CONSTRAINT fk_alt_food FOREIGN KEY (food_id) REFERENCES diet_foods (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS recipes (
      id VARCHAR(64) NOT NULL,
      plan_id VARCHAR(64) NOT NULL,
      title VARCHAR(160) NOT NULL,
      meal_type VARCHAR(40) NOT NULL,
      prep_minutes INT NOT NULL DEFAULT 15,
      difficulty VARCHAR(32) NOT NULL DEFAULT 'Facile',
      servings INT NOT NULL DEFAULT 1,
      kcal DECIMAL(7,1) NOT NULL DEFAULT 0,
      protein DECIMAL(6,1) NOT NULL DEFAULT 0,
      carbs DECIMAL(6,1) NOT NULL DEFAULT 0,
      fat DECIMAL(6,1) NOT NULL DEFAULT 0,
      image_url VARCHAR(512) DEFAULT NULL,
      source_type VARCHAR(24) NOT NULL DEFAULT 'manual',
      source_url VARCHAR(512) DEFAULT NULL,
      description TEXT DEFAULT NULL,
      ingredients_json JSON NOT NULL,
      steps_json JSON NOT NULL,
      PRIMARY KEY (id),
      KEY idx_recipes_plan (plan_id),
      CONSTRAINT fk_recipes_plan FOREIGN KEY (plan_id) REFERENCES diet_plans (id) ON DELETE CASCADE
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS daily_food_swaps (
      date_key DATE NOT NULL,
      food_id VARCHAR(64) NOT NULL,
      alternative_id VARCHAR(64) DEFAULT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (date_key, food_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS daily_meal_status (
      date_key DATE NOT NULL,
      meal_id VARCHAR(64) NOT NULL,
      is_done TINYINT(1) NOT NULL DEFAULT 0,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (date_key, meal_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS daily_meal_recipes (
      date_key DATE NOT NULL,
      meal_id VARCHAR(64) NOT NULL,
      recipe_id VARCHAR(64) NOT NULL,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (date_key, meal_id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS shopping_checks (
      item_key VARCHAR(191) NOT NULL,
      is_checked TINYINT(1) NOT NULL DEFAULT 0,
      updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
      PRIMARY KEY (item_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS shopping_hidden_items (
      item_key VARCHAR(191) NOT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (item_key)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS shopping_custom_items (
      id VARCHAR(64) NOT NULL,
      name VARCHAR(160) NOT NULL,
      quantity DECIMAL(8,2) NOT NULL DEFAULT 1,
      unit VARCHAR(32) NOT NULL DEFAULT 'pz',
      category VARCHAR(64) NOT NULL DEFAULT 'Altro',
      is_checked TINYINT(1) NOT NULL DEFAULT 0,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS shopping_items (
      id VARCHAR(64) NOT NULL,
      name VARCHAR(160) NOT NULL,
      quantity DECIMAL(8,2) NOT NULL DEFAULT 1,
      unit VARCHAR(32) NOT NULL DEFAULT 'pz',
      category VARCHAR(64) NOT NULL DEFAULT 'Altro',
      is_checked TINYINT(1) NOT NULL DEFAULT 0,
      sort_order INT NOT NULL DEFAULT 0,
      source VARCHAR(16) NOT NULL DEFAULT 'custom',
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_shopping_items_order (sort_order)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
    `CREATE TABLE IF NOT EXISTS body_measurements (
      id VARCHAR(64) NOT NULL,
      recorded_on DATE NOT NULL,
      weight_kg DECIMAL(5,2) NOT NULL,
      waist_cm DECIMAL(5,1) DEFAULT NULL,
      hips_cm DECIMAL(5,1) DEFAULT NULL,
      chest_cm DECIMAL(5,1) DEFAULT NULL,
      arm_cm DECIMAL(5,1) DEFAULT NULL,
      thigh_cm DECIMAL(5,1) DEFAULT NULL,
      notes VARCHAR(255) DEFAULT NULL,
      created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (id),
      KEY idx_measurements_date (recorded_on)
    ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci`,
  ];

  for (const sql of statements) {
    await pool.query(sql);
  }
  await ensureColumn(pool, 'food_alternatives', 'origin', "VARCHAR(16) NOT NULL DEFAULT 'json'");
  await ensureColumn(pool, 'recipes', 'source_type', "VARCHAR(24) NOT NULL DEFAULT 'manual'");
  await ensureColumn(pool, 'recipes', 'source_url', 'VARCHAR(512) DEFAULT NULL');
}

async function seedMariaDBIfEmpty(pool: mysql.Pool): Promise<void> {
  const [rows] = await pool.query<mysql.RowDataPacket[]>('SELECT COUNT(*) AS cnt FROM diet_plans');
  if (Number(rows[0]?.cnt ?? 0) > 0) return;
  const sample = buildSampleState();
  await replacePlanInMariaDB(pool, {
    plan: sample.plan,
    days: sample.days,
    recipes: sample.recipes,
    measurements: sample.measurements,
  });
  for (const [k, v] of Object.entries(sample.shoppingChecks)) {
    await pool.execute(
      'INSERT INTO shopping_checks (item_key, is_checked) VALUES (?, ?) ON DUPLICATE KEY UPDATE is_checked = VALUES(is_checked)',
      [k, v ? 1 : 0]
    );
  }
  for (const item of sample.customShoppingItems) {
    await pool.execute(
      'INSERT INTO shopping_custom_items (id, name, quantity, unit, category, is_checked) VALUES (?, ?, ?, ?, ?, ?)',
      [item.id, item.name, item.quantity, item.unit, item.category, item.isChecked ? 1 : 0]
    );
  }
  for (const item of sample.shoppingItems) {
    await pool.execute(
      `INSERT INTO shopping_items (id, name, quantity, unit, category, is_checked, sort_order, source)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE name = VALUES(name)`,
      [item.id, item.name, item.quantity, item.unit, item.category, item.isChecked ? 1 : 0, item.sortOrder, item.source]
    );
  }
}

async function replacePlanInMariaDB(pool: mysql.Pool, bundle: ParsedImportBundle): Promise<void> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    await conn.query('UPDATE diet_plans SET is_active = 0');
    await conn.execute(
      `INSERT INTO diet_plans (id, name, goal_note, target_kcal, target_protein, target_carbs, target_fat, goal_weight_kg, is_active)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1)`,
      [
        bundle.plan.id,
        bundle.plan.name,
        bundle.plan.goalNote,
        bundle.plan.targetKcal,
        bundle.plan.targetProtein,
        bundle.plan.targetCarbs,
        bundle.plan.targetFat,
        bundle.plan.goalWeightKg,
      ]
    );

    for (const day of bundle.days) {
      await conn.execute(
        'INSERT INTO diet_days (id, plan_id, day_index, label, focus_note) VALUES (?, ?, ?, ?, ?)',
        [day.id, bundle.plan.id, day.dayIndex, day.label, day.focusNote ?? null]
      );
      for (let mIdx = 0; mIdx < day.meals.length; mIdx += 1) {
        const meal = day.meals[mIdx];
        await conn.execute(
          `INSERT INTO diet_meals (id, day_id, meal_order, meal_type, title, scheduled_time, image_url, notes, is_done)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [meal.id, day.id, mIdx, meal.mealType, meal.title, meal.scheduledTime, meal.imageUrl ?? null, meal.notes ?? null, meal.isDone ? 1 : 0]
        );
        for (let fIdx = 0; fIdx < meal.foods.length; fIdx += 1) {
          const food = meal.foods[fIdx];
          await conn.execute(
            `INSERT INTO diet_foods (id, meal_id, food_order, name, category, quantity, unit, kcal, protein, carbs, fat, active_alternative_id)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              food.id,
              meal.id,
              fIdx,
              food.name,
              food.category,
              food.quantity,
              food.unit,
              food.kcal,
              food.protein,
              food.carbs,
              food.fat,
              food.activeAlternativeId,
            ]
          );
          for (let aIdx = 0; aIdx < food.alternatives.length; aIdx += 1) {
            const alt = food.alternatives[aIdx];
            await conn.execute(
              `INSERT INTO food_alternatives (id, food_id, alt_order, name, category, quantity, unit, kcal, protein, carbs, fat, origin)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
              [alt.id, food.id, aIdx, alt.name, alt.category, alt.quantity, alt.unit, alt.kcal, alt.protein, alt.carbs, alt.fat, alt.origin ?? 'json']
            );
          }
        }
      }
    }

    for (const rec of bundle.recipes) {
      await conn.execute(
        `INSERT INTO recipes (id, plan_id, title, meal_type, prep_minutes, difficulty, servings, kcal, protein, carbs, fat, image_url, source_type, source_url, description, ingredients_json, steps_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          rec.id,
          bundle.plan.id,
          rec.title,
          rec.mealType,
          rec.prepMinutes,
          rec.difficulty,
          rec.servings,
          rec.kcal,
          rec.protein,
          rec.carbs,
          rec.fat,
          rec.imageUrl ?? null,
          rec.sourceType ?? 'manual',
          rec.sourceUrl ?? null,
          rec.description,
          JSON.stringify(rec.ingredients),
          JSON.stringify(rec.steps),
        ]
      );
    }

    for (const m of bundle.measurements) {
      await conn.execute(
        `INSERT INTO body_measurements (id, recorded_on, weight_kg, waist_cm, hips_cm, chest_cm, arm_cm, thigh_cm, notes)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON DUPLICATE KEY UPDATE weight_kg = VALUES(weight_kg)`,
        [m.id, m.recordedOn, m.weightKg, m.waistCm, m.hipsCm, m.chestCm, m.armCm, m.thighCm, m.notes]
      );
    }

    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
}

async function ensureBackend(): Promise<boolean> {
  if (!hasMariaConfig()) {
    return false;
  }
  if (!mariaInitPromise) {
    mariaInitPromise = (async () => {
      try {
        mariaPool = mysql.createPool({
          host: process.env.DB_HOST,
          port: Number(process.env.DB_PORT || 3306),
          user: process.env.DB_USER,
          password: process.env.DB_PASSWORD ?? '',
          database: process.env.DB_NAME,
          waitForConnections: true,
          connectionLimit: 6,
          charset: 'utf8mb4',
        });
        await initMariaDBSchema(mariaPool);
        await seedMariaDBIfEmpty(mariaPool);
        return true;
      } catch (err) {
        console.error('MariaDB non raggiungibile, uso archivio JSON locale del server:', (err as Error).message);
        return false;
      }
    })();
  }
  return mariaInitPromise;
}

function readLocalStore(): AppState {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(STORE_PATH)) {
    const sample = buildSampleState();
    writeLocalStore(sample);
    return sample;
  }
  const raw = fs.readFileSync(STORE_PATH, 'utf-8');
  const parsed = JSON.parse(raw) as Partial<AppState>;
  const base = buildSampleState();
  return {
    storageMode: 'local',
    plan: parsed.plan ?? base.plan,
    days: parsed.days ?? base.days,
    dateSwaps: parsed.dateSwaps ?? {},
    dateMealsDone: parsed.dateMealsDone ?? {},
    dateMealRecipes: parsed.dateMealRecipes ?? {},
    recipes: parsed.recipes ?? base.recipes,
    shoppingChecks: parsed.shoppingChecks ?? {},
    shoppingHiddenKeys: parsed.shoppingHiddenKeys ?? [],
    customShoppingItems: parsed.customShoppingItems ?? [],
    shoppingItems: Array.isArray(parsed.shoppingItems)
      ? parsed.shoppingItems
      : (parsed.customShoppingItems ?? []).map((c, idx) => ({
          id: c.id,
          name: c.name,
          quantity: c.quantity,
          unit: c.unit,
          category: c.category,
          isChecked: c.isChecked,
          sortOrder: idx,
          source: 'custom' as const,
        })),
    measurements: parsed.measurements ?? base.measurements,
  };
}

function writeLocalStore(state: AppState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(state, null, 2), 'utf-8');
  fs.renameSync(tmpPath, STORE_PATH);
}

function parseJsonColumn<T>(val: unknown, fallback: T): T {
  if (Array.isArray(val) || (val && typeof val === 'object')) return val as T;
  if (typeof val === 'string') {
    try {
      return JSON.parse(val) as T;
    } catch {
      return fallback;
    }
  }
  return fallback;
}

function formatSqlDateKey(val: unknown): string {
  if (val instanceof Date) return val.toISOString().slice(0, 10);
  return String(val).slice(0, 10);
}

export async function getAppState(): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (!isMaria || !mariaPool) {
    return readLocalStore();
  }

  const [planRows] = await mariaPool.query<mysql.RowDataPacket[]>(
    'SELECT * FROM diet_plans WHERE is_active = 1 ORDER BY created_at DESC LIMIT 1'
  );
  if (planRows.length === 0) {
    await seedMariaDBIfEmpty(mariaPool);
    return getAppState();
  }
  const p = planRows[0];
  const plan: DietPlan = {
    id: String(p.id),
    name: String(p.name),
    goalNote: String(p.goal_note ?? ''),
    targetKcal: Number(p.target_kcal ?? 1950),
    targetProtein: Number(p.target_protein ?? 130),
    targetCarbs: Number(p.target_carbs ?? 200),
    targetFat: Number(p.target_fat ?? 65),
    goalWeightKg: p.goal_weight_kg !== null ? Number(p.goal_weight_kg) : null,
    createdAt: new Date(p.created_at).toISOString(),
  };

  const [dayRows] = await mariaPool.query<mysql.RowDataPacket[]>(
    'SELECT * FROM diet_days WHERE plan_id = ? ORDER BY day_index ASC',
    [plan.id]
  );
  const [mealRows] = await mariaPool.query<mysql.RowDataPacket[]>(
    `SELECT m.* FROM diet_meals m
     INNER JOIN diet_days d ON d.id = m.day_id
     WHERE d.plan_id = ?
     ORDER BY m.meal_order ASC`,
    [plan.id]
  );
  const [foodRows] = await mariaPool.query<mysql.RowDataPacket[]>(
    `SELECT f.* FROM diet_foods f
     INNER JOIN diet_meals m ON m.id = f.meal_id
     INNER JOIN diet_days d ON d.id = m.day_id
     WHERE d.plan_id = ?
     ORDER BY f.food_order ASC`,
    [plan.id]
  );
  const [altRows] = await mariaPool.query<mysql.RowDataPacket[]>(
    `SELECT a.* FROM food_alternatives a
     INNER JOIN diet_foods f ON f.id = a.food_id
     INNER JOIN diet_meals m ON m.id = f.meal_id
     INNER JOIN diet_days d ON d.id = m.day_id
     WHERE d.plan_id = ?
     ORDER BY a.alt_order ASC`,
    [plan.id]
  );

  const altsByFood = new Map<string, FoodAlternative[]>();
  for (const a of altRows) {
    const list = altsByFood.get(String(a.food_id)) ?? [];
    const originRaw = String(a.origin ?? 'json');
    list.push({
      id: String(a.id),
      name: String(a.name),
      category: String(a.category) as FoodCategory,
      quantity: Number(a.quantity),
      unit: String(a.unit),
      kcal: Number(a.kcal),
      protein: Number(a.protein),
      carbs: Number(a.carbs),
      fat: Number(a.fat),
      origin: originRaw === 'manual' || originRaw === 'ai' ? originRaw : 'json',
    });
    altsByFood.set(String(a.food_id), list);
  }

  const foodsByMeal = new Map<string, DietFood[]>();
  for (const f of foodRows) {
    const list = foodsByMeal.get(String(f.meal_id)) ?? [];
    list.push({
      id: String(f.id),
      name: String(f.name),
      category: String(f.category) as FoodCategory,
      quantity: Number(f.quantity),
      unit: String(f.unit),
      kcal: Number(f.kcal),
      protein: Number(f.protein),
      carbs: Number(f.carbs),
      fat: Number(f.fat),
      activeAlternativeId: f.active_alternative_id ? String(f.active_alternative_id) : null,
      alternatives: altsByFood.get(String(f.id)) ?? [],
    });
    foodsByMeal.set(String(f.meal_id), list);
  }

  const mealsByDay = new Map<string, DietMeal[]>();
  for (const m of mealRows) {
    const list = mealsByDay.get(String(m.day_id)) ?? [];
    list.push({
      id: String(m.id),
      mealType: String(m.meal_type),
      title: String(m.title),
      scheduledTime: String(m.scheduled_time ?? ''),
      imageUrl: m.image_url ? String(m.image_url) : undefined,
      notes: m.notes ? String(m.notes) : undefined,
      isDone: Boolean(m.is_done),
      foods: foodsByMeal.get(String(m.id)) ?? [],
    });
    mealsByDay.set(String(m.day_id), list);
  }

  const days: DietDay[] = dayRows.map((d) => ({
    id: String(d.id),
    dayIndex: Number(d.day_index),
    label: String(d.label),
    focusNote: d.focus_note ? String(d.focus_note) : undefined,
    meals: mealsByDay.get(String(d.id)) ?? [],
  }));

  const [swapRows] = await mariaPool.query<mysql.RowDataPacket[]>('SELECT date_key, food_id, alternative_id FROM daily_food_swaps');
  const dateSwaps: Record<string, Record<string, string | null>> = {};
  for (const row of swapRows) {
    const dk = formatSqlDateKey(row.date_key);
    dateSwaps[dk] = dateSwaps[dk] ?? {};
    dateSwaps[dk][String(row.food_id)] = row.alternative_id ? String(row.alternative_id) : null;
  }

  const [statusRows] = await mariaPool.query<mysql.RowDataPacket[]>('SELECT date_key, meal_id, is_done FROM daily_meal_status');
  const dateMealsDone: Record<string, Record<string, boolean>> = {};
  for (const row of statusRows) {
    const dk = formatSqlDateKey(row.date_key);
    dateMealsDone[dk] = dateMealsDone[dk] ?? {};
    dateMealsDone[dk][String(row.meal_id)] = Boolean(row.is_done);
  }

  const [linkRows] = await mariaPool.query<mysql.RowDataPacket[]>('SELECT date_key, meal_id, recipe_id FROM daily_meal_recipes');
  const dateMealRecipes: Record<string, Record<string, string>> = {};
  for (const row of linkRows) {
    const dk = formatSqlDateKey(row.date_key);
    dateMealRecipes[dk] = dateMealRecipes[dk] ?? {};
    dateMealRecipes[dk][String(row.meal_id)] = String(row.recipe_id);
  }

  const [recipeRows] = await mariaPool.query<mysql.RowDataPacket[]>(
    'SELECT * FROM recipes WHERE plan_id = ?',
    [plan.id]
  );
  const recipes: Recipe[] = recipeRows.map((r) => {
    const st = String(r.source_type ?? 'manual');
    const sourceType: RecipeSourceType =
      st === 'web' || st === 'youtube' || st === 'ai' ? st : 'manual';
    return {
      id: String(r.id),
      title: String(r.title),
      mealType: String(r.meal_type),
      prepMinutes: Number(r.prep_minutes),
      difficulty: r.difficulty === 'Veloce' || r.difficulty === 'Media' ? r.difficulty : 'Facile',
      servings: Number(r.servings),
      kcal: Number(r.kcal),
      protein: Number(r.protein),
      carbs: Number(r.carbs),
      fat: Number(r.fat),
      imageUrl: r.image_url ? String(r.image_url) : undefined,
      sourceType,
      sourceUrl: r.source_url ? String(r.source_url) : undefined,
      description: String(r.description ?? ''),
      ingredients: parseJsonColumn<RecipeIngredient[]>(r.ingredients_json, []),
      steps: parseJsonColumn<string[]>(r.steps_json, []),
    };
  });

  const [checkRows] = await mariaPool.query<mysql.RowDataPacket[]>('SELECT item_key, is_checked FROM shopping_checks');
  const shoppingChecks: Record<string, boolean> = {};
  for (const row of checkRows) {
    shoppingChecks[String(row.item_key)] = Boolean(row.is_checked);
  }

  const [hiddenRows] = await mariaPool.query<mysql.RowDataPacket[]>('SELECT item_key FROM shopping_hidden_items');
  const shoppingHiddenKeys: string[] = hiddenRows.map((row) => String(row.item_key));

  const [customRows] = await mariaPool.query<mysql.RowDataPacket[]>(
    'SELECT * FROM shopping_custom_items ORDER BY created_at DESC'
  );
  const customShoppingItems: CustomShoppingItem[] = customRows.map((c) => ({
    id: String(c.id),
    name: String(c.name),
    quantity: Number(c.quantity),
    unit: String(c.unit),
    category: String(c.category) as FoodCategory,
    isChecked: Boolean(c.is_checked),
  }));

  const [itemRows] = await mariaPool.query<mysql.RowDataPacket[]>(
    'SELECT * FROM shopping_items ORDER BY sort_order ASC, created_at ASC'
  );
  const shoppingItems: ShoppingListItem[] = itemRows.map((row, idx) => ({
    id: String(row.id),
    name: String(row.name),
    quantity: Number(row.quantity),
    unit: String(row.unit),
    category: String(row.category) as FoodCategory,
    isChecked: Boolean(row.is_checked),
    sortOrder: Number.isFinite(Number(row.sort_order)) ? Number(row.sort_order) : idx,
    source: row.source === 'plan' ? 'plan' : 'custom',
  }));

  const [measRows] = await mariaPool.query<mysql.RowDataPacket[]>(
    'SELECT * FROM body_measurements ORDER BY recorded_on ASC, created_at ASC'
  );
  const measurements: BodyMeasurement[] = measRows.map((m) => ({
    id: String(m.id),
    recordedOn: formatSqlDateKey(m.recorded_on),
    weightKg: Number(m.weight_kg),
    waistCm: m.waist_cm !== null ? Number(m.waist_cm) : null,
    hipsCm: m.hips_cm !== null ? Number(m.hips_cm) : null,
    chestCm: m.chest_cm !== null ? Number(m.chest_cm) : null,
    armCm: m.arm_cm !== null ? Number(m.arm_cm) : null,
    thighCm: m.thigh_cm !== null ? Number(m.thigh_cm) : null,
    notes: String(m.notes ?? ''),
  }));

  return {
    storageMode: 'mariadb',
    plan,
    days,
    dateSwaps,
    dateMealsDone,
    dateMealRecipes,
    recipes,
    shoppingChecks,
    shoppingHiddenKeys,
    customShoppingItems,
    shoppingItems,
    measurements,
  };
}

export async function importDietBundle(bundle: ParsedImportBundle): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await replacePlanInMariaDB(mariaPool, bundle);
    return getAppState();
  }
  const current = readLocalStore();
  const next: AppState = {
    ...current,
    plan: bundle.plan,
    days: bundle.days,
    dateSwaps: {},
    dateMealsDone: {},
    dateMealRecipes: {},
    recipes: bundle.recipes.length > 0 ? bundle.recipes : current.recipes,
    measurements: bundle.measurements.length > 0 ? bundle.measurements : current.measurements,
    shoppingChecks: {},
    shoppingHiddenKeys: [],
  };
  writeLocalStore(next);
  return next;
}

export async function swapFoodAlternative(
  foodId: string,
  alternativeId: string | null,
  rawDateKey?: string
): Promise<AppState> {
  const dateKey = normalizeDateKey(rawDateKey);
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    if (alternativeId) {
      const [altCheck] = await mariaPool.execute<mysql.RowDataPacket[]>(
        'SELECT id FROM food_alternatives WHERE id = ? AND food_id = ?',
        [alternativeId, foodId]
      );
      if (altCheck.length === 0) {
        throw new Error('Alternativa non trovata per questo alimento.');
      }
    }
    await mariaPool.execute(
      `INSERT INTO daily_food_swaps (date_key, food_id, alternative_id) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE alternative_id = VALUES(alternative_id)`,
      [dateKey, foodId, alternativeId]
    );
    return getAppState();
  }

  const state = readLocalStore();
  let targetFood: DietFood | null = null;
  for (const day of state.days) {
    for (const meal of day.meals) {
      for (const food of meal.foods) {
        if (food.id === foodId) targetFood = food;
      }
    }
  }
  if (!targetFood) throw new Error('Alimento non trovato.');
  if (alternativeId && !targetFood.alternatives.some((a) => a.id === alternativeId)) {
    throw new Error('Alternativa non trovata per questo alimento.');
  }

  state.dateSwaps[dateKey] = state.dateSwaps[dateKey] ?? {};
  state.dateSwaps[dateKey][foodId] = alternativeId;
  writeLocalStore(state);
  return state;
}

export async function addFoodAlternative(
  foodId: string,
  input: Omit<FoodAlternative, 'id'>,
  activateDateKey?: string
): Promise<AppState> {
  const altId = `alt-${crypto.randomBytes(4).toString('hex')}`;
  const dateKey = activateDateKey ? normalizeDateKey(activateDateKey) : null;
  const isMaria = await ensureBackend();

  if (isMaria && mariaPool) {
    const [cntRows] = await mariaPool.execute<mysql.RowDataPacket[]>(
      'SELECT COALESCE(MAX(alt_order), -1) + 1 AS next_order FROM food_alternatives WHERE food_id = ?',
      [foodId]
    );
    const nextOrder = Number(cntRows[0]?.next_order ?? 0);
    await mariaPool.execute(
      `INSERT INTO food_alternatives (id, food_id, alt_order, name, category, quantity, unit, kcal, protein, carbs, fat, origin)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        altId,
        foodId,
        nextOrder,
        input.name,
        input.category,
        input.quantity,
        input.unit,
        input.kcal,
        input.protein,
        input.carbs,
        input.fat,
        input.origin ?? 'manual',
      ]
    );
    if (dateKey) {
      await mariaPool.execute(
        `INSERT INTO daily_food_swaps (date_key, food_id, alternative_id) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE alternative_id = VALUES(alternative_id)`,
        [dateKey, foodId, altId]
      );
    }
    return getAppState();
  }

  const state = readLocalStore();
  let found = false;
  for (const day of state.days) {
    for (const meal of day.meals) {
      for (const food of meal.foods) {
        if (food.id === foodId) {
          food.alternatives.push({ id: altId, ...input });
          found = true;
        }
      }
    }
  }
  if (!found) throw new Error('Alimento non trovato.');
  if (dateKey) {
    state.dateSwaps[dateKey] = state.dateSwaps[dateKey] ?? {};
    state.dateSwaps[dateKey][foodId] = altId;
  }
  writeLocalStore(state);
  return state;
}

export async function toggleMealDone(mealId: string, rawDateKey?: string): Promise<AppState> {
  const dateKey = normalizeDateKey(rawDateKey);
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    const [rows] = await mariaPool.execute<mysql.RowDataPacket[]>(
      'SELECT is_done FROM daily_meal_status WHERE date_key = ? AND meal_id = ?',
      [dateKey, mealId]
    );
    const nextVal = rows.length > 0 ? (Boolean(rows[0].is_done) ? 0 : 1) : 1;
    await mariaPool.execute(
      `INSERT INTO daily_meal_status (date_key, meal_id, is_done) VALUES (?, ?, ?)
       ON DUPLICATE KEY UPDATE is_done = VALUES(is_done)`,
      [dateKey, mealId, nextVal]
    );
    return getAppState();
  }

  const state = readLocalStore();
  state.dateMealsDone[dateKey] = state.dateMealsDone[dateKey] ?? {};
  const prev = Boolean(state.dateMealsDone[dateKey][mealId]);
  state.dateMealsDone[dateKey][mealId] = !prev;
  writeLocalStore(state);
  return state;
}

export async function linkMealRecipe(
  mealId: string,
  recipeId: string | null,
  rawDateKey?: string
): Promise<AppState> {
  const dateKey = normalizeDateKey(rawDateKey);
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    if (!recipeId) {
      await mariaPool.execute('DELETE FROM daily_meal_recipes WHERE date_key = ? AND meal_id = ?', [dateKey, mealId]);
    } else {
      await mariaPool.execute(
        `INSERT INTO daily_meal_recipes (date_key, meal_id, recipe_id) VALUES (?, ?, ?)
         ON DUPLICATE KEY UPDATE recipe_id = VALUES(recipe_id)`,
        [dateKey, mealId, recipeId]
      );
    }
    return getAppState();
  }

  const state = readLocalStore();
  state.dateMealRecipes[dateKey] = state.dateMealRecipes[dateKey] ?? {};
  if (!recipeId) {
    delete state.dateMealRecipes[dateKey][mealId];
  } else {
    state.dateMealRecipes[dateKey][mealId] = recipeId;
  }
  writeLocalStore(state);
  return state;
}

export async function toggleShoppingCheck(itemKey: string, isChecked: boolean): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.execute(
      'INSERT INTO shopping_checks (item_key, is_checked) VALUES (?, ?) ON DUPLICATE KEY UPDATE is_checked = VALUES(is_checked)',
      [itemKey, isChecked ? 1 : 0]
    );
    return getAppState();
  }
  const state = readLocalStore();
  state.shoppingChecks[itemKey] = isChecked;
  writeLocalStore(state);
  return state;
}

export async function addCustomShoppingItem(input: {
  name: string;
  quantity: number;
  unit: string;
  category: FoodCategory;
}): Promise<AppState> {
  const id = `custom-${crypto.randomBytes(4).toString('hex')}`;
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.execute(
      'INSERT INTO shopping_custom_items (id, name, quantity, unit, category, is_checked) VALUES (?, ?, ?, ?, ?, 0)',
      [id, input.name, input.quantity, input.unit, input.category]
    );
    return getAppState();
  }
  const state = readLocalStore();
  state.customShoppingItems.unshift({
    id,
    name: input.name,
    quantity: input.quantity,
    unit: input.unit,
    category: input.category,
    isChecked: false,
  });
  writeLocalStore(state);
  return state;
}

export async function toggleCustomShoppingItem(id: string): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.execute('UPDATE shopping_custom_items SET is_checked = IF(is_checked = 1, 0, 1) WHERE id = ?', [id]);
    return getAppState();
  }
  const state = readLocalStore();
  const target = state.customShoppingItems.find((i) => i.id === id);
  if (target) target.isChecked = !target.isChecked;
  writeLocalStore(state);
  return state;
}

export async function deleteCustomShoppingItem(id: string): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.execute('DELETE FROM shopping_custom_items WHERE id = ?', [id]);
    return getAppState();
  }
  const state = readLocalStore();
  state.customShoppingItems = state.customShoppingItems.filter((i) => i.id !== id);
  writeLocalStore(state);
  return state;
}

export async function resetShoppingChecks(): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.query('DELETE FROM shopping_checks');
    await mariaPool.query('UPDATE shopping_custom_items SET is_checked = 0');
    return getAppState();
  }
  const state = readLocalStore();
  state.shoppingChecks = {};
  state.customShoppingItems = state.customShoppingItems.map((i) => ({ ...i, isChecked: false }));
  writeLocalStore(state);
  return state;
}

export async function addMeasurement(input: Omit<BodyMeasurement, 'id'>): Promise<AppState> {
  const id = `m-${crypto.randomBytes(4).toString('hex')}`;
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.execute(
      `INSERT INTO body_measurements (id, recorded_on, weight_kg, waist_cm, hips_cm, chest_cm, arm_cm, thigh_cm, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [id, input.recordedOn, input.weightKg, input.waistCm, input.hipsCm, input.chestCm, input.armCm, input.thighCm, input.notes]
    );
    return getAppState();
  }
  const state = readLocalStore();
  state.measurements.push({ id, ...input });
  state.measurements.sort((a, b) => a.recordedOn.localeCompare(b.recordedOn));
  writeLocalStore(state);
  return state;
}

export async function deleteMeasurement(id: string): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.execute('DELETE FROM body_measurements WHERE id = ?', [id]);
    return getAppState();
  }
  const state = readLocalStore();
  state.measurements = state.measurements.filter((m) => m.id !== id);
  writeLocalStore(state);
  return state;
}

export async function updateGoalWeight(goalWeightKg: number | null): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.execute('UPDATE diet_plans SET goal_weight_kg = ? WHERE is_active = 1', [goalWeightKg]);
    return getAppState();
  }
  const state = readLocalStore();
  state.plan.goalWeightKg = goalWeightKg;
  writeLocalStore(state);
  return state;
}

export async function addCustomRecipe(input: Omit<Recipe, 'id'>): Promise<{ state: AppState; recipeId: string }> {
  const id = `rec-${crypto.randomBytes(4).toString('hex')}`;
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    const current = await getAppState();
    await mariaPool.execute(
      `INSERT INTO recipes (id, plan_id, title, meal_type, prep_minutes, difficulty, servings, kcal, protein, carbs, fat, image_url, source_type, source_url, description, ingredients_json, steps_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        current.plan.id,
        input.title,
        input.mealType,
        input.prepMinutes,
        input.difficulty,
        input.servings,
        input.kcal,
        input.protein,
        input.carbs,
        input.fat,
        input.imageUrl ?? null,
        input.sourceType ?? 'manual',
        input.sourceUrl ?? null,
        input.description,
        JSON.stringify(input.ingredients),
        JSON.stringify(input.steps),
      ]
    );
    return { state: await getAppState(), recipeId: id };
  }
  const state = readLocalStore();
  state.recipes.unshift({ id, ...input });
  writeLocalStore(state);
  return { state, recipeId: id };
}

export async function hideShoppingItem(itemKey: string): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.execute(
      'INSERT INTO shopping_hidden_items (item_key) VALUES (?) ON DUPLICATE KEY UPDATE item_key = VALUES(item_key)',
      [itemKey]
    );
    return getAppState();
  }
  const state = readLocalStore();
  if (!state.shoppingHiddenKeys.includes(itemKey)) {
    state.shoppingHiddenKeys.push(itemKey);
  }
  writeLocalStore(state);
  return state;
}

export async function regenerateShoppingList(): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.query('DELETE FROM shopping_hidden_items');
    return getAppState();
  }
  const state = readLocalStore();
  state.shoppingHiddenKeys = [];
  writeLocalStore(state);
  return state;
}

function jsWeekdayToMondayIndex(date: Date): number {
  const d = date.getDay();
  return d === 0 ? 6 : d - 1;
}

function buildDefaultWeekKeys(): string[] {
  const today = new Date();
  const monday = new Date(today.getFullYear(), today.getMonth(), today.getDate() - jsWeekdayToMondayIndex(today));
  const keys: string[] = [];
  for (let i = 0; i < 7; i += 1) {
    const dt = new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + i);
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');
    keys.push(`${y}-${m}-${d}`);
  }
  return keys;
}

export async function generateShoppingListSnapshot(rawDateKeys?: string[]): Promise<AppState> {
  const current = await getAppState();
  const dateKeys =
    Array.isArray(rawDateKeys) && rawDateKeys.length > 0
      ? rawDateKeys.filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).slice(0, 14)
      : buildDefaultWeekKeys();

  const effectiveKeys = dateKeys.length > 0 ? dateKeys : buildDefaultWeekKeys();
  const map = new Map<string, { name: string; quantity: number; unit: string; category: FoodCategory }>();

  for (const dk of effectiveKeys) {
    const [y, m, d] = dk.split('-').map(Number);
    const dayIndex = jsWeekdayToMondayIndex(new Date(y, m - 1, d));
    const templateDay = current.days[dayIndex];
    if (!templateDay) continue;
    const swapsForDate = current.dateSwaps[dk];
    for (const meal of templateDay.meals) {
      for (const food of meal.foods) {
        const active = getActiveFood(food, swapsForDate);
        const parts = splitCompoundFoodName(active.name);
        const shareQty = roundShoppingQty(active.quantity / parts.length);
        for (const partName of parts) {
          const aggKey = normalizeShoppingKey(partName, active.unit);
          const existing = map.get(aggKey);
          if (existing) {
            existing.quantity = roundShoppingQty(existing.quantity + shareQty);
          } else {
            map.set(aggKey, {
              name: partName,
              quantity: shareQty,
              unit: active.unit,
              category: inferCategory(partName, active.category),
            });
          }
        }
      }
    }
  }

  const generated = Array.from(map.values())
    .sort((a, b) => a.name.localeCompare(b.name, 'it'))
    .map((item, idx): ShoppingListItem => ({
      id: `plan-${crypto.randomBytes(4).toString('hex')}`,
      name: item.name,
      quantity: item.quantity,
      unit: item.unit,
      category: item.category,
      isChecked: false,
      sortOrder: idx,
      source: 'plan',
    }));

  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    const conn = await mariaPool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query("DELETE FROM shopping_items WHERE source = 'plan'");
      const [customRows] = await conn.query<mysql.RowDataPacket[]>(
        "SELECT id FROM shopping_items WHERE source = 'custom' ORDER BY sort_order ASC, created_at ASC"
      );
      for (const item of generated) {
        await conn.execute(
          `INSERT INTO shopping_items (id, name, quantity, unit, category, is_checked, sort_order, source)
           VALUES (?, ?, ?, ?, ?, 0, ?, 'plan')`,
          [item.id, item.name, item.quantity, item.unit, item.category, item.sortOrder]
        );
      }
      let nextOrder = generated.length;
      for (const row of customRows) {
        await conn.execute('UPDATE shopping_items SET sort_order = ? WHERE id = ?', [
          nextOrder,
          String(row.id),
        ]);
        nextOrder += 1;
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return getAppState();
  }

  const state = readLocalStore();
  const keptCustom = state.shoppingItems
    .filter((i) => i.source === 'custom')
    .map((i, idx) => ({ ...i, sortOrder: generated.length + idx }));
  state.shoppingItems = [...generated, ...keptCustom];
  writeLocalStore(state);
  return state;
}

export async function addShoppingItem(input: {
  name: string;
  quantity: number;
  unit: string;
  category: FoodCategory;
  source?: 'plan' | 'custom';
}): Promise<AppState> {
  const source = input.source === 'plan' ? 'plan' : 'custom';
  const parts = splitCompoundFoodName(input.name);
  const shareQty = roundShoppingQty(input.quantity / Math.max(1, parts.length));
  const isMaria = await ensureBackend();

  if (isMaria && mariaPool) {
    const conn = await mariaPool.getConnection();
    try {
      await conn.beginTransaction();
      const [existingRows] = await conn.query<mysql.RowDataPacket[]>(
        'SELECT id, name, quantity, unit, sort_order FROM shopping_items ORDER BY sort_order ASC'
      );
      const existingByKey = new Map<string, { id: string; quantity: number }>();
      let maxOrder = -1;
      for (const row of existingRows) {
        const key = normalizeShoppingKey(String(row.name), String(row.unit));
        if (!existingByKey.has(key)) {
          existingByKey.set(key, { id: String(row.id), quantity: Number(row.quantity) });
        }
        maxOrder = Math.max(maxOrder, Number(row.sort_order ?? 0));
      }

      for (const partName of parts) {
        const key = normalizeShoppingKey(partName, input.unit);
        const match = existingByKey.get(key);
        if (match) {
          const nextQty = roundShoppingQty(match.quantity + shareQty);
          await conn.execute(
            'UPDATE shopping_items SET quantity = ?, is_checked = 0 WHERE id = ?',
            [nextQty, match.id]
          );
          match.quantity = nextQty;
        } else {
          const id = `item-${crypto.randomBytes(4).toString('hex')}`;
          maxOrder += 1;
          const cat = inferCategory(partName, input.category);
          await conn.execute(
            `INSERT INTO shopping_items (id, name, quantity, unit, category, is_checked, sort_order, source)
             VALUES (?, ?, ?, ?, ?, 0, ?, ?)`,
            [id, partName, shareQty, input.unit, cat, maxOrder, source]
          );
          existingByKey.set(key, { id, quantity: shareQty });
        }
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return getAppState();
  }

  const state = readLocalStore();
  let maxOrder = state.shoppingItems.reduce((m, i) => Math.max(m, i.sortOrder), -1);
  for (const partName of parts) {
    const key = normalizeShoppingKey(partName, input.unit);
    const match = state.shoppingItems.find((i) => normalizeShoppingKey(i.name, i.unit) === key);
    if (match) {
      match.quantity = roundShoppingQty(match.quantity + shareQty);
      match.isChecked = false;
    } else {
      maxOrder += 1;
      state.shoppingItems.push({
        id: `item-${crypto.randomBytes(4).toString('hex')}`,
        name: partName,
        quantity: shareQty,
        unit: input.unit,
        category: inferCategory(partName, input.category),
        isChecked: false,
        sortOrder: maxOrder,
        source,
      });
    }
  }
  writeLocalStore(state);
  return state;
}

export async function normalizeShoppingListItems(): Promise<AppState> {
  const current = await getAppState();
  const ordered = [...current.shoppingItems].sort((a, b) => a.sortOrder - b.sortOrder);
  const mergedMap = new Map<string, ShoppingListItem>();
  const result: ShoppingListItem[] = [];

  for (const item of ordered) {
    const parts = splitCompoundFoodName(item.name);
    const shareQty = roundShoppingQty(item.quantity / Math.max(1, parts.length));
    for (const partName of parts) {
      const key = normalizeShoppingKey(partName, item.unit);
      const existing = mergedMap.get(key);
      if (existing) {
        existing.quantity = roundShoppingQty(existing.quantity + shareQty);
        existing.isChecked = existing.isChecked && item.isChecked;
      } else {
        const entry: ShoppingListItem = {
          id: parts.length === 1 ? item.id : `item-${crypto.randomBytes(4).toString('hex')}`,
          name: partName,
          quantity: shareQty,
          unit: item.unit,
          category: inferCategory(partName, item.category),
          isChecked: item.isChecked,
          sortOrder: result.length,
          source: item.source,
        };
        mergedMap.set(key, entry);
        result.push(entry);
      }
    }
  }

  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    const conn = await mariaPool.getConnection();
    try {
      await conn.beginTransaction();
      await conn.query('DELETE FROM shopping_items');
      for (let i = 0; i < result.length; i += 1) {
        const item = result[i];
        await conn.execute(
          `INSERT INTO shopping_items (id, name, quantity, unit, category, is_checked, sort_order, source)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [item.id, item.name, item.quantity, item.unit, item.category, item.isChecked ? 1 : 0, i, item.source]
        );
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return getAppState();
  }

  const state = readLocalStore();
  state.shoppingItems = result;
  writeLocalStore(state);
  return state;
}

export async function toggleShoppingItem(id: string): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.execute(
      'UPDATE shopping_items SET is_checked = IF(is_checked = 1, 0, 1) WHERE id = ?',
      [id]
    );
    return getAppState();
  }
  const state = readLocalStore();
  const target = state.shoppingItems.find((i) => i.id === id);
  if (target) target.isChecked = !target.isChecked;
  writeLocalStore(state);
  return state;
}

export async function deleteShoppingItem(id: string): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.execute('DELETE FROM shopping_items WHERE id = ?', [id]);
    return getAppState();
  }
  const state = readLocalStore();
  state.shoppingItems = state.shoppingItems.filter((i) => i.id !== id);
  writeLocalStore(state);
  return state;
}

export async function clearShoppingList(): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.query('DELETE FROM shopping_items');
    await mariaPool.query('DELETE FROM shopping_custom_items');
    await mariaPool.query('DELETE FROM shopping_checks');
    await mariaPool.query('DELETE FROM shopping_hidden_items');
    return getAppState();
  }
  const state = readLocalStore();
  state.shoppingItems = [];
  state.customShoppingItems = [];
  state.shoppingChecks = {};
  state.shoppingHiddenKeys = [];
  writeLocalStore(state);
  return state;
}

export async function resetShoppingItemChecks(): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.query('UPDATE shopping_items SET is_checked = 0');
    await mariaPool.query('DELETE FROM shopping_checks');
    await mariaPool.query('UPDATE shopping_custom_items SET is_checked = 0');
    return getAppState();
  }
  const state = readLocalStore();
  state.shoppingItems = state.shoppingItems.map((i) => ({ ...i, isChecked: false }));
  state.shoppingChecks = {};
  state.customShoppingItems = state.customShoppingItems.map((i) => ({ ...i, isChecked: false }));
  writeLocalStore(state);
  return state;
}

export async function reorderShoppingItems(orderedIds: string[]): Promise<AppState> {
  const cleanIds = orderedIds.filter((id) => typeof id === 'string' && id.trim().length > 0);
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    const conn = await mariaPool.getConnection();
    try {
      await conn.beginTransaction();
      for (let idx = 0; idx < cleanIds.length; idx += 1) {
        await conn.execute('UPDATE shopping_items SET sort_order = ? WHERE id = ?', [
          idx,
          cleanIds[idx],
        ]);
      }
      await conn.commit();
    } catch (err) {
      await conn.rollback();
      throw err;
    } finally {
      conn.release();
    }
    return getAppState();
  }

  const state = readLocalStore();
  const orderMap = new Map<string, number>();
  cleanIds.forEach((id, idx) => orderMap.set(id, idx));
  let tail = cleanIds.length;
  state.shoppingItems = state.shoppingItems
    .map((item) => ({
      ...item,
      sortOrder: orderMap.has(item.id) ? (orderMap.get(item.id) as number) : tail++,
    }))
    .sort((a, b) => a.sortOrder - b.sortOrder);
  writeLocalStore(state);
  return state;
}

export async function deleteRecipe(recipeId: string): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    await mariaPool.execute('DELETE FROM daily_meal_recipes WHERE recipe_id = ?', [recipeId]);
    await mariaPool.execute('DELETE FROM recipes WHERE id = ?', [recipeId]);
    return getAppState();
  }
  const state = readLocalStore();
  state.recipes = state.recipes.filter((r) => r.id !== recipeId);
  for (const dk of Object.keys(state.dateMealRecipes)) {
    const map = state.dateMealRecipes[dk];
    for (const mealId of Object.keys(map)) {
      if (map[mealId] === recipeId) {
        delete map[mealId];
      }
    }
  }
  writeLocalStore(state);
  return state;
}

export async function updateRecipeDetails(
  recipeId: string,
  patch: {
    description?: string;
    prepMinutes?: number;
    ingredients?: RecipeIngredient[];
    steps?: string[];
  }
): Promise<AppState> {
  const isMaria = await ensureBackend();
  if (isMaria && mariaPool) {
    const current = await getAppState();
    const target = current.recipes.find((r) => r.id === recipeId);
    if (!target) throw new Error('Ricetta non trovata.');
    await mariaPool.execute(
      `UPDATE recipes SET description = ?, prep_minutes = ?, ingredients_json = ?, steps_json = ? WHERE id = ?`,
      [
        patch.description ?? target.description,
        patch.prepMinutes ?? target.prepMinutes,
        JSON.stringify(patch.ingredients ?? target.ingredients),
        JSON.stringify(patch.steps ?? target.steps),
        recipeId,
      ]
    );
    return getAppState();
  }
  const state = readLocalStore();
  const target = state.recipes.find((r) => r.id === recipeId);
  if (!target) throw new Error('Ricetta non trovata.');
  if (patch.description !== undefined) target.description = patch.description;
  if (patch.prepMinutes !== undefined) target.prepMinutes = patch.prepMinutes;
  if (patch.ingredients !== undefined) target.ingredients = patch.ingredients;
  if (patch.steps !== undefined) target.steps = patch.steps;
  writeLocalStore(state);
  return state;
}

