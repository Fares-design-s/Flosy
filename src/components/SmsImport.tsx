'use client';
import { useMemo, useState } from 'react';
import type { Data } from '@/lib/useData';
import { saveExpense, saveFee, saveIncome, saveTransfer } from '@/lib/actions';
import { feeCategory } from '@/lib/plans';
import { fmt, todayISO, dayLabel } from '@/lib/money';
import { parseMessages, type Parsed } from '@/lib/sms';
import { Button, Chips, Field, Icon, inputCls, Sheet } from './ui';
import { toast } from './Toast';

type Mode = 'expense' | 'transfer' | 'income';
type Cfg = { on: boolean; mode: Mode; catId: string; walletId: string; toWalletId: string };

const SERVICE_WORDS: Record<Parsed['service'], RegExp | null> = { vodafone: /فودافون|vodafone/i, instapay: /انستا|insta/i, other: null };

/** Log transactions from wallet messages (Vodafone Cash, InstaPay…): pasted, or shared from the messages app. */
export function SmsImport({ data, text, onClose }: { data: Data; text: string | null; onClose: () => void }) {
  return <Sheet open={text !== null} onClose={onClose} title="سجّل من رسالة">{text !== null && <Body data={data} initial={text} onClose={onClose} />}</Sheet>;
}

function Body({ data, initial, onClose }: { data: Data; initial: string; onClose: () => void }) {
  const [text, setText] = useState(initial);
  const [over, setOver] = useState<Record<string, Partial<Cfg>>>({});
  const [busy, setBusy] = useState(false);
  const items = useMemo(() => parseMessages(text, todayISO()), [text]);
  const cats = data.activeCategories.filter((c) => !data.bucketById.get(c.bucketId)?.isSavings);
  const known = useMemo(() => new Set([...data.expenses, ...data.transfers, ...data.incomes].map((r) => r.ref).filter(Boolean) as string[]), [data]);
  const keyOf = (p: Parsed, i: number) => p.ref ?? `n${i}`;

  const walletFor = (p: Parsed) => {
    const re = SERVICE_WORDS[p.service];
    return (re && data.activeWallets.find((w) => re.test(w.name))) || data.activeWallets.find((w) => w.type === 'mobile') || data.activeWallets[0];
  };
  const cashWallet = (except: string) => data.activeWallets.find((w) => w.type === 'cash' && w.id !== except) ?? data.activeWallets.find((w) => w.id !== except);
  const cfgOf = (p: Parsed, i: number): Cfg => {
    const w = walletFor(p)?.id ?? '';
    const to = cashWallet(w)?.id ?? '';
    const base: Cfg = { on: !(p.ref && known.has(p.ref)), mode: p.dir === 'in' ? 'income' : p.dir === 'withdraw' && to ? 'transfer' : 'expense', catId: cats[0]?.id ?? '', walletId: w, toWalletId: to };
    return { ...base, ...over[keyOf(p, i)] };
  };
  const set = (p: Parsed, i: number, v: Partial<Cfg>) => setOver((o) => ({ ...o, [keyOf(p, i)]: { ...o[keyOf(p, i)], ...v } }));

  const chosen = items.map((p, i) => ({ p, c: cfgOf(p, i) })).filter((x) => x.c.on);
  const valid = chosen.length > 0 && chosen.every(({ c }) => c.walletId && (c.mode !== 'expense' || data.catById.has(c.catId)) && (c.mode !== 'transfer' || (c.toWalletId && c.toWalletId !== c.walletId)));

  const save = async () => {
    setBusy(true);
    try {
      for (const { p, c } of chosen) {
        const who = p.who ? ` رقم ينتهي بـ ${p.who}` : '';
        if (c.mode === 'income') await saveIncome({ amount: p.amount, source: p.who ? `تحويل وارد من${who}` : 'تحويل وارد', walletId: c.walletId, date: p.date, ref: p.ref });
        else if (c.mode === 'transfer') await saveTransfer(c.walletId, c.toWalletId, p.amount, 0, p.date, p.dir === 'withdraw' ? 'سحب كاش' : `تحويل${who}`, p.ref);
        else {
          const cat = data.catById.get(c.catId)!;
          await saveExpense({ amount: p.amount, categoryId: cat.id, bucketId: cat.bucketId, walletId: c.walletId, priority: cat.priority, date: p.date, ref: p.ref,
            note: p.dir === 'withdraw' ? 'سحب كاش' : `تحويل${who}` });
        }
        const fc = feeCategory(data);
        if (p.fee > 0 && c.mode !== 'income' && fc) await saveFee(p.fee, fc, c.walletId, p.date, `رسوم${who ? ' تحويل' + who : ''}`);
      }
      toast(chosen.length === 1 ? 'اتسجلت العملية' : `اتسجلت ${chosen.length} عمليات`, 'ok');
      onClose();
    } finally { setBusy(false); }
  };

  return (
    <div className="flex flex-col gap-4">
      <Field label="الصق الرسالة (أو كذا رسالة مع بعض)" hint="القراءة بتحصل على جهازك، والرسالة مابتتبعتش لأي مكان.">
        <textarea value={text} onChange={(e) => { setText(e.target.value); setOver({}); }} rows={items.length ? 3 : 6} placeholder="تم سحب 100 جنيه من محفظة فودافون كاش..." className={inputCls + ' py-2.5 resize-y'} />
      </Field>
      {text.trim() && items.length === 0 && <p className="text-sm text-danger" role="alert">مافهمتش أي عملية في النص ده. جرّب تنسخ الرسالة كاملة.</p>}
      {items.map((p, i) => {
        const c = cfgOf(p, i);
        const dup = !!p.ref && known.has(p.ref);
        const label = p.dir === 'in' ? 'استلمت' : p.dir === 'withdraw' ? 'سحب كاش' : 'دفعت أو حوّلت';
        return (
          <div key={keyOf(p, i)} className={`rounded-2xl border p-3.5 flex flex-col gap-3 ${c.on ? 'bg-panel2 border-line2' : 'bg-panel border-line opacity-70'}`}>
            <label className="flex items-start gap-3 cursor-pointer">
              <input type="checkbox" checked={c.on} onChange={(e) => set(p, i, { on: e.target.checked })} className="size-5 mt-0.5 accent-[#F4BE38] shrink-0" />
              <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                <span className="font-semibold">{label} <span className="num">{fmt(p.amount)}</span> ج.م{p.who && <span className="text-mute font-normal"> · آخر أرقام <span className="num">{p.who}</span></span>}</span>
                <span className="text-xs text-mute">{dayLabel(p.date)}{p.fee > 0 && <> · رسوم <span className="num">{fmt(p.fee)}</span> هتتسجل في رسوم وضرائب</>}{p.balance !== undefined && <> · الرصيد بعدها <span className="num">{fmt(p.balance)}</span></>}</span>
                {dup && <span className="text-xs text-wants">اتسجلت قبل كده، فمش هتتسجل تاني إلا لو علّمت عليها.</span>}
              </span>
            </label>
            {c.on && (
              <div className="flex flex-col gap-2.5">
                {p.dir !== 'in' && (
                  <Chips label="تسجّلها" value={c.mode} onChange={(m) => set(p, i, { mode: m })} options={[{ value: 'expense' as Mode, label: 'مصروف' }, { value: 'transfer' as Mode, label: 'نقل بين محافظي' }]} />
                )}
                <div className="grid grid-cols-2 gap-2.5">
                  <select aria-label={c.mode === 'transfer' ? 'من محفظة' : 'المحفظة'} value={c.walletId} onChange={(e) => set(p, i, { walletId: e.target.value })} className={inputCls}>
                    {data.activeWallets.map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                  </select>
                  {c.mode === 'transfer'
                    ? <select aria-label="إلى محفظة" value={c.toWalletId} onChange={(e) => set(p, i, { toWalletId: e.target.value })} className={inputCls}>
                        <option value="">إلى محفظة...</option>
                        {data.activeWallets.filter((w) => w.id !== c.walletId).map((w) => <option key={w.id} value={w.id}>{w.name}</option>)}
                      </select>
                    : c.mode === 'expense'
                      ? <select aria-label="التصنيف" value={c.catId} onChange={(e) => set(p, i, { catId: e.target.value })} className={inputCls}>
                          {cats.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                        </select>
                      : <span className="flex items-center text-sm text-mute">هيتقسم على الحصص</span>}
                </div>
              </div>
            )}
          </div>
        );
      })}
      <Button variant="primary" disabled={!valid || busy} onClick={save}><Icon name="check" size={18} />{chosen.length > 1 ? `سجّل ${chosen.length} عمليات` : 'سجّل'}</Button>
    </div>
  );
}
