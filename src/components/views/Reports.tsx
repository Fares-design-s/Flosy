'use client';
import { useState } from 'react';
import { Cell, Pie, PieChart, Tooltip } from 'recharts';
import type { Data } from '@/lib/useData';
import { fmt, periodLabel, PRIORITIES, shiftPeriod } from '@/lib/money';
import { Bar, Button, Card, Dot, Empty, Icon, Money } from '../ui';
import { PeriodPicker } from '../MonthPicker';
import { CHART } from '@/lib/theme';
import { MonthsChart } from '../MonthsChart';

const PALETTE = CHART;

export function Reports({ data }: { data: Data }) {
  const P = data.period;
  const [month, setMonth] = useState(data.currentPeriod);
  const s = data.periodStats(month);
  const p = data.periodStats(shiftPeriod(month, -1, P));
  const saveRate = s.income ? Math.round(((s.income - s.spent) / s.income) * 100) : null;
  const pie = s.byCategory.map((c, i) => ({ name: c.category?.name ?? 'محذوف', value: c.amount / 100, color: PALETTE[i % PALETTE.length] }));
  const prevByCat = new Map(p.byCategory.map((c) => [c.category?.id, c.amount]));
  const changes = s.byCategory.map((c) => ({ name: c.category?.name ?? '', now: c.amount, before: prevByCat.get(c.category?.id) ?? 0 }))
    .concat(p.byCategory.filter((c) => !s.byCategory.find((x) => x.category?.id === c.category?.id)).map((c) => ({ name: c.category?.name ?? '', now: 0, before: c.amount })))
    .map((c) => ({ ...c, diff: c.now - c.before })).filter((c) => c.diff !== 0).sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 5);

  return (
    <div className="stagger flex flex-col gap-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">التقارير</h1>
        <div className="flex flex-wrap items-center gap-2"><Button variant="soft" onClick={() => window.dispatchEvent(new Event('mizan-summary'))}><Icon name="sparkles" size={18} />ملخص {P.type === 'month' ? 'الشهر' : 'الأسبوع'} اللي فات</Button><PeriodPicker value={month} onChange={setMonth} period={P} /></div>
      </header>

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {[
          { l: 'الدخل', v: <Money p={s.income} className="text-2xl font-bold" /> },
          { l: 'المصروف', v: <Money p={s.spent} className="text-2xl font-bold" /> },
          { l: 'الفرق', v: <Money p={s.income - s.spent} className={`text-2xl font-bold ${s.income - s.spent < 0 ? 'text-danger' : ''}`} /> },
          { l: 'نسبة اللي فضل', v: <span className="num text-2xl font-bold">{saveRate === null ? '—' : `${saveRate}%`}</span> },
        ].map((k) => <div key={k.l} className="rounded-3xl bg-panel border border-line p-4 flex flex-col gap-1.5"><span className="text-sm text-mute">{k.l}</span>{k.v}</div>)}
      </div>

      <Card title={P.type === 'month' ? 'آخر 12 شهر' : 'آخر 12 أسبوع'}>
        <MonthsChart data={data} count={12} />
      </Card>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <Card title={`المصروف حسب التصنيف · ${periodLabel(month, P)}`}>
          {pie.length === 0 ? <Empty title="مفيش مصروفات الشهر ده" /> : (
            <div className="flex flex-col sm:flex-row items-center gap-5">
              <div dir="ltr" className="size-48 shrink-0">
                  <PieChart width={192} height={192}>
                    <Pie data={pie} dataKey="value" nameKey="name" innerRadius="62%" outerRadius="100%" paddingAngle={2} stroke="none">
                      {pie.map((d) => <Cell key={d.name} fill={d.color} />)}
                    </Pie>
                    <Tooltip contentStyle={{ background: 'var(--color-panel)', border: '1px solid var(--color-line2)', borderRadius: 12 }} itemStyle={{ color: 'var(--color-ink)' }} formatter={(v) => fmt(Math.round(Number(v) * 100)) + ' ج.م'} />
                  </PieChart>
              </div>
              <div className="flex-1 w-full flex flex-col gap-2">
                {pie.map((d) => (
                  <div key={d.name} className="flex items-center justify-between text-sm gap-3">
                    <span className="inline-flex items-center gap-2"><Dot color={d.color} />{d.name}</span>
                    <span className="flex gap-3"><span className="num text-mute">{Math.round((d.value * 100 / s.spent) * 100)}%</span><span className="num w-20 text-left">{fmt(Math.round(d.value * 100))}</span></span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </Card>

        <Card title="الصرف حسب الأولوية">
          {s.byPriority.map(({ p: k, amount }) => {
            const q = PRIORITIES[k];
            return (
              <div key={k} className="flex flex-col gap-1.5">
                <div className="flex justify-between text-sm"><span style={{ color: q.color }} className="font-semibold">{q.name}</span><span className="flex gap-3"><span className="num text-mute">{s.spent ? Math.round((amount / s.spent) * 100) : 0}%</span><span className="num">{fmt(amount)}</span></span></div>
                <Bar value={amount} max={s.spent} color={q.color} />
              </div>
            );
          })}
          <p className="text-sm text-mute">الهدف إن "لا مهم ولا ضروري" يفضل أقل من 10% من مصروفك.</p>
        </Card>

        <Card title="الحصص: اللي دخل واللي اتصرف">
          {s.byBucket.map(({ bucket, allocated, spent }) => (
            <div key={bucket.id} className="flex flex-col gap-1.5">
              <div className="flex justify-between text-sm"><span className="inline-flex items-center gap-2"><Dot color={bucket.color} />{bucket.name}</span><span className="num text-soft">{fmt(spent)} / {fmt(allocated)}</span></div>
              <Bar value={spent} max={allocated} color={bucket.color} />
            </div>
          ))}
        </Card>

        <Card title={`أكبر تغيير عن ${P.type === 'month' ? periodLabel(shiftPeriod(month, -1, P), P) : 'الأسبوع اللي فات'}`}>
          {changes.length === 0 || p.spent === 0 ? <Empty title="مفيش بيانات كفاية للمقارنة" text={`المقارنة بتظهر لما يبقى عندك مصروفات في ${P.type === 'month' ? 'الشهر' : 'الأسبوع'} اللي فات.`} /> : changes.map((c) => (
            <div key={c.name} className="flex items-center justify-between text-sm py-1">
              <span>{c.name}</span>
              <span className={`inline-flex items-center gap-1.5 font-semibold ${c.diff > 0 ? 'text-danger' : 'text-accent'}`}><Icon name={c.diff > 0 ? 'up' : 'down'} size={16} /><span className="num">{fmt(Math.abs(c.diff))}</span></span>
            </div>
          ))}
        </Card>
      </div>
    </div>
  );
}
