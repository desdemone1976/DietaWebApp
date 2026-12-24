import { useEffect, useMemo, useState } from 'react';
import {
  Clock,
  ExternalLink,
  Globe,
  Plus,
  Search,
  ShoppingBasket,
  Sparkles,
  Trash2,
  X,
  Youtube,
} from 'lucide-react';
import type { Recipe, RecipeSourceType } from '../types/diet.ts';
import { getAuthHeaders } from '../lib/apiClient.ts';
import { extractYouTubeVideoId, isSafeHttpUrl } from '../lib/calendar.ts';
import { DishPhoto } from './DishPhoto.tsx';

interface RecipesViewProps {
  recipes: Recipe[];
  initialRecipe?: Recipe | null;
  onClearInitialRecipe?: () => void;
  onAddIngredientsToShopping: (ingredients: Recipe['ingredients']) => Promise<void>;
  onCreateRecipe: (payload: {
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
  }) => Promise<void>;
  onDeleteRecipe: (recipeId: string) => Promise<void>;
  onExtractRecipeDetails: (recipeId: string) => Promise<void>;
}

const MEAL_FILTERS = ['Tutte', 'Colazione', 'Spuntino', 'Pranzo', 'Cena'];

const SOURCE_LABELS: Record<RecipeSourceType, string> = {
  manual: 'Personale',
  web: 'Web',
  youtube: 'YouTube',
  ai: 'AI',
};

function getRecipeCardImage(rec: Recipe): string | undefined {
  if (rec.imageUrl) return rec.imageUrl;
  const ytId = extractYouTubeVideoId(rec.sourceUrl);
  if (ytId) return `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`;
  return undefined;
}

export function RecipesView({
  recipes,
  initialRecipe,
  onClearInitialRecipe,
  onAddIngredientsToShopping,
  onCreateRecipe,
  onDeleteRecipe,
  onExtractRecipeDetails,
}: RecipesViewProps) {
  const [filter, setFilter] = useState('Tutte');
  const [sourceFilter, setSourceFilter] = useState<'all' | RecipeSourceType>('all');
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState<Recipe | null>(null);
  const [showNew, setShowNew] = useState(false);
  const [addedNotice, setAddedNotice] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [extractingSelected, setExtractingSelected] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [extractingForm, setExtractingForm] = useState(false);
  const [formExtractMsg, setFormExtractMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const [formTitle, setFormTitle] = useState('');
  const [formMealType, setFormMealType] = useState('Pranzo');
  const [formSourceUrl, setFormSourceUrl] = useState('');
  const [formPrep, setFormPrep] = useState('20');
  const [formDifficulty, setFormDifficulty] = useState<'Facile' | 'Media' | 'Veloce'>('Facile');
  const [formDesc, setFormDesc] = useState('');
  const [formKcal, setFormKcal] = useState('0');
  const [formProtein, setFormProtein] = useState('0');
  const [formCarbs, setFormCarbs] = useState('0');
  const [formFat, setFormFat] = useState('0');
  const [formIngredients, setFormIngredients] = useState('');
  const [formSteps, setFormSteps] = useState('');

  useEffect(() => {
    if (initialRecipe) {
      setSelected(initialRecipe);
      setConfirmDeleteId(null);
      setDetailError(null);
      onClearInitialRecipe?.();
    }
  }, [initialRecipe, onClearInitialRecipe]);

  useEffect(() => {
    if (!selected) return;
    const updated = recipes.find((r) => r.id === selected.id) ?? null;
    if (!updated) {
      setSelected(null);
      setConfirmDeleteId(null);
    } else if (updated !== selected) {
      setSelected(updated);
    }
  }, [recipes, selected]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return recipes.filter((r) => {
      if (filter !== 'Tutte' && r.mealType.toLowerCase() !== filter.toLowerCase()) return false;
      const st = r.sourceType ?? 'manual';
      if (sourceFilter !== 'all' && st !== sourceFilter) return false;
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.ingredients.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [recipes, filter, sourceFilter, query]);

  const handleAddToList = async (rec: Recipe) => {
    setSaving(true);
    try {
      await onAddIngredientsToShopping(rec.ingredients);
      setAddedNotice(`Ingredienti di «${rec.title}» aggiunti alla lista della spesa.`);
      setTimeout(() => setAddedNotice(null), 3500);
    } finally {
      setSaving(false);
    }
  };

  const detectedSourceType: RecipeSourceType = useMemo(() => {
    const url = formSourceUrl.trim();
    if (!url) return 'manual';
    if (/youtube\.com|youtu\.be/i.test(url)) return 'youtube';
    return 'web';
  }, [formSourceUrl]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim()) return;
    setSaving(true);
    try {
      const ingredients = formIngredients
        .split('\n')
        .map((line) => line.split(',').map((s) => s.trim()))
        .filter((parts) => parts[0])
        .map((parts) => ({
          name: parts[0],
          quantity: Number(parts[1]) || 100,
          unit: parts[2] || 'g',
        }));
      const steps = formSteps
        .split('\n')
        .map((s) => s.trim())
        .filter(Boolean);

      const safeUrl = isSafeHttpUrl(formSourceUrl) ? formSourceUrl.trim() : undefined;

      await onCreateRecipe({
        title: formTitle.trim(),
        mealType: formMealType,
        prepMinutes: Number(formPrep) || 20,
        difficulty: formDifficulty,
        servings: 1,
        kcal: Number(formKcal) || 0,
        protein: Number(formProtein) || 0,
        carbs: Number(formCarbs) || 0,
        fat: Number(formFat) || 0,
        sourceType: safeUrl ? detectedSourceType : 'manual',
        sourceUrl: safeUrl,
        description: formDesc.trim(),
        ingredients,
        steps,
      });
      setFormTitle('');
      setFormSourceUrl('');
      setFormDesc('');
      setFormIngredients('');
      setFormSteps('');
      setFormKcal('0');
      setFormProtein('0');
      setFormCarbs('0');
      setFormFat('0');
      setFormExtractMsg(null);
      setShowNew(false);
    } finally {
      setSaving(false);
    }
  };

  const handleExtractForForm = async () => {
    const url = formSourceUrl.trim();
    if (!url || !isSafeHttpUrl(url)) {
      setFormExtractMsg({ type: 'err', text: 'Inserisci prima un URL http/https valido.' });
      return;
    }
    setExtractingForm(true);
    setFormExtractMsg(null);
    try {
      const res = await fetch('/api/ai/extract-recipe', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({ url, title: formTitle.trim() || undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || 'Estrazione non riuscita.');
      }
      const extracted = (
        data as {
          extracted?: {
            title?: string;
            description?: string;
            prepMinutes?: number;
            ingredients?: { name: string; quantity: number; unit: string }[];
            steps?: string[];
          };
        }
      ).extracted;
      if (!extracted) {
        throw new Error('Nessun dato estratto dal link.');
      }
      if (!formTitle.trim() && extracted.title) {
        setFormTitle(extracted.title);
      }
      if (extracted.description) {
        setFormDesc(extracted.description);
      }
      if (extracted.prepMinutes && extracted.prepMinutes > 0) {
        setFormPrep(String(extracted.prepMinutes));
      }
      if (Array.isArray(extracted.ingredients) && extracted.ingredients.length > 0) {
        setFormIngredients(
          extracted.ingredients.map((i) => `${i.name}, ${i.quantity}, ${i.unit}`).join('\n')
        );
      }
      if (Array.isArray(extracted.steps) && extracted.steps.length > 0) {
        setFormSteps(extracted.steps.join('\n'));
      }
      setFormExtractMsg({
        type: 'ok',
        text: `Estratti ${extracted.ingredients?.length ?? 0} ingredienti e ${extracted.steps?.length ?? 0} passaggi.`,
      });
    } catch (err) {
      setFormExtractMsg({
        type: 'err',
        text: (err as Error).message || 'Impossibile estrarre dettagli dal link.',
      });
    } finally {
      setExtractingForm(false);
    }
  };

  const handleConfirmDelete = async (recipeId: string) => {
    setSaving(true);
    setDetailError(null);
    try {
      await onDeleteRecipe(recipeId);
      setConfirmDeleteId(null);
      if (selected?.id === recipeId) {
        setSelected(null);
      }
      setAddedNotice('Ricetta eliminata dal ricettario.');
      setTimeout(() => setAddedNotice(null), 3500);
    } catch (err) {
      setDetailError((err as Error).message || 'Impossibile eliminare la ricetta.');
    } finally {
      setSaving(false);
    }
  };

  const handleExtractSelected = async (recipeId: string) => {
    setExtractingSelected(true);
    setDetailError(null);
    try {
      await onExtractRecipeDetails(recipeId);
      setAddedNotice('Ingredienti e procedimento aggiornati dal link.');
      setTimeout(() => setAddedNotice(null), 3500);
    } catch (err) {
      setDetailError((err as Error).message || 'Impossibile estrarre dettagli da questo link.');
    } finally {
      setExtractingSelected(false);
    }
  };

  const selectedYtId = selected ? extractYouTubeVideoId(selected.sourceUrl) : null;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#5A655E]">
            {recipes.length} ricette · personali, dal web, YouTube o create con AI
          </p>
          <h1 className="mt-1 text-3xl sm:text-4xl font-semibold tracking-tight text-[#151A17]">
            Ricettario
          </h1>
        </div>

        <button
          type="button"
          onClick={() => setShowNew(true)}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-[#1F6F4E] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#185A3F] transition-colors cursor-pointer min-h-[44px] whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          <span>Salva ricetta / link</span>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#ECEFEB] overflow-x-auto max-w-full">
            {MEAL_FILTERS.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setFilter(m)}
                className={`px-3.5 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer min-h-[40px] ${
                  filter === m
                    ? 'bg-white text-[#151A17] shadow-xs'
                    : 'text-[#5A655E] hover:text-[#151A17]'
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <select
            value={sourceFilter}
            onChange={(e) => setSourceFilter(e.target.value as 'all' | RecipeSourceType)}
            aria-label="Filtra per fonte"
            className="min-h-[44px] rounded-xl border border-[#DCE1DD] bg-white px-3 text-sm text-[#151A17]"
          >
            <option value="all">Tutte le fonti</option>
            <option value="manual">Personali</option>
            <option value="youtube">YouTube</option>
            <option value="web">Web</option>
            <option value="ai">Create con AI</option>
          </select>
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#5A655E] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Cerca per piatto o ingrediente"
            className="w-full min-h-[44px] rounded-xl border border-[#DCE1DD] bg-white pl-10 pr-4 text-sm text-[#151A17] placeholder:text-[#7A857E] focus:outline-none focus:border-[#1F6F4E]"
          />
        </div>
      </div>

      {addedNotice && (
        <div className="rounded-xl bg-[#EAF3EE] border border-[#BFD6C9] px-4 py-3 text-sm text-[#185A3F]">
          {addedNotice}
        </div>
      )}

      {/* Grid */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E6E9E6] p-10 text-center">
          <p className="text-base font-medium text-[#151A17]">Nessuna ricetta trovata</p>
          <p className="mt-1 text-sm text-[#5A655E]">
            Prova a cambiare filtro oppure salva un nuovo link web o YouTube.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((rec) => {
            const st = rec.sourceType ?? 'manual';
            const cardImage = getRecipeCardImage(rec);

            return (
              <article
                key={rec.id}
                onClick={() => setSelected(rec)}
                className="group cursor-pointer rounded-2xl bg-white border border-[#E6E9E6] overflow-hidden flex flex-col hover:border-[#C7CFC9] transition-colors"
              >
                <div className="aspect-[4/3] bg-[#ECEFEB] overflow-hidden">
                  <DishPhoto
                    src={cardImage}
                    alt={rec.title}
                    className="w-full h-full group-hover:scale-[1.02] transition-transform duration-300"
                  />
                </div>

                <div className="p-5 flex-1 flex flex-col">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[#5A655E]">
                    <span>{rec.mealType}</span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="w-3.5 h-3.5" />
                      {rec.prepMinutes} min
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="inline-flex items-center gap-1">
                      {st === 'youtube' && <Youtube className="w-3.5 h-3.5 text-[#DC2626]" />}
                      {st === 'web' && <Globe className="w-3.5 h-3.5 text-[#1F6F4E]" />}
                      {st === 'ai' && <Sparkles className="w-3.5 h-3.5 text-[#1F6F4E]" />}
                      <span>{SOURCE_LABELS[st]}</span>
                    </span>
                  </div>

                  <h2 className="mt-2 text-xl font-semibold text-[#151A17] leading-snug">
                    {rec.title}
                  </h2>
                  <p className="mt-1.5 text-sm text-[#5A655E] line-clamp-2 leading-relaxed">
                    {rec.description}
                  </p>

                  <div className="mt-auto pt-4 border-t border-[#EEF0EE] flex items-center justify-between gap-2 text-xs tabular-nums">
                    <div className="min-w-0">
                      <span className="font-mono font-semibold text-[#151A17]">
                        {rec.kcal > 0 ? `${Math.round(rec.kcal)} kcal` : 'Da link esterno'}
                      </span>
                      {rec.kcal > 0 && (
                        <span className="ml-2 text-[#5A655E]">
                          P {Math.round(rec.protein)}g · C {Math.round(rec.carbs)}g · G {Math.round(rec.fat)}g
                        </span>
                      )}
                    </div>

                    {confirmDeleteId === rec.id ? (
                      <div
                        className="flex items-center gap-1 shrink-0"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => handleConfirmDelete(rec.id)}
                          className="min-h-[32px] px-2.5 rounded-md bg-[#B91C1C] text-white text-[11px] font-medium hover:bg-[#991B1B] cursor-pointer"
                        >
                          Elimina
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="min-h-[32px] px-2 rounded-md border border-[#DCE1DD] bg-white text-[#5A655E] text-[11px] cursor-pointer"
                        >
                          Annulla
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setConfirmDeleteId(rec.id);
                        }}
                        className="min-h-[36px] min-w-[36px] flex items-center justify-center rounded-lg text-[#7A857E] hover:text-[#B91C1C] hover:bg-[#FEF2F2] shrink-0 cursor-pointer"
                        aria-label={`Elimina ${rec.title}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      {/* Recipe Detail Modal */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setSelected(null)}
        >
          <div
            className="w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl bg-white shadow-xl max-h-[90vh] overflow-y-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-[16/9] bg-[#ECEFEB]">
              {selectedYtId ? (
                <iframe
                  title={selected.title}
                  src={`https://www.youtube-nocookie.com/embed/${selectedYtId}`}
                  className="w-full h-full"
                  allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                  allowFullScreen
                />
              ) : (
                <DishPhoto
                  src={getRecipeCardImage(selected)}
                  alt={selected.title}
                  className="w-full h-full"
                />
              )}
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="absolute top-4 right-4 min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full bg-white/95 text-[#151A17] shadow-sm hover:bg-white cursor-pointer"
                aria-label="Chiudi"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-6">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#5A655E]">
                  <span>{selected.mealType}</span>
                  <span aria-hidden="true">·</span>
                  <span>{selected.prepMinutes} min</span>
                  <span aria-hidden="true">·</span>
                  <span>{selected.difficulty}</span>
                  <span aria-hidden="true">·</span>
                  <span>{SOURCE_LABELS[selected.sourceType ?? 'manual']}</span>
                </div>
                <h2 className="mt-1.5 text-2xl sm:text-3xl font-semibold text-[#151A17]">
                  {selected.title}
                </h2>
                <p className="mt-2 text-sm text-[#5A655E] leading-relaxed">
                  {selected.description}
                </p>

                {detailError && (
                  <div className="mt-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-xs text-[#991B1B]">
                    {detailError}
                  </div>
                )}

                <div className="mt-4 flex flex-wrap items-center gap-2.5">
                  {selected.sourceUrl && isSafeHttpUrl(selected.sourceUrl) && (
                    <>
                      <a
                        href={selected.sourceUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 rounded-lg border border-[#DCE1DD] bg-[#F7F8F7] px-4 py-2 text-xs font-semibold text-[#1F6F4E] hover:bg-[#EAF3EE] min-h-[40px]"
                      >
                        {selected.sourceType === 'youtube' ? (
                          <Youtube className="w-4 h-4 text-[#DC2626]" />
                        ) : (
                          <ExternalLink className="w-4 h-4" />
                        )}
                        <span>
                          {selected.sourceType === 'youtube'
                            ? 'Apri video su YouTube'
                            : 'Apri ricetta originale sul web'}
                        </span>
                      </a>

                      <button
                        type="button"
                        disabled={extractingSelected}
                        onClick={() => handleExtractSelected(selected.id)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFD6C9] bg-[#EAF3EE] px-3.5 py-2 text-xs font-semibold text-[#1F6F4E] hover:bg-[#DCEBE3] disabled:opacity-60 min-h-[40px] cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>
                          {extractingSelected ? 'Estraggo dal link...' : 'Estrai/aggiorna da link'}
                        </span>
                      </button>
                    </>
                  )}

                  {confirmDeleteId === selected.id ? (
                    <div className="flex items-center gap-2 ml-auto">
                      <span className="text-xs text-[#991B1B] font-medium">Eliminare?</span>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => handleConfirmDelete(selected.id)}
                        className="min-h-[38px] px-3 rounded-lg bg-[#B91C1C] text-white text-xs font-medium hover:bg-[#991B1B] cursor-pointer"
                      >
                        Conferma
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[38px] px-3 rounded-lg border border-[#DCE1DD] bg-white text-xs text-[#5A655E] cursor-pointer"
                      >
                        Annulla
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(selected.id)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-white px-3.5 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] min-h-[40px] ml-auto cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Elimina ricetta</span>
                    </button>
                  )}
                </div>

                {selected.kcal > 0 && (
                  <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm tabular-nums border-y border-[#E6E9E6] py-3">
                    <span className="font-mono font-semibold text-[#151A17]">
                      {Math.round(selected.kcal)} kcal
                    </span>
                    <span className="text-[#5A655E]">
                      Proteine <strong className="font-mono text-[#0F766E]">{Math.round(selected.protein)} g</strong>
                    </span>
                    <span className="text-[#5A655E]">
                      Carbo <strong className="font-mono text-[#B45309]">{Math.round(selected.carbs)} g</strong>
                    </span>
                    <span className="text-[#5A655E]">
                      Grassi <strong className="font-mono text-[#6D4C7D]">{Math.round(selected.fat)} g</strong>
                    </span>
                  </div>
                )}
              </div>

              {selected.ingredients.length > 0 && (
                <div>
                  <div className="flex items-center justify-between gap-4">
                    <h3 className="text-lg font-semibold text-[#151A17]">Ingredienti</h3>
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => handleAddToList(selected)}
                      className="inline-flex items-center gap-2 text-xs font-medium text-[#1F6F4E] hover:text-[#185A3F] min-h-[40px] cursor-pointer"
                    >
                      <ShoppingBasket className="w-4 h-4" />
                      <span>Aggiungi alla spesa</span>
                    </button>
                  </div>
                  <ul className="mt-3 divide-y divide-[#EEF0EE]">
                    {selected.ingredients.map((ing, idx) => (
                      <li
                        key={`${ing.name}-${idx}`}
                        className="py-2.5 flex items-center justify-between text-sm"
                      >
                        <span className="text-[#151A17]">{ing.name}</span>
                        <span className="font-mono text-xs tabular-nums text-[#5A655E]">
                          {ing.quantity} {ing.unit}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {selected.steps.length > 0 && (
                <div>
                  <h3 className="text-lg font-semibold text-[#151A17]">Preparazione</h3>
                  <ol className="mt-3 space-y-3">
                    {selected.steps.map((step, idx) => (
                      <li key={idx} className="flex gap-3 text-sm text-[#151A17] leading-relaxed">
                        <span className="font-mono text-xs font-semibold text-[#1F6F4E] mt-0.5 tabular-nums w-6 shrink-0">
                          {String(idx + 1).padStart(2, '0')}.
                        </span>
                        <span>{step}</span>
                      </li>
                    ))}
                  </ol>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Save New Recipe / Web / YouTube Link Modal */}
      {showNew && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-sm p-0 sm:p-4"
          onClick={() => setShowNew(false)}
        >
          <form
            onSubmit={handleCreate}
            onClick={(e) => e.stopPropagation()}
            className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-xl font-semibold text-[#151A17]">Salva ricetta o link</h3>
                <p className="text-xs text-[#5A655E] mt-0.5">
                  Aggiungi una ricetta personale oppure incolla un URL dal web o da YouTube.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowNew(false)}
                className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-lg text-[#5A655E] hover:bg-[#F1F4F2]"
                aria-label="Chiudi"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5A655E]">Titolo *</span>
              <input
                required
                value={formTitle}
                onChange={(e) => setFormTitle(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-3 text-sm"
                placeholder="Es. Pollo cremoso allo yogurt (video YouTube)"
              />
            </label>

            <div className="space-y-2">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">
                  Link web o YouTube (opzionale)
                </span>
                <input
                  type="url"
                  value={formSourceUrl}
                  onChange={(e) => {
                    setFormSourceUrl(e.target.value);
                    setFormExtractMsg(null);
                  }}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-3 text-sm"
                  placeholder="https://www.youtube.com/watch?v=... oppure sito ricetta"
                />
              </label>
              {formSourceUrl.trim() && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs text-[#1F6F4E]">
                    Fonte rilevata: {SOURCE_LABELS[detectedSourceType]}
                  </span>
                  <button
                    type="button"
                    disabled={extractingForm}
                    onClick={handleExtractForForm}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#BFD6C9] bg-[#EAF3EE] px-3 py-1.5 text-xs font-semibold text-[#1F6F4E] hover:bg-[#DCEBE3] disabled:opacity-60 min-h-[36px] cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>
                      {extractingForm ? 'Estraggo...' : 'Estrai ingredienti e procedimento'}
                    </span>
                  </button>
                </div>
              )}
              {formExtractMsg && (
                <p
                  className={`text-xs ${
                    formExtractMsg.type === 'ok' ? 'text-[#185A3F]' : 'text-[#B91C1C]'
                  }`}
                >
                  {formExtractMsg.text}
                </p>
              )}
            </div>

            <div className="grid grid-cols-3 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">Pasto</span>
                <select
                  value={formMealType}
                  onChange={(e) => setFormMealType(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm bg-white"
                >
                  <option>Colazione</option>
                  <option>Spuntino</option>
                  <option>Pranzo</option>
                  <option>Merenda</option>
                  <option>Cena</option>
                </select>
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">Minuti</span>
                <input
                  type="number"
                  min={1}
                  value={formPrep}
                  onChange={(e) => setFormPrep(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-3 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">Difficoltà</span>
                <select
                  value={formDifficulty}
                  onChange={(e) =>
                    setFormDifficulty(e.target.value as 'Facile' | 'Media' | 'Veloce')
                  }
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm bg-white"
                >
                  <option>Veloce</option>
                  <option>Facile</option>
                  <option>Media</option>
                </select>
              </label>
            </div>

            <div className="grid grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">kcal</span>
                <input
                  type="number"
                  value={formKcal}
                  onChange={(e) => setFormKcal(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">Proteine</span>
                <input
                  type="number"
                  value={formProtein}
                  onChange={(e) => setFormProtein(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">Carbo</span>
                <input
                  type="number"
                  value={formCarbs}
                  onChange={(e) => setFormCarbs(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">Grassi</span>
                <input
                  type="number"
                  value={formFat}
                  onChange={(e) => setFormFat(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
                />
              </label>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5A655E]">Note o descrizione breve</span>
              <input
                value={formDesc}
                onChange={(e) => setFormDesc(e.target.value)}
                className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-3 text-sm"
                placeholder="Breve promemoria sulla ricetta"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5A655E]">
                Ingredienti opzionali (Nome, quantità, unità)
              </span>
              <textarea
                rows={3}
                value={formIngredients}
                onChange={(e) => setFormIngredients(e.target.value)}
                placeholder={'Petto di pollo, 150, g\nZucchine, 200, g'}
                className="w-full rounded-lg border border-[#DCE1DD] p-3 text-sm font-mono"
              />
            </label>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5A655E]">
                Passaggi opzionali (uno per riga)
              </span>
              <textarea
                rows={3}
                value={formSteps}
                onChange={(e) => setFormSteps(e.target.value)}
                className="w-full rounded-lg border border-[#DCE1DD] p-3 text-sm"
              />
            </label>

            <button
              type="submit"
              disabled={saving}
              className="w-full min-h-[44px] rounded-xl bg-[#1F6F4E] text-white text-sm font-medium hover:bg-[#185A3F] transition-colors cursor-pointer"
            >
              Salva nel ricettario
            </button>
          </form>
        </div>
      )}
    </div>
  );
}
