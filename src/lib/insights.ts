import type { Bucket, Expense } from './db';
import type { Data } from './useData';
import { pad, pctChange, shiftPeriod, todayISO, type Period } from './money';

const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d); };
const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);
/** First day of a period key ("YYYY-MM" or the week's start date). */
export const periodStart = (key: string, p: Period) => (p.type === 'month' ? key + '-01' : key);

/** A percentage that keeps its sign on the right side inside Arabic text ("80%", not "%80"). */
export const pctText = (n: number) => `\u2066${n}%\u2069`;

/** "يوم واحد" / "يومين" / "3 أيام" / "11 يوم" */
export function daysText(n: number) {
  if (n === 1) return 'يوم واحد';
  if (n === 2) return 'يومين';
  return n >= 3 && n <= 10 ? `${n} أيام` : `${n} يوم`;
}

/* ---------- jar alerts ---------- */

export type JarLevel = 'ok' | 'warn' | 'empty';
export const LEVEL_RANK: Record<JarLevel, number> = { ok: 0, warn: 1, empty: 2 };

/**
 * How much of a jar has been spent in the current period:
 * spent this period ÷ (what's left now + spent this period + leftovers moved to savings this period).
 * 80% or more → 'warn'. Nothing left (or below zero) → 'empty'. The savings jar is never flagged.
 */
export function jarUsage(data: Data, b: Bucket) {
  const available = data.bucketStats(b).available;
  const cp = data.currentPeriod;
  const spent = sum(data.expenses.filter((e) => e.bucketId === b.id && data.pk(e.date) === cp));
  const swept = sum(data.moves.filter((m) => m.fromBucket === b.id && (m.kind === 'sweep' || m.kind === 'move') && data.pk(m.date) === cp));
  const cap = available + spent + swept;
  const usage = cap > 0 ? spent / cap : spent > 0 ? 1 : 0;
  let level: JarLevel = 'ok';
  if (!b.isSavings) {
    if (available < 0 || (available === 0 && spent > 0 && swept === 0)) level = 'empty';
    else if (spent > 0 && usage >= 0.8) level = 'warn';
  }
  return { usage, level, available, spent };
}

export function jarAlerts(data: Data) {
  return data.buckets.filter((b) => !b.isSavings).map((b) => ({ bucket: b, ...jarUsage(data, b) })).filter((x) => x.level !== 'ok');
}

/**
 * What a hanging jar shows. Every number is about the current period only.
 * Until income is recorded this period there is no percentage: the jar just holds what was
 * carried over. Once it is, the jar starts full (carried over + new) and drains as money leaves it.
 */
export function jarPeriod(data: Data, b: Bucket) {
  const available = data.bucketStats(b).available;
  const cp = data.currentPeriod;
  const inPeriod = (r: { date: string }) => data.pk(r.date) === cp;
  const spent = sum(data.expenses.filter((e) => e.bucketId === b.id && inPeriod(e)));
  const toGoals = b.isSavings ? sum(data.deposits.filter((d) => inPeriod(d) && data.goals.some((g) => g.id === d.goalId))) : 0;
  const movedIn = sum(data.moves.filter((m) => m.toBucket === b.id && inPeriod(m)));
  const movedOut = sum(data.moves.filter((m) => m.fromBucket === b.id && inPeriod(m)));
  const had = available + spent + toGoals + movedOut;
  const funded = data.thisPeriod.income > 0; // opening balances don't count as income
  const fill = had > 0 ? Math.max(0, Math.min(1, available / had)) : 0;
  const start = periodStart(cp, data.period);
  const hasHistory = data.expenses.some((e) => e.date < start) || data.incomes.some((i) => i.date < start);
  return { funded, fill, had, available, spent, toGoals, movedIn, movedOut, hasHistory };
}

/* ---------- this period vs. the last one, at the same point ---------- */

export function pace(data: Data) {
  const P = data.period;
  const today = todayISO();
  const cp = data.currentPeriod;
  const start = periodStart(cp, P);
  const prevKey = shiftPeriod(cp, -1, P);
  const prevStart = periodStart(prevKey, P);
  const day = Math.max(0, daysBetween(start, today));
  const prevEnd = addDays(start, -1);
  let prevCut = addDays(prevStart, day);
  if (prevCut > prevEnd) prevCut = prevEnd;

  const nowRows = data.expenses.filter((e) => e.date >= start && e.date <= today);
  const beforeRows = data.expenses.filter((e) => e.date >= prevStart && e.date <= prevCut);
  const now = sum(nowRows);
  const before = sum(beforeRows);
  const hasHistory = data.expenses.some((e) => e.date < start) || data.incomes.some((i) => i.kind !== 'opening' && i.date < start);

  // The category that grew the most compared with the same point last period.
  const byCat = (rows: Expense[]) => { const m = new Map<string, number>(); for (const e of rows) m.set(e.categoryId, (m.get(e.categoryId) ?? 0) + e.amount); return m; };
  const a = byCat(nowRows); const b = byCat(beforeRows);
  let topUp: { name: string; diff: number } | null = null;
  for (const [id, v] of a) {
    const diff = v - (b.get(id) ?? 0);
    if (diff > 0 && (!topUp || diff > topUp.diff)) topUp = { name: data.catById.get(id)?.name ?? 'تصنيف محذوف', diff };
  }

  const prevFull = data.prevPeriod.spent;
  const prev2 = data.periodStats(shiftPeriod(cp, -2, P)).spent;
  return { now, before, change: pctChange(now, before), day, hasHistory, topUp, prevFull, prevFullChange: pctChange(prevFull, prev2) };
}

/* ---------- commitment streak ---------- */

export const MILESTONES = [3, 7, 14, 21, 30, 60, 90, 180, 365];
export type DayMark = 'ok' | 'slip' | 'none';

/**
 * A day counts as committed when nothing "لا مهم ولا ضروري" was bought that day without
 * waiting the 48 hours first. Buying something after its wishlist wait is fine.
 */
export function streak(data: Data) {
  const today = todayISO();
  const bought = new Set(data.wishes.filter((w) => w.status === 'bought').map((w) => `${w.name}|${w.price}`));
  const slips = new Set(
    data.expenses
      .filter((e) => e.priority === 4 && !e.fromWish && !bought.has(`${e.note ?? ''}|${e.amount}`) && e.date <= today)
      .map((e) => e.date),
  );

  // Counting starts on the first day the app was used.
  const stamps = [...data.wallets, ...data.incomes, ...data.expenses].map((r) => r.createdAt ?? Infinity);
  let start = iso(new Date(Math.min(Date.now(), ...stamps)));
  for (const e of data.expenses) if (e.date < start) start = e.date;
  if (daysBetween(start, today) > 3650) start = addDays(today, -3650);

  let run = 0, best = 0;
  for (let d = start; d <= today; d = addDays(d, 1)) {
    run = slips.has(d) ? 0 : run + 1;
    if (run > best) best = run;
  }
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const d = addDays(today, i - 6);
    return { date: d, mark: (d < start ? 'none' : slips.has(d) ? 'slip' : 'ok') as DayMark };
  });
  const next = MILESTONES.find((m) => m > run) ?? null;
  const reached = [...MILESTONES].reverse().find((m) => m <= run) ?? null;
  return { current: run, best, last7, slipToday: slips.has(today), runStart: addDays(today, -(run - 1)), next, reached };
}
