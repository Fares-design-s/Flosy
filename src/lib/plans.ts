/**
 * Logic for recurring bills, the daily allowance, small challenges and the period summary.
 * Dates are "YYYY-MM-DD" strings in the device's local time, like everywhere else in the app.
 */
import type { Challenge, Expense, Recurring } from './db';
import type { Data } from './useData';
import { pad, shiftPeriod, todayISO, type Period } from './money';
import { addDays, periodStart } from './insights';

const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);

/* ---------- recurring bills ---------- */

/** The day of the month is limited to 1–28 so every month has it. */
export function monthlyDate(ym: string, day: number) { return `${ym}-${pad(Math.min(28, day))}`; }
const nextMonth = (iso: string) => { const d = parse(iso); d.setDate(1); d.setMonth(d.getMonth() + 1); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`; };

/** First due date on or after `from`. */
export function firstDue(cadence: Recurring['cadence'], day: number, from = todayISO()) {
  if (cadence === 'weekly') return addDays(from, (day - parse(from).getDay() + 7) % 7);
  const here = monthlyDate(from.slice(0, 7), day);
  return here >= from ? here : monthlyDate(nextMonth(from), day);
}
/** The due date after `date`. */
export function advance(r: Pick<Recurring, 'cadence' | 'day'>, date: string) {
  return r.cadence === 'weekly' ? addDays(date, 7) : monthlyDate(nextMonth(date), r.day);
}
/** Id of the expense a bill creates on a date. The same on every device, so two devices can't both add it. */
export const recurringExpenseId = (id: string, date: string) => `rec-${id}-${date}`;

export function periodEnd(key: string, p: Period) {
  if (p.type === 'week') return addDays(key, 6);
  const [y, m] = key.split('-').map(Number);
  return `${key}-${pad(new Date(y, m, 0).getDate())}`;
}

/** Dates (after today, up to `end`) when a bill will be charged. */
export function upcoming(r: Recurring, end: string, today = todayISO()) {
  const out: string[] = [];
  let d = r.nextDate;
  for (let i = 0; i < 60 && d <= end; i++) { if (d > today) out.push(d); d = advance(r, d); }
  return out;
}

export const cadenceText = (r: Pick<Recurring, 'cadence' | 'day'>, days: string[]) =>
  r.cadence === 'weekly' ? `كل ${days[r.day]}` : `يوم ${r.day} من كل شهر`;

/* ---------- how much can I spend today ---------- */

export type Allowance = {
  state: 'ok' | 'over' | 'none';
  perDay: number; spentToday: number; remaining: number; pool: number; daysLeft: number; bills: number;
};

/** The jar the daily number comes from: life and wants. Needs (rent, groceries…) are planned, not spent day by day. */
export const dailyJars = (data: Data) => {
  const wants = data.buckets.filter((b) => b.id === 'wants');
  return wants.length ? wants : data.buckets.filter((b) => !b.isSavings);
};

/**
 * What's left in the life and wants jar, minus bills still due this period, spread over the days
 * that remain (today included). Today's spending is added back first, so the daily number doesn't
 * shrink every time something is bought; what's left of it does.
 */
export function allowance(data: Data): Allowance {
  const today = todayISO();
  const end = periodEnd(data.currentPeriod, data.period);
  const daysLeft = Math.max(1, daysBetween(today, end) + 1);
  const jars = dailyJars(data);
  const jarIds = new Set(jars.map((b) => b.id));
  const pool = jars.reduce((t, b) => t + data.bucketStats(b).available, 0);
  const spentToday = sum(data.expenses.filter((e) => e.date === today && jarIds.has(e.bucketId)));
  const bills = sum(data.recurring.filter((r) => r.active !== false && jarIds.has(r.bucketId)).flatMap((r) => upcoming(r, end, today).map(() => ({ amount: r.amount }))));
  const free = pool + spentToday - bills;
  if (pool <= 0 && spentToday === 0) return { state: 'none', perDay: 0, spentToday, remaining: 0, pool, daysLeft, bills };
  const perDay = Math.max(0, Math.floor(free / daysLeft / 100) * 100);
  const remaining = perDay - spentToday;
  return { state: remaining < 0 ? 'over' : free <= 0 ? 'none' : 'ok', perDay, spentToday, remaining, pool, daysLeft, bills };
}

/* ---------- challenges ---------- */

export const matchesChallenge = (c: Challenge, e: Expense) =>
  c.categoryId ? e.categoryId === c.categoryId : c.scope === 'p4' ? e.priority === 4 : true;

export function challengeProgress(data: Data, c: Challenge, today = todayISO()) {
  const upTo = today < c.endDate ? today : c.endDate;
  const spent = sum(data.expenses.filter((e) => e.date >= c.startDate && e.date <= upTo && matchesChallenge(c, e)));
  const total = daysBetween(c.startDate, c.endDate) + 1;
  const day = Math.min(total, Math.max(0, daysBetween(c.startDate, today) + 1));
  const lost = c.kind === 'nospend' ? spent > 0 : spent > (c.limit ?? 0);
  return { spent, total, day, lost, left: Math.max(0, total - day), finished: today > c.endDate };
}

/** Challenges whose result is known now: broken, or the last day has passed. Returns what changed. */
export function settleable(data: Data, today = todayISO()) {
  return data.challenges.filter((c) => c.status === 'active').flatMap((c): { c: Challenge; status: 'won' | 'lost' }[] => {
    const p = challengeProgress(data, c, today);
    return p.lost ? [{ c, status: 'lost' as const }] : p.finished ? [{ c, status: 'won' as const }] : [];
  });
}

/* ---------- summary of the period that just ended ---------- */

export function periodSummary(data: Data) {
  const P = data.period;
  const key = prevKeyOf(data);
  const s = data.prevPeriod;
  const before = data.periodStats(prevKeyOf(data, 2));
  const start = periodStart(key, P);
  const end = periodEnd(key, P);
  const savings = data.buckets.find((b) => b.isSavings);
  const saved = savings ? s.byBucket.find((x) => x.bucket.id === savings.id)?.allocated ?? 0 : 0;
  const won = data.challenges.filter((c) => c.status === 'won' && c.settledAt && c.endDate >= start && c.endDate <= end).length;
  return {
    key, start, end, income: s.income, spent: s.spent, kept: s.income - s.spent, saved,
    topCat: s.byCategory[0] ? { name: s.byCategory[0].category?.name ?? 'تصنيف محذوف', amount: s.byCategory[0].amount } : null,
    q4: s.byPriority.find((x) => x.p === 4)?.amount ?? 0,
    spentChange: before.spent > 0 ? Math.round(((s.spent - before.spent) / before.spent) * 100) : null,
    won, active: s.income > 0 || s.spent > 0,
    ...summaryReport(data, key, s, saved),
  };
}

/** Everything the end-of-period report adds: categories, where savings went, and "is this normal?" against your own history. */
function summaryReport(data: Data, key: string, s: Data['prevPeriod'], saved: number) {
  const P = data.period;
  const cats = s.byCategory.map((c) => ({ id: c.id, name: c.category?.name ?? 'تصنيف محذوف', amount: c.amount, pct: s.spent ? Math.round((c.amount / s.spent) * 100) : 0 }));
  const deps = data.deposits.filter((d) => data.pk(d.date) === key);
  const goalMap = new Map<string, number>();
  for (const d of deps) goalMap.set(d.goalId, (goalMap.get(d.goalId) ?? 0) + d.amount);
  const toGoals = [...goalMap.entries()].map(([id, amount]) => ({ name: data.goals.find((g) => g.id === id)?.name ?? 'هدف محذوف', amount })).sort((a, b) => b.amount - a.amount);
  const savingsBucket = data.buckets.find((b) => b.isSavings);
  const savingsNow = savingsBucket ? data.bucketStats(savingsBucket).available : 0;
  const jars = s.byBucket.filter((x) => !x.bucket.isSavings && x.allocated + x.spent > 0).map((x) => ({ name: x.bucket.name, color: x.bucket.color, allocated: x.allocated, spent: x.spent, over: x.spent > x.allocated }));

  // Your own history: up to 3 periods before this one that actually had activity.
  const hist = [1, 2, 3].map((n) => data.periodStats(shiftPeriod(key, -n, P))).filter((h) => h.income > 0 || h.spent > 0);
  const hIncome = hist.reduce((t, h) => t + h.income, 0);
  const hSpent = hist.reduce((t, h) => t + h.spent, 0);
  const rate = s.income > 0 ? (s.spent / s.income) * 100 : null;
  const baseRate = hIncome > 0 ? (hSpent / hIncome) * 100 : null;
  const avgSpent = hist.length ? Math.round(hSpent / hist.length) : 0;
  let verdict: 'normal' | 'high' | 'low' | 'unknown' = 'unknown';
  if (hist.length >= 2) {
    if (rate !== null && baseRate !== null) verdict = rate - baseRate > 7 ? 'high' : rate - baseRate < -7 ? 'low' : 'normal';
    else if (avgSpent > 0) { const ch = (s.spent - avgSpent) / avgSpent; verdict = ch > 0.15 ? 'high' : ch < -0.15 ? 'low' : 'normal'; }
  }
  const jumps = hist.length >= 2 ? cats.filter((c) => {
    const avg = hist.reduce((t, h) => t + (h.byCategory.find((x) => x.id === c.id)?.amount ?? 0), 0) / hist.length;
    return c.pct >= 5 && c.amount > avg * 1.4 && c.amount - avg >= s.spent * 0.05;
  }).slice(0, 3).map((c) => c.name) : [];
  const plannedSave = savingsBucket?.percent ?? 0;
  return {
    cats, toGoals, toGoalsTotal: sum(toGoals), savingsNow, jars,
    saveRate: s.income > 0 ? Math.round((saved / s.income) * 100) : null, plannedSave,
    report: { verdict, histCount: hist.length, rate: rate === null ? null : Math.round(rate), baseRate: baseRate === null ? null : Math.round(baseRate), avgSpent, jumps },
  };
}
function prevKeyOf(data: Data, n = 1) { return shiftPeriod(data.currentPeriod, -n, data.period); }

/** Where wallet fees and taxes are recorded. */
export const feeCategory = (data: Data) => data.catById.get('cat-fees') ?? null;
