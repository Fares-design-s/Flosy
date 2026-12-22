'use client';
import { useState } from 'react';
import type { Data } from '@/lib/useData';
import type { Challenge, Recurring } from '@/lib/db';
import { addChallenge, deleteChallenge, deleteRecurring, saveRecurring, setMeta } from '@/lib/actions';
import { allowance, cadenceText, challengeProgress, periodSummary, upcoming, periodEnd } from '@/lib/plans';
import { addDays, daysText, pctText } from '@/lib/insights';
import { DAYS, fmt, parseAmount, periodLabel, PRIORITIES, todayISO, unitWord } from '@/lib/money';
import { Bar, Button, Card, Chips, Dot, Field, Icon, inputCls, Money, Sheet } from './ui';
import { toast } from './Toast';
import { ask } from './Confirm';

/* ================= how much can I spend today ================= */

export function AllowanceCard({ data }: { data: Data }) {
  const a = allowance(data);
  const unit = unitWord(data.period);
  if (a.state === 'none') {
    return (
      <section aria-label="أقدر أصرف كام" className="rounded-3xl bg-panel border border-line p-4 md:p-5 flex items-center gap-3.5">
        <span className="size-11 rounded-2xl bg-raise text-mute flex items-center justify-center shrink-0"><Icon name="wallet" size={22} /></span>
        <div className="flex flex-col gap-0.5">
          <span className="font-semibold">أقدر أصرف كام النهارده؟</span>
          <span className="text-[13px] text-soft">{a.pool <= 0 && a.spentToday === 0 ? `مفيش فلوس فاضلة في حصة الحياة والرغبات. الرقم هيظهر أول ما تسجل دخل.` : `الفاضل في حصة الحياة والرغبات كله راح للمصروفات المتكررة الجاية. حاول تأجل أي صرف مش ضروري لحد الدخل الجاي.`}</span>
        </div>
      </section>
    );
  }
  const over = a.state === 'over';
  const used = a.perDay > 0 ? Math.min(100, Math.round((a.spentToday / a.perDay) * 100)) : 100;
  return (
    <section aria-label="أقدر أصرف كام" className={`rounded-3xl border p-5 md:p-6 flex flex-col gap-3.5 ${over ? 'border-(color:--t-dln) bg-(color:--t-dbg)' : 'border-accent/30 bg-gradient-to-br from-accent/[0.12] via-panel to-panel'}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3.5">
          <span className={`size-11 rounded-2xl flex items-center justify-center shrink-0 ${over ? 'bg-danger/15 text-danger' : 'bg-accent/15 text-accent'}`}><Icon name={over ? 'alert' : 'wallet'} size={22} /></span>
          <div className="flex flex-col">
            <span className="text-sm text-mute">{over ? 'عدّيت حد النهارده' : 'تقدر تصرف النهارده'}</span>
            <Money p={Math.abs(a.remaining)} className={`text-4xl md:text-5xl font-bold leading-tight ${over ? 'text-danger' : ''}`} />
          </div>
        </div>
        <div className="text-left flex flex-col items-end shrink-0">
          <span className="text-xs text-mute">الحد اليومي</span>
          <span className="num font-semibold">{fmt(a.perDay)}</span>
        </div>
      </div>
      <Bar value={a.spentToday} max={Math.max(a.perDay, 1)} color={over ? '#F2735E' : used >= 80 ? '#F39A3D' : '#F4BE38'} height={8} />
      <p className="text-[13px] text-soft">
        {over ? <>صرفت النهارده <span className="num">{fmt(a.spentToday)}</span>، يعني زيادة <span className="num">{fmt(Math.abs(a.remaining))}</span> عن الحد. بكرة هتبقى أقل شوية.</> : a.spentToday > 0 ? <>صرفت النهارده <span className="num">{fmt(a.spentToday)}</span> من <span className="num">{fmt(a.perDay)}</span>.</> : 'لسه ماصرفتش حاجة النهارده.'}
      </p>
      <p className="text-xs text-mute -mt-1.5">
        الفاضل في حصة الحياة والرغبات {a.bills > 0 && <>بعد خصم <span className="num">{fmt(a.bills)}</span> ج.م مصروفات متكررة جاية </>}مقسوم على {daysText(a.daysLeft)} باقيين في {unit} ده. الأساسيات والادخار مش داخلين في الحساب.
      </p>
    </section>
  );
}

/* ================= recurring bills ================= */

export function RecurringCard({ data }: { data: Data }) {
  const [edit, setEdit] = useState<Recurring | 'new' | null>(null);
  const end = periodEnd(data.currentPeriod, data.period);
  return (
    <>
      <Card title={<span className="inline-flex items-center gap-2.5"><Icon name="repeat" size={22} className="text-accent" />مصروفات متكررة</span>}
        action={<Button onClick={() => setEdit('new')}><Icon name="plus" size={18} />ضيف</Button>}>
        <p className="text-sm text-mute -mt-1">إيجار، اشتراكات، أقساط. Flosy بيسجلها لوحده في يوم الاستحقاق (أول ما تفتح التطبيق)، وبيفكرك قبلها بيوم.</p>
        {data.recurring.length === 0 && <p className="text-sm text-soft rounded-2xl bg-panel2 border border-line p-4">مفيش مصروفات متكررة لسه. ضيف أول واحدة وماتفتكرهاش تاني.</p>}
        <div className="flex flex-col">
          {data.recurring.map((r) => {
            const b = data.bucketById.get(r.bucketId);
            const left = upcoming(r, end).length;
            const days = Math.round((Date.parse(r.nextDate) - Date.parse(todayISO())) / 864e5);
            return (
              <button type="button" key={r.id} onClick={() => setEdit(r)} className="text-right flex items-center gap-3 py-3 border-b border-raise last:border-0 cursor-pointer">
                <span className="size-10 rounded-xl bg-raise flex items-center justify-center shrink-0"><Dot color={b?.color ?? '#8A8F74'} size={12} /></span>
                <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                  <span className="font-semibold truncate">{r.name}{r.active === false && <span className="text-xs text-mute font-normal"> · موقوف</span>}</span>
                  <span className="text-xs text-mute">{cadenceText(r, DAYS)} · {r.active === false ? 'مش هيتسجل' : days <= 0 ? 'النهارده' : days === 1 ? 'بكرة' : `بعد ${daysText(days)}`}{left > 1 && r.active !== false ? ` · ${left} مرات ${unitWord(data.period)} ده` : ''}</span>
                </span>
                <span className="num font-semibold shrink-0">{fmt(r.amount)}</span>
              </button>
            );
          })}
        </div>
      </Card>
      <RecurringSheet data={data} edit={edit} onClose={() => setEdit(null)} />
    </>
  );
}

function RecurringSheet({ data, edit, onClose }: { data: Data; edit: Recurring | 'new' | null; onClose: () => void }) {
  const r = edit && edit !== 'new' ? edit : undefined;
  return <Sheet open={!!edit} onClose={onClose} title={r ? 'عدّل المصروف المتكرر' : 'مصروف متكرر جديد'}>{edit && <RecurringForm key={r?.id ?? 'new'} data={data} r={r} onClose={onClose} />}</Sheet>;
}

function RecurringForm({ data, r, onClose }: { data: Data; r?: Recurring; onClose: () => void }) {
  const cats = data.activeCategories.filter((c) => c.bucketId !== 'savings' && !data.bucketById.get(c.bucketId)?.isSavings);
  const [name, setName] = useState(r?.name ?? '');
  const [amount, setAmount] = useState(r ? String(r.amount / 100) : '');
  const [catId, setCatId] = useState(r?.categoryId ?? cats[0]?.id ?? '');
  const [cadence, setCadence] = useState<Recurring['cadence']>(r?.cadence ?? 'monthly');
  const [day, setDay] = useState(r?.day ?? (cadence === 'monthly' ? Math.min(28, new Date().getDate()) : new Date().getDay()));
  const [walletId, setWalletId] = useState(r?.walletId ?? data.activeWallets[0]?.id ?? '');
  const [active, setActive] = useState(r?.active !== false);
  const cat = data.catById.get(catId);
  const p = parseAmount(amount);
  const valid = name.trim() && p > 0 && cat && walletId;
  const pickCadence = (c: Recurring['cadence']) => { setCadence(c); setDay(c === 'monthly' ? Math.min(28, new Date().getDate()) : new Date().getDay()); };
  return (
    <div className="flex flex-col gap-4">
      <Field label="اسمه"><input value={name} onChange={(e) => setName(e.target.value)} placeholder="مثلًا: إيجار، نت، نادي" className={inputCls} maxLength={40} /></Field>
      <Field label="المبلغ بالجنيه"><input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className={inputCls + ' num text-right'} /></Field>
      <Field label="التصنيف" group>
        <Chips label="التصنيف" value={catId} onChange={setCatId} options={cats.map((c) => ({ value: c.id, label: c.name }))} />
      </Field>
      <Field label="بيتكرر" group>
        <Chips label="بيتكرر" value={cadence} onChange={pickCadence} options={[{ value: 'monthly', label: 'كل شهر' }, { value: 'weekly', label: 'كل أسبوع' }]} />
      </Field>
      {cadence === 'monthly'
        ? <Field label="يوم كام في الشهر" hint="من 1 لـ 28، عشان كل الشهور فيها اليوم ده."><input type="number" inputMode="numeric" min={1} max={28} value={day} onChange={(e) => setDay(Math.max(1, Math.min(28, Number(e.target.value) || 1)))} className={inputCls + ' num text-right'} /></Field>
        : <Field label="أنهي يوم" group><Chips label="اليوم" value={day} onChange={setDay} options={DAYS.map((d, i) => ({ value: i, label: d }))} /></Field>}
      <Field label="يتخصم من" group>
        <Chips label="المحفظة" value={walletId} onChange={setWalletId} options={data.activeWallets.map((w) => ({ value: w.id, label: w.name }))} />
      </Field>
      {r && (
        <label className="flex items-center gap-2.5 text-sm cursor-pointer"><input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} className="size-5 accent-[#F4BE38]" />شغّال (لو وقفته مش هيتسجل ولا هيفكرك)</label>
      )}
      {cat && <p className="text-xs text-mute">هيتسجل في حصة <b>{data.bucketById.get(cat.bucketId)?.name}</b> بأولوية &quot;{PRIORITIES[cat.priority].name}&quot;.</p>}
      <Button variant="primary" disabled={!valid} onClick={async () => {
        if (!cat) return;
        await saveRecurring({ name: name.trim(), amount: p, categoryId: cat.id, bucketId: cat.bucketId, walletId, priority: cat.priority, cadence, day, active }, r?.id);
        toast(r ? 'اتحدّث المصروف المتكرر' : 'اتضاف مصروف متكرر');
        onClose();
      }}>{r ? 'احفظ' : 'ضيف'}</Button>
      {r && <Button variant="danger" onClick={async () => { if (await ask(`تحذف "${r.name}"؟ اللي اتسجل منه قبل كده هيفضل زي ما هو.`, 'احذف')) { await deleteRecurring(r.id); toast('اتحذف المصروف المتكرر'); onClose(); } }}><Icon name="trash" size={16} />احذف</Button>}
    </div>
  );
}

/* ================= challenges ================= */

const LENGTHS = [3, 7, 14, 30];

export function ChallengesCard({ data }: { data: Data }) {
  const [open, setOpen] = useState(false);
  const active = data.challenges.filter((c) => c.status === 'active');
  const done = data.challenges.filter((c) => c.status !== 'active').sort((a, b) => (b.settledAt ?? 0) - (a.settledAt ?? 0));
  const won = data.challenges.filter((c) => c.status === 'won').length;
  return (
    <>
      <section aria-label="التحديات" className="rounded-3xl bg-panel border border-line p-4 md:p-5 flex flex-col gap-3.5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="size-11 rounded-2xl bg-accent/15 text-accent flex items-center justify-center"><Icon name="flag" size={22} /></span>
            <div className="flex flex-col">
              <span className="text-sm text-mute">تحديات صغيرة</span>
              <span className="font-bold text-lg">{active.length ? `${active.length === 1 ? 'تحدي شغّال' : active.length === 2 ? 'تحديين شغّالين' : `${active.length} تحديات شغّالة`}` : 'ابدأ تحدي'}{won > 0 && <span className="text-sm text-accent font-semibold"> · كسبت <span className="num">{won}</span></span>}</span>
            </div>
          </div>
          <Button variant={active.length ? 'ghost' : 'primary'} onClick={() => setOpen(true)}><Icon name="plus" size={18} />جديد</Button>
        </div>
        {active.length === 0 && <p className="text-[13px] text-soft">مثلًا: أسبوع من غير توصيل أكل، أو سقف للخروجات. تحدي قصير بيخلي الالتزام أسهل.</p>}
        {active.map((c) => <ChallengeRow key={c.id} data={data} c={c} />)}
        {done.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {done.slice(0, 4).map((c) => (
              <span key={c.id} className={`text-xs px-2.5 py-1 rounded-full border ${c.status === 'won' ? 'border-accent/40 text-accent' : 'border-line2 text-mute'}`}>{c.status === 'won' ? '✓ ' : '✗ '}{c.name}</span>
            ))}
          </div>
        )}
      </section>
      <ChallengeSheet data={data} open={open} onClose={() => setOpen(false)} />
    </>
  );
}

function ChallengeRow({ data, c }: { data: Data; c: Challenge }) {
  const p = challengeProgress(data, c);
  const cap = c.kind === 'cap';
  const pct = cap && c.limit ? Math.min(100, Math.round((p.spent / c.limit) * 100)) : 0;
  return (
    <div className="rounded-2xl bg-panel2 border border-line p-3.5 flex flex-col gap-2.5">
      <div className="flex items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5 min-w-0">
          <span className="font-semibold">{c.name}</span>
          <span className="text-xs text-mute">اليوم <span className="num">{p.day}</span> من <span className="num">{p.total}</span>{p.left > 0 ? ` · باقي ${daysText(p.left)}` : ' · آخر يوم'}</span>
        </div>
        <button type="button" aria-label={`إلغاء ${c.name}`} onClick={async () => { if (await ask(`تلغي تحدي "${c.name}"؟`, 'الغي')) { await deleteChallenge(c.id); toast('اتلغى التحدي'); } }} className="size-9 -m-1 rounded-lg text-mute hover:text-danger hover:bg-raise flex items-center justify-center cursor-pointer shrink-0"><Icon name="trash" size={15} /></button>
      </div>
      {cap
        ? <><Bar value={p.spent} max={c.limit ?? 1} color={pct >= 100 ? '#F2735E' : pct >= 80 ? '#F39A3D' : '#94BA2E'} height={8} />
            <span className="text-[13px] text-soft">صرفت <span className="num">{fmt(p.spent)}</span> من <span className="num">{fmt(c.limit ?? 0)}</span> ج.م ({pctText(pct)})</span></>
        : <><Bar value={p.day} max={p.total} color="#94BA2E" height={8} />
            <span className="text-[13px] text-soft">ماصرفتش حاجة لحد دلوقتي. كمّل.</span></>}
    </div>
  );
}

function ChallengeSheet({ data, open, onClose }: { data: Data; open: boolean; onClose: () => void }) {
  return <Sheet open={open} onClose={onClose} title="تحدي جديد">{open && <ChallengeForm data={data} onClose={onClose} />}</Sheet>;
}

function ChallengeForm({ data, onClose }: { data: Data; onClose: () => void }) {
  const [kind, setKind] = useState<'nospend' | 'cap'>('nospend');
  const [target, setTarget] = useState<string>('p4'); // 'p4' | 'all' | category id
  const [limit, setLimit] = useState('');
  const [len, setLen] = useState(7);
  const cats = data.activeCategories.filter((c) => !data.bucketById.get(c.bucketId)?.isSavings);
  const catName = data.catById.get(target)?.name;
  const what = target === 'p4' ? 'الحاجات اللي لا مهمة ولا ضرورية' : target === 'all' ? 'أي حاجة' : catName ?? '';
  const p = parseAmount(limit);
  const valid = kind === 'nospend' ? target !== 'all' : p > 0;
  const days = len === 3 ? '3 أيام' : len === 7 ? 'أسبوع' : len === 14 ? 'أسبوعين' : 'شهر';
  const name = kind === 'nospend' ? `${days} من غير ${what}` : `${what === 'أي حاجة' ? 'المصروف' : what} تحت ${fmt(p)} ج.م في ${days}`;
  const targets = [
    { value: 'p4', label: 'لا مهم ولا ضروري' },
    ...(kind === 'cap' ? [{ value: 'all', label: 'أي مصروف' }] : []),
    ...cats.map((c) => ({ value: c.id, label: c.name })),
  ];
  return (
    <div className="flex flex-col gap-4">
      <Field label="نوع التحدي" group>
        <Chips label="نوع التحدي" value={kind} onChange={(k) => { setKind(k); if (k === 'nospend' && target === 'all') setTarget('p4'); }}
          options={[{ value: 'nospend', label: 'من غير صرف خالص' }, { value: 'cap', label: 'تحت سقف معين' }]} />
      </Field>
      <Field label="على إيه" group>
        <Chips label="على إيه" value={target} onChange={setTarget} options={targets} />
      </Field>
      {kind === 'cap' && <Field label="السقف بالجنيه"><input inputMode="decimal" value={limit} onChange={(e) => setLimit(e.target.value)} placeholder="مثلًا 500" className={inputCls + ' num text-right'} /></Field>}
      <Field label="المدة" group>
        <Chips label="المدة" value={len} onChange={setLen} options={LENGTHS.map((n) => ({ value: n, label: n === 3 ? '3 أيام' : n === 7 ? 'أسبوع' : n === 14 ? 'أسبوعين' : 'شهر' }))} />
      </Field>
      <p className="text-sm text-soft rounded-2xl bg-panel2 border border-line p-3.5">{name}. بيبدأ النهارده وبيخلص آخر يوم فيه. لو خالفته بيتسجل إنه فاتك، ولو كمّلته بيتسجل إنك كسبته.</p>
      <Button variant="primary" disabled={!valid} onClick={async () => {
        const start = todayISO();
        await addChallenge({ name, kind, categoryId: data.catById.has(target) ? target : undefined, scope: data.catById.has(target) ? undefined : (target as 'p4' | 'all'), limit: kind === 'cap' ? p : undefined, startDate: start, endDate: addDays(start, len - 1) });
        toast('بدأ التحدي. بالتوفيق', 'ok');
        onClose();
      }}>ابدأ التحدي</Button>
    </div>
  );
}

/* ================= summary of the period that just ended ================= */

/** Banner on the home page until the summary of the finished period has been opened. */
export function SummaryBanner({ data, onOpen }: { data: Data; onOpen: () => void }) {
  const s = periodSummary(data);
  const seen = data.device.summarySeen === s.key;
  if (seen || !s.active || data.activity.length === 0) return null;
  const unit = unitWord(data.period);
  return (
    <button type="button" onClick={onOpen} className="text-right flex items-center gap-3 rounded-2xl border border-accent/40 bg-accent/10 px-4 py-3 cursor-pointer">
      <span className="size-9 rounded-xl bg-accent/20 text-accent flex items-center justify-center shrink-0"><Icon name="sparkles" size={18} /></span>
      <span className="flex-1 flex flex-col gap-0.5"><span className="font-semibold text-[15px]">ملخص {unit} اللي فات جاهز</span><span className="text-[13px] text-soft">شوف صرفت إزاي وحوّشت كام</span></span>
      <Icon name="chevronL" size={18} className="text-mute shrink-0" />
    </button>
  );
}

export function SummarySheet({ data, open, onClose }: { data: Data; open: boolean; onClose: () => void }) {
  const s = periodSummary(data);
  const unit = unitWord(data.period);
  const close = () => { setMeta('summarySeen', s.key); onClose(); };
  const good = s.income > 0 && s.kept >= 0;
  const r = s.report;
  const shown = s.cats.slice(0, 6);
  const rest = s.cats.slice(6);
  const restAmt = rest.reduce((t, c) => t + c.amount, 0);
  const verdictText = r.verdict === 'unknown'
    ? `لسه مفيش تاريخ كفاية للمقارنة. محتاج ${unit === 'الشهر' ? 'شهرين' : 'أسبوعين'} على الأقل قبل ${unit} ده.`
    : r.verdict === 'normal' ? `معدل صرفك طبيعي بالنسبة لآخر ${r.histCount} ${r.histCount === 2 ? (unit === 'الشهر' ? 'شهرين' : 'أسبوعين') : (unit === 'الشهر' ? 'شهور' : 'أسابيع')} عندك.`
    : r.verdict === 'high' ? `صرفك أعلى من معدلك المعتاد.` : `صرفك أقل من معدلك المعتاد.`;
  return (
    <Sheet open={open} onClose={close} title={`ملخص ${unit} اللي فات`}>
      <div className="flex flex-col gap-5">
        <p className="text-sm text-mute -mt-2">{periodLabel(s.key, data.period)}</p>
        <div className="grid grid-cols-2 gap-3">
          <Stat label="دخل" value={s.income} />
          <Stat label="صرفت" value={s.spent} />
          <Stat label={good ? 'فاضل منه' : 'صرفت أكتر من الدخل'} value={Math.abs(s.kept)} tone={s.income === 0 ? undefined : good ? 'good' : 'bad'} />
          <Stat label="دخل حصة الادخار" value={s.saved} tone={s.saved > 0 ? 'good' : undefined} />
        </div>

        <section className="flex flex-col gap-2.5">
          <h3 className="font-semibold">صرفت على إيه</h3>
          {shown.length === 0 && <p className="text-sm text-mute">مفيش مصروفات في {unit} ده.</p>}
          {shown.map((c) => (
            <div key={c.id} className="flex flex-col gap-1">
              <div className="flex justify-between text-sm"><span>{c.name}</span><span><span className="num">{fmt(c.amount)}</span> <span className="text-mute num">· {c.pct}%</span></span></div>
              <Bar value={c.amount} max={s.cats[0].amount} color="#F39A3D" />
            </div>
          ))}
          {rest.length > 0 && <div className="flex justify-between text-sm text-mute"><span>و{rest.length} تصنيف تاني</span><span className="num">{fmt(restAmt)}</span></div>}
          {s.jars.length > 0 && (
            <div className="rounded-2xl bg-panel2 border border-line p-3.5 flex flex-col gap-2 text-sm">
              <span className="text-mute">كل حصة صرفت منها كام من اللي دخلها</span>
              {s.jars.map((j) => (
                <div key={j.name} className="flex justify-between gap-3"><span className="inline-flex items-center gap-2"><Dot color={j.color} size={10} />{j.name}</span>
                  <span className={j.over ? 'text-danger' : ''}><span className="num">{fmt(j.spent)}</span> من <span className="num">{fmt(j.allocated)}</span>{j.over && ' · عدّيتها'}</span></div>
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-2.5">
          <h3 className="font-semibold">حوّشت فين</h3>
          <ul className="flex flex-col gap-2 text-[15px]">
            <li>دخل حصة الادخار <b className="num">{fmt(s.saved)}</b> ج.م{s.saveRate !== null && <> ({'\u2066'}<span className="num">{s.saveRate}%</span>{'\u2069'} من دخلك، والمخطط <span className="num">{'\u2066'}{s.plannedSave}%{'\u2069'}</span>)</>}.</li>
            {s.toGoals.length > 0 ? s.toGoals.map((g) => <li key={g.name}>حوّشت للهدف: <b>{g.name}</b>: <span className="num">{fmt(g.amount)}</span> ج.م</li>) : <li className="text-mute">ماحوّشتش لأي هدف في {unit} ده.</li>}
            <li>الفاضل دلوقتي في حصة الادخار (بعد الأهداف): <b className="num">{fmt(s.savingsNow)}</b> ج.م</li>
          </ul>
          <p className="text-xs text-mute">ده اللي اتسجّل في Flosy. الفلوس الحقيقية في محفظتك ممكن تختلف، طابق رصيدك من الرئيسية.</p>
        </section>

        <section className="flex flex-col gap-2.5">
          <h3 className="font-semibold">هل ده معدل طبيعي؟</h3>
          <div className={`rounded-2xl border p-3.5 text-[15px] flex flex-col gap-1.5 ${r.verdict === 'high' ? 'border-danger/40 bg-danger/10' : r.verdict === 'unknown' ? 'border-line bg-panel2' : 'border-accent/40 bg-accent/10'}`}>
            <span className="font-semibold">{verdictText}</span>
            {r.verdict !== 'unknown' && r.rate !== null && r.baseRate !== null && <span className="text-sm text-soft">صرفت <span className="num">{'\u2066'}{r.rate}%{'\u2069'}</span> من دخلك، ومعدلك المعتاد <span className="num">{'\u2066'}{r.baseRate}%{'\u2069'}</span>.</span>}
            {r.verdict !== 'unknown' && r.avgSpent > 0 && <span className="text-sm text-soft">متوسط صرفك في الفترات اللي قبلها: <span className="num">{fmt(r.avgSpent)}</span> ج.م.</span>}
            {r.jumps.length > 0 && <span className="text-sm text-soft">اللي زاد عن المعتاد: <b>{r.jumps.join('، ')}</b>.</span>}
          </div>
          <p className="text-xs text-mute">المقارنة بأرقامك انت في آخر 3 فترات، مش بمعيار عام. ظروفك (سفر، مناسبة، قسط) ممكن تفسّر أي فرق.</p>
        </section>

        <ul className="flex flex-col gap-2.5 text-[15px]">
          {s.spentChange !== null && <li className="flex gap-2.5"><Icon name={s.spentChange <= 0 ? 'down' : 'up'} size={18} className={`shrink-0 mt-0.5 ${s.spentChange <= 0 ? 'text-accent' : 'text-danger'}`} />صرفك {s.spentChange === 0 ? 'زي' : s.spentChange < 0 ? 'أقل من' : 'أكتر من'} {unit} اللي قبله{s.spentChange !== 0 && <> بـ <span className="num">{'\u2066'}{Math.abs(s.spentChange)}%{'\u2069'}</span></>}.</li>}
          {s.q4 > 0 && <li className="flex gap-2.5"><Icon name="alert" size={18} className="shrink-0 mt-0.5 text-danger" /><span>صرفت <span className="num">{fmt(s.q4)}</span> ج.م على حاجات لا مهمة ولا ضرورية.</span></li>}
          {s.q4 === 0 && s.spent > 0 && <li className="flex gap-2.5"><Icon name="checkCircle" size={18} className="shrink-0 mt-0.5 text-accent" />ماصرفتش ولا جنيه على حاجات لا مهمة ولا ضرورية.</li>}
          {s.won > 0 && <li className="flex gap-2.5"><Icon name="trophy" size={18} className="shrink-0 mt-0.5 text-wants" />كسبت {s.won === 1 ? 'تحدي' : s.won === 2 ? 'تحديين' : `${s.won} تحديات`} في {unit} ده.</li>}
        </ul>
        <Button variant="primary" onClick={close}>تمام</Button>
      </div>
    </Sheet>
  );
}

function Stat({ label, value, tone }: { label: string; value: number; tone?: 'good' | 'bad' }) {
  return (
    <div className="rounded-2xl bg-panel2 border border-line p-3.5 flex flex-col gap-1">
      <span className="text-xs text-mute">{label}</span>
      <Money p={value} className={`text-xl font-bold ${tone === 'good' ? 'text-accent' : tone === 'bad' ? 'text-danger' : ''}`} />
    </div>
  );
}
