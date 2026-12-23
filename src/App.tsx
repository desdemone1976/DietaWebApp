import { useCallback, useEffect, useState } from 'react';
import {
  BookOpen,
  CalendarDays,
  Database,
  ShoppingBasket,
  TrendingDown,
  WifiOff,
} from 'lucide-react';
import type {
  ActiveFoodSnapshot,
  AppState,
  DietMeal,
  FoodCategory,
  Recipe,
  RecipeSourceType,
  WebRecipeCandidate,
} from './types/diet.ts';
import { toDateKey } from './lib/calendar.ts';
import { useOnlineStatus } from './hooks/usePWAInstall.ts';
import { DailyPlanView } from './components/DailyPlanView.tsx';
import { RecipesView } from './components/RecipesView.tsx';
import { ShoppingListView } from './components/ShoppingListView.tsx';
import { ProgressView } from './components/ProgressView.tsx';
import { DataSettingsView } from './components/DataSettingsView.tsx';
import { PWAInstallButton } from './components/PWAInstallButton.tsx';

type TabKey = 'oggi' | 'ricette' | 'spesa' | 'progressi' | 'dati';

const NAV_ITEMS: { key: TabKey; label: string; icon: typeof CalendarDays }[] = [
  { key: 'oggi', label: 'Oggi', icon: CalendarDays },
  { key: 'ricette', label: 'Ricette', icon: BookOpen },
  { key: 'spesa', label: 'Spesa', icon: ShoppingBasket },
  { key: 'progressi', label: 'Progressi', icon: TrendingDown },
  { key: 'dati', label: 'Dati', icon: Database },
];

async function apiRequest<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error((data as { error?: string }).error || 'Errore di comunicazione con il server.');
  }
  return data as T;
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('oggi');
  const [state, setState] = useState<AppState | null>(null);
  const [selectedDateKey, setSelectedDateKey] = useState<string>(() => toDateKey(new Date()));
  const [openedRecipe, setOpenedRecipe] = useState<Recipe | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const isOnline = useOnlineStatus();

  const loadState = useCallback(async () => {
    try {
      setErrorMsg(null);
      const data = await apiRequest<AppState>('/api/state');
      setState(data);
    } catch (err) {
      setErrorMsg((err as Error).message || 'Impossibile caricare il piano alimentare.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadState();
  }, [loadState]);

  const mutate = async (url: string, options: RequestInit) => {
    try {
      setErrorMsg(null);
      const next = await apiRequest<AppState>(url, options);
      setState(next);
    } catch (err) {
      const msg = (err as Error).message || 'Operazione non riuscita.';
      setErrorMsg(msg);
      throw err;
    }
  };

  const handleSwapFood = (dateKey: string, foodId: string, alternativeId: string | null) =>
    mutate(`/api/foods/${encodeURIComponent(foodId)}/swap`, {
      method: 'POST',
      body: JSON.stringify({ alternativeId, dateKey }),
    });

  const handleAddAlternative = (
    foodId: string,
    alt: {
      name: string;
      quantity: number;
      unit: string;
      kcal: number;
      protein: number;
      carbs: number;
      fat: number;
      origin: 'manual' | 'ai';
      activateDateKey: string;
    }
  ) =>
    mutate(`/api/foods/${encodeURIComponent(foodId)}/alternatives`, {
      method: 'POST',
      body: JSON.stringify(alt),
    });

  const handleToggleMealDone = (dateKey: string, mealId: string) =>
    mutate(`/api/meals/${encodeURIComponent(mealId)}/toggle-done`, {
      method: 'POST',
      body: JSON.stringify({ dateKey }),
    });

  const handleLinkMealRecipe = (dateKey: string, mealId: string, recipeId: string | null) =>
    mutate(`/api/meals/${encodeURIComponent(mealId)}/recipe`, {
      method: 'POST',
      body: JSON.stringify({ recipeId, dateKey }),
    });

  const handleGenerateAiRecipe = async (params: {
    mealId: string;
    mealType: string;
    dateKey: string;
    foods: ActiveFoodSnapshot[];
    preference?: string;
  }) => {
    const res = await apiRequest<{ state: AppState }>('/api/ai/recipe', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    setState(res.state);
  };

  const handleSaveAndLinkWebRecipe = async (
    dateKey: string,
    meal: DietMeal,
    foods: ActiveFoodSnapshot[],
    candidate: WebRecipeCandidate
  ) => {
    const totals = foods.reduce(
      (acc, f) => ({
        kcal: acc.kcal + f.kcal,
        protein: acc.protein + f.protein,
        carbs: acc.carbs + f.carbs,
        fat: acc.fat + f.fat,
      }),
      { kcal: 0, protein: 0, carbs: 0, fat: 0 }
    );

    let extractedTitle: string | undefined;
    let extractedDesc: string | undefined;
    let extractedPrep = 25;
    let extractedIngredients: { name: string; quantity: number; unit: string }[] = [];
    let extractedSteps: string[] = [];

    try {
      const extRes = await apiRequest<{
        extracted?: {
          title?: string;
          description?: string;
          prepMinutes?: number;
          ingredients?: { name: string; quantity: number; unit: string }[];
          steps?: string[];
        };
      }>('/api/ai/extract-recipe', {
        method: 'POST',
        body: JSON.stringify({ url: candidate.url, title: candidate.title }),
      });
      if (extRes.extracted) {
        extractedTitle = extRes.extracted.title;
        extractedDesc = extRes.extracted.description;
        if (extRes.extracted.prepMinutes && extRes.extracted.prepMinutes > 0) {
          extractedPrep = extRes.extracted.prepMinutes;
        }
        if (Array.isArray(extRes.extracted.ingredients) && extRes.extracted.ingredients.length > 0) {
          extractedIngredients = extRes.extracted.ingredients.map((i) => ({
            name: i.name,
            quantity: i.quantity,
            unit: i.unit,
          }));
        }
        if (Array.isArray(extRes.extracted.steps) && extRes.extracted.steps.length > 0) {
          extractedSteps = extRes.extracted.steps;
        }
      }
    } catch {
      // Fallback: save & link even if automatic extraction fails
    }

    const res = await apiRequest<{ state: AppState }>('/api/recipes', {
      method: 'POST',
      body: JSON.stringify({
        title: candidate.title || extractedTitle || 'Ricetta dal web',
        mealType: meal.mealType,
        prepMinutes: extractedPrep,
        difficulty: 'Facile',
        servings: 1,
        kcal: Math.round(totals.kcal),
        protein: Math.round(totals.protein * 10) / 10,
        carbs: Math.round(totals.carbs * 10) / 10,
        fat: Math.round(totals.fat * 10) / 10,
        sourceType: candidate.sourceType,
        sourceUrl: candidate.url,
        description:
          extractedDesc ||
          `Ricetta salvata da ${candidate.sourceType === 'youtube' ? 'YouTube' : 'web'} per ${meal.mealType}.`,
        ingredients:
          extractedIngredients.length > 0
            ? extractedIngredients
            : foods.map((f) => ({ name: f.name, quantity: f.quantity, unit: f.unit })),
        steps: extractedSteps,
        linkMealId: meal.id,
        linkDateKey: dateKey,
      }),
    });
    setState(res.state);
  };

  const handleAddShoppingItem = (item: {
    name: string;
    quantity: number;
    unit: string;
    category: FoodCategory;
  }) =>
    mutate('/api/shopping/items', {
      method: 'POST',
      body: JSON.stringify({ ...item, source: 'custom' }),
    });

  const handleAddRecipeIngredients = async (ingredients: Recipe['ingredients']) => {
    for (const ing of ingredients) {
      await mutate('/api/shopping/items', {
        method: 'POST',
        body: JSON.stringify({
          name: ing.name,
          quantity: ing.quantity,
          unit: ing.unit,
          category: ing.category,
          source: 'custom',
        }),
      });
    }
  };

  const handleToggleShoppingItem = (id: string) =>
    mutate(`/api/shopping/items/${encodeURIComponent(id)}/toggle`, { method: 'POST' });

  const handleDeleteShoppingItem = (id: string) =>
    mutate(`/api/shopping/items/${encodeURIComponent(id)}`, { method: 'DELETE' });

  const handleResetShopping = () => mutate('/api/shopping/reset', { method: 'POST' });

  const handleClearShoppingList = () => mutate('/api/shopping', { method: 'DELETE' });

  const handleGenerateShoppingList = (dateKeys: string[]) =>
    mutate('/api/shopping/generate', {
      method: 'POST',
      body: JSON.stringify({ dateKeys }),
    });

  const handleReorderShoppingItems = (orderedIds: string[]) =>
    mutate('/api/shopping/reorder', {
      method: 'POST',
      body: JSON.stringify({ orderedIds }),
    });

  const handleNormalizeShoppingItems = () =>
    mutate('/api/shopping/normalize', { method: 'POST' });

  const handleAddMeasurement = (payload: {
    recordedOn: string;
    weightKg: number;
    waistCm?: number;
    hipsCm?: number;
    chestCm?: number;
    armCm?: number;
    thighCm?: number;
    notes: string;
  }) =>
    mutate('/api/measurements', {
      method: 'POST',
      body: JSON.stringify(payload),
    });

  const handleDeleteMeasurement = (id: string) =>
    mutate(`/api/measurements/${encodeURIComponent(id)}`, { method: 'DELETE' });

  const handleUpdateGoalWeight = (goalWeightKg: number | null) =>
    mutate('/api/settings/goal', {
      method: 'PUT',
      body: JSON.stringify({ goalWeightKg }),
    });

  const handleImportJson = async (parsed: unknown) => {
    await mutate('/api/import', {
      method: 'POST',
      body: JSON.stringify(parsed),
    });
    setSelectedDateKey(toDateKey(new Date()));
    setActiveTab('oggi');
  };

  const handleCreateRecipe = async (payload: {
    title: string;
    mealType: string;
    prepMinutes: number;
    difficulty: 'Facile' | 'Media' | 'Veloce';
    servings: number;
    kcal: number;
    protein: number;
    carbs: number;
    fat: number;
    sourceType?: RecipeSourceType;
    sourceUrl?: string;
    description: string;
    ingredients: { name: string; quantity: number; unit: string }[];
    steps: string[];
  }) => {
    const res = await apiRequest<{ state: AppState }>('/api/recipes', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    setState(res.state);
  };

  const handleDeleteRecipe = (recipeId: string) =>
    mutate(`/api/recipes/${encodeURIComponent(recipeId)}`, { method: 'DELETE' });

  const handleExtractRecipeDetails = async (recipeId: string) => {
    const res = await apiRequest<{ state: AppState }>(
      `/api/recipes/${encodeURIComponent(recipeId)}/extract`,
      { method: 'POST' }
    );
    setState(res.state);
  };

  const handleOpenRecipeInLibrary = (recipe: Recipe) => {
    setOpenedRecipe(recipe);
    setActiveTab('ricette');
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8F7] text-[#151A17]">
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E6E9E6] pt-safe">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('oggi')}
            className="font-display text-xl sm:text-2xl font-semibold tracking-tight text-[#151A17] whitespace-nowrap shrink-0 cursor-pointer"
          >
            Tavola
          </button>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#5A655E]">
            {NAV_ITEMS.map((item) => {
              const active = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`py-1 whitespace-nowrap shrink-0 cursor-pointer transition-colors border-b-2 ${
                    active
                      ? 'text-[#151A17] border-[#1F6F4E]'
                      : 'border-transparent hover:text-[#151A17]'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center shrink-0">
            <div className="md:hidden">
              <PWAInstallButton variant="compact" />
            </div>
            <button
              type="button"
              onClick={() => setActiveTab('dati')}
              className="hidden md:inline-flex items-center justify-center rounded-lg bg-[#1F6F4E] px-4 py-2 text-sm font-medium text-white hover:bg-[#185A3F] transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px]"
            >
              Importa JSON
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 pb-24 md:pb-12">
        {errorMsg && (
          <div className="mb-6 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B] flex items-center justify-between gap-4">
            <span>{errorMsg}</span>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-xs font-medium underline shrink-0 cursor-pointer"
            >
              Chiudi
            </button>
          </div>
        )}

        {loading || !state ? (
          <div className="space-y-6 animate-pulse">
            <div className="h-10 w-56 rounded-lg bg-[#E6E9E6]" />
            <div className="h-32 w-full rounded-2xl bg-white border border-[#E6E9E6]" />
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <div className="h-72 rounded-2xl bg-white border border-[#E6E9E6]" />
              <div className="h-72 rounded-2xl bg-white border border-[#E6E9E6]" />
            </div>
          </div>
        ) : (
          <>
            {activeTab === 'oggi' && (
              <DailyPlanView
                plan={state.plan}
                days={state.days}
                recipes={state.recipes}
                selectedDateKey={selectedDateKey}
                dateSwaps={state.dateSwaps}
                dateMealsDone={state.dateMealsDone}
                dateMealRecipes={state.dateMealRecipes}
                onSelectDate={setSelectedDateKey}
                onSwapFood={handleSwapFood}
                onAddAlternative={handleAddAlternative}
                onToggleMealDone={handleToggleMealDone}
                onLinkMealRecipe={handleLinkMealRecipe}
                onGenerateAiRecipe={handleGenerateAiRecipe}
                onSaveAndLinkWebRecipe={handleSaveAndLinkWebRecipe}
                onOpenRecipeInLibrary={handleOpenRecipeInLibrary}
              />
            )}

            {activeTab === 'ricette' && (
              <RecipesView
                recipes={state.recipes}
                initialRecipe={openedRecipe}
                onClearInitialRecipe={() => setOpenedRecipe(null)}
                onAddIngredientsToShopping={handleAddRecipeIngredients}
                onCreateRecipe={handleCreateRecipe}
                onDeleteRecipe={handleDeleteRecipe}
                onExtractRecipeDetails={handleExtractRecipeDetails}
              />
            )}

            {activeTab === 'spesa' && (
              <ShoppingListView
                selectedDateKey={selectedDateKey}
                items={state.shoppingItems ?? []}
                onSelectDate={setSelectedDateKey}
                onGenerateList={handleGenerateShoppingList}
                onAddItem={handleAddShoppingItem}
                onToggleItem={handleToggleShoppingItem}
                onDeleteItem={handleDeleteShoppingItem}
                onResetChecks={handleResetShopping}
                onClearList={handleClearShoppingList}
                onReorderItems={handleReorderShoppingItems}
                onNormalizeItems={handleNormalizeShoppingItems}
              />
            )}

            {activeTab === 'progressi' && (
              <ProgressView
                measurements={state.measurements}
                goalWeightKg={state.plan.goalWeightKg}
                onAddMeasurement={handleAddMeasurement}
                onDeleteMeasurement={handleDeleteMeasurement}
                onUpdateGoalWeight={handleUpdateGoalWeight}
              />
            )}

            {activeTab === 'dati' && (
              <DataSettingsView state={state} onImportJson={handleImportJson} />
            )}
          </>
        )}
      </main>

      {/* Quiet Desktop Footer */}
      <footer className="hidden md:block border-t border-[#E6E9E6] bg-white">
        <div className="max-w-7xl mx-auto px-6 lg:px-8 py-5 flex items-center justify-between text-xs text-[#5A655E]">
          <span>Tavola · Piano alimentare personale</span>
          <button
            type="button"
            onClick={() => setActiveTab('dati')}
            className="hover:text-[#151A17] cursor-pointer"
          >
            Esporta backup o configura Synology NAS
          </button>
        </div>
      </footer>

      {/* Mobile Bottom Tab Bar */}
      <nav
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E6E9E6] pb-safe"
        aria-label="Navigazione principale"
      >
        <div className="grid grid-cols-5 h-16">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.key;
            return (
              <button
                key={item.key}
                type="button"
                onClick={() => setActiveTab(item.key)}
                className={`flex flex-col items-center justify-center gap-1 min-h-[44px] cursor-pointer transition-colors ${
                  active ? 'text-[#1F6F4E]' : 'text-[#5A655E]'
                }`}
              >
                <Icon className="w-5 h-5" strokeWidth={active ? 2.2 : 1.7} />
                <span className="text-[11px] font-medium leading-none">{item.label}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* Offline Banner */}
      {!isOnline && (
        <div className="fixed bottom-20 md:bottom-5 left-4 z-50 flex items-center gap-2 rounded-lg bg-[#B45309] px-3.5 py-2 text-xs font-medium text-white shadow-lg">
          <WifiOff className="w-4 h-4 shrink-0" />
          <span>Modalità offline — dati salvati in cache.</span>
        </div>
      )}
    </div>
  );
}
