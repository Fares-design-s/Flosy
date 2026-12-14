'use client';
import type { Data } from '@/lib/useData';
import type { Bucket } from '@/lib/db';
import { fmt, unitWord } from '@/lib/money';
import { daysText, jarAlerts, jarUsage, pace, pctText, streak } from '@/lib/insights';
import { Bar, Icon } from './ui';
import type { View } from './AppShell';

/** Banner for each jar that is 80%+ spent or empty. Nothing when all jars are fine. */
export function JarAlerts({ data, go }: { data: Data; go: (v: View) => void }) {
  const alerts = jarAlerts(data);
  if (!alerts.length) return null;
  return (
    <div className="flex flex-col gap-2.5" role="status">
      {alerts.map(({ bucket, level, usage, available }) => {
        const empty = level === 'empty';
        return (
          <button type="button" key={bucket.id} onClick={() => go('buckets')}
            className={`text-right flex items-center gap-3 rounded-2xl border px-4 py-3 cursor-pointer ${empty ? 'border-(color:--t-dln) bg-(color:--t-dbg)' : 'border-(color:--t-wln) bg-(color:--t-wbg)'}`}>
            <span className={`size-9 rounded-xl flex items-center justify-center shrink-0 ${empty ? 'bg-danger/15 text-danger' : 'bg-wants/15 text-wants'}`}><Icon name="alert" size={18} /></span>
            <span className="flex-1 min-w-0 flex flex-col gap-0.5">
              <span className="font-semibold text-[15px]">{empty ? `حصة ${bucket.name} خلصت` : `حصة ${bucket.name} قربت تخلص`}</span>
              <span className="text-[13px] text-soft">
                {empty
                  ? available < 0 ? <>بالسالب <span className="num">{fmt(Math.abs(available))}</span> ج.م. غطّيها من حصة تانية أو قلّل الصرف منها.</> : 'مفيش فيها فلوس لحد الدخل الجاي.'
                  : <>صرفت <span className="num">{Math.round(usage * 100)}%</span> منها {unitWord(data.period)} ده، وفاضل <span className="num">{fmt(available)}</span> ج.م.</>}
              </span>
            </span>
            <Icon name="chevronL" size={18} className="text-mute shrink-0" />
          </button>
        );
      })}
    </div>
  );
}

/** Small pill on a jar card. */
export function JarBadge({ data, bucket }: { data: Data; bucket: Bucket }) {
  const { level } = jarUsage(data, bucket);
  if (level === 'ok') return null;
  return level === 'empty'
    ? <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-danger/15 text-danger">خلصت</span>
    : <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-wants/15 text-wants">قربت تخلص</span>;
}

const DAY_LETTER = ['ح', 'ن', 'ث', 'ر', 'خ', 'ج', 'س'];

export function StreakCard({ data }: { data: Data }) {
  const s = streak(data);
  const lit = s.current > 0;
  const msg = s.slipToday
    ? 'اشتريت النهارده حاجة لا مهمة ولا ضرورية من غير ما تستنى. العداد هيبدأ من جديد بكرة.'
    : s.next ? `باقي ${daysText(s.next - s.current)} وتوصل لـ ${daysText(s.next)}.` : 'إنجاز كبير. كمّل.';
  return (
    <section aria-label="عداد الالتزام" className="rounded-3xl bg-panel border border-line p-4 md:p-5 flex flex-col gap-3.5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className={`size-11 rounded-2xl flex items-center justify-center ${lit ? 'bg-(color:--flame-bg) text-(color:--flame)' : 'bg-raise text-mute'}`}><Icon name="flame" size={24} /></span>
          <div className="flex flex-col">
            <span className="text-sm text-mute">عداد الالتزام</span>
            <span className="flex items-baseline gap-1.5"><span className="num text-3xl font-bold">{s.current}</span><span className="text-soft">{s.current === 1 ? 'يوم' : s.current === 2 ? 'يومين' : s.current >= 3 && s.current <= 10 ? 'أيام' : 'يوم'}</span></span>
          </div>
        </div>
        <div className="text-left flex flex-col items-end">
          <span className="text-xs text-mute">أطول مدة</span>
          <span className="inline-flex items-center gap-1 text-sm font-semibold"><Icon name="trophy" size={14} className="text-wants" /><span className="num">{s.best}</span></span>
        </div>
      </div>
      <div className="grid grid-cols-7 gap-1.5" aria-label="آخر 7 أيام">
        {s.last7.map((d) => {
          const day = new Date(d.date + 'T12:00:00').getDay();
          return (
            <div key={d.date} className="flex flex-col items-center gap-1" title={d.mark === 'slip' ? 'اشتريت حاجة اندفاعية' : d.mark === 'ok' ? 'يوم ملتزم' : ''}>
              <span className={`h-2 w-full rounded-full ${d.mark === 'ok' ? 'bg-(color:--flame)' : d.mark === 'slip' ? 'bg-danger/70' : 'bg-line'}`} />
              <span className="text-[11px] text-mute">{DAY_LETTER[day]}</span>
            </div>
          );
        })}
      </div>
      <p className="text-[13px] text-soft">{msg}</p>
      <p className="text-xs text-mute -mt-2">اليوم بيتحسب لو ماشتريتش فيه حاجة &quot;لا مهمة ولا ضرورية&quot; من غير ما تستنى الـ48 ساعة.</p>
    </section>
  );
}

export function PaceCard({ data }: { data: Data }) {
  const p = pace(data);
  const unit = unitWord(data.period);
  const ch = p.change;
  const better = ch !== null && ch <= -5;
  const worse = ch !== null && ch >= 5;
  const max = Math.max(p.now, p.before, 1);
  return (
    <section aria-label={`مقارنة ب${unit} اللي فات`} className="rounded-3xl bg-panel border border-line p-4 md:p-5 flex flex-col gap-3.5">
      <div className="flex items-center gap-3">
        <span className={`size-11 rounded-2xl flex items-center justify-center ${better ? 'bg-accent/15 text-accent' : worse ? 'bg-danger/15 text-danger' : 'bg-raise text-soft'}`}>
          <Icon name={worse ? 'up' : better ? 'down' : 'scale'} size={22} />
        </span>
        <div className="flex flex-col">
          <span className="text-sm text-mute">مقارنة ب{unit} اللي فات</span>
          <span className={`text-lg font-bold ${better ? 'text-accent' : worse ? 'text-danger' : ''}`}>
            {!p.hasHistory && p.before === 0 ? `أول ${unit} ليك` : ch === null ? 'مفيش مصروف وقتها للمقارنة' : better ? `صارف أقل بـ ${pctText(Math.abs(ch))}` : worse ? `صارف أكتر بـ ${pctText(ch)}` : 'نفس المستوى تقريبًا'}
          </span>
        </div>
      </div>
      {p.hasHistory || p.before > 0 ? (
        <>
          <div className="flex flex-col gap-2 text-[13px]">
            <div className="grid grid-cols-[88px_minmax(0,1fr)_72px] items-center gap-2.5"><span className="text-mute">{unit} ده</span><Bar value={p.now} max={max} color={worse ? '#F2735E' : '#F4BE38'} height={8} /><span className="num text-left">{fmt(p.now)}</span></div>
            <div className="grid grid-cols-[88px_minmax(0,1fr)_72px] items-center gap-2.5"><span className="text-mute">اللي فات</span><Bar value={p.before} max={max} color="#8A8F74" height={8} /><span className="num text-left text-soft">{fmt(p.before)}</span></div>
          </div>
          <p className="text-[13px] text-soft">
            {p.day === 0 ? `ده أول يوم في ${unit}، والمقارنة بأول يوم في ${unit} اللي فات.` : `المقارنة لحد نفس اليوم من ${unit} اللي فات.`}
            {worse && p.topUp && <> أكتر زيادة في <b>{p.topUp.name}</b> (<span className="num">+{fmt(p.topUp.diff)}</span>).</>}
            {better && ' كمّل كده.'}
          </p>
          {p.prevFull > 0 && p.prevFullChange !== null && (
            <p className="text-xs text-mute -mt-2">{unit} اللي فات كله: <span className="num">{fmt(p.prevFull)}</span> ج.م، {p.prevFullChange <= 0 ? `أقل بـ ${pctText(Math.abs(p.prevFullChange))}` : `أكتر بـ ${pctText(p.prevFullChange)}`} من اللي قبله.</p>
          )}
        </>
      ) : <p className="text-[13px] text-soft">المقارنة هتظهر لما يعدّي أول {unit} ليك.</p>}
    </section>
  );
}
