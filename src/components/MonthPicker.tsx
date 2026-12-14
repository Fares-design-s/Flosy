'use client';
import { currentPeriod, periodLabel, shiftPeriod, type Period } from '@/lib/money';
import { Icon } from './ui';

/** Steps through months or weeks, depending on the income period. */
export function PeriodPicker({ value, onChange, period }: { value: string; onChange: (v: string) => void; period: Period }) {
  const isNow = value >= currentPeriod(period);
  const unit = period.type === 'month' ? 'الشهر' : 'الأسبوع';
  return (
    <div className="inline-flex items-center gap-1 rounded-2xl bg-panel border border-line p-1">
      <button type="button" aria-label={`${unit} اللي فات`} onClick={() => onChange(shiftPeriod(value, -1, period))} className="size-10 rounded-xl hover:bg-raise flex items-center justify-center cursor-pointer"><Icon name="chevronR" size={18} /></button>
      <span className="min-w-36 text-center font-semibold">{periodLabel(value, period)}</span>
      <button type="button" aria-label={`${unit} اللي بعده`} disabled={isNow} onClick={() => onChange(shiftPeriod(value, 1, period))} className="size-10 rounded-xl hover:bg-raise flex items-center justify-center cursor-pointer disabled:opacity-30"><Icon name="chevronL" size={18} /></button>
    </div>
  );
}
