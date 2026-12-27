import { useState } from 'react';
import { Plus, RotateCcw, Search, X } from 'lucide-react';
import type { DietFood, FoodAlternative } from '../types/diet.ts';
import { getAuthHeaders } from '../lib/apiClient.ts';

interface SuggestedAlt {
  name: string;
  quantity: number;
  unit: string;
  kcal: number;
  protein: number;
  carbs: number;
  fat: number;
  category: string;
  reason?: string;
}

interface FoodSwapModalProps {
  food: DietFood;
  activeAlternativeId: string | null;
  dateLabel: string;
  dateKey: string;
  onClose: () => void;
  onSelectAlternative: (foodId: string, alternativeId: string | null) => Promise<void>;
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
}

const ORIGIN_LABEL: Record<string, string> = {
  json: 'Piano',
  manual: 'Manuale',
  ai: 'Equivalente',
};

export function FoodSwapModal({
  food,
  activeAlternativeId,
  dateLabel,
  dateKey,
  onClose,
  onSelectAlternative,
  onAddAlternative,
}: FoodSwapModalProps) {
  const [tab, setTab] = useState<'list' | 'ai' | 'manual'>('list');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // AI search state
  const [aiQuery, setAiQuery] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiSuggestions, setAiSuggestions] = useState<SuggestedAlt[]>([]);

  // Manual form state
  const [mName, setMName] = useState('');
  const [mQty, setMQty] = useState(String(food.quantity));
  const [mUnit, setMUnit] = useState(food.unit);
  const [mKcal, setMKcal] = useState(String(Math.round(food.kcal)));
  const [mProtein, setMProtein] = useState(String(food.protein));
  const [mCarbs, setMCarbs] = useState(String(food.carbs));
  const [mFat, setMFat] = useState(String(food.fat));

  const handleSelect = async (altId: string | null) => {
    setBusy(true);
    setError(null);
    try {
      await onSelectAlternative(food.id, altId);
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Sostituzione non riuscita.');
    } finally {
      setBusy(false);
    }
  };

  const handleAiSearch = async () => {
    setAiLoading(true);
    setError(null);
    try {
      const res = await fetch('/api/foods/suggest-alternatives', {
        method: 'POST',
        headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
        body: JSON.stringify({
          foodName: food.name,
          quantity: food.quantity,
          unit: food.unit,
          kcal: food.kcal,
          protein: food.protein,
          carbs: food.carbs,
          fat: food.fat,
          query: aiQuery.trim() || undefined,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || 'Calcolo equivalenti non riuscito.');
      }
      setAiSuggestions((data as { suggestions?: SuggestedAlt[] }).suggestions ?? []);
    } catch (err) {
      setError((err as Error).message || 'Impossibile calcolare alternative equivalenti.');
    } finally {
      setAiLoading(false);
    }
  };

  const handleUseSuggested = async (s: SuggestedAlt) => {
    setBusy(true);
    setError(null);
    try {
      await onAddAlternative(food.id, {
        name: s.name,
        quantity: s.quantity,
        unit: s.unit,
        kcal: s.kcal,
        protein: s.protein,
        carbs: s.carbs,
        fat: s.fat,
        origin: 'ai',
        activateDateKey: dateKey,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Errore salvataggio alternativa.');
    } finally {
      setBusy(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mName.trim()) return;
    setBusy(true);
    setError(null);
    try {
      await onAddAlternative(food.id, {
        name: mName.trim(),
        quantity: Math.max(0.1, Number(mQty) || 100),
        unit: mUnit.trim() || 'g',
        kcal: Math.max(0, Number(mKcal) || 0),
        protein: Math.max(0, Number(mProtein) || 0),
        carbs: Math.max(0, Number(mCarbs) || 0),
        fat: Math.max(0, Number(mFat) || 0),
        origin: 'manual',
        activateDateKey: dateKey,
      });
      onClose();
    } catch (err) {
      setError((err as Error).message || 'Errore salvataggio alternativa.');
    } finally {
      setBusy(false);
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
              {dateLabel} · Vale solo per questa data
            </p>
            <h3 className="mt-0.5 text-xl font-semibold text-[#151A17]">
              Sostituisci {food.name}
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

        {/* Mode Tabs */}
        <div className="mt-4 grid grid-cols-3 gap-1 p-1 rounded-xl bg-[#ECEFEB]">
          <button
            type="button"
            onClick={() => setTab('list')}
            className={`py-2 px-2 text-xs sm:text-sm font-medium rounded-lg cursor-pointer transition-colors whitespace-nowrap ${
              tab === 'list' ? 'bg-white text-[#151A17] shadow-xs' : 'text-[#5A655E]'
            }`}
          >
            Elenco ({food.alternatives.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('ai')}
            className={`py-2 px-2 text-xs sm:text-sm font-medium rounded-lg cursor-pointer transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              tab === 'ai' ? 'bg-white text-[#151A17] shadow-xs' : 'text-[#5A655E]'
            }`}
          >
            <Search className="w-3.5 h-3.5 text-[#1F6F4E]" />
            <span>Equivalenti</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('manual')}
            className={`py-2 px-2 text-xs sm:text-sm font-medium rounded-lg cursor-pointer transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
              tab === 'manual' ? 'bg-white text-[#151A17] shadow-xs' : 'text-[#5A655E]'
            }`}
          >
            <Plus className="w-3.5 h-3.5 text-[#1F6F4E]" />
            <span>Manuale</span>
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl bg-[#FEF2F2] border border-[#FECACA] px-4 py-3 text-sm text-[#991B1B]">
            {error}
          </div>
        )}

        {/* TAB 1: Saved list */}
        {tab === 'list' && (
          <div className="mt-5 space-y-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSelect(null)}
              className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                !activeAlternativeId
                  ? 'border-[#1F6F4E] bg-[#EAF3EE]/60'
                  : 'border-[#E6E9E6] hover:bg-[#F7F8F7]'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2 text-sm">
                    <span className="font-semibold text-[#151A17]">{food.name}</span>
                    <span className="text-xs text-[#5A655E]">· Originale</span>
                  </div>
                  <p className="mt-1 font-mono text-xs tabular-nums text-[#5A655E]">
                    {food.quantity} {food.unit} · {Math.round(food.kcal)} kcal · P {Math.round(food.protein)}g · C{' '}
                    {Math.round(food.carbs)}g · G {Math.round(food.fat)}g
                  </p>
                </div>
                {!activeAlternativeId ? (
                  <span className="text-xs font-medium text-[#1F6F4E] shrink-0">Attivo</span>
                ) : (
                  <RotateCcw className="w-4 h-4 text-[#5A655E] shrink-0" />
                )}
              </div>
            </button>

            {food.alternatives.map((alt: FoodAlternative) => {
              const isActive = activeAlternativeId === alt.id;
              const deltaKcal = Math.round(alt.kcal - food.kcal);
              const originLabel = ORIGIN_LABEL[alt.origin ?? 'json'] ?? 'Piano';

              return (
                <button
                  key={alt.id}
                  type="button"
                  disabled={busy}
                  onClick={() => handleSelect(alt.id)}
                  className={`w-full text-left rounded-xl border p-4 transition-colors cursor-pointer ${
                    isActive
                      ? 'border-[#1F6F4E] bg-[#EAF3EE]/60'
                      : 'border-[#E6E9E6] hover:bg-[#F7F8F7]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 text-sm">
                        <span className="font-semibold text-[#151A17]">{alt.name}</span>
                        <span className="text-xs text-[#5A655E]">· {originLabel}</span>
                      </div>
                      <p className="mt-1 font-mono text-xs tabular-nums text-[#5A655E]">
                        {alt.quantity} {alt.unit} · {Math.round(alt.kcal)} kcal · P {Math.round(alt.protein)}g · C{' '}
                        {Math.round(alt.carbs)}g · G {Math.round(alt.fat)}g
                      </p>
                      <p className="mt-1 text-xs text-[#5A655E] tabular-nums">
                        Differenza: {deltaKcal >= 0 ? `+${deltaKcal}` : deltaKcal} kcal rispetto all’originale
                      </p>
                    </div>
                    {isActive && (
                      <span className="text-xs font-medium text-[#1F6F4E] shrink-0">Attivo</span>
                    )}
                  </div>
                </button>
              );
            })}

            {food.alternatives.length === 0 && (
              <p className="text-sm text-[#5A655E] py-4 text-center">
                Nessuna alternativa ancora salvata. Usa «Equivalenti» o «Manuale» per aggiungerne una riutilizzabile.
              </p>
            )}
          </div>
        )}

        {/* TAB 2: AI Search */}
        {tab === 'ai' && (
          <div className="mt-5 space-y-4">
            <p className="text-sm text-[#5A655E]">
              Trova equivalenti per <strong className="text-[#151A17]">{food.name}</strong> ({food.quantity}{' '}
              {food.unit}, {Math.round(food.kcal)} kcal). Le alternative scelte restano salvate nel tuo elenco per tutte le prossime settimane.
            </p>

            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-[#5A655E] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={aiQuery}
                  onChange={(e) => setAiQuery(e.target.value)}
                  placeholder="Preferenza opzionale (es. vegetariano, senza lattosio)"
                  className="w-full min-h-[44px] rounded-xl border border-[#DCE1DD] pl-9 pr-3 text-sm focus:outline-none focus:border-[#1F6F4E]"
                />
              </div>
              <button
                type="button"
                disabled={aiLoading}
                onClick={handleAiSearch}
                className="min-h-[44px] px-4 rounded-xl bg-[#1F6F4E] text-white text-sm font-medium hover:bg-[#185A3F] disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {aiLoading ? 'Cerco...' : 'Trova'}
              </button>
            </div>

            <div className="space-y-3">
              {aiSuggestions.map((s, idx) => (
                <div
                  key={`${s.name}-${idx}`}
                  className="rounded-xl border border-[#E6E9E6] p-4 flex items-center justify-between gap-4"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#151A17]">{s.name}</p>
                    <p className="mt-1 font-mono text-xs tabular-nums text-[#5A655E]">
                      {s.quantity} {s.unit} · {Math.round(s.kcal)} kcal · P {s.protein}g · C {s.carbs}g · G {s.fat}g
                    </p>
                    {s.reason && (
                      <p className="mt-1 text-xs text-[#5A655E]">{s.reason}</p>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => handleUseSuggested(s)}
                    className="min-h-[40px] px-3.5 rounded-lg bg-[#EAF3EE] text-[#1F6F4E] text-xs font-semibold hover:bg-[#DCEBE3] whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Aggiungi e usa
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 3: Manual entry */}
        {tab === 'manual' && (
          <form onSubmit={handleManualSubmit} className="mt-5 space-y-4">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-[#5A655E]">Nome alimento *</span>
              <input
                required
                value={mName}
                onChange={(e) => setMName(e.target.value)}
                placeholder="Es. Sgombro al naturale"
                className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-3 text-sm focus:outline-none focus:border-[#1F6F4E]"
              />
            </label>

            <div className="grid grid-cols-2 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">Quantità</span>
                <input
                  type="number"
                  step="0.1"
                  required
                  value={mQty}
                  onChange={(e) => setMQty(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-3 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">Unità</span>
                <input
                  value={mUnit}
                  onChange={(e) => setMUnit(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-3 text-sm"
                />
              </label>
            </div>

            <div className="grid grid-cols-4 gap-3">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">kcal</span>
                <input
                  type="number"
                  value={mKcal}
                  onChange={(e) => setMKcal(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">Proteine</span>
                <input
                  type="number"
                  step="0.1"
                  value={mProtein}
                  onChange={(e) => setMProtein(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">Carbo</span>
                <input
                  type="number"
                  step="0.1"
                  value={mCarbs}
                  onChange={(e) => setMCarbs(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-medium text-[#5A655E]">Grassi</span>
                <input
                  type="number"
                  step="0.1"
                  value={mFat}
                  onChange={(e) => setMFat(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
                />
              </label>
            </div>

            <button
              type="submit"
              disabled={busy}
              className="w-full min-h-[44px] rounded-xl bg-[#1F6F4E] text-white text-sm font-medium hover:bg-[#185A3F] disabled:opacity-50 cursor-pointer"
            >
              {busy ? 'Salvataggio...' : 'Salva e usa in questa data'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
