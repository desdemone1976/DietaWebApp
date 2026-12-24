import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Check,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  Plus,
  RefreshCw,
  RotateCcw,
  Split,
  Trash2,
} from 'lucide-react';
import type { FoodCategory, ShoppingListItem } from '../types/diet.ts';
import { isCompoundFoodName } from '../lib/shoppingSplit.ts';
import {
  addDays,
  formatWeekRange,
  getMondayOfWeek,
  getWeekCalendarDays,
  parseDateKey,
  toDateKey,
} from '../lib/calendar.ts';

type GroupingMode = 'grouped' | 'flat';
type SortMode = 'manual' | 'az' | 'za' | 'category' | 'pending';

interface ShoppingListViewProps {
  userId?: string;
  selectedDateKey: string;
  items: ShoppingListItem[];
  onSelectDate: (dateKey: string) => void;
  onGenerateList: (dateKeys: string[]) => Promise<void>;
  onAddItem: (item: {
    name: string;
    quantity: number;
    unit: string;
    category: FoodCategory;
  }) => Promise<void>;
  onToggleItem: (id: string) => Promise<void>;
  onDeleteItem: (id: string) => Promise<void>;
  onResetChecks: () => Promise<void>;
  onClearList: () => Promise<void>;
  onReorderItems: (orderedIds: string[]) => Promise<void>;
  onNormalizeItems: () => Promise<void>;
}

const AISLE_ORDER: FoodCategory[] = [
  'Ortofrutta',
  'Carne e Pesce',
  'Latticini e Uova',
  'Cereali e Pane',
  'Legumi e Dispensa',
  'Grassi e Frutta Secca',
  'Altro',
];

function groupPrefKey(userId: string): string {
  return `nutripiano_shopping_grouping_${userId}`;
}

function sortPrefKey(userId: string): string {
  return `nutripiano_shopping_sort_${userId}`;
}

function readStoredGrouping(userId: string): GroupingMode {
  try {
    const val = window.localStorage.getItem(groupPrefKey(userId));
    return val === 'flat' ? 'flat' : 'grouped';
  } catch {
    return 'grouped';
  }
}

function readStoredSort(userId: string): SortMode {
  try {
    const val = window.localStorage.getItem(sortPrefKey(userId));
    if (val === 'manual' || val === 'az' || val === 'za' || val === 'category' || val === 'pending') {
      return val;
    }
    return 'manual';
  } catch {
    return 'manual';
  }
}

function sortShoppingList(list: ShoppingListItem[], sortMode: SortMode): ShoppingListItem[] {
  const copy = [...list];
  if (sortMode === 'manual') {
    return copy.sort((a, b) => a.sortOrder - b.sortOrder);
  }
  if (sortMode === 'az') {
    return copy.sort((a, b) => a.name.localeCompare(b.name, 'it'));
  }
  if (sortMode === 'za') {
    return copy.sort((a, b) => b.name.localeCompare(a.name, 'it'));
  }
  if (sortMode === 'category') {
    return copy.sort((a, b) => {
      const catDiff = AISLE_ORDER.indexOf(a.category) - AISLE_ORDER.indexOf(b.category);
      if (catDiff !== 0) return catDiff;
      return a.name.localeCompare(b.name, 'it');
    });
  }
  // pending first
  return copy.sort((a, b) => {
    if (a.isChecked !== b.isChecked) return a.isChecked ? 1 : -1;
    return a.name.localeCompare(b.name, 'it');
  });
}

export function ShoppingListView({
  userId = 'default',
  selectedDateKey,
  items,
  onSelectDate,
  onGenerateList,
  onAddItem,
  onToggleItem,
  onDeleteItem,
  onResetChecks,
  onClearList,
  onReorderItems,
  onNormalizeItems,
}: ShoppingListViewProps) {
  const [viewMode, setViewMode] = useState<'all' | 'pending'>('all');
  const [grouping, setGrouping] = useState<GroupingMode>(() => readStoredGrouping(userId));
  const [sortMode, setSortMode] = useState<SortMode>(() => readStoredSort(userId));
  const [newName, setNewName] = useState('');
  const [newQty, setNewQty] = useState('1');
  const [newUnit, setNewUnit] = useState('pz');
  const [newCategory, setNewCategory] = useState<FoodCategory>('Ortofrutta');
  const [submitting, setSubmitting] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [normalizing, setNormalizing] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dragOverId, setDragOverId] = useState<string | null>(null);

  useEffect(() => {
    setGrouping(readStoredGrouping(userId));
    setSortMode(readStoredSort(userId));
  }, [userId]);

  useEffect(() => {
    try {
      window.localStorage.setItem(groupPrefKey(userId), grouping);
    } catch {
      // ignore storage errors
    }
  }, [userId, grouping]);

  useEffect(() => {
    try {
      window.localStorage.setItem(sortPrefKey(userId), sortMode);
    } catch {
      // ignore storage errors
    }
  }, [userId, sortMode]);

  const selectedDate = parseDateKey(selectedDateKey);
  const monday = getMondayOfWeek(selectedDate);
  const weekDays = getWeekCalendarDays(monday);

  const totalCount = items.length;
  const checkedCount = items.filter((i) => i.isChecked).length;

  const compoundItems = useMemo(
    () => items.filter((i) => isCompoundFoodName(i.name)),
    [items]
  );

  const sortedAll = useMemo(() => sortShoppingList(items, sortMode), [items, sortMode]);

  const visibleItems = useMemo(
    () => (viewMode === 'pending' ? sortedAll.filter((i) => !i.isChecked) : sortedAll),
    [sortedAll, viewMode]
  );

  const grouped = useMemo(() => {
    return AISLE_ORDER.map((category) => ({
      category,
      rows: visibleItems.filter((i) => i.category === category),
    })).filter((g) => g.rows.length > 0);
  }, [visibleItems]);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    setSubmitting(true);
    try {
      await onAddItem({
        name: newName.trim(),
        quantity: Number(newQty) || 1,
        unit: newUnit.trim() || 'pz',
        category: newCategory,
      });
      setNewName('');
      setNewQty('1');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGenerate = async () => {
    setGenerating(true);
    try {
      await onGenerateList(weekDays.map((d) => d.dateKey));
      setConfirmClear(false);
      showNotice(`Lista generata dai pasti della settimana ${formatWeekRange(monday)}.`);
    } finally {
      setGenerating(false);
    }
  };

  const handleConfirmClear = async () => {
    setClearing(true);
    try {
      await onClearList();
      setConfirmClear(false);
      showNotice('Tutta la lista della spesa è stata cancellata.');
    } finally {
      setClearing(false);
    }
  };

  const persistMovedOrder = async (nextFullOrder: ShoppingListItem[]) => {
    setSortMode('manual');
    await onReorderItems(nextFullOrder.map((i) => i.id));
  };

  const handleMoveByArrow = async (id: string, direction: -1 | 1, scopeList: ShoppingListItem[]) => {
    const idxInScope = scopeList.findIndex((i) => i.id === id);
    const swapIdxInScope = idxInScope + direction;
    if (idxInScope < 0 || swapIdxInScope < 0 || swapIdxInScope >= scopeList.length) return;

    const targetItem = scopeList[swapIdxInScope];
    const full = [...sortedAll];
    const fromIdx = full.findIndex((i) => i.id === id);
    const toIdx = full.findIndex((i) => i.id === targetItem.id);
    if (fromIdx < 0 || toIdx < 0) return;

    const [moved] = full.splice(fromIdx, 1);
    full.splice(toIdx, 0, moved);
    await persistMovedOrder(full);
  };

  const handleDropOn = async (targetId: string) => {
    const sourceId = draggedId;
    setDraggedId(null);
    setDragOverId(null);
    if (!sourceId || sourceId === targetId) return;

    const full = [...sortedAll];
    const fromIdx = full.findIndex((i) => i.id === sourceId);
    const toIdx = full.findIndex((i) => i.id === targetId);
    if (fromIdx < 0 || toIdx < 0) return;

    const [moved] = full.splice(fromIdx, 1);
    full.splice(toIdx, 0, moved);
    await persistMovedOrder(full);
  };

  const renderRow = (
    item: ShoppingListItem,
    index: number,
    scopeList: ShoppingListItem[],
    showCategoryTag: boolean
  ) => {
    const isDragging = draggedId === item.id;
    const isDragOver = dragOverId === item.id && draggedId !== item.id;
    const canMoveUp = index > 0;
    const canMoveDown = index < scopeList.length - 1;

    return (
      <div
        key={item.id}
        draggable
        onDragStart={(e) => {
          setDraggedId(item.id);
          e.dataTransfer.effectAllowed = 'move';
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (draggedId && draggedId !== item.id) {
            setDragOverId(item.id);
          }
        }}
        onDragLeave={() => {
          if (dragOverId === item.id) setDragOverId(null);
        }}
        onDrop={(e) => {
          e.preventDefault();
          handleDropOn(item.id);
        }}
        onDragEnd={() => {
          setDraggedId(null);
          setDragOverId(null);
        }}
        className={`px-3 sm:px-5 py-3 flex items-center justify-between gap-2 sm:gap-3 transition-colors min-h-[58px] ${
          isDragging ? 'opacity-45 bg-[#F1F4F2]' : 'hover:bg-[#FAFBF9]'
        } ${isDragOver ? 'bg-[#EAF3EE]/60 ring-1 ring-inset ring-[#1F6F4E]' : ''}`}
      >
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 flex-1">
          <span
            className="hidden sm:inline-flex items-center justify-center text-[#9BA49E] hover:text-[#5A655E] cursor-grab active:cursor-grabbing shrink-0"
            title="Trascina per riordinare"
            aria-hidden="true"
          >
            <GripVertical className="w-4 h-4" />
          </span>

          <button
            type="button"
            onClick={() => onToggleItem(item.id)}
            className="flex items-center gap-3 min-w-0 flex-1 text-left cursor-pointer"
          >
            <span
              className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                item.isChecked
                  ? 'bg-[#1F6F4E] border-[#1F6F4E] text-white'
                  : 'border-[#C8D0CB] bg-white'
              }`}
            >
              {item.isChecked && <Check className="w-4 h-4" />}
            </span>
            <div className="min-w-0">
              <span
                className={`text-sm block truncate ${
                  item.isChecked ? 'line-through text-[#7A857E]' : 'text-[#151A17] font-medium'
                }`}
              >
                {item.name}
              </span>
              {(showCategoryTag || item.source === 'custom') && (
                <span className="text-[11px] text-[#5A655E] block truncate">
                  {showCategoryTag ? item.category : ''}
                  {showCategoryTag && item.source === 'custom' ? ' · ' : ''}
                  {item.source === 'custom' ? 'Extra personale' : ''}
                </span>
              )}
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 sm:gap-1.5 shrink-0">
          <span className="font-mono text-xs tabular-nums text-[#5A655E] mr-1">
            {item.quantity} {item.unit}
          </span>

          <div className="flex items-center">
            <button
              type="button"
              disabled={!canMoveUp}
              onClick={() => handleMoveByArrow(item.id, -1, scopeList)}
              className="min-h-[36px] min-w-[32px] flex items-center justify-center rounded-md text-[#7A857E] hover:text-[#151A17] hover:bg-[#ECEFEB] disabled:opacity-25 cursor-pointer disabled:cursor-default"
              aria-label={`Sposta ${item.name} in alto`}
            >
              <ArrowUp className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={!canMoveDown}
              onClick={() => handleMoveByArrow(item.id, 1, scopeList)}
              className="min-h-[36px] min-w-[32px] flex items-center justify-center rounded-md text-[#7A857E] hover:text-[#151A17] hover:bg-[#ECEFEB] disabled:opacity-25 cursor-pointer disabled:cursor-default"
              aria-label={`Sposta ${item.name} in basso`}
            >
              <ArrowDown className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => onDeleteItem(item.id)}
            className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg text-[#7A857E] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
            aria-label={`Rimuovi ${item.name}`}
          >
            <Trash2 className="w-4 h-4" />
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header + Generate / Clear actions */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#5A655E] tabular-nums">
            Elenco statico · non si aggiorna da solo · {checkedCount} di {totalCount} presi
          </p>
          <h1 className="mt-1 text-3xl sm:text-4xl font-semibold tracking-tight text-[#151A17]">
            Lista della spesa
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onSelectDate(toDateKey(addDays(selectedDate, -7)))}
              className="min-h-[42px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#DCE1DD] bg-white hover:bg-[#F1F4F2] cursor-pointer"
              aria-label="Settimana precedente"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="min-h-[42px] px-3 rounded-xl border border-[#DCE1DD] bg-white text-xs sm:text-sm font-medium inline-flex items-center tabular-nums whitespace-nowrap">
              {formatWeekRange(monday)}
            </span>
            <button
              type="button"
              onClick={() => onSelectDate(toDateKey(addDays(selectedDate, 7)))}
              className="min-h-[42px] min-w-[40px] flex items-center justify-center rounded-xl border border-[#DCE1DD] bg-white hover:bg-[#F1F4F2] cursor-pointer"
              aria-label="Settimana successiva"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            type="button"
            disabled={generating}
            onClick={handleGenerate}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#1F6F4E] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#185A3F] disabled:opacity-60 min-h-[42px] cursor-pointer whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${generating ? 'animate-spin' : ''}`} />
            <span>Genera lista</span>
          </button>

          <button
            type="button"
            disabled={totalCount === 0}
            onClick={onResetChecks}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[#DCE1DD] bg-white px-3.5 py-2 text-xs font-medium text-[#151A17] hover:bg-[#F1F4F2] disabled:opacity-50 min-h-[42px] cursor-pointer whitespace-nowrap shrink-0"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Azzera spunte</span>
          </button>

          {confirmClear ? (
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={clearing}
                onClick={handleConfirmClear}
                className="min-h-[42px] px-3.5 rounded-lg bg-[#B91C1C] text-white text-xs font-medium hover:bg-[#991B1B] disabled:opacity-60 cursor-pointer whitespace-nowrap"
              >
                {clearing ? 'Cancello...' : 'Conferma svuota'}
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="min-h-[42px] px-3 rounded-lg border border-[#DCE1DD] bg-white text-xs text-[#5A655E] cursor-pointer whitespace-nowrap"
              >
                Annulla
              </button>
            </div>
          ) : (
            <button
              type="button"
              disabled={totalCount === 0}
              onClick={() => setConfirmClear(true)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#FECACA] bg-white px-3.5 py-2 text-xs font-medium text-[#B91C1C] hover:bg-[#FEF2F2] disabled:opacity-50 min-h-[42px] cursor-pointer whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>Cancella lista</span>
            </button>
          )}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-[#EAF3EE] border border-[#BFD6C9] px-4 py-3 text-sm text-[#185A3F]">
          {notice}
        </div>
      )}

      {compoundItems.length > 0 && (
        <div className="rounded-xl bg-[#F8F0E2] border border-[#E8D9BF] px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-[#5C3A0E]">
            {compoundItems.length === 1
              ? `Trovata 1 voce composta («${compoundItems[0].name}»): dividila a metà e sommala agli alimenti già presenti.`
              : `Trovate ${compoundItems.length} voci composte (es. «${compoundItems[0].name}»): dividile in parti uguali e sommale agli alimenti già presenti.`}
          </p>
          <button
            type="button"
            disabled={normalizing}
            onClick={async () => {
              setNormalizing(true);
              try {
                await onNormalizeItems();
                showNotice('Voci composte divise e sommate agli alimenti corrispondenti.');
              } finally {
                setNormalizing(false);
              }
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#92540F] px-3.5 py-2 text-xs font-medium text-white hover:bg-[#7A450C] disabled:opacity-60 min-h-[38px] cursor-pointer whitespace-nowrap shrink-0"
          >
            <Split className="w-3.5 h-3.5" />
            <span>{normalizing ? 'Divido...' : 'Dividi e somma'}</span>
          </button>
        </div>
      )}

      {/* View & Sort Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#ECEFEB]">
            <button
              type="button"
              onClick={() => setGrouping('grouped')}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer min-h-[36px] whitespace-nowrap ${
                grouping === 'grouped' ? 'bg-white text-[#151A17] shadow-xs' : 'text-[#5A655E]'
              }`}
            >
              Per reparto
            </button>
            <button
              type="button"
              onClick={() => setGrouping('flat')}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer min-h-[36px] whitespace-nowrap ${
                grouping === 'flat' ? 'bg-white text-[#151A17] shadow-xs' : 'text-[#5A655E]'
              }`}
            >
              Elenco unico
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 rounded-xl bg-[#ECEFEB]">
            <button
              type="button"
              onClick={() => setViewMode('all')}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer min-h-[36px] whitespace-nowrap ${
                viewMode === 'all' ? 'bg-white text-[#151A17] shadow-xs' : 'text-[#5A655E]'
              }`}
            >
              Tutti
            </button>
            <button
              type="button"
              onClick={() => setViewMode('pending')}
              className={`px-3 py-1.5 text-xs sm:text-sm font-medium rounded-lg cursor-pointer min-h-[36px] whitespace-nowrap ${
                viewMode === 'pending' ? 'bg-white text-[#151A17] shadow-xs' : 'text-[#5A655E]'
              }`}
            >
              Da prendere
            </button>
          </div>
        </div>

        <label className="flex items-center gap-2 text-xs text-[#5A655E]">
          <span className="whitespace-nowrap font-medium">Ordina:</span>
          <select
            value={sortMode}
            onChange={(e) => setSortMode(e.target.value as SortMode)}
            aria-label="Modalità ordinamento lista spesa"
            className="min-h-[40px] rounded-xl border border-[#DCE1DD] bg-white px-3 text-xs sm:text-sm text-[#151A17]"
          >
            <option value="manual">Manuale (frecce / trascina)</option>
            <option value="az">Automatico: A → Z</option>
            <option value="za">Automatico: Z → A</option>
            <option value="category">Automatico: per reparto</option>
            <option value="pending">Automatico: da prendere prima</option>
          </select>
        </label>
      </div>

      {/* Add Item Form */}
      <form
        onSubmit={handleAdd}
        className="rounded-2xl bg-white border border-[#E6E9E6] p-4 sm:p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
      >
        <label className="sm:col-span-5 block space-y-1">
          <span className="text-xs font-medium text-[#5A655E]">Aggiungi prodotto</span>
          <input
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Es. Spezie, acqua, caffè..."
            className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-3 text-sm focus:outline-none focus:border-[#1F6F4E]"
          />
        </label>

        <label className="sm:col-span-2 block space-y-1">
          <span className="text-xs font-medium text-[#5A655E]">Quantità</span>
          <input
            type="number"
            step="0.1"
            min="0.1"
            value={newQty}
            onChange={(e) => setNewQty(e.target.value)}
            className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-3 text-sm tabular-nums focus:outline-none focus:border-[#1F6F4E]"
          />
        </label>

        <label className="sm:col-span-1 block space-y-1">
          <span className="text-xs font-medium text-[#5A655E]">Unità</span>
          <input
            value={newUnit}
            onChange={(e) => setNewUnit(e.target.value)}
            className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm focus:outline-none focus:border-[#1F6F4E]"
          />
        </label>

        <label className="sm:col-span-2 block space-y-1">
          <span className="text-xs font-medium text-[#5A655E]">Reparto</span>
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as FoodCategory)}
            className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm bg-white focus:outline-none focus:border-[#1F6F4E]"
          >
            {AISLE_ORDER.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>

        <button
          type="submit"
          disabled={submitting}
          className="sm:col-span-2 min-h-[44px] rounded-lg bg-[#1F6F4E] text-white text-sm font-medium hover:bg-[#185A3F] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Aggiungi</span>
        </button>
      </form>

      {/* Progress Bar */}
      {totalCount > 0 && (
        <div className="h-2 w-full rounded-full bg-[#E6E9E6] overflow-hidden">
          <div
            className="h-full bg-[#1F6F4E] transition-all duration-300"
            style={{ width: `${Math.round((checkedCount / totalCount) * 100)}%` }}
          />
        </div>
      )}

      {/* List Content */}
      {totalCount === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E6E9E6] p-10 text-center space-y-3">
          <p className="text-base font-medium text-[#151A17]">Lista della spesa vuota</p>
          <p className="text-sm text-[#5A655E]">
            La lista non si aggiorna in automatico: usa «Genera lista» per importare gli alimenti
            della settimana {formatWeekRange(monday)}, oppure aggiungi prodotti manualmente qui sopra.
          </p>
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-2xl bg-white border border-[#E6E9E6] p-10 text-center">
          <p className="text-base font-medium text-[#151A17]">Tutto nel carrello</p>
          <p className="mt-1 text-sm text-[#5A655E]">
            Non ci sono altri alimenti da acquistare con il filtro attuale.
          </p>
        </div>
      ) : grouping === 'flat' ? (
        <section className="rounded-2xl bg-white border border-[#E6E9E6] overflow-hidden">
          <div className="px-5 py-3.5 border-b border-[#E6E9E6] flex items-center justify-between gap-4">
            <h2 className="text-lg font-semibold text-[#151A17]">Elenco unico</h2>
            <span className="text-xs text-[#5A655E] tabular-nums">
              {visibleItems.length} voci
              {sortMode === 'manual' ? ' · ordine manuale' : ''}
            </span>
          </div>
          <div className="divide-y divide-[#EEF0EE]">
            {visibleItems.map((item, idx) => renderRow(item, idx, visibleItems, true))}
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {grouped.map((group) => (
            <section
              key={group.category}
              className="rounded-2xl bg-white border border-[#E6E9E6] overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-[#E6E9E6] flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[#151A17]">{group.category}</h2>
                <span className="text-xs text-[#5A655E] tabular-nums">
                  {group.rows.length} voci
                </span>
              </div>

              <div className="divide-y divide-[#EEF0EE]">
                {group.rows.map((item, idx) => renderRow(item, idx, group.rows, false))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
