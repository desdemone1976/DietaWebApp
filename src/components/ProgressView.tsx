import { useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Plus, Trash2 } from 'lucide-react';
import type { BodyMeasurement } from '../types/diet.ts';

interface ProgressViewProps {
  measurements: BodyMeasurement[];
  goalWeightKg: number | null;
  onAddMeasurement: (payload: {
    recordedOn: string;
    weightKg: number;
    waistCm?: number;
    hipsCm?: number;
    chestCm?: number;
    armCm?: number;
    thighCm?: number;
    notes: string;
  }) => Promise<void>;
  onDeleteMeasurement: (id: string) => Promise<void>;
  onUpdateGoalWeight: (goalWeightKg: number | null) => Promise<void>;
}

function formatShortDate(iso: string): string {
  const parts = iso.split('-');
  if (parts.length !== 3) return iso;
  return `${parts[2]}/${parts[1]}`;
}

export function ProgressView({
  measurements,
  goalWeightKg,
  onAddMeasurement,
  onDeleteMeasurement,
  onUpdateGoalWeight,
}: ProgressViewProps) {
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [weight, setWeight] = useState('');
  const [waist, setWaist] = useState('');
  const [hips, setHips] = useState('');
  const [chest, setChest] = useState('');
  const [arm, setArm] = useState('');
  const [thigh, setThigh] = useState('');
  const [notes, setNotes] = useState('');
  const [goalInput, setGoalInput] = useState(goalWeightKg ? String(goalWeightKg) : '');
  const [saving, setSaving] = useState(false);

  const sorted = useMemo(
    () => [...measurements].sort((a, b) => a.recordedOn.localeCompare(b.recordedOn)),
    [measurements]
  );

  const chartData = useMemo(
    () =>
      sorted.map((m) => ({
        ...m,
        shortDate: formatShortDate(m.recordedOn),
      })),
    [sorted]
  );

  const latest = sorted[sorted.length - 1];
  const first = sorted[0];
  const weightDelta = latest && first ? Math.round((latest.weightKg - first.weightKg) * 10) / 10 : 0;
  const waistDelta =
    latest && first && latest.waistCm !== null && first.waistCm !== null
      ? Math.round((latest.waistCm - first.waistCm) * 10) / 10
      : null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const w = Number(weight);
    if (!Number.isFinite(w) || w < 20) return;
    setSaving(true);
    try {
      await onAddMeasurement({
        recordedOn: date,
        weightKg: w,
        waistCm: waist ? Number(waist) : undefined,
        hipsCm: hips ? Number(hips) : undefined,
        chestCm: chest ? Number(chest) : undefined,
        armCm: arm ? Number(arm) : undefined,
        thighCm: thigh ? Number(thigh) : undefined,
        notes: notes.trim(),
      });
      setWeight('');
      setWaist('');
      setHips('');
      setChest('');
      setArm('');
      setThigh('');
      setNotes('');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveGoal = async () => {
    const val = goalInput.trim() ? Number(goalInput) : null;
    if (val !== null && (!Number.isFinite(val) || val < 30 || val > 250)) return;
    await onUpdateGoalWeight(val);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <p className="text-xs text-[#5A655E]">
            Monitoraggio peso corporeo e circonferenze
          </p>
          <h1 className="mt-1 text-3xl sm:text-4xl font-semibold tracking-tight text-[#151A17]">
            Progressi
          </h1>
        </div>

        <div className="flex items-center gap-2">
          <label className="text-xs text-[#5A655E] whitespace-nowrap">Peso obiettivo</label>
          <input
            type="number"
            step="0.1"
            value={goalInput}
            onChange={(e) => setGoalInput(e.target.value)}
            placeholder="74.0"
            className="w-20 min-h-[40px] rounded-lg border border-[#DCE1DD] bg-white px-2.5 text-sm tabular-nums"
          />
          <button
            type="button"
            onClick={handleSaveGoal}
            className="min-h-[40px] px-3.5 rounded-lg border border-[#DCE1DD] bg-white text-xs font-medium text-[#151A17] hover:bg-[#F1F4F2] cursor-pointer"
          >
            Salva
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white border border-[#E6E9E6] p-5">
          <p className="text-xs text-[#5A655E]">Peso attuale</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#151A17]">
            {latest ? `${latest.weightKg.toFixed(1)} kg` : '—'}
          </p>
          {latest && (
            <p className="mt-1 text-xs text-[#5A655E]">Aggiornato il {formatShortDate(latest.recordedOn)}</p>
          )}
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E9E6] p-5">
          <p className="text-xs text-[#5A655E]">Variazione totale</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#1F6F4E]">
            {sorted.length >= 2 ? `${weightDelta > 0 ? '+' : ''}${weightDelta.toFixed(1)} kg` : '—'}
          </p>
          <p className="mt-1 text-xs text-[#5A655E]">
            {first ? `Dal ${formatShortDate(first.recordedOn)}` : 'In attesa di dati'}
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E9E6] p-5">
          <p className="text-xs text-[#5A655E]">Girovita</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#151A17]">
            {latest?.waistCm != null ? `${latest.waistCm.toFixed(1)} cm` : '—'}
          </p>
          <p className="mt-1 text-xs text-[#5A655E] tabular-nums">
            {waistDelta !== null ? `${waistDelta > 0 ? '+' : ''}${waistDelta.toFixed(1)} cm dall’inizio` : 'Nessun confronto'}
          </p>
        </div>

        <div className="rounded-2xl bg-white border border-[#E6E9E6] p-5">
          <p className="text-xs text-[#5A655E]">Distanza obiettivo</p>
          <p className="mt-1.5 font-mono text-2xl font-semibold tabular-nums text-[#151A17]">
            {latest && goalWeightKg ? `${Math.abs(latest.weightKg - goalWeightKg).toFixed(1)} kg` : '—'}
          </p>
          <p className="mt-1 text-xs text-[#5A655E] tabular-nums">
            {goalWeightKg ? `Traguardo: ${goalWeightKg.toFixed(1)} kg` : 'Imposta un traguardo'}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white border border-[#E6E9E6] p-5 sm:p-6">
          <h2 className="text-xl font-semibold text-[#151A17]">Andamento peso (kg)</h2>
          <div className="mt-4 h-64 w-full">
            {chartData.length >= 1 ? (
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <defs>
                    <linearGradient id="weightFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#1F6F4E" stopOpacity={0.2} />
                      <stop offset="95%" stopColor="#1F6F4E" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ECEFEB" vertical={false} />
                  <XAxis dataKey="shortDate" tick={{ fontSize: 12, fill: '#5A655E' }} axisLine={false} tickLine={false} />
                  <YAxis domain={['auto', 'auto']} tick={{ fontSize: 12, fill: '#5A655E' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid #E6E9E6',
                      fontSize: 12,
                    }}
                  />
                  {goalWeightKg && (
                    <ReferenceLine
                      y={goalWeightKg}
                      stroke="#B45309"
                      strokeDasharray="4 4"
                      label={{ value: `Obiettivo ${goalWeightKg}`, position: 'insideTopRight', fontSize: 11, fill: '#B45309' }}
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="weightKg"
                    name="Peso (kg)"
                    stroke="#1F6F4E"
                    strokeWidth={2.5}
                    fill="url(#weightFill)"
                    dot={{ r: 4, fill: '#1F6F4E', strokeWidth: 0 }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-[#5A655E]">
                Aggiungi la tua prima pesata per visualizzare il grafico.
              </div>
            )}
          </div>
        </section>

        <section className="rounded-2xl bg-white border border-[#E6E9E6] p-5 sm:p-6">
          <h2 className="text-xl font-semibold text-[#151A17]">Vita e fianchi (cm)</h2>
          <div className="mt-4 h-64 w-full">
            {chartData.some((d) => d.waistCm != null || d.hipsCm != null) ? (
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={chartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#ECEFEB" vertical={false} />
                  <XAxis dataKey="shortDate" tick={{ fontSize: 12, fill: '#5A655E' }} axisLine={false} tickLine={false} />
                  <YAxis domain={['auto', 'auto']} tick={{ fontSize: 12, fill: '#5A655E' }} axisLine={false} tickLine={false} />
                  <Tooltip
                    contentStyle={{
                      borderRadius: 10,
                      border: '1px solid #E6E9E6',
                      fontSize: 12,
                    }}
                  />
                  <Line type="monotone" dataKey="waistCm" name="Vita (cm)" stroke="#0F766E" strokeWidth={2.2} connectNulls dot={{ r: 3.5 }} />
                  <Line type="monotone" dataKey="hipsCm" name="Fianchi (cm)" stroke="#6D4C7D" strokeWidth={2.2} connectNulls dot={{ r: 3.5 }} />
                </LineChart>
              </ResponsiveContainer>
            ) : (
              <div className="h-full flex items-center justify-center text-sm text-[#5A655E]">
                Registra vita e fianchi per monitorare le circonferenze.
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Add Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="rounded-2xl bg-white border border-[#E6E9E6] p-5 sm:p-6 space-y-4"
      >
        <h2 className="text-xl font-semibold text-[#151A17]">Registra nuova misurazione</h2>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#5A655E]">Data</span>
            <input
              type="date"
              required
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#5A655E]">Peso (kg) *</span>
            <input
              type="number"
              step="0.1"
              required
              value={weight}
              onChange={(e) => setWeight(e.target.value)}
              placeholder="76.5"
              className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#5A655E]">Vita (cm)</span>
            <input
              type="number"
              step="0.1"
              value={waist}
              onChange={(e) => setWaist(e.target.value)}
              placeholder="84.5"
              className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#5A655E]">Fianchi (cm)</span>
            <input
              type="number"
              step="0.1"
              value={hips}
              onChange={(e) => setHips(e.target.value)}
              placeholder="96.5"
              className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#5A655E]">Petto (cm)</span>
            <input
              type="number"
              step="0.1"
              value={chest}
              onChange={(e) => setChest(e.target.value)}
              placeholder="100"
              className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#5A655E]">Braccio (cm)</span>
            <input
              type="number"
              step="0.1"
              value={arm}
              onChange={(e) => setArm(e.target.value)}
              placeholder="34.8"
              className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-[#5A655E]">Coscia (cm)</span>
            <input
              type="number"
              step="0.1"
              value={thigh}
              onChange={(e) => setThigh(e.target.value)}
              placeholder="57"
              className="w-full min-h-[44px] rounded-lg border border-[#DCE1DD] px-2.5 text-sm tabular-nums"
            />
          </label>
        </div>

        <div className="flex flex-col sm:flex-row gap-3">
          <input
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Note opzionali (es. pesata a digiuno)"
            className="flex-1 min-h-[44px] rounded-lg border border-[#DCE1DD] px-3 text-sm"
          />
          <button
            type="submit"
            disabled={saving}
            className="min-h-[44px] px-5 rounded-lg bg-[#1F6F4E] text-white text-sm font-medium hover:bg-[#185A3F] inline-flex items-center justify-center gap-2 transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            <span>Salva misura</span>
          </button>
        </div>
      </form>

      {/* History Table */}
      <section className="rounded-2xl bg-white border border-[#E6E9E6] overflow-hidden">
        <div className="px-5 py-4 border-b border-[#E6E9E6]">
          <h2 className="text-xl font-semibold text-[#151A17]">Storico rilevazioni</h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E6E9E6] text-xs text-[#5A655E] text-left">
                <th className="py-3 px-5 font-medium">Data</th>
                <th className="py-3 px-3 font-medium text-right">Peso</th>
                <th className="py-3 px-3 font-medium text-right">Vita</th>
                <th className="py-3 px-3 font-medium text-right">Fianchi</th>
                <th className="py-3 px-3 font-medium text-right">Petto</th>
                <th className="py-3 px-3 font-medium text-right">Braccio</th>
                <th className="py-3 px-3 font-medium text-right">Coscia</th>
                <th className="py-3 px-3 font-medium">Note</th>
                <th className="py-3 px-5 font-medium text-right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EEF0EE]">
              {[...sorted].reverse().map((row) => (
                <tr key={row.id} className="hover:bg-[#FAFBF9]">
                  <td className="py-3 px-5 font-mono text-xs tabular-nums text-[#151A17] whitespace-nowrap">
                    {row.recordedOn}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums font-semibold text-[#151A17] whitespace-nowrap">
                    {row.weightKg.toFixed(1)} kg
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#5A655E]">
                    {row.waistCm != null ? row.waistCm.toFixed(1) : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#5A655E]">
                    {row.hipsCm != null ? row.hipsCm.toFixed(1) : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#5A655E]">
                    {row.chestCm != null ? row.chestCm.toFixed(1) : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#5A655E]">
                    {row.armCm != null ? row.armCm.toFixed(1) : '—'}
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums text-[#5A655E]">
                    {row.thighCm != null ? row.thighCm.toFixed(1) : '—'}
                  </td>
                  <td className="py-3 px-3 text-[#5A655E] max-w-[200px] truncate">{row.notes || '—'}</td>
                  <td className="py-3 px-5 text-right">
                    <button
                      type="button"
                      onClick={() => onDeleteMeasurement(row.id)}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[#7A857E] hover:text-[#B91C1C] hover:bg-[#FEF2F2] cursor-pointer"
                      aria-label={`Elimina misurazione del ${row.recordedOn}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
