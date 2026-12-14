'use client';
import { useEffect, useState } from 'react';
import type { Data } from '@/lib/useData';
import type { Goal } from '@/lib/db';
import { addGoal, addWish, deleteGoal, deleteWish, depositToGoal, resolveWish } from '@/lib/actions';
import { fmt, parseAmount, periodsUntil, todayISO } from '@/lib/money';
import { Bar, Button, Card, Empty, Field, Icon, inputCls, Money, Sheet } from '../ui';
import { toast } from '../Toast';
import { ask } from '../Confirm';
import { celebrate } from '../Confetti';
import type { QuickAddInit } from '../QuickAdd';

export function Goals({ data, openAdd }: { data: Data; openAdd: (i: QuickAddInit) => void }) {
  const [newGoal, setNewGoal] = useState(false);
  const [deposit, setDeposit] = useState<Goal | null>(null);
  const [newWish, setNewWish] = useState(false);
  const [, tick] = useState(0);
  useEffect(() => { const t = setInterval(() => tick((n) => n + 1), 60000); return () => clearInterval(t); }, []);
  const savings = data.buckets.find((b) => b.isSavings);
  const savingsAvail = savings ? data.bucketStats(savings).available : 0;
  const done = data.wishes.filter((w) => w.status !== 'waiting').sort((a, b) => (b.resolvedAt ?? 0) - (a.resolvedAt ?? 0));

  return (
    <div className="stagger flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">الأهداف والرغبات</h1>
          <p className="text-mute text-sm mt-1">متاح في حصة الادخار <span className="num text-ink">{fmt(savingsAvail)}</span> ج.م تحوّشه لأهدافك</p>
        </div>
        <Button variant="primary" onClick={() => setNewGoal(true)}><Icon name="plus" size={18} />هدف جديد</Button>
      </header>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
        {data.goals.length === 0 && <Card className="md:col-span-2"><Empty title="مفيش أهداف لسه" text="مثلًا: صندوق طوارئ بمرتب 6 شهور، أو لابتوب جديد." action={<Button onClick={() => setNewGoal(true)}>ضيف أول هدف</Button>} /></Card>}
        {data.goals.map((g) => {
          const saved = data.goalSaved(g);
          const left = Math.max(0, g.target - saved);
          const pct = Math.min(100, Math.round((saved / g.target) * 100));
          let perPeriod: number | null = null;
          if (g.deadline && left > 0) perPeriod = Math.ceil(left / periodsUntil(g.deadline, data.period) / 100) * 100;
          return (
            <Card key={g.id} title={g.name} action={<button type="button" aria-label={`حذف ${g.name}`} onClick={async () => { if (await ask('تحذف الهدف ده؟ الفلوس اللي حوشتها له هترجع لحصة الادخار.', 'احذف')) { await deleteGoal(g.id!); toast('اتحذف الهدف'); } }} className="size-9 rounded-lg text-mute hover:text-danger hover:bg-raise flex items-center justify-center cursor-pointer"><Icon name="trash" size={16} /></button>}>
              <div className="flex items-baseline justify-between"><Money p={saved} className="text-3xl font-bold" /><span className="text-mute">من <span className="num">{fmt(g.target)}</span></span></div>
              <Bar value={saved} max={g.target} color="#94BA2E" />
              <div className="text-sm text-mute">
                {left === 0 ? <span className="text-accent font-semibold inline-flex items-center gap-1.5"><Icon name="trophy" size={16} />وصلت للهدف</span> : <>{pct}% · باقي <span className="num text-ink">{fmt(left)}</span>{perPeriod && <> · محتاج <span className="num text-ink">{fmt(perPeriod)}</span> {data.period.type === 'month' ? 'في الشهر' : 'في الأسبوع'} عشان توصل في ميعادك</>}</>}
              </div>
              {left > 0 && <Button variant="soft" onClick={() => setDeposit(g)} disabled={savingsAvail <= 0}>حوّش للهدف ده</Button>}
            </Card>
          );
        })}
      </div>

      <Card title="قائمة الرغبات" action={<Button onClick={() => setNewWish(true)}><Icon name="plus" size={18} />حاجة نفسي فيها</Button>}>
        <p className="text-sm text-mute -mt-1">أي حاجة لا مهمة ولا ضرورية بتستنى 48 ساعة قبل ما تشتريها. أغلب الرغبات بتروح لوحدها.</p>
        {data.savedByWishlist > 0 && <div className="rounded-2xl bg-accent/10 border border-accent/30 p-4 text-sm">وفّرت <b className="num text-accent">{fmt(data.savedByWishlist)}</b> ج.م من حاجات قررت ماتشتريهاش</div>}
        {data.waitingWishes.length === 0 && <Empty title="القائمة فاضية" />}
        {data.waitingWishes.map((w) => {
          const ms = w.coolUntil - Date.now();
          const ready = ms <= 0;
          const hrs = Math.ceil(ms / 3600000);
          return (
            <div key={w.id} className="rounded-2xl bg-(color:--t-dbg) border border-(color:--t-dln) p-4 flex flex-col gap-3">
              <div className="flex items-start justify-between gap-3">
                <div className="flex flex-col gap-1">
                  <span className="font-semibold">{w.name}</span>
                  <span className="text-xs text-(color:--t-dtx) inline-flex items-center gap-1"><Icon name="clock" size={14} />{ready ? 'خلصت فترة التفكير. لسه عايزها؟' : `باقي ${hrs} ساعة`}</span>
                </div>
                <span className="num font-semibold">{fmt(w.price)}</span>
              </div>
              <div className="flex gap-2">
                <Button variant="ghost" className="flex-1" onClick={async () => {
                  await resolveWish(w.id!, 'cancelled');
                  toast(`برافو، وفّرت ${fmt(w.price)} ج.م`, 'party', `إجمالي اللي وفّرته من قائمة الرغبات ${fmt(data.savedByWishlist + w.price)} ج.م`);
                  celebrate();
                }}>مش محتاجها</Button>
                <Button variant="soft" className="flex-1" disabled={!ready} onClick={async () => { await resolveWish(w.id!, 'bought'); openAdd({ mode: 'expense', prefill: { amount: w.price, note: w.name, categoryId: w.categoryId, priority: 4, fromWish: w.id } }); }}>{ready ? 'هشتريها' : 'استنى شوية'}</Button>
              </div>
            </div>
          );
        })}
        {done.length > 0 && (
          <details className="text-sm">
            <summary className="cursor-pointer text-mute py-2">اللي اتحسم ({done.length})</summary>
            <div className="flex flex-col">
              {done.map((w) => (
                <div key={w.id} className="flex items-center justify-between py-2.5 border-b border-raise">
                  <span>{w.name} <span className={`text-xs ${w.status === 'cancelled' ? 'text-accent' : 'text-mute'}`}>{w.status === 'cancelled' ? '· اتلغت' : '· اتشترت'}</span></span>
                  <span className="flex items-center gap-2"><span className="num text-mute">{fmt(w.price)}</span>
                    <button type="button" aria-label="حذف" onClick={() => deleteWish(w.id!)} className="size-8 rounded-lg text-mute hover:text-danger flex items-center justify-center cursor-pointer"><Icon name="trash" size={14} /></button></span>
                </div>
              ))}
            </div>
          </details>
        )}
      </Card>

      <NewGoalSheet open={newGoal} onClose={() => setNewGoal(false)} />
      <DepositSheet goal={deposit} max={savingsAvail} saved={deposit ? data.goalSaved(deposit) : 0} onClose={() => setDeposit(null)} />
      <NewWishSheet data={data} open={newWish} onClose={() => setNewWish(false)} />
    </div>
  );
}

function NewGoalSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  const [target, setTarget] = useState('');
  const [deadline, setDeadline] = useState('');
  const t = parseAmount(target);
  return (
    <Sheet open={open} onClose={onClose} title="هدف جديد">
      <div className="flex flex-col gap-4">
        <Field label="اسم الهدف"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلًا: صندوق الطوارئ" className={inputCls} /></Field>
        <Field label="المبلغ المطلوب"><input inputMode="decimal" value={target} onChange={(e) => setTarget(e.target.value)} placeholder="30,000" className={inputCls + ' num text-right'} /></Field>
        <Field label="عايز توصله إمتى؟ (اختياري)"><input type="date" min={todayISO()} value={deadline} onChange={(e) => setDeadline(e.target.value)} className={inputCls} /></Field>
        <Button variant="primary" disabled={!name.trim() || !t} onClick={async () => { await addGoal(name.trim(), t, deadline || undefined); toast('اتضاف الهدف'); setName(''); setTarget(''); setDeadline(''); onClose(); }}>ضيف الهدف</Button>
      </div>
    </Sheet>
  );
}

function DepositSheet({ goal, max, saved, onClose }: { goal: Goal | null; max: number; saved: number; onClose: () => void }) {
  const [amount, setAmount] = useState('');
  const p = parseAmount(amount);
  const left = goal ? goal.target - saved : 0;
  const valid = p > 0 && p <= max;
  return (
    <Sheet open={!!goal} onClose={onClose} title={`حوّش لـ ${goal?.name ?? ''}`}>
      <div className="flex flex-col gap-4">
        <Field label="المبلغ" hint={<>المتاح في حصة الادخار <span className="num">{fmt(max)}</span> · باقي للهدف <span className="num">{fmt(Math.max(0, left))}</span></>}>
          <input inputMode="decimal" autoFocus value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className={inputCls + ' num text-right text-xl'} />
        </Field>
        <div className="flex gap-2 flex-wrap">
          {[Math.min(max, left), Math.round(max / 2 / 100) * 100].filter((v, i, a) => v > 0 && a.indexOf(v) === i).map((v) => (
            <Button key={v} variant="soft" onClick={() => setAmount(String(v / 100))}><span className="num">{fmt(v)}</span></Button>
          ))}
        </div>
        {p > max && <div className="text-sm text-danger">المبلغ أكبر من المتاح في حصة الادخار</div>}
        <Button variant="primary" disabled={!valid} onClick={async () => {
          if (!goal) return;
          await depositToGoal(goal.id!, p);
          const after = saved + p;
          if (saved < goal.target && after >= goal.target) {
            toast(`وصلت لهدف ${goal.name}!`, 'party', `حوّشت المبلغ كله: ${fmt(goal.target)} ج.م`);
            celebrate();
          } else if (saved < goal.target / 2 && after >= goal.target / 2) {
            toast(`عدّيت نص الطريق لـ ${goal.name}`, 'ok', `باقي ${fmt(goal.target - after)} ج.م`);
          } else toast(`اتحوّش ${fmt(p)} لـ ${goal.name}`);
          setAmount(''); onClose();
        }}>حوّش</Button>
      </div>
    </Sheet>
  );
}

function NewWishSheet({ data, open, onClose }: { data: Data; open: boolean; onClose: () => void }) {
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const p = parseAmount(price);
  return (
    <Sheet open={open} onClose={onClose} title="حاجة نفسي فيها">
      <div className="flex flex-col gap-4">
        <Field label="إيه هي؟"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلًا: سماعة لاسلكية" className={inputCls} /></Field>
        <Field label="سعرها"><input inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0" className={inputCls + ' num text-right'} /></Field>
        <Button variant="primary" disabled={!name.trim() || !p} onClick={async () => {
          const cat = data.activeCategories.find((c) => c.priority === 4) ?? data.activeCategories.find((c) => c.bucketId === 'wants');
          await addWish(name.trim(), p, cat?.id); toast('هنفكرك بعد 48 ساعة'); setName(''); setPrice(''); onClose();
        }}>حطها في القائمة</Button>
      </div>
    </Sheet>
  );
}

