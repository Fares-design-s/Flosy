'use client';
import { useEffect, useMemo, useState } from 'react';
import type { Expense, Income, Priority } from '@/lib/db';
import { addWish, deleteExpense, deleteIncome, saveExpense, saveIncome, saveTransfer } from '@/lib/actions';
import { allocate, fmt, parseAmount, PRIORITIES, todayISO } from '@/lib/money';
import type { Data } from '@/lib/useData';
import { Button, Chips, Dot, Field, Icon, inputCls, Sheet } from './ui';
import { toast } from './Toast';
import { daysText, streak } from '@/lib/insights';

export type QuickAddInit =
  | { mode: 'expense'; edit?: Expense; prefill?: { amount?: number; note?: string; categoryId?: string; priority?: Priority; fromWish?: string } }
  | { mode: 'income'; edit?: Income }
  | { mode: 'transfer' };

export function QuickAdd({ init, onClose, data }: { init: QuickAddInit | null; onClose: () => void; data: Data }) {
  const [mode, setMode] = useState<'expense' | 'income' | 'transfer'>('expense');
  useEffect(() => { if (init) setMode(init.mode); }, [init]);
  const editing = init && 'edit' in init && init.edit;
  const title = editing ? 'تعديل العملية' : 'إضافة سريعة';
  return (
    <Sheet open={!!init} onClose={onClose} title={title}>
      {!editing && (
        <div className="grid grid-cols-3 gap-1 p-1 rounded-2xl bg-panel2 border border-line mb-5" role="tablist" aria-label="نوع العملية">
          {([['expense', 'مصروف'], ['income', 'دخل'], ['transfer', 'تحويل']] as const).map(([k, l]) => (
            <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => setMode(k)}
              className={`min-h-10 rounded-xl text-sm font-semibold cursor-pointer transition ${mode === k ? (k === 'income' ? 'bg-accent text-bg' : 'bg-raise text-ink') : 'text-mute'}`}>{l}</button>
          ))}
        </div>
      )}
      {init && mode === 'expense' && <ExpenseForm key={'e' + (editing ? (init as { edit: Expense }).edit.id : 'new')} data={data} init={init.mode === 'expense' ? init : { mode: 'expense' }} onDone={onClose} />}
      {init && mode === 'income' && <IncomeForm key="i" data={data} edit={init.mode === 'income' ? init.edit : undefined} onDone={onClose} />}
      {init && mode === 'transfer' && <TransferForm data={data} onDone={onClose} />}
    </Sheet>
  );
}

function AmountInput({ value, onChange, autoFocus }: { value: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <div className="flex items-baseline gap-2 border-b border-line2 focus-within:border-accent pb-2">
      <input aria-label="المبلغ" inputMode="decimal" autoFocus={autoFocus} placeholder="0" value={value} onChange={(e) => onChange(e.target.value)}
        className="num w-full bg-transparent text-4xl font-bold text-right focus:outline-none placeholder:text-(color:--t-ph)" />
      <span className="text-mute">ج.م</span>
    </div>
  );
}

function WalletChips({ data, value, onChange, label = 'المحفظة' }: { data: Data; value: string; onChange: (v: string) => void; label?: string }) {
  return (
    <Field label={label} group>
      <Chips label={label} value={value} onChange={onChange}
        options={data.activeWallets.map((w) => ({ value: w.id, label: <span>{w.name} · <span className="num text-mute">{fmt(data.walletBalance(w))}</span></span> }))} />
    </Field>
  );
}

function ExpenseForm({ data, init, onDone }: { data: Data; init: Extract<QuickAddInit, { mode: 'expense' }>; onDone: () => void }) {
  const e = init.edit;
  const pre = init.prefill;
  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of data.expenses) m.set(x.categoryId, (m.get(x.categoryId) ?? 0) + 1);
    return m;
  }, [data.expenses]);
  const cats = [...data.activeCategories].sort((a, b) => (usage.get(b.id) ?? 0) - (usage.get(a.id) ?? 0));
  const firstCat = data.catById.get(e?.categoryId ?? pre?.categoryId ?? '') ?? cats[0];

  const [amount, setAmount] = useState(e ? String(e.amount / 100) : pre?.amount ? String(pre.amount / 100) : '');
  const [catId, setCatId] = useState<string>(firstCat?.id ?? '');
  const [bucketId, setBucketId] = useState<string>(e?.bucketId ?? firstCat?.bucketId ?? 'needs');
  const [priority, setPriority] = useState<Priority>(e?.priority ?? pre?.priority ?? firstCat?.priority ?? 1);
  const lastWallet = [...data.expenses].sort((a, b) => b.createdAt - a.createdAt).find((x) => data.activeWallets.some((w) => w.id === x.walletId))?.walletId;
  const [walletId, setWalletId] = useState<string>(e?.walletId ?? lastWallet ?? data.activeWallets[0]?.id ?? '');
  const [date, setDate] = useState(e?.date ?? todayISO());
  const [note, setNote] = useState(e?.note ?? pre?.note ?? '');
  const [cover, setCover] = useState<'none' | 'wants' | 'loan' | 'negative'>('none');
  const [loanConfirm, setLoanConfirm] = useState(0);

  const pickCat = (id: string) => {
    setCatId(id);
    const c = data.catById.get(id);
    if (c) { setBucketId(c.bucketId); setPriority(c.priority); }
  };

  const p = parseAmount(amount);
  const bucket = data.bucketById.get(bucketId);
  const available = bucket ? data.bucketStats(bucket).available + (e && e.bucketId === bucketId ? e.amount : 0) : 0;
  const shortage = p > 0 && p > available ? p - Math.max(0, available) : 0;
  const wants = data.bucketById.get('wants');
  const wantsAvail = wants ? data.bucketStats(wants).available : 0;
  const savings = data.buckets.find((b) => b.isSavings);
  const savingsAvail = savings ? data.bucketStats(savings).available : 0;
  const canWants = bucketId !== 'wants' && wantsAvail >= shortage;
  const canLoan = !bucket?.isSavings && savingsAvail >= shortage;

  useEffect(() => { setCover('none'); setLoanConfirm(0); }, [shortage, bucketId]);

  const valid = p > 0 && catId && walletId && (shortage === 0 || cover !== 'none') && (cover !== 'loan' || loanConfirm >= 1);
  const run = priority === 4 && !e && !pre?.fromWish ? streak(data).current : 0;

  const save = async () => {
    if (!valid) return;
    const c = cover === 'wants' ? { fromBucket: 'wants', amount: shortage, kind: 'cover' as const }
      : cover === 'loan' && savings ? { fromBucket: savings.id, amount: shortage, kind: 'loan' as const } : undefined;
    const row = { amount: p, categoryId: catId, bucketId, walletId, priority, date, note: note.trim() || undefined };
    await saveExpense(!e && pre?.fromWish ? { ...row, fromWish: pre.fromWish } : row, e?.id, c);
    if (!e) window.dispatchEvent(new CustomEvent('mizan-jar', { detail: { kind: 'out', bucketId } }));
    toast(e ? 'اتعدلت العملية' : `اتسجل مصروف ${fmt(p)} ج.م`);
    onDone();
  };

  const toWishlist = async () => {
    if (!p) return;
    await addWish(note.trim() || data.catById.get(catId)?.name || 'حاجة', p, catId);
    toast('اتحطت في قائمة الرغبات. نتكلم بعد 48 ساعة');
    onDone();
  };

  return (
    <div className="flex flex-col gap-5">
      <AmountInput value={amount} onChange={setAmount} autoFocus={!e} />
      <Field label="التصنيف" group>
        <Chips label="التصنيف" value={catId} onChange={pickCat} options={cats.map((c) => ({ value: c.id, label: c.name }))} />
      </Field>
      <Field label="الأولوية" group>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="الأولوية">
          {([1, 2, 3, 4] as Priority[]).map((k) => {
            const q = PRIORITIES[k]; const on = priority === k;
            return (
              <button key={k} type="button" role="radio" aria-checked={on} onClick={() => setPriority(k)}
                className="min-h-14 rounded-2xl border px-3 py-2 text-right cursor-pointer transition"
                style={{ background: on ? q.bg : 'transparent', borderColor: on ? q.color : 'var(--color-line2)' }}>
                <div className="text-sm font-semibold" style={{ color: on ? q.color : 'var(--color-soft)' }}>{q.name}</div>
                <div className="text-xs text-mute">{q.action}</div>
              </button>
            );
          })}
        </div>
      </Field>
      <Field label="من حصة" group>
        <Chips label="الحصة" value={bucketId} onChange={setBucketId}
          options={data.buckets.map((b) => ({ value: b.id, color: b.color, label: <span className="inline-flex items-center gap-1.5"><Dot color={b.color} />{b.name} · <span className="num text-mute">{fmt(data.bucketStats(b).available)}</span></span> }))} />
      </Field>
      <WalletChips data={data} value={walletId} onChange={setWalletId} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="التاريخ"><input type="date" value={date} onChange={(x) => setDate(x.target.value)} className={inputCls} /></Field>
        <Field label="ملاحظة"><input value={note} onChange={(x) => setNote(x.target.value)} placeholder="اختياري" className={inputCls} /></Field>
      </div>

      {shortage > 0 && (
        <div className="rounded-2xl border border-(color:--t-wln) bg-(color:--t-wbg) p-4 flex flex-col gap-3">
          <div className="text-sm"><b>حصة {bucket?.name}</b> فيها <span className="num">{fmt(Math.max(0, available))}</span> بس، والناقص <b className="num">{fmt(shortage)}</b> ج.م. تعمل إيه؟</div>
          <div className="flex flex-col gap-2">
            {canWants && <Button variant={cover === 'wants' ? 'soft' : 'ghost'} onClick={() => setCover('wants')} className={cover === 'wants' ? 'ring-1 ring-wants' : ''}>اسحب الفرق من حصة الرغبات</Button>}
            {canLoan && (
              <Button variant={cover === 'loan' ? 'soft' : 'ghost'} className={cover === 'loan' ? 'ring-1 ring-danger' : ''}
                onClick={() => { setCover('loan'); setLoanConfirm((n) => (cover === 'loan' ? n + 1 : 0)); }}>
                {cover === 'loan' && loanConfirm >= 1 ? <><Icon name="check" size={18} />سلفة من الادخار (لازم ترجعها)</> : cover === 'loan' ? 'اضغط تاني للتأكيد: سلفة من الادخار' : 'سلفة من الادخار'}
              </Button>
            )}
            <Button variant={cover === 'negative' ? 'soft' : 'ghost'} onClick={() => setCover('negative')} className={cover === 'negative' ? 'ring-1 ring-mute' : ''}>سجّل عادي والحصة تبقى بالسالب</Button>
          </div>
        </div>
      )}

      {priority === 4 && !e && !pre?.fromWish && p > 0 && (
        <div className="rounded-2xl border border-(color:--t-dln) bg-(color:--t-dbg) p-4 flex flex-col gap-3">
          <div className="text-sm">الحاجة دي <b style={{ color: PRIORITIES[4].color }}>لا مهمة ولا ضرورية</b>. استنى 48 ساعة، ولو لسه عايزها اشتريها.</div>
          {run >= 2 && <div className="text-sm inline-flex items-start gap-2 text-[#F8C477]"><Icon name="flame" size={17} className="shrink-0 mt-0.5" />لو اشتريتها دلوقتي، عداد الالتزام ({daysText(run)}) هيرجع لصفر.</div>}
          <Button variant="soft" onClick={toWishlist}><Icon name="clock" size={18} />حطها في قائمة الرغبات</Button>
        </div>
      )}

      <div className="flex gap-3">
        <Button variant="primary" className="flex-1" onClick={save} disabled={!valid}>{e ? 'احفظ التعديل' : priority === 4 && !pre?.fromWish ? 'اشتريها دلوقتي' : 'سجّل المصروف'}</Button>
        {e && <Button variant="danger" ariaLabel="حذف" onClick={async () => { await deleteExpense(e.id); toast('اتحذفت العملية'); onDone(); }}><Icon name="trash" size={18} /></Button>}
      </div>
    </div>
  );
}

function IncomeForm({ data, edit, onDone }: { data: Data; edit?: Income; onDone: () => void }) {
  const sources = useMemo(() => {
    const s = new Map<string, number>();
    for (const i of data.incomes) if (i.kind !== 'opening') s.set(i.source, (s.get(i.source) ?? 0) + 1);
    const list = [...s.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
    for (const d of ['مرتب', 'فريلانس', 'شغل جانبي', 'هدية']) if (!list.includes(d)) list.push(d);
    return list.slice(0, 6);
  }, [data.incomes]);
  const [amount, setAmount] = useState(edit ? String(edit.amount / 100) : '');
  const [source, setSource] = useState(edit?.source ?? sources[0]);
  const [walletId, setWalletId] = useState<string>(edit?.walletId ?? data.activeWallets.find((w) => w.type === 'bank')?.id ?? data.activeWallets[0]?.id ?? '');
  const [date, setDate] = useState(edit?.date ?? todayISO());
  const [note, setNote] = useState(edit?.note ?? '');
  const p = parseAmount(amount);
  const parts = p ? allocate(p, data.buckets) : [];
  const valid = p > 0 && source.trim() && walletId;

  const save = async () => {
    if (!valid) return;
    await saveIncome({ amount: p, source: source.trim(), walletId, date, note: note.trim() || undefined }, edit?.id);
    toast(edit ? 'اتعدل الدخل واتقسم من جديد' : `اتسجل دخل ${fmt(p)} واتقسم على الحصص`, 'income',
      data.buckets.map((b) => `${b.name.split(' ')[0]} ${fmt(parts.find((x) => x.bucketId === b.id)?.amount ?? 0)}`).join(' · '));
    onDone();
  };

  return (
    <div className="flex flex-col gap-5">
      <AmountInput value={amount} onChange={setAmount} autoFocus={!edit} />
      <Field label="جاي منين" group>
        <Chips label="المصدر" value={sources.includes(source) ? source : ''} onChange={setSource} options={sources.map((s) => ({ value: s, label: s }))} />
        <input aria-label="مصدر الدخل" value={source} onChange={(x) => setSource(x.target.value)} placeholder="أو اكتب مصدر تاني" className={inputCls} />
      </Field>
      <WalletChips data={data} value={walletId} onChange={setWalletId} label="دخل على" />
      <div className="grid grid-cols-2 gap-3">
        <Field label="التاريخ"><input type="date" value={date} onChange={(x) => setDate(x.target.value)} className={inputCls} /></Field>
        <Field label="ملاحظة"><input value={note} onChange={(x) => setNote(x.target.value)} placeholder="اختياري" className={inputCls} /></Field>
      </div>
      <div className="rounded-2xl bg-panel2 border border-line p-4 flex flex-col gap-3">
        <div className="text-sm text-mute">هيتقسم كده تلقائي</div>
        {data.buckets.map((b) => {
          const part = parts.find((x) => x.bucketId === b.id)?.amount ?? 0;
          return (
            <div key={b.id} className="flex items-center justify-between text-sm">
              <span className="inline-flex items-center gap-2"><Dot color={b.color} />{b.name} <span className="text-mute num">{b.percent}%</span></span>
              <span className="num font-semibold" style={{ color: part ? b.color : undefined }}>{fmt(part)}</span>
            </div>
          );
        })}
      </div>
      <div className="flex gap-3">
        <Button variant="primary" className="flex-1" onClick={save} disabled={!valid}>{edit ? 'احفظ التعديل' : 'سجّل الدخل وقسّمه'}</Button>
        {edit && <Button variant="danger" ariaLabel="حذف" onClick={async () => { await deleteIncome(edit.id); toast('اتحذف الدخل وتقسيمه'); onDone(); }}><Icon name="trash" size={18} /></Button>}
      </div>
    </div>
  );
}

function TransferForm({ data, onDone }: { data: Data; onDone: () => void }) {
  const ws = data.activeWallets;
  const [amount, setAmount] = useState('');
  const [from, setFrom] = useState<string>(ws[0]?.id ?? '');
  const [to, setTo] = useState<string>(ws[1]?.id ?? '');
  const [fee, setFee] = useState('');
  const [date, setDate] = useState(todayISO());
  const p = parseAmount(amount);
  const f = parseAmount(fee);
  const valid = p > 0 && from && to && from !== to;
  if (ws.length < 2) return <div className="text-sm text-mute py-6 text-center">محتاج محفظتين على الأقل. ضيف محفظة من الإعدادات.</div>;
  return (
    <div className="flex flex-col gap-5">
      <AmountInput value={amount} onChange={setAmount} autoFocus />
      <WalletChips data={data} value={from} onChange={setFrom} label="من" />
      <WalletChips data={data} value={to} onChange={setTo} label="إلى" />
      <div className="grid grid-cols-2 gap-3">
        <Field label="رسوم التحويل"><input inputMode="decimal" value={fee} onChange={(x) => setFee(x.target.value)} placeholder="0" className={inputCls + ' num text-right'} /></Field>
        <Field label="التاريخ"><input type="date" value={date} onChange={(x) => setDate(x.target.value)} className={inputCls} /></Field>
      </div>
      {from === to && <div className="text-sm text-danger">اختار محفظتين مختلفين</div>}
      <Button variant="primary" onClick={async () => { if (!valid) return; await saveTransfer(from, to, p, f, date); toast('اتسجل التحويل'); onDone(); }} disabled={!valid}>سجّل التحويل</Button>
    </div>
  );
}
