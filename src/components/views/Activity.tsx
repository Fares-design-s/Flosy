'use client';
import { useMemo, useState } from 'react';
import type { Data } from '@/lib/useData';
import type { Priority } from '@/lib/db';
import { fmt, PRIORITIES } from '@/lib/money';
import { Card, Chips, Empty, Icon, inputCls } from '../ui';
import { ActivityRow } from '../ActivityRow';
import type { QuickAddInit } from '../QuickAdd';
import { PeriodPicker } from '../MonthPicker';

export function Activity({ data, openAdd }: { data: Data; openAdd: (i: QuickAddInit) => void }) {
  const [month, setMonth] = useState(data.currentPeriod);
  const [type, setType] = useState<'all' | 'expense' | 'income' | 'transfer'>('all');
  const [bucket, setBucket] = useState<string>('all');
  const [prio, setPrio] = useState<0 | Priority>(0);
  const [q, setQ] = useState('');

  const rows = useMemo(() => data.activity.filter((r) => {
    if (data.pk(r.date) !== month) return false;
    if (type !== 'all' && r.kind !== type) return false;
    if (bucket !== 'all' && (r.kind !== 'expense' || r.item.bucketId !== bucket)) return false;
    if (prio && (r.kind !== 'expense' || r.item.priority !== prio)) return false;
    if (q.trim()) {
      const t = q.trim();
      const text = r.kind === 'expense' ? `${r.item.note ?? ''} ${data.catById.get(r.item.categoryId)?.name ?? ''}` : r.kind === 'income' ? `${r.item.source} ${r.item.note ?? ''}` : 'تحويل';
      if (!text.includes(t)) return false;
    }
    return true;
  }), [data, month, type, bucket, prio, q]);

  const ms = data.periodStats(month);

  return (
    <div className="stagger flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">العمليات</h1>
        <PeriodPicker value={month} onChange={setMonth} period={data.period} />
      </header>
      <div className="grid grid-cols-3 gap-3">
        <Stat label="دخل" value={ms.income} color="#F4BE38" />
        <Stat label="مصروف" value={ms.spent} />
        <Stat label="الفرق" value={ms.income - ms.spent} />
      </div>
      <Card>
        <div className="relative">
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-mute"><Icon name="search" size={18} /></span>
          <input aria-label="بحث" value={q} onChange={(e) => setQ(e.target.value)} placeholder="دوّر بالتصنيف أو الملاحظة" className={inputCls + ' pr-10'} />
        </div>
        <Chips label="النوع" value={type} onChange={setType} options={[{ value: 'all', label: 'الكل' }, { value: 'expense', label: 'مصروف' }, { value: 'income', label: 'دخل' }, { value: 'transfer', label: 'تحويل' }]} />
        {type !== 'income' && type !== 'transfer' && <>
          <Chips label="الحصة" value={bucket} onChange={setBucket} options={[{ value: 'all', label: 'كل الحصص' }, ...data.buckets.map((b) => ({ value: b.id, label: b.name, color: b.color }))]} />
          <Chips label="الأولوية" value={prio} onChange={setPrio} options={[{ value: 0 as const, label: 'كل الأولويات' }, ...([1, 2, 3, 4] as Priority[]).map((p) => ({ value: p, label: PRIORITIES[p].name, color: PRIORITIES[p].color }))]} />
        </>}
        <div className="flex flex-col">
          {rows.length === 0 ? <Empty title="مفيش عمليات بالشروط دي" /> : rows.map((r) => <ActivityRow key={r.kind + r.item.id} row={r} data={data} onEdit={openAdd} />)}
        </div>
        {rows.length > 0 && <div className="text-xs text-mute text-center">{rows.length} عملية · اضغط على أي عملية عشان تعدلها أو تحذفها</div>}
      </Card>
    </div>
  );
}

function Stat({ label, value, color }: { label: string; value: number; color?: string }) {
  return (
    <div className="rounded-2xl bg-panel border border-line p-3.5 flex flex-col gap-1">
      <span className="text-xs text-mute">{label}</span>
      <span className="num text-lg md:text-xl font-bold" style={{ color: value < 0 ? '#F2735E' : color }}>{fmt(value)}</span>
    </div>
  );
}
