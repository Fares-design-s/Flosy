'use client';
import { useState } from 'react';
import type { Data } from '@/lib/useData';
import { daysLeftInPeriod, fmt, monthName, periodLabel, PRIORITIES, pctChange, unitWord } from '@/lib/money';
import { Bar, Button, Card, Dot, Empty, Icon, Money } from '../ui';
import { ActivityRow } from '../ActivityRow';
import type { QuickAddInit } from '../QuickAdd';
import { MonthsChart } from '../MonthsChart';
import type { View } from '../AppShell';
import { JarAlerts, JarBadge, PaceCard, StreakCard } from '../Insights';
import { pace, pctText } from '@/lib/insights';
import { HangingJars } from '../HangingJars';
import { ReconcileCard } from '../Reconcile';
import { AllowanceCard, ChallengesCard, SummaryBanner } from '../Plans';

export function Dashboard({ data, openAdd, go, openSummary }: { data: Data; openAdd: (i: QuickAddInit) => void; go: (v: View) => void; openSummary: () => void }) {
  const m = data.thisPeriod;
  const prev = data.prevPeriod;
  const P = data.period;
  const weekly = P.type === 'week';
  const unit = unitWord(P); // الشهر / الأسبوع
  const left = daysLeftInPeriod(P);
  const incCh = pctChange(m.income, prev.income);
  // Spending is compared at the same point of the last period, not with the whole of it.
  const pc = pace(data);
  const spCh = pc.change;
  const spentPct = m.income ? Math.round((m.spent / m.income) * 100) : 0;
  const q4Pct = m.spent ? Math.round(((m.byPriority.find((x) => x.p === 4)?.amount ?? 0) / m.spent) * 100) : 0;
  const maxCat = m.byCategory[0]?.amount ?? 0;
  const name = weekly ? 'الأسبوع' : monthName(data.currentPeriod);
  const first = weekly ? 'أول أسبوع' : 'أول شهر';
  const leftText = left === 0 ? `آخر يوم في ${unit}` : left === 1 ? `باقي يوم على آخر ${unit}` : left === 2 ? `باقي يومين على آخر ${unit}` : `باقي ${left} ${left <= 10 ? 'أيام' : 'يوم'} على آخر ${unit}`;

  const h = new Date().getHours();
  const greet = h >= 5 && h < 12 ? { text: 'صباح الفل', icon: 'sunrise' } : h >= 12 && h < 17 ? { text: 'يومك سعيد', icon: 'sun' } : { text: 'مساء الفل', icon: 'moon' };

  // What's really left to spend: money sitting in the needs and wants jars, whenever it came in.
  const spendable = data.buckets.filter((b) => !b.isSavings).reduce((t, b) => t + data.bucketStats(b).available, 0);

  const kpis = [
    { icon: 'wallet', label: 'الرصيد الكلي', value: data.totalBalance, sub: walletsText(data.activeWallets.length), good: undefined as boolean | undefined },
    { icon: 'arrowIn', label: `دخل ${name}`, value: m.income, sub: incCh === null ? first : `\u2066${incCh >= 0 ? '+' : '−'}${Math.abs(incCh)}%\u2069 عن ${unit} اللي فات`, good: incCh === null ? undefined : incCh >= 0 },
    { icon: 'arrowOut', label: `مصروف ${name}`, value: m.spent, sub: spCh === null ? (pc.hasHistory ? `مفيش مصروف وقتها ${unit} اللي فات` : first) : spCh <= 0 ? `${pctText(Math.abs(spCh))} أقل من نفس الوقت ${unit} اللي فات` : `${pctText(spCh)} أكتر من نفس الوقت ${unit} اللي فات`, good: spCh === null ? undefined : spCh <= 0 },
    { icon: 'piggy', label: 'متاح للصرف', value: spendable, sub: `في الأساسيات والرغبات · ${leftText}`, good: spendable < 0 ? false : undefined },
  ];

  const [more, setMore] = useState(false);
  const hide = more ? '' : 'max-lg:hidden';

  return (
    <div className="stagger flex flex-col gap-5 md:gap-6">
      <header className="flex flex-wrap gap-4 items-center justify-between">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl md:text-[28px] font-bold flex items-center gap-2.5"><span className="float text-accent"><Icon name={greet.icon} size={26} /></span>{greet.text}، ده ملخص {weekly ? 'الأسبوع' : monthName(data.currentPeriod)}</h1>
          {weekly && <p className="text-soft text-sm">{periodLabel(data.currentPeriod, P)}</p>}
          <p className="text-mute">{m.income ? `صارف ${pctText(spentPct)} من دخلك ${unit} ده` : `سجّل أول دخل ${unit} ده عشان يتقسم على الحصص`}</p>
        </div>
        <div className="flex flex-wrap gap-3 w-full md:w-auto">
          <Button onClick={() => window.dispatchEvent(new Event('mizan-sms'))}><Icon name="download" size={18} />من رسالة</Button>
          <Button className="hidden md:inline-flex" onClick={() => openAdd({ mode: 'expense' })}><Icon name="plus" size={18} />سجّل مصروف</Button>
          <Button className="hidden md:inline-flex" variant="primary" onClick={() => openAdd({ mode: 'income' })}><Icon name="plus" size={18} />سجّل دخل</Button>
        </div>
      </header>

      <SummaryBanner data={data} onOpen={openSummary} />
      <JarAlerts data={data} go={go} />

      {/* Phone: one column in the order set by `order-*`. Laptop: two columns (main on the right, side on the left in RTL). */}
      <div className="flex flex-col gap-5 md:gap-6 lg:grid lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)] lg:items-start">
        <div className="max-lg:contents flex flex-col gap-5 md:gap-6 min-w-0">
          <div className="order-1 lg:order-none"><AllowanceCard data={data} /></div>
          <div className="order-2 lg:order-none"><ReconcileCard data={data} /></div>

          <div className="order-2 lg:order-none">
      <Card className="overflow-hidden" title={<span className="inline-flex items-center gap-2.5"><Icon name="jars" size={22} className="text-accent" />حصصك</span>} action={data.lastIncome && (
        <div className="hidden sm:flex flex-wrap items-center gap-2 px-3.5 py-2 rounded-full bg-raise text-[13px] text-soft">
          <span>آخر دخل اتقسم: {data.lastIncome.source} <span className="num">{fmt(data.lastIncome.amount)}</span> ←</span>
          {data.buckets.map((b, i) => (
            <span key={b.id} className="inline-flex gap-2">{i > 0 && <span>·</span>}<span className="num" style={{ color: b.color }}>{fmt(data.lastIncomeSplit.find((a) => a.bucketId === b.id)?.amount ?? 0)}</span></span>
          ))}
        </div>
      )}>
        <HangingJars data={data} />
        <div className="flex flex-wrap items-center justify-between gap-2 -mb-1">
          <span className="text-xs text-mute inline-flex items-center gap-1.5"><Icon name="sparkles" size={14} className="text-accent" /><span className="[@media(hover:hover)]:hidden">المس أي حصة وشوفها بتتمرجح</span><span className="hidden [@media(hover:hover)]:inline">عدّي بالماوس على أي حصة أو اضغط عليها</span></span>
          <button type="button" onClick={() => go('buckets')} className="text-sm text-mute hover:text-accent inline-flex items-center gap-1 cursor-pointer">تفاصيل الحصص<Icon name="chevronL" size={16} /></button>
        </div>
      </Card>
          </div>

          <div className="order-3 lg:order-none">
      <section aria-label="أرقام الفترة" className="grid grid-cols-2 xl:grid-cols-4 gap-3 md:gap-4">
        {kpis.map((k) => (
          <div key={k.label} data-glow data-tilt className="rounded-3xl surface border border-line p-3.5 md:p-4 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2"><span className="text-sm text-mute">{k.label}</span><span className="size-8 rounded-xl bg-accent/10 text-accent flex items-center justify-center"><Icon name={k.icon} size={16} /></span></div>
            <Money p={k.value} className="text-xl md:text-2xl font-bold" />
            <div className={`text-xs md:text-[13px] ${k.good === true ? 'text-accent' : k.good === false ? 'text-danger' : 'text-mute'}`}>{k.sub}</div>
          </div>
        ))}
      </section>
          </div>

          <button type="button" onClick={() => setMore(!more)} aria-expanded={more} className="order-7 lg:hidden flex items-center justify-between rounded-2xl bg-panel border border-line px-4 py-3.5 text-right cursor-pointer">
            <span className="font-semibold inline-flex items-center gap-2.5"><Icon name="chart" size={20} className="text-accent" />التحليلات والرسوم</span>
            <span className="text-sm text-mute">{more ? 'إخفاء' : 'عرض'}</span>
          </button>
          <div className={`order-8 lg:order-none ${hide}`}>
        <Card title="فلوسك جاية منين ورايحة فين">
          {m.income === 0 && m.spent === 0 ? <Empty title={`لسه مفيش حركة ${unit} ده`} text="أول ما تسجل دخل أو مصروف هتلاقي التفاصيل هنا." /> : (
            <>
              <div className="flex flex-col gap-2.5">
                <div className="text-[13px] text-mute">جاية منين · <span className="num">{fmt(m.income)}</span></div>
                {m.income > 0 ? (
                  <div className="flex h-9 rounded-xl overflow-hidden gap-[3px]">
                    {m.bySource.map((s, i) => (
                      <div key={s.source} title={`${s.source}: ${fmt(s.amount)}`} className="flex items-center px-3 text-[13px] font-semibold text-bg min-w-0 overflow-hidden whitespace-nowrap"
                        style={{ flex: s.amount, background: ['#F4BE38', '#F7D06A', '#F9DE94', '#FBEBC0'][i % 4] }}>
                        {s.source} · <span className="num">{fmt(s.amount)}</span>
                      </div>
                    ))}
                  </div>
                ) : <div className="text-sm text-mute">مفيش دخل متسجل {unit} ده</div>}
              </div>
              <div className="flex flex-col gap-2.5">
                <div className="text-[13px] text-mute">رايحة فين · <span className="num">{fmt(m.spent)}</span></div>
                {m.byCategory.slice(0, 7).map((c) => (
                  <div key={c.id} className="grid grid-cols-[96px_minmax(0,1fr)_76px] items-center gap-3 text-sm">
                    <span className="truncate">{c.category?.name ?? 'تصنيف محذوف'}</span>
                    <Bar value={c.amount} max={maxCat} color={data.bucketById.get(c.category?.bucketId ?? '')?.color ?? '#8A8F74'} />
                    <span className="num text-left text-soft">{fmt(c.amount)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </Card>
          </div>
          <div className={`order-8 lg:order-none ${hide}`}>
        <Card title="مصفوفة الأولويات" action={m.spent > 0 && <span className={`text-[13px] inline-flex items-center gap-1.5 ${q4Pct <= 10 ? 'text-accent' : 'text-danger'}`}>{q4Pct <= 10 ? <><Icon name="checkCircle" size={15} />{`اللي مش مهم تحت الـ${pctText(10)}`}</> : <><Icon name="alert" size={15} />{`اللي مش مهم ${pctText(q4Pct)}، الهدف أقل من ${pctText(10)}`}</>}</span>}>
          <div className="grid grid-cols-2 gap-3">
            {m.byPriority.map(({ p, amount }) => {
              const q = PRIORITIES[p];
              return (
                <div key={p} className="rounded-2xl p-4 flex flex-col gap-1.5 border" style={{ background: q.bg, borderColor: q.border }}>
                  <div className="font-semibold text-[15px]" style={{ color: q.color }}>{q.name}</div>
                  <div className="text-xs text-mute">{q.action}</div>
                  <div className="flex items-baseline justify-between mt-1.5">
                    <span className="num text-xl md:text-[22px] font-bold">{fmt(amount)}</span>
                    <span className="num text-sm text-soft">{m.spent ? Math.round((amount / m.spent) * 100) : 0}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
          </div>
          <div className={`order-8 lg:order-none ${hide}`}>
        <Card title={weekly ? 'الدخل والمصروف · آخر 8 أسابيع' : 'الدخل والمصروف · آخر 6 شهور'} action={
          <div className="flex gap-4 text-[13px] text-mute">
            <span className="inline-flex items-center gap-1.5"><Dot color="#F4BE38" />دخل</span>
            <span className="inline-flex items-center gap-1.5"><Dot color="#8A8F74" />مصروف</span>
          </div>}>
          <MonthsChart data={data} />
        </Card>
          </div>
        </div>

        <div className="max-lg:contents flex flex-col gap-5 md:gap-6 min-w-0">
          <div className="order-5 lg:order-none">
      <Card title="آخر العمليات" action={<button type="button" onClick={() => go('activity')} className="text-sm text-mute hover:text-ink cursor-pointer">عرض الكل</button>}>
        {data.activity.length === 0 ? <Empty title="مفيش عمليات لسه" text="اضغط + وسجّل أول دخل أو مصروف." /> : (
          <div className="flex flex-col">{data.activity.slice(0, 6).map((r) => <ActivityRow key={r.kind + r.item.id} row={r} data={data} onEdit={openAdd} />)}</div>
        )}
      </Card>
          </div>
          <div className="order-4 lg:order-none -mx-4 px-4 md:mx-0 md:px-0 flex gap-3 overflow-x-auto snap-x snap-mandatory pb-1 lg:flex-col lg:overflow-visible lg:pb-0 [scrollbar-width:none]">
            <div className="snap-center shrink-0 w-[86%] sm:w-[60%] lg:w-auto"><ChallengesCard data={data} /></div>
            <div className="snap-center shrink-0 w-[86%] sm:w-[60%] lg:w-auto"><StreakCard data={data} /></div>
            <div className="snap-center shrink-0 w-[86%] sm:w-[60%] lg:w-auto"><PaceCard data={data} /></div>
          </div>
          <div className="order-6 lg:order-none">
        <Card title="الأهداف وقائمة الرغبات" action={<button type="button" onClick={() => go('goals')} className="text-sm text-mute hover:text-ink cursor-pointer">عرض الكل</button>}>
          {data.goals.filter((g) => !g.done).slice(0, 2).map((g) => {
            const saved = data.goalSaved(g);
            const pct = Math.min(100, Math.round((saved / g.target) * 100));
            return (
              <div key={g.id} className="flex flex-col gap-2">
                <div className="flex justify-between"><span className="font-semibold">{g.name}</span><span className="num text-soft">{fmt(saved)} / {fmt(g.target)}</span></div>
                <Bar value={saved} max={g.target} color="#94BA2E" height={8} />
                <div className="text-xs text-mute">{pct}%</div>
              </div>
            );
          })}
          {data.goals.length === 0 && <Empty title="مفيش أهداف لسه" text="حط هدف زي صندوق طوارئ أو جهاز جديد، وحوّش له من حصة الادخار." action={<Button onClick={() => go('goals')}>ضيف هدف</Button>} />}
          {data.waitingWishes.length > 0 && <>
            <div className="h-px bg-line" />
            <div className="text-[13px] text-mute">مستنية فترة التفكير (48 ساعة)</div>
            {data.waitingWishes.slice(0, 3).map((w) => {
              const hrs = Math.max(0, Math.ceil((w.coolUntil - Date.now()) / 3600000));
              return (
                <button type="button" key={w.id} onClick={() => go('goals')} className="text-right flex items-center justify-between gap-3 px-3.5 py-3 rounded-2xl bg-(color:--t-dbg) border border-(color:--t-dln) cursor-pointer">
                  <span className="flex flex-col gap-0.5"><span className="font-semibold">{w.name}</span><span className="text-xs text-(color:--t-dtx)">{hrs > 0 ? `باقي ${hrs} ساعة على فترة التفكير` : 'خلصت فترة التفكير. لسه عايزها؟'}</span></span>
                  <span className="num">{fmt(w.price)}</span>
                </button>
              );
            })}
          </>}
        </Card>
          </div>
        </div>
      </div>
    </div>
  );
}

function walletsText(n: number) {
  if (n === 1) return 'في محفظة واحدة';
  if (n === 2) return 'في محفظتين';
  return n <= 10 ? `في ${n} محافظ` : `في ${n} محفظة`;
}
