'use client';
import { useState } from 'react';
import type { Data } from '@/lib/useData';
import { moveBetweenBuckets } from '@/lib/actions';
import { fmt, parseAmount, periodLabel } from '@/lib/money';
import { Bar, Button, Card, Dot, Field, inputCls, Money, Sheet } from '../ui';
import { toast } from '../Toast';
import type { View } from '../AppShell';
import { JarBadge } from '../Insights';
import { RecurringCard } from '../Plans';

export function Buckets({ data, go }: { data: Data; go: (v: View) => void }) {
  const savings = data.buckets.find((b) => b.isSavings);
  const [sweep, setSweep] = useState<string | null>(null);
  const [repay, setRepay] = useState(false);
  const [transfer, setTransfer] = useState<string | null>(null);
  const m = data.thisPeriod;

  return (
    <div className="stagger flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">الحصص</h1>
          <p className="text-mute text-sm mt-1">أي دخل بيتقسم على الحصص دي بالنسب اللي اخترتها</p>
        </div>
        <Button onClick={() => go('settings')}>عدّل النسب</Button>
      </header>

      {data.loans > 0 && savings && (
        <div className="rounded-3xl border border-(color:--t-dln) bg-(color:--t-dbg) p-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="font-semibold">عليك سلفة من حصة الادخار</div>
            <div className="text-sm text-mute mt-1">المتبقي <span className="num text-ink font-semibold">{fmt(data.loans)}</span> ج.م لازم يرجع للادخار</div>
          </div>
          <Button variant="soft" onClick={() => setRepay(true)}>رجّع السلفة</Button>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {data.buckets.map((b) => {
          const s = data.bucketStats(b);
          const mb = m.byBucket.find((x) => x.bucket.id === b.id)!;
          const cats = m.byCategory.filter((c) => c.category?.bucketId === b.id);
          return (
            <Card key={b.id} title={<span className="inline-flex items-center gap-2.5"><Dot color={b.color} size={12} />{b.name}</span>} action={<span className="flex items-center gap-1.5"><JarBadge data={data} bucket={b} /><span className="num text-sm text-mute px-2.5 py-0.5 rounded-full border border-line2">{b.percent}%</span></span>}>
              <div className="flex items-baseline gap-2"><span className="text-sm text-mute">متاح دلوقتي</span><Money p={s.available} className={`text-3xl font-bold ${s.available < 0 ? 'text-danger' : ''}`} /></div>
              <div className="rounded-2xl bg-panel2 border border-line p-4 flex flex-col gap-2.5">
                <div className="text-sm text-mute">{periodLabel(data.currentPeriod, data.period)}</div>
                <Bar value={mb.spent} max={mb.allocated} color={b.color} />
                <div className="flex justify-between text-sm">
                  <span className="text-mute">{b.isSavings ? 'اتصرف أو راح للأهداف' : 'اتصرف'} <span className="num text-ink">{fmt(mb.spent)}</span></span>
                  <span className="text-mute">دخل لها <span className="num text-ink">{fmt(mb.allocated)}</span></span>
                </div>
              </div>
              <dl className="grid grid-cols-2 gap-y-2 text-sm">
                <dt className="text-mute">إجمالي اللي دخلها</dt><dd className="num text-left">{fmt(s.allocated)}</dd>
                <dt className="text-mute">إجمالي المصروف</dt><dd className="num text-left">{fmt(s.spent)}</dd>
                {b.isSavings && <><dt className="text-mute">اتحول للأهداف</dt><dd className="num text-left">{fmt(s.toGoals)}</dd></>}
                {(s.movedIn > 0 || s.movedOut > 0) && <><dt className="text-mute">نقل بين الحصص</dt><dd className="num text-left">{fmt(s.movedIn - s.movedOut, { sign: true })}</dd></>}
              </dl>
              {cats.length > 0 && (
                <div className="flex flex-col gap-2">
                  <div className="text-sm text-mute">أكتر تصنيفات {data.period.type === 'month' ? 'الشهر' : 'الأسبوع'}</div>
                  {cats.slice(0, 5).map((c) => (
                    <div key={c.id} className="flex justify-between text-sm"><span>{c.category!.name}</span><span className="num text-soft">{fmt(c.amount)}</span></div>
                  ))}
                </div>
              )}
              {!b.isSavings && savings && s.available > 0 && (
                <Button variant="soft" onClick={() => setSweep(b.id)}>انقل الفاضل للادخار</Button>
              )}
              {data.buckets.length > 1 && s.available > 0 && (
                <Button variant="ghost" onClick={() => setTransfer(b.id)}>حوّل لحصة تانية</Button>
              )}
            </Card>
          );
        })}
      </div>

      <RecurringCard data={data} />

      <TransferSheet data={data} bucketId={transfer} onClose={() => setTransfer(null)} />
      <SweepSheet data={data} bucketId={sweep} onClose={() => setSweep(null)} />
      <RepaySheet data={data} open={repay} onClose={() => setRepay(false)} />
    </div>
  );
}

function SweepSheet({ data, bucketId, onClose }: { data: Data; bucketId: string | null; onClose: () => void }) {
  const b = bucketId ? data.bucketById.get(bucketId) : undefined;
  const avail = b ? data.bucketStats(b).available : 0;
  const [amount, setAmount] = useState('');
  const savings = data.buckets.find((x) => x.isSavings);
  const p = amount ? parseAmount(amount) : avail;
  const valid = p > 0 && p <= avail;
  return (
    <Sheet open={!!b} onClose={onClose} title={`انقل من ${b?.name ?? ''} للادخار`}>
      <div className="flex flex-col gap-4">
        <Field label="المبلغ" hint={<>المتاح <span className="num">{fmt(avail)}</span> ج.م. سيبه فاضي عشان تنقل كله.</>}>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={fmt(avail)} className={inputCls + ' num text-right'} />
        </Field>
        <Button variant="primary" disabled={!valid} onClick={async () => { if (!b || !savings) return; await moveBetweenBuckets(b.id, savings.id, p, 'sweep'); toast(`اتنقل ${fmt(p)} للادخار`); setAmount(''); onClose(); }}>انقل</Button>
      </div>
    </Sheet>
  );
}

/** Move money from any jar (the savings jar too) to any other jar. */
function TransferSheet({ data, bucketId, onClose }: { data: Data; bucketId: string | null; onClose: () => void }) {
  const from = bucketId ? data.bucketById.get(bucketId) : undefined;
  const avail = from ? data.bucketStats(from).available : 0;
  const others = data.buckets.filter((b) => b.id !== bucketId);
  const [to, setTo] = useState('');
  const [amount, setAmount] = useState('');
  const dest = others.find((b) => b.id === to) ?? others[0];
  const p = amount ? parseAmount(amount) : avail;
  const valid = !!from && !!dest && p > 0 && p <= avail;
  const close = () => { setAmount(''); setTo(''); onClose(); };
  return (
    <Sheet open={!!from} onClose={close} title={`حوّل من ${from?.name ?? ''}`}>
      <div className="flex flex-col gap-4">
        <Field label="لحصة" group>
          <div className="flex gap-2 flex-wrap">
            {others.map((b) => <Button key={b.id} variant={dest?.id === b.id ? 'soft' : 'ghost'} onClick={() => setTo(b.id)}><Dot color={b.color} />{b.name} · <span className="num text-mute">{fmt(data.bucketStats(b).available)}</span></Button>)}
          </div>
        </Field>
        <Field label="المبلغ" hint={<>المتاح <span className="num">{fmt(avail)}</span> ج.م. سيبه فاضي عشان تحوّل كله.</>}>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={fmt(avail)} className={inputCls + ' num text-right'} />
        </Field>
        <Button variant="primary" disabled={!valid} onClick={async () => {
          if (!from || !dest) return;
          await moveBetweenBuckets(from.id, dest.id, p, dest.isSavings && !from.isSavings ? 'sweep' : 'move');
          toast(`اتحوّل ${fmt(p)} من ${from.name} لـ ${dest.name}`); close();
        }}>حوّل</Button>
      </div>
    </Sheet>
  );
}

function RepaySheet({ data, open, onClose }: { data: Data; open: boolean; onClose: () => void }) {
  const savings = data.buckets.find((x) => x.isSavings);
  const others = data.buckets.filter((b) => !b.isSavings);
  const [from, setFrom] = useState(others[0]?.id ?? '');
  const [amount, setAmount] = useState('');
  const fb = data.bucketById.get(from);
  const avail = fb ? data.bucketStats(fb).available : 0;
  const max = Math.min(data.loans, Math.max(0, avail));
  const p = amount ? parseAmount(amount) : max;
  const valid = p > 0 && p <= max;
  return (
    <Sheet open={open} onClose={onClose} title="رجّع السلفة للادخار">
      <div className="flex flex-col gap-4">
        <Field label="من حصة" group>
          <div className="flex gap-2 flex-wrap">
            {others.map((b) => <Button key={b.id} variant={from === b.id ? 'soft' : 'ghost'} onClick={() => setFrom(b.id)}><Dot color={b.color} />{b.name} · <span className="num text-mute">{fmt(data.bucketStats(b).available)}</span></Button>)}
          </div>
        </Field>
        <Field label="المبلغ" hint={<>أقصى مبلغ تقدر ترجعه دلوقتي <span className="num">{fmt(max)}</span> ج.م</>}>
          <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder={fmt(max)} className={inputCls + ' num text-right'} />
        </Field>
        <Button variant="primary" disabled={!valid} onClick={async () => { if (!savings) return; await moveBetweenBuckets(from, savings.id, p, 'repay'); toast(`رجعت ${fmt(p)} للادخار`); setAmount(''); onClose(); }}>رجّع</Button>
      </div>
    </Sheet>
  );
}
