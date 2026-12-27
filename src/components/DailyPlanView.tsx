import { useState } from 'react';
import {
  ArrowLeftRight,
  BookOpen,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  ExternalLink,
  Link2,
} from 'lucide-react';
import type {
  ActiveFoodSnapshot,
  DietDay,
  DietFood,
  DietMeal,
  DietPlan,
  Recipe,
  WebRecipeCandidate,
} from '../types/diet.ts';
import { getActiveFood, sumMacros } from '../types/diet.ts';
import {
  addDays,
  formatFullItalianDate,
  formatWeekRange,
  getMondayOfWeek,
  getWeekCalendarDays,
  parseDateKey,
  toDateKey,
} from '../lib/calendar.ts';
import { isSafeHttpUrl } from '../lib/calendar.ts';
import { MacroSummary } from './MacroSummary.tsx';
import { FoodSwapModal } from './FoodSwapModal.tsx';
import { MealRecipeModal } from './MealRecipeModal.tsx';
import { WeeklyMealsOverview } from './WeeklyMealsOverview.tsx';

interface DailyPlanViewProps {
  plan: DietPlan;
  days: DietDay[];
  recipes: Recipe[];
  selectedDateKey: string;
  dateSwaps: Record<string, Record<string, string | null>>;
  dateMealsDone: Record<string, Record<string, boolean>>;
  dateMealRecipes: Record<string, Record<string, string>>;
  onSelectDate: (dateKey: string) => void;
  onSwapFood: (dateKey: string, foodId: string, alternativeId: string | null) => Promise<void>;
  onAddAlternative: (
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
  ) => Promise<void>;
  onToggleMealDone: (dateKey: string, mealId: string) => Promise<void>;
  onLinkMealRecipe: (dateKey: string, mealId: string, recipeId: string | null) => Promise<void>;
  onSaveAndLinkWebRecipe: (
    dateKey: string,
    meal: DietMeal,
    foods: ActiveFoodSnapshot[],
    candidate: WebRecipeCandidate
  ) => Promise<void>;
  onOpenRecipeInLibrary: (recipe: Recipe) => void;
}

export function DailyPlanView({
  plan,
  days,
  recipes,
  selectedDateKey,
  dateSwaps,
  dateMealsDone,
  dateMealRecipes,
  onSelectDate,
  onSwapFood,
  onAddAlternative,
  onToggleMealDone,
  onLinkMealRecipe,
  onSaveAndLinkWebRecipe,
  onOpenRecipeInLibrary,
}: DailyPlanViewProps) {
  const [viewMode, setViewMode] = useState<'day' | 'week'>('day');
  const [swappingCtx, setSwappingCtx] = useState<{ food: DietFood; dateKey: string } | null>(null);
  const [linkingCtx, setLinkingCtx] = useState<{ meal: DietMeal; dateKey: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const selectedDate = parseDateKey(selectedDateKey);
  const monday = getMondayOfWeek(selectedDate);
  const weekDays = getWeekCalendarDays(monday);
  const activeCalendarDay = weekDays.find((d) => d.dateKey === selectedDateKey) ?? weekDays[0];
  const templateDay = days[activeCalendarDay.dayIndex] ?? days[0];

  const swapsForDate = dateSwaps[selectedDateKey] ?? {};
  const doneForDate = dateMealsDone[selectedDateKey] ?? {};
  const recipeLinksForDate = dateMealRecipes[selectedDateKey] ?? {};

  if (!templateDay) {
    return (
      <div className="rounded-2xl bg-white border border-[#E6E9E6] p-10 text-center">
        <h2 className="text-xl font-semibold text-[#151A17]">Nessun giorno caricato</h2>
        <p className="mt-2 text-sm text-[#5A655E]">
          Importa un file JSON dalla sezione Dati per iniziare a gestire la tua dieta.
        </p>
      </div>
    );
  }

  const allActiveFoods = templateDay.meals.flatMap((m) =>
    m.foods.map((f) => getActiveFood(f, swapsForDate))
  );
  const dayTotals = sumMacros(allActiveFoods);
  const consumedTotals = sumMacros(
    templateDay.meals
      .filter((m) => Boolean(doneForDate[m.id]))
      .flatMap((m) => m.foods.map((f) => getActiveFood(f, swapsForDate)))
  );
  const doneCount = templateDay.meals.filter((m) => Boolean(doneForDate[m.id])).length;

  const shiftWeek = (deltaWeeks: number) => {
    const nextDate = addDays(selectedDate, deltaWeeks * 7);
    onSelectDate(toDateKey(nextDate));
  };

  const jumpToToday = () => {
    onSelectDate(toDateKey(new Date()));
  };

  const handleToggleDone = async (mealId: string) => {
    setBusyId(mealId);
    try {
      await onToggleMealDone(selectedDateKey, mealId);
    } finally {
      setBusyId(null);
    }
  };

  const fullDateTitle = formatFullItalianDate(activeCalendarDay);
  const getDateTitleForKey = (dateKey: string) => {
    const matched = weekDays.find((d) => d.dateKey === dateKey);
    return matched ? formatFullItalianDate(matched) : fullDateTitle;
  };

  return (
    <div className="space-y-6">
      {/* Header + View Mode + Week navigation */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#5A655E]">
            {plan.name}
            {viewMode === 'day' && templateDay.focusNote ? ` · ${templateDay.focusNote}` : ''}
          </p>
          <h1 className="mt-1 text-3xl sm:text-4xl font-semibold tracking-tight text-[#151A17]">
            {viewMode === 'week'
              ? 'Settimana · Pranzi e Cene'
              : `${activeCalendarDay.weekdayFull} ${activeCalendarDay.dayNumber} ${activeCalendarDay.monthShort}`}
          </h1>
          <p className="mt-1 text-xs text-[#5A655E]">
            {viewMode === 'week'
              ? `Vista d’insieme ${formatWeekRange(monday)} · controlla ripetizioni e varianti`
              : activeCalendarDay.isToday
                ? 'Oggi · ogni settimana mantiene le proprie sostituzioni'
                : `Anno ${activeCalendarDay.date.getFullYear()} · ogni settimana mantiene le proprie sostituzioni`}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {/* Giorno / Settimana Toggle */}
          <div
            className="inline-flex items-center p-1 rounded-xl bg-[#ECEFEB]"
            role="tablist"
            aria-label="Modalità di visualizzazione"
          >
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'day'}
              onClick={() => setViewMode('day')}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'day'
                  ? 'bg-white text-[#151A17] shadow-xs'
                  : 'text-[#5A655E] hover:text-[#151A17]'
              }`}
            >
              Giorno
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={viewMode === 'week'}
              onClick={() => setViewMode('week')}
              className={`min-h-[36px] px-3.5 rounded-lg text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
                viewMode === 'week'
                  ? 'bg-white text-[#151A17] shadow-xs'
                  : 'text-[#5A655E] hover:text-[#151A17]'
              }`}
            >
              Settimana
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => shiftWeek(-1)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DCE1DD] bg-white text-[#151A17] hover:bg-[#F1F4F2] cursor-pointer"
              aria-label="Settimana precedente"
            >
              <ChevronLeft className="w-5 h-5" />
            </button>

            <button
              type="button"
              onClick={jumpToToday}
              className="min-h-[44px] px-4 rounded-xl border border-[#DCE1DD] bg-white text-sm font-medium text-[#151A17] hover:bg-[#F1F4F2] cursor-pointer whitespace-nowrap tabular-nums"
            >
              {formatWeekRange(monday)}
            </button>

            <button
              type="button"
              onClick={() => shiftWeek(1)}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl border border-[#DCE1DD] bg-white text-[#151A17] hover:bg-[#F1F4F2] cursor-pointer"
              aria-label="Settimana successiva"
            >
              <ChevronRight className="w-5 h-5" />
            </button>
          </div>
        </div>
      </div>

      {viewMode === 'week' ? (
        <WeeklyMealsOverview
          weekDays={weekDays}
          days={days}
          recipes={recipes}
          dateSwaps={dateSwaps}
          dateMealsDone={dateMealsDone}
          dateMealRecipes={dateMealRecipes}
          onOpenDay={(dateKey) => {
            onSelectDate(dateKey);
            setViewMode('day');
          }}
          onSwapFood={(dateKey, food) => setSwappingCtx({ food, dateKey })}
          onLinkMealRecipe={(dateKey, meal) => setLinkingCtx({ meal, dateKey })}
          onOpenRecipeInLibrary={onOpenRecipeInLibrary}
        />
      ) : (
        <>
          {/* Calendar Week Strip */}
          <div
            className="grid grid-cols-7 gap-1.5 sm:gap-2 p-1.5 rounded-2xl bg-[#ECEFEB]"
            role="tablist"
            aria-label="Giorni della settimana con data"
          >
            {weekDays.map((d) => {
              const active = d.dateKey === selectedDateKey;
              const hasSwaps = Boolean(
                dateSwaps[d.dateKey] &&
                  Object.values(dateSwaps[d.dateKey]).some((v) => v !== null)
              );
              return (
                <button
                  key={d.dateKey}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => onSelectDate(d.dateKey)}
                  className={`min-h-[60px] rounded-xl flex flex-col items-center justify-center px-1 py-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-white text-[#151A17] shadow-xs'
                      : 'text-[#5A655E] hover:text-[#151A17] hover:bg-white/50'
                  }`}
                >
                  <span className="text-[11px] font-medium">
                    <span className="sm:hidden">{d.weekdayShort}</span>
                    <span className="hidden sm:inline">{d.weekdayFull}</span>
                  </span>
                  <span
                    className={`mt-0.5 font-mono text-sm sm:text-base font-semibold tabular-nums ${
                      d.isToday && !active ? 'text-[#1F6F4E]' : ''
                    }`}
                  >
                    {d.dayNumber}
                  </span>
                  <span className="text-[10px] text-[#5A655E] leading-none mt-0.5">
                    {d.monthShort}
                    {hasSwaps ? ' *' : ''}
                  </span>
                </button>
              );
            })}
          </div>

          {/* Macro Summary */}
          <MacroSummary
            plan={plan}
            dayTotals={dayTotals}
            consumedTotals={consumedTotals}
            doneCount={doneCount}
            totalMeals={templateDay.meals.length}
          />

      {/* Clean Photo-Free Meal Cards */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {templateDay.meals.map((meal) => {
          const activeFoods = meal.foods.map((f) => getActiveFood(f, swapsForDate));
          const mealTotals = sumMacros(activeFoods);
          const isDone = Boolean(doneForDate[meal.id]);
          const linkedRecipeId = recipeLinksForDate[meal.id] ?? null;
          const linkedRecipe = linkedRecipeId
            ? recipes.find((r) => r.id === linkedRecipeId) ?? null
            : null;
          const mealKey = meal.mealType.trim().toLowerCase();
          const headerTone = mealKey.includes('colazion')
            ? { bg: 'bg-[#E9F3EC]', label: 'text-[#1F6F4E]', border: 'border-[#D5E6DA]' }
            : mealKey.includes('pranz')
              ? { bg: 'bg-[#E6F1F3]', label: 'text-[#0F616B]', border: 'border-[#CEE1E4]' }
              : mealKey.includes('cen')
                ? { bg: 'bg-[#EFEAF3]', label: 'text-[#5E416E]', border: 'border-[#DDD3E4]' }
                : mealKey.includes('spuntin') || mealKey.includes('merend')
                  ? { bg: 'bg-[#F8F0E2]', label: 'text-[#92540F]', border: 'border-[#E8D9BF]' }
                  : { bg: 'bg-[#ECF2EE]', label: 'text-[#1F6F4E]', border: 'border-[#D9E3DC]' };

          return (
            <article
              key={meal.id}
              className={`rounded-2xl bg-white border transition-colors overflow-hidden ${
                isDone ? 'border-[#BFD6C9]' : 'border-[#E6E9E6]'
              }`}
            >
              {/* Clean Editorial Meal Header (no image, tinted by meal type) */}
              <div
                className={`px-5 py-4 ${headerTone.bg} border-b ${headerTone.border} flex items-start justify-between gap-4`}
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2 text-xs text-[#4A554E]">
                    <span className={`font-semibold ${headerTone.label}`}>{meal.mealType}</span>
                    {meal.scheduledTime && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span className="inline-flex items-center gap-1 tabular-nums">
                          <Clock className="w-3.5 h-3.5" />
                          {meal.scheduledTime}
                        </span>
                      </>
                    )}
                  </div>
                  <h2 className="mt-1 text-xl font-semibold text-[#151A17] leading-snug">
                    {meal.title}
                  </h2>
                </div>

                <button
                  type="button"
                  disabled={busyId === meal.id}
                  onClick={() => handleToggleDone(meal.id)}
                  className={`min-h-[42px] px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0 border ${
                    isDone
                      ? 'bg-[#1F6F4E] border-[#1F6F4E] text-white'
                      : 'bg-white border-[#DCE1DD] text-[#151A17] hover:bg-[#F1F4F2]'
                  }`}
                >
                  <Check className="w-4 h-4" />
                  <span>{isDone ? 'Fatto' : 'Segna'}</span>
                </button>
              </div>

              {/* Meal Macro Line */}
              <div className="px-5 py-3 bg-[#FAFBF9] border-b border-[#EEF0EE] flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs tabular-nums">
                <span className="font-mono font-semibold text-[#151A17]">
                  {Math.round(mealTotals.kcal)} kcal
                </span>
                <div className="flex items-center gap-3 text-[#5A655E]">
                  <span>
                    Proteine <strong className="font-mono text-[#0F766E]">{Math.round(mealTotals.protein)} g</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Carbo <strong className="font-mono text-[#B45309]">{Math.round(mealTotals.carbs)} g</strong>
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Grassi <strong className="font-mono text-[#6D4C7D]">{Math.round(mealTotals.fat)} g</strong>
                  </span>
                </div>
              </div>

              {/* Foods */}
              <div className="divide-y divide-[#EEF0EE]">
                {meal.foods.map((food) => {
                  const active = getActiveFood(food, swapsForDate);

                  return (
                    <div
                      key={food.id}
                      className="px-5 py-3.5 flex items-center justify-between gap-4 hover:bg-[#FAFBF9] transition-colors"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                          <span className="text-sm font-medium text-[#151A17]">
                            {active.name}
                          </span>
                          <span className="font-mono text-xs tabular-nums text-[#5A655E]">
                            {active.quantity} {active.unit}
                          </span>
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5A655E] tabular-nums">
                          <span>{Math.round(active.kcal)} kcal</span>
                          <span aria-hidden="true">·</span>
                          <span>P {Math.round(active.protein)}g</span>
                          <span aria-hidden="true">·</span>
                          <span>C {Math.round(active.carbs)}g</span>
                          <span aria-hidden="true">·</span>
                          <span>G {Math.round(active.fat)}g</span>
                          {active.isSwapped && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-[#1F6F4E] font-medium">
                                Sostituisce {food.name}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => setSwappingCtx({ food, dateKey: selectedDateKey })}
                        className="min-h-[40px] px-3 rounded-lg border border-[#E0E4E1] bg-white text-xs font-medium text-[#151A17] hover:bg-[#F1F4F2] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <ArrowLeftRight className="w-3.5 h-3.5 text-[#1F6F4E]" />
                        <span>Sostituisci</span>
                      </button>
                    </div>
                  );
                })}
              </div>

              {/* Linked Recipe Footer */}
              <div className="px-5 py-3.5 border-t border-[#E6E9E6] bg-[#F7F8F7] flex flex-wrap items-center justify-between gap-3">
                {linkedRecipe ? (
                  <div className="flex items-center gap-2 min-w-0">
                    <BookOpen className="w-4 h-4 text-[#1F6F4E] shrink-0" />
                    <button
                      type="button"
                      onClick={() => onOpenRecipeInLibrary(linkedRecipe)}
                      className="text-xs font-semibold text-[#151A17] hover:text-[#1F6F4E] truncate cursor-pointer"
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
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ) : (
                  <span className="text-xs text-[#5A655E]">
                    {meal.notes || 'Nessuna ricetta collegata'}
                  </span>
                )}

                <button
                  type="button"
                  onClick={() => setLinkingCtx({ meal, dateKey: selectedDateKey })}
                  className="min-h-[38px] px-3 rounded-lg border border-[#DCE1DD] bg-white text-xs font-medium text-[#151A17] hover:bg-[#F1F4F2] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Link2 className="w-3.5 h-3.5 text-[#1F6F4E]" />
                  <span>{linkedRecipe ? 'Cambia ricetta' : 'Collega ricetta'}</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
        </>
      )}

      {/* Swap Modal */}
      {swappingCtx && (
        <FoodSwapModal
          food={swappingCtx.food}
          activeAlternativeId={
            getActiveFood(swappingCtx.food, dateSwaps[swappingCtx.dateKey] ?? {}).activeAlternativeId
          }
          dateLabel={getDateTitleForKey(swappingCtx.dateKey)}
          dateKey={swappingCtx.dateKey}
          onClose={() => setSwappingCtx(null)}
          onSelectAlternative={(foodId, altId) => onSwapFood(swappingCtx.dateKey, foodId, altId)}
          onAddAlternative={onAddAlternative}
        />
      )}

      {/* Recipe Link & Web Search Modal */}
      {linkingCtx && (
        <MealRecipeModal
          meal={linkingCtx.meal}
          activeFoods={linkingCtx.meal.foods.map((f) =>
            getActiveFood(f, dateSwaps[linkingCtx.dateKey] ?? {})
          )}
          recipes={recipes}
          linkedRecipeId={(dateMealRecipes[linkingCtx.dateKey] ?? {})[linkingCtx.meal.id] ?? null}
          dateKey={linkingCtx.dateKey}
          dateLabel={getDateTitleForKey(linkingCtx.dateKey)}
          onClose={() => setLinkingCtx(null)}
          onLinkRecipe={(mealId, recipeId) => onLinkMealRecipe(linkingCtx.dateKey, mealId, recipeId)}
          onSaveAndLinkWebRecipe={(candidate) =>
            onSaveAndLinkWebRecipe(
              linkingCtx.dateKey,
              linkingCtx.meal,
              linkingCtx.meal.foods.map((f) =>
                getActiveFood(f, dateSwaps[linkingCtx.dateKey] ?? {})
              ),
              candidate
            )
          }
        />
      )}
    </div>
  );
}
