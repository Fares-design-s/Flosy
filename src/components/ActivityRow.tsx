'use client';
import type { Data } from '@/lib/useData';
import { dayLabel, fmt, PRIORITIES } from '@/lib/money';
import { Icon } from './ui';
import type { QuickAddInit } from './QuickAdd';
import { deleteTransfer } from '@/lib/actions';
import { toast } from './Toast';

export function ActivityRow({ row, data, onEdit }: { row: Data['activity'][number]; data: Data; onEdit: (i: QuickAddInit) => void }) {
  if (row.kind === 'expense') {
    const e = row.item;
    const cat = data.catById.get(e.categoryId);
    const b = data.bucketById.get(e.bucketId);
    const q = PRIORITIES[e.priority];
    return (
      <button type="button" onClick={() => onEdit({ mode: 'expense', edit: e })} className="w-full text-right flex items-center gap-3 py-3 px-1 border-b border-raise hover:bg-panel2 rounded-lg cursor-pointer">
        <span className="size-10 rounded-xl flex items-center justify-center shrink-0" style={{ background: (b?.color ?? '#666') + '22', color: b?.color }}><Icon name="arrowOut" size={18} /></span>
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="font-semibold truncate">{e.note || cat?.name || 'مصروف'}</span>
          <span className="text-xs text-mute flex flex-wrap items-center gap-x-2 gap-y-1">
            <span>{cat?.name}</span><span>·</span><span>{b?.name}</span><span>·</span><span>{data.walletById.get(e.walletId)?.name}</span>
            <span className="px-2 py-0.5 rounded-full" style={{ background: q.bg, color: q.color }}>{q.short}</span>
          </span>
        </span>
        <span className="flex flex-col items-end gap-0.5 shrink-0">
          <span className="num font-semibold">−{fmt(e.amount)}</span>
          <span className="text-xs text-mute">{dayLabel(e.date)}</span>
        </span>
      </button>
    );
  }
  if (row.kind === 'income') {
    const i = row.item;
    const opening = i.kind === 'opening';
    return (
      <button type="button" onClick={() => onEdit({ mode: 'income', edit: i })} className="w-full text-right flex items-center gap-3 py-3 px-1 border-b border-raise hover:bg-panel2 rounded-lg cursor-pointer">
        <span className="size-10 rounded-xl flex items-center justify-center shrink-0 bg-accent/15 text-accent"><Icon name="arrowIn" size={18} /></span>
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="font-semibold truncate">{i.source}{i.note ? `: ${i.note}` : ''}</span>
          <span className="text-xs text-mute">{opening ? 'رصيد البداية · اضغط للتعديل أو الحذف' : 'اتقسم على الجرار'} · {data.walletById.get(i.walletId)?.name}</span>
        </span>
        <span className="flex flex-col items-end gap-0.5 shrink-0">
          <span className="num font-semibold text-accent">+{fmt(i.amount)}</span>
          <span className="text-xs text-mute">{dayLabel(i.date)}</span>
        </span>
      </button>
    );
  }
  const t = row.item;
  return (
    <div className="w-full flex items-center gap-3 py-3 px-1 border-b border-raise">
      <span className="size-10 rounded-xl flex items-center justify-center shrink-0 bg-raise text-soft"><Icon name="swap" size={18} /></span>
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="font-semibold truncate">تحويل: {data.walletById.get(t.fromWallet)?.name} ← {data.walletById.get(t.toWallet)?.name}</span>
        <span className="text-xs text-mute">{t.fee ? `رسوم ${fmt(t.fee)}` : 'من غير رسوم'}</span>
      </span>
      <span className="flex flex-col items-end gap-0.5 shrink-0">
        <span className="num font-semibold text-soft">{fmt(t.amount)}</span>
        <span className="text-xs text-mute">{dayLabel(t.date)}</span>
      </span>
      <button type="button" aria-label="حذف التحويل" onClick={async () => { await deleteTransfer(t.id!); toast('اتحذف التحويل'); }} className="size-9 rounded-lg text-mute hover:text-danger hover:bg-raise flex items-center justify-center cursor-pointer"><Icon name="trash" size={16} /></button>
    </div>
  );
}
