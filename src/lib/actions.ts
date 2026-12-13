import { db, live, SYNCED, uid, type Bucket, type Category, type Challenge, type Expense, type Income, type Priority, type Recurring, type Wallet, type WalletType } from './db';
import { advance, firstDue, recurringExpenseId } from './plans';
import { allocate, type Period, todayISO } from './money';
import { convertBackup } from './migrate';
import { clearMessages } from './lucia-memory';
import { clearConsent } from './lucia-privacy';

export type PresetId = 'thirds' | '503020' | '702010';

export const PRESETS: Record<PresetId, { name: string; desc: string; needs: number; savings: number; wants: number }> = {
  thirds: { name: 'التلت التلتة', desc: 'تلت للأساسيات، تلت للادخار، وتلت للحياة', needs: 33, savings: 34, wants: 33 },
  '503020': { name: '50 / 30 / 20', desc: 'نص للأساسيات، 30% للحياة، 20% ادخار', needs: 50, savings: 20, wants: 30 },
  '702010': { name: '70 / 20 / 10', desc: 'للدخل المحدود: 70% أساسيات', needs: 70, savings: 10, wants: 20 },
};

export function presetBuckets(p: { needs: number; savings: number; wants: number }): Bucket[] {
  return [
    { id: 'needs', name: 'الأساسيات', percent: p.needs, color: '#EDDA5E', order: 0 },
    { id: 'savings', name: 'الادخار والاستثمار', percent: p.savings, color: '#94BA2E', order: 1, isSavings: true },
    { id: 'wants', name: 'الحياة والرغبات', percent: p.wants, color: '#F39A3D', order: 2 },
  ];
}

/** Fixed ids so two devices that set up separately don't end up with duplicate categories. */
const DEFAULT_CATEGORIES: Category[] = [
  ['rent', 'إيجار', 'needs', 1], ['food', 'أكل وبقالة', 'needs', 1], ['bills', 'فواتير ونت', 'needs', 1],
  ['transport', 'مواصلات', 'needs', 1], ['health', 'علاج', 'needs', 1], ['installments', 'أقساط', 'needs', 1], ['fees', 'رسوم وضرائب', 'needs', 1],
  ['outings', 'خروجات', 'wants', 3], ['delivery', 'توصيل أكل', 'wants', 3], ['clothes', 'لبس', 'wants', 2],
  ['subs', 'اشتراكات', 'wants', 3], ['gifts', 'هدايا', 'wants', 2], ['education', 'تعليم', 'wants', 2],
  ['shopping', 'ترفيه وتسوق', 'wants', 4], ['invest', 'استثمار', 'savings', 2], ['emergency', 'طوارئ', 'savings', 1],
].map(([id, name, bucketId, priority], i) => ({ id: 'cat-' + id, name, bucketId, priority, createdAt: i } as Category));

/** Categories added after the first release: created once on devices that were set up before. */
export async function ensureNewCategories() {
  for (const c of DEFAULT_CATEGORIES) if (c.id === 'cat-fees' && !(await db.categories.get(c.id))) await db.categories.add({ ...c, createdAt: Date.now() });
}

/* ---------- settings ---------- */

export async function getSetting<T>(key: string, fallback: T): Promise<T> {
  const s = await db.settings.get(key);
  return (s?.value as T) ?? fallback;
}
export async function setSetting(key: string, value: unknown) {
  if (await db.settings.get(key)) await db.settings.update(key, { value });
  else await db.settings.add({ key, value });
}
/** Device-only values. */
export const setMeta = (key: string, value: unknown) => db.meta.put({ key, value });
export const getMeta = async <T,>(key: string, fallback: T): Promise<T> => ((await db.meta.get(key))?.value as T) ?? fallback;

/* ---------- onboarding ---------- */

export async function finishOnboarding(opts: {
  wallets: { name: string; type: WalletType; opening: number }[];
  split: { needs: number; savings: number; wants: number };
  presetId: PresetId | 'custom';
  splitOpening: boolean;
  period: Period;
}) {
  await db.transaction('rw', db.tables, async () => {
    for (const b of presetBuckets(opts.split)) await upsert('buckets', b);
    for (const c of DEFAULT_CATEGORIES) if (!(await db.categories.get(c.id))) await db.categories.add({ ...c });
    for (const [i, w] of opts.wallets.entries()) {
      const id = uid();
      await db.wallets.add({ id, name: w.name, type: w.type, opening: opts.splitOpening ? 0 : w.opening, createdAt: Date.now() + i });
      if (opts.splitOpening && w.opening > 0) {
        await addIncomeRaw({ amount: w.opening, source: 'رصيد البداية', walletId: id, date: todayISO(), kind: 'opening' });
      }
    }
    await setSetting('preset', opts.presetId);
    await setSetting('period', opts.period);
    await setSetting('onboarded', true);
  });
}

async function upsert(tbl: 'buckets', row: Bucket) {
  const cur = await db.table(tbl).get(row.id);
  if (cur) await db.table(tbl).update(row.id, { ...row, deleted: 0 });
  else await db.table(tbl).add(row);
}

/* ---------- income & expenses ---------- */

async function addIncomeRaw(i: Omit<Income, 'id' | 'createdAt'>) {
  const buckets = live(await db.buckets.orderBy('order').toArray());
  const id = uid();
  await db.incomes.add({ ...i, id, createdAt: Date.now() });
  const parts = allocate(i.amount, buckets);
  await db.allocations.bulkAdd(parts.map((p) => ({ id: uid(), incomeId: id, bucketId: p.bucketId, amount: p.amount, date: i.date })));
  return { id, parts };
}

async function removeIncomeRaw(id: string) {
  await db.incomes.update(id, { deleted: 1 });
  await db.allocations.where('incomeId').equals(id).modify({ deleted: 1 });
}

export async function saveIncome(i: Omit<Income, 'id' | 'createdAt' | 'kind'>, editId?: string) {
  return db.transaction('rw', db.incomes, db.allocations, db.buckets, async () => {
    if (editId) await removeIncomeRaw(editId);
    return addIncomeRaw({ ...i, kind: 'normal' });
  });
}

export const deleteIncome = (id: string) => db.transaction('rw', db.incomes, db.allocations, () => removeIncomeRaw(id));

export async function saveExpense(
  e: Omit<Expense, 'id' | 'createdAt'>,
  editId?: string,
  cover?: { fromBucket: string; amount: number; kind: 'cover' | 'loan' },
) {
  await db.transaction('rw', db.expenses, db.moves, async () => {
    if (editId) await db.expenses.update(editId, e);
    else await db.expenses.add({ ...e, id: uid(), createdAt: Date.now() });
    if (cover && cover.amount > 0) {
      await db.moves.add({ id: uid(), fromBucket: cover.fromBucket, toBucket: e.bucketId, amount: cover.amount, date: e.date, kind: cover.kind, createdAt: Date.now() });
    }
  });
}

/** A fee or tax that came with another operation, recorded as its own expense. */
export async function saveFee(amount: number, cat: Category, walletId: string, date: string, note: string, ref?: string) {
  if (amount <= 0) return;
  await db.expenses.add({ id: uid(), amount, categoryId: cat.id, bucketId: cat.bucketId, walletId, priority: cat.priority, date, note, createdAt: Date.now(), ref });
}

export const deleteExpense = (id: string) => db.expenses.update(id, { deleted: 1 });
export const deleteTransfer = (id: string) => db.transfers.update(id, { deleted: 1 });

export const saveTransfer = (fromWallet: string, toWallet: string, amount: number, fee: number, date: string, note?: string, ref?: string) =>
  db.transfers.add({ id: uid(), fromWallet, toWallet, amount, fee, date, note, createdAt: Date.now(), ref });

export const moveBetweenBuckets = (fromBucket: string, toBucket: string, amount: number, kind: 'repay' | 'sweep' | 'cover') =>
  db.moves.add({ id: uid(), fromBucket, toBucket, amount, date: todayISO(), kind, createdAt: Date.now() });

/* ---------- goals & wishlist ---------- */

export const addGoal = (name: string, target: number, deadline?: string) => db.goals.add({ id: uid(), name, target, deadline, createdAt: Date.now() });
export const depositToGoal = (goalId: string, amount: number) => db.deposits.add({ id: uid(), goalId, amount, date: todayISO(), createdAt: Date.now() });
export const deleteGoal = (id: string) =>
  db.transaction('rw', db.goals, db.deposits, async () => {
    await db.goals.update(id, { deleted: 1 });
    await db.deposits.where('goalId').equals(id).modify({ deleted: 1 });
  });

export const COOL_MS = 48 * 3600 * 1000;
export const addWish = (name: string, price: number, categoryId?: string) =>
  db.wishes.add({ id: uid(), name, price, categoryId, addedAt: Date.now(), coolUntil: Date.now() + COOL_MS, status: 'waiting' });
export const resolveWish = (id: string, status: 'bought' | 'cancelled') => db.wishes.update(id, { status, resolvedAt: Date.now() });
export const deleteWish = (id: string) => db.wishes.update(id, { deleted: 1 });

/* ---------- recurring bills ---------- */

export type RecurringInput = Omit<Recurring, 'id' | 'createdAt' | 'nextDate' | 'updatedAt' | '_dirty' | 'deleted'>;

export async function saveRecurring(r: RecurringInput, editId?: string) {
  if (editId) {
    const cur = await db.recurring.get(editId);
    // Changing the schedule restarts it from the next matching day; otherwise keep the date it was on.
    const same = cur && cur.cadence === r.cadence && cur.day === r.day;
    await db.recurring.update(editId, { ...r, nextDate: same ? cur.nextDate : firstDue(r.cadence, r.day) });
  } else await db.recurring.add({ ...r, id: uid(), nextDate: firstDue(r.cadence, r.day), createdAt: Date.now() });
}
export const deleteRecurring = (id: string) => db.recurring.update(id, { deleted: 1 });

/** Adds an expense for every bill that fell due since the app was last opened. Returns their names. */
export async function runRecurring(today = todayISO()): Promise<string[]> {
  const due = live(await db.recurring.toArray()).filter((r) => r.active !== false && r.nextDate <= today);
  const added: string[] = [];
  if (!due.length) return added;
  await db.transaction('rw', db.recurring, db.expenses, async () => {
    for (const r of due) {
      let d = r.nextDate;
      for (let i = 0; i < 24 && d <= today; i++) {
        const id = recurringExpenseId(r.id, d);
        if (!(await db.expenses.get(id))) {
          await db.expenses.add({ id, amount: r.amount, categoryId: r.categoryId, bucketId: r.bucketId, walletId: r.walletId, priority: r.priority, note: r.name, date: d, createdAt: Date.now(), recurringId: r.id });
          added.push(r.name);
        }
        d = advance(r, d);
      }
      // A very old bill skips ahead instead of adding two years of expenses.
      while (d <= today) d = advance(r, d);
      await db.recurring.update(r.id, { nextDate: d });
    }
  });
  return added;
}

/* ---------- challenges ---------- */

export type ChallengeInput = Pick<Challenge, 'name' | 'kind' | 'categoryId' | 'scope' | 'limit' | 'startDate' | 'endDate'>;
export const addChallenge = (c: ChallengeInput) => db.challenges.add({ ...c, id: uid(), status: 'active', createdAt: Date.now() });
export const deleteChallenge = (id: string) => db.challenges.update(id, { deleted: 1 });
export const settleChallenge = (id: string, status: 'won' | 'lost') => db.challenges.update(id, { status, settledAt: Date.now() });

/* ---------- wallets & categories ---------- */

export async function saveWallet(w: Omit<Wallet, 'id'> & { id?: string }) {
  const { id, updatedAt: _u, _dirty: _d, ...rest } = w;
  if (id) await db.wallets.update(id, rest);
  else await db.wallets.add({ ...rest, id: uid(), createdAt: Date.now() });
}

export async function saveCategory(c: Omit<Category, 'id'> & { id?: string }) {
  const { id, updatedAt: _u, _dirty: _d, ...rest } = c;
  if (id) await db.categories.update(id, rest);
  else await db.categories.add({ ...rest, id: uid(), createdAt: Date.now() });
}

/**
 * Fix a wallet whose balance in the app doesn't match reality. The difference is
 * applied to the wallet's starting balance. If the starting balance was split across
 * the buckets, it is re-split at the corrected amount.
 */
export async function correctWalletBalance(walletId: string, target: number, current: number) {
  const diff = target - current;
  if (!diff) return;
  await db.transaction('rw', db.wallets, db.incomes, db.allocations, db.buckets, async () => {
    const w = await db.wallets.get(walletId);
    if (!w) return;
    const opening = live(await db.incomes.where('walletId').equals(walletId).toArray()).filter((i) => i.kind === 'opening');
    if (opening.length === 0) {
      await db.wallets.update(walletId, { opening: w.opening + diff });
      return;
    }
    const total = opening.reduce((s, i) => s + i.amount, 0) + diff;
    for (const i of opening) await removeIncomeRaw(i.id);
    if (total > 0) await addIncomeRaw({ amount: total, source: 'رصيد البداية', walletId, date: opening[0].date, kind: 'opening' });
    else if (total < 0) await db.wallets.update(walletId, { opening: w.opening + total });
  });
}

export async function updateSplit(split: { needs: number; savings: number; wants: number }, presetId: PresetId | 'custom') {
  await db.transaction('rw', db.buckets, db.settings, async () => {
    await db.buckets.update('needs', { percent: split.needs });
    await db.buckets.update('savings', { percent: split.savings });
    await db.buckets.update('wants', { percent: split.wants });
    await setSetting('preset', presetId);
  });
}

/* ---------- backup ---------- */

export async function exportBackup() {
  const data: Record<string, unknown[]> = {};
  for (const t of SYNCED) data[t] = live(await db.table(t).toArray()).map(({ _dirty, updatedAt, deleted, ...r }) => r);
  return JSON.stringify({ app: 'mizan', version: 2, exportedAt: new Date().toISOString(), data });
}

/** Replaces everything on this device with the backup. Restored rows sync as new changes. */
export async function importBackup(json: string) {
  let parsed;
  try { parsed = JSON.parse(json); } catch { throw new Error('الملف ده مش نسخة احتياطية من ميزان'); }
  if (parsed?.app !== 'mizan' || !parsed.data) throw new Error('الملف ده مش نسخة احتياطية من ميزان');
  const data = convertBackup(parsed);
  await db.transaction('rw', db.tables, async () => {
    for (const t of SYNCED) {
      const table = db.table(t);
      await table.toCollection().modify({ deleted: 1 });
      const rows = data[t] ?? [];
      for (const r of rows) {
        const key = t === 'settings' ? (r as { key: string }).key : (r as { id: string }).id;
        if (await table.get(key)) await table.update(key, { ...r, deleted: 0 });
        else await table.add({ ...r });
      }
    }
  });
}

/** Wipes this device only. Data in the account (if signed in) is untouched. */
export async function resetDevice() {
  await db.transaction('rw', db.tables, async () => {
    for (const t of db.tables) await t.clear();
  });
  await clearMessages(); // Lucia's saved chats live in their own small database
  clearConsent();
}

export async function hashPin(pin: string) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('mizan:' + pin));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

export type { Priority };
