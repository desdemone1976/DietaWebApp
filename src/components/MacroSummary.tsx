import type { DietPlan, MacroValues } from '../types/diet.ts';

interface MacroSummaryProps {
  plan: DietPlan;
  dayTotals: MacroValues;
  consumedTotals: MacroValues;
  doneCount: number;
  totalMeals: number;
}

function MacroBar({
  label,
  value,
  target,
  color,
  unit = 'g',
}: {
  label: string;
  value: number;
  target: number;
  color: string;
  unit?: string;
}) {
  const safeTarget = Math.max(1, target);
  const pct = Math.min(100, Math.round((value / safeTarget) * 100));
  const diff = Math.round((value - target) * 10) / 10;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-[#151A17]">{label}</span>
        <span className="font-mono text-xs tabular-nums text-[#5A655E]">
          <strong className="text-[#151A17] font-semibold">{Math.round(value)}</strong> / {Math.round(target)} {unit}
        </span>
      </div>
      <div className="h-2 w-full rounded-full bg-[#ECEFEB] overflow-hidden">
        <div
          className="h-full rounded-full transition-all duration-300"
          style={{ width: `${pct}%`, backgroundColor: color }}
        />
      </div>
      <div className="flex items-center justify-between text-xs text-[#5A655E] tabular-nums">
        <span>{pct}% del piano</span>
        <span>
          {Math.abs(diff) < 1 ? 'In linea' : diff > 0 ? `+${Math.round(diff)} ${unit}` : `${Math.round(diff)} ${unit}`}
        </span>
      </div>
    </div>
  );
}

export function MacroSummary({
  plan,
  dayTotals,
  consumedTotals,
  doneCount,
  totalMeals,
}: MacroSummaryProps) {
  const kcalPct = Math.min(100, Math.round((dayTotals.kcal / Math.max(1, plan.targetKcal)) * 100));
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (kcalPct / 100) * circumference;

  return (
    <section className="rounded-2xl bg-white border border-[#E6E9E6] p-5 sm:p-6">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        <div className="lg:col-span-5 flex items-center gap-5">
          <div className="relative w-24 h-24 shrink-0 flex items-center justify-center">
            <svg viewBox="0 0 96 96" className="w-24 h-24 -rotate-90" aria-hidden="true">
              <circle
                cx="48"
                cy="48"
                r={radius}
                fill="none"
                stroke="#ECEFEB"
                strokeWidth="8"
              />
              <circle
                cx="48"
                cy="48"
                r={radius}
                fill="none"
                stroke="#1F6F4E"
                strokeWidth="8"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
                className="transition-all duration-300"
              />
            </svg>
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
              <span className="font-mono text-lg font-semibold tabular-nums text-[#151A17] leading-none">
                {Math.round(dayTotals.kcal)}
              </span>
              <span className="text-[11px] text-[#5A655E] mt-1">kcal</span>
            </div>
          </div>

          <div className="min-w-0">
            <p className="text-xs text-[#5A655E]">Obiettivo giornaliero</p>
            <p className="mt-0.5 text-2xl font-display font-semibold text-[#151A17] tabular-nums">
              {Math.round(plan.targetKcal)} kcal
            </p>
            <p className="mt-1.5 text-xs text-[#5A655E] tabular-nums">
              Completati: {doneCount}/{totalMeals} pasti · {Math.round(consumedTotals.kcal)} kcal registrate
            </p>
          </div>
        </div>

        <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-3 gap-5 lg:pl-6 lg:border-l lg:border-[#E6E9E6]">
          <MacroBar
            label="Proteine"
            value={dayTotals.protein}
            target={plan.targetProtein}
            color="#0F766E"
          />
          <MacroBar
            label="Carboidrati"
            value={dayTotals.carbs}
            target={plan.targetCarbs}
            color="#B45309"
          />
          <MacroBar
            label="Grassi"
            value={dayTotals.fat}
            target={plan.targetFat}
            color="#6D4C7D"
          />
        </div>
      </div>
    </section>
  );
}
