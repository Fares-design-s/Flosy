import type { Bucket, Priority } from './db';

export const toP = (pounds: number) => Math.round(pounds * 100);
export const fromP = (p: number) => p / 100;

/** 12345600 -> "123,456" ; 12345 -> "123.45" */
export function fmt(p: number, opts: { sign?: boolean } = {}) {
  const v = Math.abs(p) / 100;
  const s = v.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
  const sign = p < 0 ? '−' : opts.sign && p > 0 ? '+' : '';
  return sign + s;
}

export function parseAmount(text: string): number {
  const western = text
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[٫,،\s]/g, (c) => (c === '٫' ? '.' : ''));
  const n = parseFloat(western);
  return Number.isFinite(n) && n > 0 ? toP(n) : 0;
}

/**
 * Split an income across buckets by percent. Whole-pound incomes are split
 * into whole pounds; whatever is left after rounding goes to the savings bucket.
 */
export function allocate(amount: number, buckets: Bucket[]) {
  const unit = amount % 100 === 0 ? 100 : 1;
  const parts = buckets.map((b) => ({ bucketId: b.id, amount: Math.floor((amount * b.percent) / 100 / unit) * unit }));
  const rest = amount - parts.reduce((s, p) => s + p.amount, 0);
  const target = parts.find((p) => buckets.find((b) => b.id === p.bucketId)?.isSavings) ?? parts[0];
  if (target) target.amount += rest;
  return parts;
}

export const PRIORITIES: Record<Priority, { name: string; short: string; action: string; color: string; bg: string; border: string }> = {
  1: { name: 'مهم وضروري', short: 'مهم وضروري', action: 'اصرف فورًا', color: 'var(--p1)', bg: 'var(--p1-bg)', border: 'var(--p1-ln)' },
  2: { name: 'مهم ومش ضروري', short: 'مهم مش ضروري', action: 'خطط له', color: 'var(--p2)', bg: 'var(--p2-bg)', border: 'var(--p2-ln)' },
  3: { name: 'ضروري ومش مهم', short: 'ضروري مش مهم', action: 'قلّله', color: 'var(--p3)', bg: 'var(--p3-bg)', border: 'var(--p3-ln)' },
  4: { name: 'لا مهم ولا ضروري', short: 'لا ده ولا ده', action: 'استنى 48 ساعة', color: 'var(--p4)', bg: 'var(--p4-bg)', border: 'var(--p4-ln)' },
};

export const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

export const pad = (n: number) => String(n).padStart(2, '0');
export const todayISO = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
export const monthKey = (iso: string) => iso.slice(0, 7);
export const currentMonth = () => todayISO().slice(0, 7);
export function shiftMonth(key: string, delta: number) {
  const [y, m] = key.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
export const monthName = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1];
export const monthLabel = (key: string) => `${monthName(key)} ${key.slice(0, 4)}`;

export function dayLabel(iso: string) {
  const t = todayISO();
  if (iso === t) return 'النهارده';
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (iso === `${y.getFullYear()}-${pad(y.getMonth() + 1)}-${pad(y.getDate())}`) return 'امبارح';
  return `${Number(iso.slice(8, 10))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
}

export function daysLeftInMonth() {
  const d = new Date();
  const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  return last - d.getDate();
}

/* ---------- income period: monthly or weekly ---------- */

/** startDay: 0 = Sunday … 6 = Saturday (JS getDay). */
export type Period = { type: 'month' } | { type: 'week'; startDay: number };
export const DEFAULT_PERIOD: Period = { type: 'month' };
export const DAYS = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'];

const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (s: string) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d || 1); };

/** Month key "YYYY-MM", or for weeks the start date "YYYY-MM-DD". */
export function periodKey(dateISO: string, p: Period) {
  if (p.type === 'month') return dateISO.slice(0, 7);
  const d = parse(dateISO);
  d.setDate(d.getDate() - ((d.getDay() - p.startDay + 7) % 7));
  return iso(d);
}
export const currentPeriod = (p: Period) => periodKey(todayISO(), p);
export function shiftPeriod(key: string, delta: number, p: Period) {
  if (p.type === 'month') return shiftMonth(key, delta);
  const d = parse(key); d.setDate(d.getDate() + 7 * delta); return iso(d);
}
const short = (d: Date) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
export function periodLabel(key: string, p: Period) {
  if (p.type === 'month') return monthLabel(key);
  const a = parse(key); const b = parse(key); b.setDate(b.getDate() + 6);
  return `${short(a)} – ${short(b)}`;
}
/** Short label for chart axes. */
export function periodTick(key: string, p: Period) {
  return p.type === 'month' ? monthName(key) : short(parse(key));
}
/** "الشهر ده" / "الأسبوع ده" style words. */
export const unitWord = (p: Period) => (p.type === 'month' ? 'الشهر' : 'الأسبوع');
export function periodName(key: string, p: Period) {
  return p.type === 'month' ? monthName(key) : 'الأسبوع';
}
export function daysLeftInPeriod(p: Period) {
  if (p.type === 'month') return daysLeftInMonth();
  const end = parse(currentPeriod(p)); end.setDate(end.getDate() + 6);
  return Math.round((end.getTime() - parse(todayISO()).getTime()) / 864e5);
}
/** How many whole periods until a date (at least 1). */
export function periodsUntil(dateISO: string, p: Period) {
  const now = parse(todayISO()); const d = parse(dateISO);
  if (p.type === 'month') return Math.max(1, (d.getFullYear() - now.getFullYear()) * 12 + d.getMonth() - now.getMonth());
  return Math.max(1, Math.ceil((d.getTime() - now.getTime()) / (7 * 864e5)));
}

export function pctChange(now: number, before: number) {
  if (!before) return null;
  return Math.round(((now - before) / before) * 100);
}
