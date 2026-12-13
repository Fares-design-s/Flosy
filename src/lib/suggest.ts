/**
 * Lucia's suggestions. Every one comes from the person's own numbers (never a fixed script), is ranked,
 * and rotates: a suggestion that was shown isn't repeated for a few days, "not interested" hides it for a month,
 * "remind me tomorrow" hides it for a day. All of it runs on the device and costs nothing.
 */
import type { Data } from './useData';
import type { Mood } from '@/components/LuciaAvatar';
import type { View } from '@/components/AppShell';
import { fmt, periodsUntil, todayISO, unitWord } from './money';
import { addDays, periodStart, pctText, daysText } from './insights';
import { allowance, dailyJars, daysBetween, periodEnd, upcoming } from './plans';

export type Suggestion = {
  /** Identifies the thing she noticed, e.g. "cat:cat-food". Cooldowns are kept per key. */
  key: string;
  score: number;
  mood: Mood;
  text: string;
  go?: { label: string; view: View };
};

const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);
const money = (p: number) => `${fmt(p)} ج.م`;
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const DAY = 864e5;

/* ---------- what's already been shown / hidden (per device) ---------- */
const STORE = 'mizan-lucia-sug';
/** fb: what the person did with each kind of suggestion ("pace", "cat", "goal"…), used to rank them a little up or down. */
type Feedback = { go: number; later: number; no: number };
type Memory = { seen: Record<string, number>; hide: Record<string, number>; fb: Record<string, Feedback> };
function load(): Memory { try { const m = JSON.parse(localStorage.getItem(STORE) ?? ''); return { seen: m.seen ?? {}, hide: m.hide ?? {}, fb: m.fb ?? {} }; } catch { return { seen: {}, hide: {}, fb: {} }; } }
function save(m: Memory) {
  const now = Date.now();
  for (const k of Object.keys(m.seen)) if (now - m.seen[k] > 30 * DAY) delete m.seen[k];
  for (const k of Object.keys(m.hide)) if (m.hide[k] < now) delete m.hide[k];
  try { localStorage.setItem(STORE, JSON.stringify(m)); } catch { /* ignore */ }
}
export function markSeen(key: string) { const m = load(); m.seen[key] = Date.now(); save(m); }
export function hideSuggestion(key: string, days: number) { const m = load(); m.hide[key] = Date.now() + days * DAY; save(m); }

const kindOf = (key: string) => key.split(':')[0];
/** Remember what the person did with a suggestion (opened it, "remind me tomorrow", "not interested"). */
export function recordFeedback(key: string, action: keyof Feedback) {
  const m = load();
  const f = (m.fb[kindOf(key)] ??= { go: 0, later: 0, no: 0 });
  f[action] = Math.min(20, f[action] + 1);
  save(m);
}
/** Small, bounded nudge (±12) so one tap never buries a whole kind of suggestion. Urgent bills are never pushed down. */
function feedbackBoost(m: Memory, s: Suggestion) {
  const f = m.fb[kindOf(s.key)];
  if (!f || s.score >= 85) return 0;
  return Math.max(-12, Math.min(12, f.go * 4 - f.later * 2 - f.no * 5));
}

/** 23:00–09:00 on the device: the same quiet hours as push notifications. */
export const quietHours = (d = new Date()) => d.getHours() >= 23 || d.getHours() < 9;

/* ---------- the rules ---------- */

export function allSuggestions(data: Data): Suggestion[] {
  const out: Suggestion[] = [];
  const add = (s: Suggestion) => out.push(s);
  const today = todayISO();
  const unit = unitWord(data.period);
  const cp = data.currentPeriod;
  const start = periodStart(cp, data.period);
  const end = periodEnd(cp, data.period);
  const total = daysBetween(start, end) + 1;
  const elapsed = Math.min(total, Math.max(1, daysBetween(start, today) + 1));
  const daysLeft = Math.max(0, total - elapsed);
  const frac = elapsed / total;
  const t = data.thisPeriod, p = data.prevPeriod;
  const hasIncome = data.incomes.some((i) => i.kind !== 'opening');
  if (!hasIncome) return out;

  // 1) the life-and-wants jar will run out before the period ends
  const jars = dailyJars(data);
  const jarIds = new Set(jars.map((b) => b.id));
  const pool = jars.reduce((s, b) => s + data.bucketStats(b).available, 0);
  const spentJar = sum(data.expenses.filter((e) => jarIds.has(e.bucketId) && data.pk(e.date) === cp));
  if (pool > 0 && elapsed >= 3 && daysLeft >= 3 && spentJar > 0) {
    const rate = spentJar / elapsed;
    const lasts = Math.floor(pool / rate);
    if (lasts < daysLeft - 1) {
      const a = allowance(data);
      add({
        key: 'pace', score: 88 - Math.min(10, lasts), mood: 'worried',
        text: `بمعدل صرفك الحالي (${money(Math.round(rate / 100) * 100)} في اليوم) حصة الحياة والرغبات هتخلص بعد ${daysText(Math.max(lasts, 1))} من ${daysText(daysLeft)} باقيين. لو مشيت على ${money(a.perDay)} في اليوم هتكمّل.`,
        go: { label: 'افتح الرئيسية', view: 'home' },
      });
    }
  } else if (pool <= 0 && daysLeft >= 3 && spentJar > 0) {
    add({ key: 'empty', score: 80, mood: 'worried', text: `حصة الحياة والرغبات خلصت وفاضل ${daysText(daysLeft)} في ${unit} ده. أجّل أي مشتريات مش ضرورية، أو راجع لو في فاضل في حصة تانية.`, go: { label: 'افتح الحصص', view: 'buckets' } });
  }

  // 2) a category is running well above last period's pace
  // Only with enough of last period to compare against (no conclusions from a handful of rows).
  if (elapsed >= 4 && p.expenses.length >= 5) {
    const prevBy = new Map(p.byCategory.map((x) => [x.id, x.amount]));
    for (const c of t.byCategory) {
      if (!c.category || c.id === 'cat-fees') continue;
      const before = prevBy.get(c.id) ?? 0;
      const expected = before * frac;
      if (before > 0 && c.amount >= 30000 && c.amount >= expected * 1.4) {
        const more = Math.round((c.amount / Math.max(expected, 1) - 1) * 100);
        add({ key: `cat:${c.id}`, score: 58 + Math.min(22, more / 8), mood: 'thinking', text: `صرفك على "${c.category.name}" ${pctText(more)} أكتر من معدل الفترة اللي فاتت (${money(c.amount)} لحد دلوقتي). ده مقصود ولا نبصّ عليه؟`, go: { label: 'افتح التقارير', view: 'reports' } });
      } else if (before === 0 && c.amount >= 60000 && c.category.priority >= 3) {
        add({ key: `cat:${c.id}`, score: 52, mood: 'thinking', text: `ظهر عندك صرف جديد على "${c.category.name}" بقيمة ${money(c.amount)}، وماكنش موجود الفترة اللي فاتت. حبيت أنبّهك بس.`, go: { label: 'افتح التقارير', view: 'reports' } });
      }
    }
  }

  // 3) purchases that are neither important nor urgent
  const p4 = t.byPriority.find((x) => x.p === 4)?.amount ?? 0;
  if (t.spent >= 100000 && p4 / t.spent >= 0.25) {
    const share = Math.round((p4 / t.spent) * 100);
    add({ key: 'p4', score: 64, mood: 'thinking', text: `${pctText(share)} من صرفك ${unit} ده (${money(p4)}) على حاجات لا مهمة ولا ضرورية. لو قلّلتها للنص توفّر ${money(Math.round(p4 / 2 / 100) * 100)}. تحب نعمل تحدي صغير؟`, go: { label: 'ابدأ تحدي', view: 'home' } });
  }

  // 4) hasn't logged anything for a few days
  const last = data.expenses.map((e) => e.date).sort().pop();
  if (data.expenses.length >= 8 && last && last <= addDays(today, -2)) {
    add({ key: 'quiet', score: 56, mood: 'thinking', text: `مفيش مصروف مسجّل من ${daysText(daysBetween(last, today))}. لو صرفت حاجة سجّلها دلوقتي بدل ما تتنسي، ولو فعلًا ماصرفتش يبقى ممتاز!` });
  }

  // 5) money left in life-and-wants close to the end of the period
  if (daysLeft <= 4 && pool >= 50000 && elapsed >= 5) {
    add({ key: 'leftover', score: 70, mood: 'happy', text: `فاضل ${money(pool)} في حصة الحياة والرغبات و${unit} ده قرّب يخلص. تحب تحوّل جزء منه للادخار قبل ما يتصرف من غير ما تحس؟`, go: { label: 'افتح الحصص', view: 'buckets' } });
  }

  // 6) a goal that has stopped moving
  for (const g of data.goals.filter((x) => !x.done)) {
    const saved = data.goalSaved(g);
    const remaining = g.target - saved;
    if (remaining <= 0) continue;
    const lastDep = data.deposits.filter((d) => d.goalId === g.id).map((d) => d.date).sort().pop();
    const age = Math.floor((Date.now() - g.createdAt) / DAY);
    const idle = lastDep ? daysBetween(lastDep, today) : age;
    if (idle >= 21 && age >= 21) {
      const per = g.deadline ? Math.ceil(remaining / periodsUntil(g.deadline, data.period) / 100) * 100 : 0;
      add({ key: `goal:${g.id}`, score: 60, mood: 'happy', text: `هدف "${g.name}" واقف من ${daysText(idle)}، فاضل ${money(remaining)}.${per ? ` علشان تلحق الموعد محتاج حوالي ${money(per)} كل ${data.period.type === 'month' ? 'شهر' : 'أسبوع'}.` : ' حتى مبلغ صغير النهارده يرجّع الحماس.'}`, go: { label: 'افتح الأهداف', view: 'goals' } });
    }
  }
  if (!data.goals.some((g) => !g.done) && t.income > 0) {
    add({ key: 'nogoal', score: 40, mood: 'happy', text: 'مفيش عندك هدف ادخار شغال. اختار هدف صغير (طوارئ أو حاجة نفسك فيها) وأنا أتابعه معاك.', go: { label: 'اعمل هدف', view: 'goals' } });
  }

  // 7) wishes that finished their 48-hour wait
  const ready = data.waitingWishes.filter((w) => w.coolUntil <= Date.now());
  if (ready.length) {
    const w = ready[0];
    add({ key: `wish:${w.id}`, score: 74, mood: 'wink', text: `عدّت 48 ساعة على "${w.name}" (${money(w.price)}). لسه عايزها ولا الحماس هدي؟ القرار ليك.` });
  }

  // 8) a bill is coming and the wallet can't cover it
  for (const r of data.recurring.filter((x) => x.active !== false)) {
    const due = upcoming(r, addDays(today, 3), today)[0];
    const w = data.walletById.get(r.walletId);
    if (!due || !w) continue;
    const bal = data.walletBalance(w);
    if (bal < r.amount) {
      add({ key: `bill:${r.id}:${due}`, score: 92, mood: 'worried', text: `"${r.name}" (${money(r.amount)}) هتتسجّل بعد ${daysText(Math.max(1, daysBetween(today, due)))}، ورصيد "${w.name}" ${money(bal)} بس. حوّل فلوس قبل الميعاد.` });
    }
  }

  // 9) one expense much bigger than usual this week
  const week = data.expenses.filter((e) => e.date >= addDays(today, -7) && !e.recurringId);
  if (week.length >= 1 && data.expenses.length >= 10) {
    const sorted = data.expenses.map((e) => e.amount).sort((a, b) => a - b);
    const median = sorted[Math.floor(sorted.length / 2)];
    const big = week.reduce((m, e) => (e.amount > m.amount ? e : m), week[0]);
    if (big.amount >= 50000 && big.amount >= median * 4) {
      const name = data.catById.get(big.categoryId)?.name ?? 'مصروف';
      add({ key: `big:${big.id}`, score: 48, mood: 'thinking', text: `أكبر مصروف الأسبوع ده كان ${money(big.amount)} على "${name}"، وأكبر من العادي بكتير. كان مخطط له؟` });
    }
  }

  // 10) withdrawal and transfer fees add up
  const fees = t.byCategory.find((x) => x.id === 'cat-fees')?.amount ?? 0;
  if (fees >= 3000) {
    add({ key: 'fees', score: 46, mood: 'thinking', text: `الرسوم والضرائب وصلت ${money(fees)} ${unit} ده. السحب بمبالغ أكبر مرة واحدة بدل سحبات صغيرة كتير بيقلّل الرسوم.` });
  }

  // 11) good news (suggestions aren't only warnings)
  if (elapsed >= 5 && p.expenses.length >= 5 && p.spent > 0 && t.spent > 0 && t.spent <= p.spent * frac * 0.85) {
    const less = Math.round((1 - t.spent / (p.spent * frac)) * 100);
    add({ key: 'good', score: 36, mood: 'celebrate', text: `بتصرف ${pctText(less)} أقل من معدل الفترة اللي فاتت. كمّل كده، وفكّر تحوّل الفرق للادخار آخر ${unit}.`, go: { label: 'افتح الحصص', view: 'buckets' } });
  }

  return out;
}

/**
 * The next suggestions to show, best first. A suggestion shown recently is skipped so she doesn't repeat herself;
 * an urgent one (a bill the wallet can't cover) is allowed back sooner. `force` ignores the "recently shown" rule
 * (used when the person asks) but never shows something they hid.
 */
export function nextSuggestions(data: Data, n = 1, force = false): Suggestion[] {
  const m = load();
  const now = Date.now();
  return allSuggestions(data)
    .filter((s) => !(m.hide[s.key] > now))
    .filter((s) => force || !m.seen[s.key] || now - m.seen[s.key] > (s.score >= 85 ? 0.5 : 3) * DAY)
    .map((s) => ({ s, r: s.score + feedbackBoost(m, s) + (force && m.seen[s.key] ? -15 : 0) + Math.random() * 6 }))
    .sort((a, b) => b.r - a.r)
    .slice(0, n)
    .map((x) => x.s);
}

export const noSuggestionText = () => pick([
  'مفيش عندي ملاحظة جديدة دلوقتي، أرقامك ماشية كويس. هقولك أول ما أشوف حاجة تستاهل.',
  'بصّيت على كل حاجة ومفيش حاجة تقلق. كمّل زي ما إنت!',
]);
