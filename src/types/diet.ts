export type FoodCategory =
  | 'Ortofrutta'
  | 'Carne e Pesce'
  | 'Latticini e Uova'
  | 'Cereali e Pane'
  | 'Legumi e Dispensa'
  | 'Grassi e Frutta Secca'
  | 'Altro';

export interface MacroValues {
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
}

export interface FoodAlternative extends MacroValues {
  id: string;
  name: string;
  category: FoodCategory;
  quantity: number;
  unit: string;
  origin?: 'json' | 'manual' | 'ai';
}

export interface DietFood extends MacroValues {
  id: string;
  name: string;
  category: FoodCategory;
  quantity: number;
  unit: string;
  alternatives: FoodAlternative[];
  activeAlternativeId: string | null;
}

export interface DietMeal {
  id: string;
  mealType: string;
  title: string;
  scheduledTime: string;
  imageUrl?: string;
  notes?: string;
  isDone: boolean;
  foods: DietFood[];
}

export interface DietDay {
  id: string;
  dayIndex: number; // 0 = Lunedì ... 6 = Domenica
  label: string;
  focusNote?: string;
  meals: DietMeal[];
}

export interface RecipeIngredient {
  name: string;
  quantity: number;
  unit: string;
  category: FoodCategory;
}

export type RecipeSourceType = 'manual' | 'web' | 'youtube' | 'ai';

export interface Recipe extends MacroValues {
  id: string;
  title: string;
  mealType: string;
  prepMinutes: number;
  difficulty: 'Facile' | 'Media' | 'Veloce';
  servings: number;
  imageUrl?: string;
  sourceType?: RecipeSourceType;
  sourceUrl?: string;
  description: string;
  ingredients: RecipeIngredient[];
  steps: string[];
}

export interface DietPlan {
  id: string;
  name: string;
  goalNote: string;
  targetKcal: number;
  targetProtein: number;
  targetCarbs: number;
  targetFat: number;
  goalWeightKg: number | null;
  createdAt: string;
}

export interface CustomShoppingItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  category: FoodCategory;
  isChecked: boolean;
}

export interface ShoppingListItem {
  id: string;
  name: string;
  quantity: number;
  unit: string;
  category: FoodCategory;
  isChecked: boolean;
  sortOrder: number;
  source: 'plan' | 'custom';
}

export interface BodyMeasurement {
  id: string;
  recordedOn: string; // YYYY-MM-DD
  weightKg: number;
  waistCm: number | null;
  hipsCm: number | null;
  chestCm: number | null;
  armCm: number | null;
  thighCm: number | null;
  notes: string;
}

export interface WebRecipeCandidate {
  title: string;
  url: string;
  sourceType: 'web' | 'youtube';
  snippet?: string;
}

export interface AppUser {
  id: string;
  name: string;
  hasPin: boolean;
  createdAt: string;
}

export interface AppState {
  storageMode: 'mariadb' | 'local';
  currentUser?: AppUser;
  plan: DietPlan;
  days: DietDay[];
  dateSwaps: Record<string, Record<string, string | null>>;
  dateMealsDone: Record<string, Record<string, boolean>>;
  dateMealRecipes: Record<string, Record<string, string>>;
  recipes: Recipe[];
  shoppingChecks: Record<string, boolean>;
  shoppingHiddenKeys: string[];
  customShoppingItems: CustomShoppingItem[];
  shoppingItems: ShoppingListItem[];
  measurements: BodyMeasurement[];
}

export interface ActiveFoodSnapshot extends MacroValues {
  name: string;
  category: FoodCategory;
  quantity: number;
  unit: string;
  isSwapped: boolean;
  activeAlternativeId: string | null;
}

export function getActiveFood(
  food: DietFood,
  dateSwapMap?: Record<string, string | null>
): ActiveFoodSnapshot {
  const overrideId =
    dateSwapMap && Object.prototype.hasOwnProperty.call(dateSwapMap, food.id)
      ? dateSwapMap[food.id]
      : undefined;
  const effectiveAltId = overrideId !== undefined ? overrideId : food.activeAlternativeId;

  if (effectiveAltId) {
    const alt = food.alternatives.find((a) => a.id === effectiveAltId);
    if (alt) {
      return {
        name: alt.name,
        category: alt.category,
        quantity: alt.quantity,
        unit: alt.unit,
        kcal: alt.kcal,
        protein: alt.protein,
        carbs: alt.carbs,
        fat: alt.fat,
        isSwapped: true,
        activeAlternativeId: alt.id,
      };
    }
  }
  return {
    name: food.name,
    category: food.category,
    quantity: food.quantity,
    unit: food.unit,
    kcal: food.kcal,
    protein: food.protein,
    carbs: food.carbs,
    fat: food.fat,
    isSwapped: false,
    activeAlternativeId: null,
  };
}

export function sumMacros(items: MacroValues[]): MacroValues {
  return items.reduce(
    (acc, item) => ({
      kcal: Math.round((acc.kcal + (Number(item.kcal) || 0)) * 10) / 10,
      protein: Math.round((acc.protein + (Number(item.protein) || 0)) * 10) / 10,
      carbs: Math.round((acc.carbs + (Number(item.carbs) || 0)) * 10) / 10,
      fat: Math.round((acc.fat + (Number(item.fat) || 0)) * 10) / 10,
    }),
    { kcal: 0, protein: 0, carbs: 0, fat: 0 }
  );
}
