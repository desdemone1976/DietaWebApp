import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Calendar,
  Check,
  Clock,
  ExternalLink,
  Link2,
} from 'lucide-react';
import type {
  DietDay,
  DietFood,
  DietMeal,
  Recipe,
} from '../types/diet.ts';
import { getActiveFood, sumMacros } from '../types/diet.ts';
import { isSafeHttpUrl, type CalendarDayInfo } from '../lib/calendar.ts';

interface WeeklyMealsOverviewProps {
  weekDays: CalendarDayInfo[];
  days: DietDay[];
  recipes: Recipe[];
  dateSwaps: Record<string, Record<string, string | null>>;
  dateMealsDone: Record<string, Record<string, boolean>>;
  dateMealRecipes: Record<string, Record<string, string>>;
  onOpenDay: (dateKey: string) => void;
  onSwapFood: (dateKey: string, food: DietFood) => void;
  onLinkMealRecipe: (dateKey: string, meal: DietMeal) => void;
  onOpenRecipeInLibrary: (recipe: Recipe) => void;
}

type MealFocusFilter = 'both' | 'pranzo' | 'cena' | 'repeated';

const IGNORED_BASE_FOODS = new Set([
  'olio evo',
  'olio extra vergine di oliva',
  'olio extravergine di oliva',
  'olio di oliva',
  'olio',
  'sale',
  'pepe',
  'acqua',
  'aceto',
  'succo di limone',
  'limone',
  'spezie',
  'erbe aromatiche',
  'prezzemolo',
  'basilico',
  'rosmarino',
  'origano',
  'aglio',
  'cipolla',
  'zenzero',
  'curcuma',
  'cannella',
  'caffè',
  'caffe',
  'tè',
  'te',
  'tisana',
]);

function normalizeFoodName(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/\s*\([^)]*\)\s*/g, '')
    .trim();
}

function isCondimentOrBase(name: string, category: string): boolean {
  const norm = normalizeFoodName(name);
  if (IGNORED_BASE_FOODS.has(norm)) return true;
  if (norm.startsWith('olio ') && category === 'Grassi e Frutta Secca') return true;
  if (norm.startsWith('sale ') || norm.startsWith('pepe ')) return true;
  return false;
}

function isLunchMeal(mealType: string): boolean {
  return mealType.trim().toLowerCase().includes('pranz');
}

function isDinnerMeal(mealType: string): boolean {
  return mealType.trim().toLowerCase().includes('cen');
}

export function WeeklyMealsOverview({
  weekDays,
  days,
  recipes,
  dateSwaps,
  dateMealsDone,
  dateMealRecipes,
  onOpenDay,
  onSwapFood,
  onLinkMealRecipe,
  onOpenRecipeInLibrary,
}: WeeklyMealsOverviewProps) {
  const [filter, setFilter] = useState<MealFocusFilter>('both');
  const [highlightedFood, setHighlightedFood] = useState<string | null>(null);

  const weeklyData = useMemo(() => {
    const foodCounts = new Map<string, { label: string; count: number; slots: Set<string> }>();
    let totalMeals = 0;

    const rows = weekDays.map((calDay) => {
      const templateDay = days[calDay.dayIndex] ?? null;
      const swapsForDate = dateSwaps[calDay.dateKey] ?? {};
      const doneForDate = dateMealsDone[calDay.dateKey] ?? {};
      const recipeLinksForDate = dateMealRecipes[calDay.dateKey] ?? {};

      const lunches = (templateDay?.meals ?? []).filter((m) => isLunchMeal(m.mealType));
      const dinners = (templateDay?.meals ?? []).filter((m) => isDinnerMeal(m.mealType));

      const registerMeals = (meals: DietMeal[]) => {
        for (const meal of meals) {
          totalMeals += 1;
          const slotKey = `${calDay.dateKey}:${meal.id}`;
          const seenInMeal = new Set<string>();
          for (const food of meal.foods) {
            const active = getActiveFood(food, swapsForDate);
            if (isCondimentOrBase(active.name, active.category)) continue;
            const norm = normalizeFoodName(active.name);
            if (!norm || seenInMeal.has(norm)) continue;
            seenInMeal.add(norm);
            const prev = foodCounts.get(norm);
            if (prev) {
              prev.count += 1;
              prev.slots.add(slotKey);
            } else {
              foodCounts.set(norm, {
                label: active.name,
                count: 1,
                slots: new Set([slotKey]),
              });
            }
          }
        }
      };

      registerMeals(lunches);
      registerMeals(dinners);

      return {
        calDay,
        templateDay,
        swapsForDate,
        doneForDate,
        recipeLinksForDate,
        lunches,
        dinners,
      };
    });

    const repeatedFoods = Array.from(foodCounts.entries())
      .filter(([, meta]) => meta.count >= 2)
      .sort((a, b) => b[1].count - a[1].count || a[1].label.localeCompare(b[1].label, 'it'))
      .map(([key, meta]) => ({ key, label: meta.label, count: meta.count }));

    const repeatedMap = new Map(repeatedFoods.map((item) => [item.key, item.count]));

    return {
      rows,
      totalMeals,
      uniqueMainFoods: foodCounts.size,
      repeatedFoods,
      repeatedMap,
    };
  }, [weekDays, days, dateSwaps, dateMealsDone, dateMealRecipes]);

  const toggleHighlight = (key: string) => {
    setHighlightedFood((prev) => (prev === key ? null : key));
  };

  const mealHasRepeated = (
    meal: DietMeal,
    swapsForDate: Record<string, string | null>
  ): boolean => {
    return meal.foods.some((f) => {
      const active = getActiveFood(f, swapsForDate);
      if (isCondimentOrBase(active.name, active.category)) return false;
      const norm = normalizeFoodName(active.name);
      return highlightedFood ? norm === highlightedFood : weeklyData.repeatedMap.has(norm);
    });
  };

  const renderMealCard = (
    meal: DietMeal,
    calDay: CalendarDayInfo,
    swapsForDate: Record<string, string | null>,
    doneForDate: Record<string, boolean>,
    recipeLinksForDate: Record<string, string>,
    tone: 'lunch' | 'dinner'
  ) => {
    const activeFoods = meal.foods.map((food) => ({
      food,
      active: getActiveFood(food, swapsForDate),
    }));
    const totals = sumMacros(activeFoods.map((entry) => entry.active));
    const isDone = Boolean(doneForDate[meal.id]);
    const linkedRecipeId = recipeLinksForDate[meal.id] ?? null;
    const linkedRecipe = linkedRecipeId
      ? recipes.find((r) => r.id === linkedRecipeId) ?? null
      : null;

    const matchesHighlight =
      highlightedFood !== null &&
      activeFoods.some(
        ({ active }) => normalizeFoodName(active.name) === highlightedFood
      );

    const dimmed = highlightedFood !== null && !matchesHighlight;

    const palette =
      tone === 'lunch'
        ? {
            headerBg: 'bg-[#E6F1F3]',
            headerBorder: 'border-[#CEE1E4]',
            label: 'text-[#0F616B]',
          }
        : {
            headerBg: 'bg-[#EFEAF3]',
            headerBorder: 'border-[#DDD3E4]',
            label: 'text-[#5E416E]',
          };

    return (
      <article
        key={meal.id}
        className={`rounded-2xl bg-white border overflow-hidden transition-opacity flex flex-col ${
          matchesHighlight
            ? 'border-[#D97706] ring-1 ring-[#F59E0B]/35'
            : isDone
              ? 'border-[#BFD6C9]'
              : 'border-[#E6E9E6]'
        } ${dimmed ? 'opacity-45' : 'opacity-100'}`}
      >
        <div
          className={`px-4 py-3 ${palette.headerBg} border-b ${palette.headerBorder} flex items-start justify-between gap-2`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 text-[11px] text-[#4A554E]">
              <span className={`font-semibold ${palette.label}`}>{meal.mealType}</span>
              {meal.scheduledTime && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="w-3 h-3" />
                    {meal.scheduledTime}
                  </span>
                </>
              )}
              {isDone && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="inline-flex items-center gap-0.5 text-[#1F6F4E] font-medium">
                    <Check className="w-3 h-3" />
                    Fatto
                  </span>
                </>
              )}
            </div>
            <h3 className="mt-0.5 text-sm sm:text-[15px] font-semibold text-[#151A17] leading-snug">
              {meal.title}
            </h3>
          </div>
          <span className="font-mono text-xs font-semibold text-[#151A17] whitespace-nowrap shrink-0 tabular-nums pt-0.5">
            {Math.round(totals.kcal)} kcal
          </span>
        </div>

        {/* Foods list (click any food to swap/add a variant for this exact date) */}
        <div className="divide-y divide-[#EEF0EE] flex-1">
          {activeFoods.map(({ food, active }) => {
            const norm = normalizeFoodName(active.name);
            const isBase = isCondimentOrBase(active.name, active.category);
            const repeatCount = !isBase ? weeklyData.repeatedMap.get(norm) ?? 0 : 0;
            const isTarget = highlightedFood === norm;

            return (
              <button
                key={food.id}
                type="button"
                onClick={() => onSwapFood(calDay.dateKey, food)}
                className={`w-full text-left px-4 py-2.5 flex items-center justify-between gap-2 transition-colors cursor-pointer group ${
                  isTarget
                    ? 'bg-[#FEF3C7]/70 hover:bg-[#FEF3C7]'
                    : 'hover:bg-[#F7F8F7]'
                }`}
                title="Clicca per sostituire o variare questo alimento"
              >
                <div className="min-w-0 flex items-baseline flex-wrap gap-x-2 gap-y-0.5">
                  <span
                    className={`text-sm font-medium ${
                      repeatCount >= 2 ? 'text-[#92400E]' : 'text-[#151A17]'
                    }`}
                  >
                    {active.name}
                  </span>
                  <span className="font-mono text-[11px] tabular-nums text-[#5A655E]">
                    {active.quantity} {active.unit}
                  </span>
                  {repeatCount >= 2 && (
                    <span className="font-mono text-[11px] font-semibold text-[#B45309] tabular-nums">
                      ×{repeatCount}
                    </span>
                  )}
                  {active.isSwapped && (
                    <span className="text-[11px] font-medium text-[#1F6F4E]">
                      Variato
                    </span>
                  )}
                </div>
                <ArrowLeftRight className="w-3.5 h-3.5 text-[#1F6F4E] opacity-60 group-hover:opacity-100 shrink-0" />
              </button>
            );
          })}
        </div>

        {/* Footer: linked recipe + quick link */}
        <div className="px-4 py-2.5 border-t border-[#EEF0EE] bg-[#FAFBF9] flex items-center justify-between gap-2">
          {linkedRecipe ? (
            <div className="flex items-center gap-1.5 min-w-0">
              <BookOpen className="w-3.5 h-3.5 text-[#1F6F4E] shrink-0" />
              <button
                type="button"
                onClick={() => onOpenRecipeInLibrary(linkedRecipe)}
                className="text-xs font-medium text-[#151A17] hover:text-[#1F6F4E] truncate cursor-pointer"
              >
                {linkedRecipe.title}
              </button>
              {linkedRecipe.sourceUrl && isSafeHttpUrl(linkedRecipe.sourceUrl) && (
                <a
                  href={linkedRecipe.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[#1F6F4E] shrink-0"
                  aria-label="Apri fonte esterna"
                >
                  <ExternalLink className="w-3 h-3" />
                </a>
              )}
            </div>
          ) : (
            <span className="text-[11px] text-[#5A655E] truncate">
              Nessuna ricetta
            </span>
          )}

          <button
            type="button"
            onClick={() => onLinkMealRecipe(calDay.dateKey, meal)}
            className="min-h-[34px] px-2.5 rounded-lg border border-[#DCE1DD] bg-white text-[11px] font-medium text-[#151A17] hover:bg-[#F1F4F2] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Link2 className="w-3 h-3 text-[#1F6F4E]" />
            <span>{linkedRecipe ? 'Cambia' : 'Ricetta'}</span>
          </button>
        </div>
      </article>
    );
  };

  const showLunch = filter === 'both' || filter === 'pranzo' || filter === 'repeated';
  const showDinner = filter === 'both' || filter === 'cena' || filter === 'repeated';

  const visibleRows = weeklyData.rows.filter((row) => {
    if (filter !== 'repeated') return true;
    return (
      row.lunches.some((m) => mealHasRepeated(m, row.swapsForDate)) ||
      row.dinners.some((m) => mealHasRepeated(m, row.swapsForDate))
    );
  });

  return (
    <div className="space-y-6">
      {/* Variety Summary Card */}
      <section className="rounded-2xl bg-white border border-[#E6E9E6] p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-xl font-semibold text-[#151A17]">
              Pranzi e cene della settimana
            </h2>
            <p className="text-sm text-[#5A655E]">
              Tocca un alimento per sostituirlo subito in quel giorno e aumentare la varietà.
            </p>
          </div>

          <div className="flex items-center gap-6 shrink-0 tabular-nums">
            <div>
              <div className="font-mono text-lg font-semibold text-[#151A17]">
                {weeklyData.totalMeals}
              </div>
              <div className="text-[11px] text-[#5A655E]">Pasti</div>
            </div>
            <div>
              <div className="font-mono text-lg font-semibold text-[#1F6F4E]">
                {weeklyData.uniqueMainFoods}
              </div>
              <div className="text-[11px] text-[#5A655E]">Alimenti distinti</div>
            </div>
            <div>
              <div
                className={`font-mono text-lg font-semibold ${
                  weeklyData.repeatedFoods.length > 0 ? 'text-[#B45309]' : 'text-[#1F6F4E]'
                }`}
              >
                {weeklyData.repeatedFoods.length}
              </div>
              <div className="text-[11px] text-[#5A655E]">Ripetizioni</div>
            </div>
          </div>
        </div>

        {/* Filter bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-[#EEF0EE]">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 rounded-xl bg-[#ECEFEB]">
            {(
              [
                { key: 'both', label: 'Tutti' },
                { key: 'pranzo', label: 'Solo pranzi' },
                { key: 'cena', label: 'Solo cene' },
                { key: 'repeated', label: 'Solo ripetuti' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setFilter(opt.key)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                  filter === opt.key
                    ? 'bg-white text-[#151A17] shadow-xs'
                    : 'text-[#5A655E] hover:text-[#151A17]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>

          {highlightedFood && (
            <button
              type="button"
              onClick={() => setHighlightedFood(null)}
              className="text-xs font-medium text-[#1F6F4E] underline cursor-pointer"
            >
              Mostra tutti gli alimenti
            </button>
          )}
        </div>

        {/* Interactive repeated foods quick selector */}
        {weeklyData.repeatedFoods.length > 0 && (
          <div className="pt-2 space-y-2">
            <p className="text-xs text-[#5A655E]">
              Alimenti più frequenti (clicca per evidenziarli nei pasti della settimana):
            </p>
            <div className="flex flex-wrap gap-2">
              {weeklyData.repeatedFoods.map((item) => {
                const active = highlightedFood === item.key;
                return (
                  <button
                    key={item.key}
                    type="button"
                    onClick={() => toggleHighlight(item.key)}
                    className={`min-h-[34px] px-3 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                      active
                        ? 'bg-[#B45309] border-[#B45309] text-white'
                        : 'bg-[#FFFBEB] border-[#FDE68A] text-[#92400E] hover:bg-[#FEF3C7]'
                    }`}
                  >
                    <span>{item.label}</span>
                    <span className="font-mono tabular-nums opacity-85">×{item.count}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </section>

      {/* Desktop Column Labels */}
      {visibleRows.length > 0 && (
        <div
          className={`hidden lg:grid gap-4 px-1 text-xs font-semibold text-[#5A655E] ${
            showLunch && showDinner ? 'lg:grid-cols-[120px_1fr_1fr]' : 'lg:grid-cols-[120px_1fr]'
          }`}
        >
          <span>Giorno</span>
          {showLunch && <span className="text-[#0F616B]">Pranzo</span>}
          {showDinner && <span className="text-[#5E416E]">Cena</span>}
        </div>
      )}

      {/* Weekly Rows */}
      {visibleRows.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E6E9E6] p-8 text-center space-y-2">
          <p className="text-base font-semibold text-[#151A17]">
            Nessun alimento ripetuto nei pranzi e cene filtrati
          </p>
          <p className="text-sm text-[#5A655E]">
            Ottima varietà alimentare questa settimana.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {visibleRows.map(({ calDay, templateDay, swapsForDate, doneForDate, recipeLinksForDate, lunches, dinners }) => (
            <div
              key={calDay.dateKey}
              className={`grid grid-cols-1 gap-3 lg:gap-4 items-start pt-3 border-t border-[#E6E9E6] first:pt-0 first:border-t-0 ${
                showLunch && showDinner
                  ? 'lg:grid-cols-[120px_1fr_1fr]'
                  : 'lg:grid-cols-[120px_1fr]'
              }`}
            >
              {/* Day label */}
              <div className="flex lg:flex-col items-center lg:items-start justify-between gap-2 lg:pt-1">
                <div>
                  <div className="flex items-baseline gap-2 lg:flex-col lg:gap-0">
                    <span
                      className={`font-display text-lg font-semibold leading-tight ${
                        calDay.isToday ? 'text-[#1F6F4E]' : 'text-[#151A17]'
                      }`}
                    >
                      {calDay.weekdayFull}
                    </span>
                    <span className="font-mono text-xs text-[#5A655E] tabular-nums">
                      {calDay.dayNumber} {calDay.monthShort}
                      {calDay.isToday ? ' · Oggi' : ''}
                    </span>
                  </div>
                  {templateDay?.focusNote && (
                    <p className="hidden lg:block mt-1 text-[11px] text-[#5A655E] leading-snug">
                      {templateDay.focusNote}
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onOpenDay(calDay.dateKey)}
                  className="min-h-[34px] px-2.5 rounded-lg border border-[#DCE1DD] bg-white text-[11px] font-medium text-[#151A17] hover:bg-[#F1F4F2] inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Calendar className="w-3 h-3 text-[#1F6F4E]" />
                  <span>Apri giorno</span>
                </button>
              </div>

              {/* Lunch column */}
              {showLunch && (
                <div className="space-y-3">
                  {lunches.length > 0 ? (
                    lunches.map((meal) =>
                      renderMealCard(meal, calDay, swapsForDate, doneForDate, recipeLinksForDate, 'lunch')
                    )
                  ) : (
                    <div className="rounded-2xl border border-dashed border-[#DCE1DD] bg-[#FAFBF9] px-4 py-5 text-xs text-[#5A655E]">
                      Nessun pranzo previsto
                    </div>
                  )}
                </div>
              )}

              {/* Dinner column */}
              {showDinner && (
                <div className="space-y-3">
                  {dinners.length > 0 ? (
                    dinners.map((meal) =>
                      renderMealCard(meal, calDay, swapsForDate, doneForDate, recipeLinksForDate, 'dinner')
                    )
                  ) : (
                    <div className="rounded-2xl border border-dashed border-[#DCE1DD] bg-[#FAFBF9] px-4 py-5 text-xs text-[#5A655E]">
                      Nessuna cena prevista
                    </div>
                  )}
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
