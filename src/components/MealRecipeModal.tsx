import { useMemo, useState } from 'react';
import { ExternalLink, Globe, Search, Sparkles, Unlink, X, Youtube } from 'lucide-react';
import type { ActiveFoodSnapshot, DietMeal, Recipe, RecipeSourceType, WebRecipeCandidate } from '../types/diet.ts';
import { getAuthHeaders } from '../lib/apiClient.ts';

interface MealRecipeModalProps {
  meal: DietMeal;
  activeFoods: ActiveFoodSnapshot[];
  recipes: Recipe[];
  linkedRecipeId: string | null;
  dateKey: string;
  dateLabel: string;
  onClose: () => void;
  onLinkRecipe: (mealId: string, recipeId: string | null) => Promise<void>;
  onGenerateAiRecipe: (params: {
    mealId: string;
    mealType: string;
    dateKey: string;
    foods: ActiveFoodSnapshot[];
    preference?: string;
  }) => Promise<void>;
  onSaveAndLinkWebRecipe: (candidate: WebRecipeCandidate) => Promise<void>;
}

const SOURCE_LABELS: Record<string, string> = {
  manual: 'Personale',
  ai: 'AI',
  web: 'Web',
  youtube: 'YouTube',
};

export function MealRecipeModal({
  meal,
  activeFoods,
  recipes,
  linkedRecipeId,
  dateKey,
  dateLabel,
  onClose,
  onLinkRecipe,
  onGenerateAiRecipe,
  onSaveAndLinkWebRecipe,
}: MealRecipeModalProps) {
const MEAL_FILTER_OPTIONS = ['Tutte', 'Colazione', 'Spuntino', 'Pranzo', 'Merenda', 'Cena'];

  const [tab, setTab] = useState<'saved' | 'ai' | 'web'>('saved');
  const [busy, setBusy] = useState(false);
  const [savingUrl, setSavingUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Saved recipes filter state
  const [libQuery, setLibQuery] = useState('');
  const [libMealFilter, setLibMealFilter] = useState('Tutte');
  const [libSourceFilter, setLibSourceFilter] = useState<'all' | RecipeSourceType>('all');

  // AI generation state
  const [preference, setPreference] = useState('');

  // Web search state
  const defaultQuery = activeFoods
    .slice(0, 3)
    .map((f) => f.name)
    .join(' ');
  const [webQuery, setWebQuery] = useState(defaultQuery);
  const [webSourceFilter, setWebSourceFilter] = useState<'all' | 'youtube' | 'web'>('all');
  const [webLoading, setWebLoading] = useState(false);
  const [webSummary, setWebSummary] = useState('');
  const [webSources, setWebSources] = useState<WebRecipeCandidate[]>([]);

  const filteredRecipes = useMemo(() => {
    const q = libQuery.trim().toLowerCase();
    return recipes.filter((r) => {
      if (libMealFilter !== 'Tutte' && r.mealType.toLowerCase() !== libMealFilter.toLowerCase()) {
        return false;
      }
      const st = r.sourceType ?? 'manual';
      if (libSourceFilter !== 'all' && st !== libSourceFilter) {
        return false;
      }
      if (!q) return true;
      return (
        r.title.toLowerCase().includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.ingredients.some((i) => i.name.toLowerCase().includes(q))
      );
    });
  }, [recipes, libQuery, libMealFilter, libSourceFilter]);

  const handleLink = async (recipeId: string | null) => {
    setBusy(true);
    setError(null);
    try {
      await onLinkRecipe(meal.id, recipeId);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Impossibile collegare la ricetta.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateAi = async () => {
    setBusy(true);
    setError(null);
    try {
      await onGenerateAiRecipe({
        mealId: meal.id,
        mealType: meal.mealType,
        dateKey,
        foods: activeFoods,
        preference: preference.trim() || undefined,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Errore nella creazione ricetta con AI.');
    } finally {
      setBusy(false);
    }
  };

  const handleSearchWeb = async () => {
    if (!webQuery.trim()) return;
    setWebLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/ai/search-recipes', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          query: webQuery.trim(),
          mealType: meal.mealType,
          sourceFilter: webSourceFilter,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || 'Ricerca web non riuscita.');
      }
      setWebSummary((data as { summary?: string }).summary ?? '');
      setWebSources((data as { sources?: WebRecipeCandidate[] }).sources ?? []);
    } catch (err) {
      setError((err as Error).message || 'Impossibile cercare ricette sul web.');
    } finally {
      setWebLoading(false);
    }
  };

  const handleSaveWeb = async (candidate: WebRecipeCandidate) => {
    setBusy(true);
    setSavingUrl(candidate.url);
    setError(null);
    try {
      await onSaveAndLinkWebRecipe(candidate);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Errore salvataggio ricetta.');
    } finally {
      setBusy(false);
      setSavingUrl(null);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/45 backdrop-blur-sm p-0 sm:p-4"
      onClick={onClose}
    >
      <div
        className="w-full sm:max-w-xl rounded-t-3xl sm:rounded-2xl bg-white p-6 shadow-xl max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-10 h-1 bg-[#D4DAD6] rounded-full mx-auto mb-4 sm:hidden" />

        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs text-[#5A655E]">
              {dateLabel} · {meal.mealType}
            </p>
            <h3 className="mt-0.5 text-xl font-semibold text-[#151A17]">
              Collega una ricetta
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] -mr-2 -mt-2 flex items-center justify-center rounded-lg text-[#5A655E] hover:bg-[#F1F4F2] cursor-pointer"
            aria-label="Chiudi"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#ECEFEB]">
          <button
            type="button"
            onClick={() => setTab('saved')}
            className={`py-2 px-2 text-xs sm:text-sm font-medium rounded-lg cursor-pointer whitespace-nowrap ${
              tab === 'saved' ? 'bg-white text-[#151A17] shadow-xs' : 'text-[#5A655E]'
            }`}
          >
            Ricettario
          </button>
          <button
            type="button"
            onClick={() => setTab('ai')}
            className={`py-2 px-2 text-xs sm:text-sm font-medium rounded-lg cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              tab === 'ai' ? 'bg-white text-[#151A17] shadow-xs' : 'text-[#5A655E]'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#1F6F4E]" />
            <span>Crea con AI</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('web')}
            className={`py-2 px-2 text-xs sm:text-sm font-medium rounded-lg cursor-pointer inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              tab === 'web' ? 'bg-white text-[#151A17] shadow-xs' : 'text-[#5A655E]'
            }`}
          >
            <Globe className="w-3.5 h-3.5 text-[#1F6F4E]" />
            <span>Cerca web</span>
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </div>
        )}

        {/* TAB 1: Saved recipes */}
        {tab === 'saved' && (
          <div className="mt-5 space-y-3">
            {linkedRecipeId && (
              <button
                type="button"
                disabled={busy}
                onClick={() => handleLink(null)}
                className="w-full min-h-[44px] rounded-xl border border-[#FECACA] bg-[#FEF2F2] px-4 text-xs font-medium text-[#991B1B] inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <Unlink className="w-4 h-4" />
                <span>Scollega ricetta attuale</span>
              </button>
            )}

            {/* Filters */}
            <div className="space-y-2">
              <div className="relative">
                <Search className="w-4 h-4 text-[#5A655E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={libQuery}
                  onChange={(e) => setLibQuery(e.target.value)}
                  placeholder="Cerca per titolo o ingrediente..."
                  className="w-full min-h-[42px] rounded-xl border border-[#DCE1DD] bg-white pl-9 pr-3 text-sm focus:outline-none focus:border-[#1F6F4E]"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={libMealFilter}
                  onChange={(e) => setLibMealFilter(e.target.value)}
                  aria-label="Filtra per pasto"
                  className="min-h-[40px] rounded-xl border border-[#DCE1DD] bg-white px-3 text-xs sm:text-sm text-[#151A17]"
                >
                  {MEAL_FILTER_OPTIONS.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt === 'Tutte' ? 'Tutti i pasti' : opt}
                    </option>
                  ))}
                </select>
                <select
                  value={libSourceFilter}
                  onChange={(e) => setLibSourceFilter(e.target.value as 'all' | RecipeSourceType)}
                  aria-label="Filtra per fonte"
                  className="min-h-[40px] rounded-xl border border-[#DCE1DD] bg-white px-3 text-xs sm:text-sm text-[#151A17]"
                >
                  <option value="all">Tutte le fonti</option>
                  <option value="manual">Personale</option>
                  <option value="youtube">YouTube</option>
                  <option value="web">Web</option>
                  <option value="ai">AI</option>
                </select>
              </div>
            </div>

            {filteredRecipes.length === 0 ? (
              <div className="rounded-xl border border-[#E6E9E6] bg-[#F7F8F7] p-6 text-center text-xs text-[#5A655E]">
                Nessuna ricetta corrisponde ai filtri selezionati.
              </div>
            ) : (
              filteredRecipes.map((r) => {
                const active = r.id === linkedRecipeId;
                return (
                  <button
                    key={r.id}
                    type="button"
                    disabled={busy}
                    onClick={() => handleLink(r.id)}
                    className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                      active
                        ? 'border-[#1F6F4E] bg-[#EAF3EE]/60'
                        : 'border-[#E6E9E6] hover:bg-[#F7F8F7]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#151A17] truncate">{r.title}</p>
                        <p className="mt-1 text-xs text-[#5A655E]">
                          {r.mealType} · {r.prepMinutes} min · {SOURCE_LABELS[r.sourceType ?? 'manual'] ?? 'Personale'}
                        </p>
                      </div>
                      {active && (
                        <span className="text-xs font-medium text-[#1F6F4E] shrink-0">Collegata</span>
                      )}
                    </div>
                  </button>
                );
              })
            )}
          </div>
        )}

        {/* TAB 2: Generate with AI */}
        {tab === 'ai' && (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl bg-[#F7F8F7] border border-[#E6E9E6] p-4">
              <p className="text-xs font-medium text-[#5A655E]">Alimenti attivi in questo pasto</p>
              <ul className="mt-2 space-y-1 text-sm text-[#151A17]">
                {activeFoods.map((f, i) => (
                  <li key={`${f.name}-${i}`} className="flex items-center justify-between gap-3">
                    <span>{f.name}</span>
                    <span className="font-mono text-xs tabular-nums text-[#5A655E]">
                      {f.quantity} {f.unit}
                    </span>
                  </li>
                ))}
              </ul>
            </div>

            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5A655E]">Preferenza preparazione (opzionale)</span>
              <input
                value={preference}
                onChange={(e) => setPreference(e.target.value)}
                placeholder="Es. pronta in 15 min, in padella, stile schiscetta"
                className="w-full min-h-[44px] rounded-xl border border-[#DCE1DD] px-3 text-sm focus:outline-none focus:border-[#1F6F4E]"
              />
            </label>

            <button
              type="button"
              disabled={busy}
              onClick={handleGenerateAi}
              className="w-full min-h-[44px] rounded-xl bg-[#1F6F4E] text-white text-sm font-medium hover:bg-[#185A3F] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              <span>{busy ? 'Creo e collego la ricetta...' : 'Crea ricetta con AI e collegala'}</span>
            </button>
          </div>
        )}

        {/* TAB 3: Web Search */}
        {tab === 'web' && (
          <div className="mt-5 space-y-4">
            <div className="grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#ECEFEB]">
              {(
                [
                  { id: 'all', label: 'Tutte' },
                  { id: 'youtube', label: 'YouTube' },
                  { id: 'web', label: 'Siti web' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setWebSourceFilter(opt.id)}
                  className={`py-1.5 text-xs font-medium rounded-lg cursor-pointer ${
                    webSourceFilter === opt.id
                      ? 'bg-white text-[#151A17] shadow-xs'
                      : 'text-[#5A655E]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            <div className="flex gap-2">
              <input
                value={webQuery}
                onChange={(e) => setWebQuery(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleSearchWeb();
                  }
                }}
                placeholder="Es. pollo basmati zucchine ricetta"
                className="flex-1 min-h-[44px] rounded-xl border border-[#DCE1DD] px-3 text-sm focus:outline-none focus:border-[#1F6F4E]"
              />
              <button
                type="button"
                disabled={webLoading}
                onClick={handleSearchWeb}
                className="min-h-[44px] px-4 rounded-xl bg-[#1F6F4E] text-white text-sm font-medium hover:bg-[#185A3F] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {webLoading ? 'Cerco...' : 'Cerca'}
              </button>
            </div>

            <p className="text-[11px] text-[#5A655E]">
              Salvando un link, provo automaticamente a estrarre ingredienti e riassunto del procedimento.
            </p>

            {webSummary && (
              <div className="rounded-xl bg-[#F7F8F7] border border-[#E6E9E6] p-4 text-sm text-[#151A17] whitespace-pre-line leading-relaxed max-h-48 overflow-y-auto">
                {webSummary}
              </div>
            )}

            <div className="space-y-2.5">
              {webSources.map((src) => {
                const isSavingThis = busy && savingUrl === src.url;
                return (
                  <div
                    key={src.url}
                    className="rounded-xl border border-[#E6E9E6] p-4 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 text-xs text-[#5A655E]">
                        {src.sourceType === 'youtube' ? (
                          <Youtube className="w-3.5 h-3.5 text-[#DC2626]" />
                        ) : (
                          <Globe className="w-3.5 h-3.5 text-[#1F6F4E]" />
                        )}
                        <span>{src.sourceType === 'youtube' ? 'YouTube' : 'Web'}</span>
                      </div>
                      <p className="mt-0.5 text-sm font-semibold text-[#151A17] truncate">
                        {src.title}
                      </p>
                      <a
                        href={src.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="mt-1 inline-flex items-center gap-1 text-xs text-[#1F6F4E] hover:underline"
                      >
                        <span>Apri fonte</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>

                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleSaveWeb(src)}
                      className="min-h-[40px] px-3.5 rounded-lg bg-[#EAF3EE] text-[#1F6F4E] text-xs font-semibold hover:bg-[#DCEBE3] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      {isSavingThis ? 'Estraggo e collego...' : 'Salva e collega'}
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
