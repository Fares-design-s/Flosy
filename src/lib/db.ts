import Dexie, { type Table, type Transaction } from 'dexie';

/**
 * All money values are integer piasters (1 EGP = 100).
 *
 * Every synced row has a string id, an `updatedAt` timestamp and a `_dirty` flag (1 = changed on
 * this device and not pushed yet). Rows are never hard-deleted: `deleted: 1` hides them and lets the
 * deletion reach other devices.
 */

export type Priority = 1 | 2 | 3 | 4;
export type WalletType = 'cash' | 'bank' | 'mobile' | 'other';

interface Synced { updatedAt?: number; _dirty?: 0 | 1; deleted?: 0 | 1 }

export interface Wallet extends Synced { id: string; name: string; type: WalletType; opening: number; archived?: boolean; createdAt?: number }
export interface Bucket extends Synced { id: string; name: string; percent: number; color: string; order: number; isSavings?: boolean }
export interface Income extends Synced { id: string; amount: number; source: string; walletId: string; date: string; note?: string; kind: 'normal' | 'opening'; createdAt: number; /** Operation number from a wallet message, so the same message isn't logged twice. */ ref?: string }
export interface Allocation extends Synced { id: string; incomeId: string; bucketId: string; amount: number; date: string }
export interface Expense extends Synced { id: string; amount: number; categoryId: string; bucketId: string; walletId: string; priority: Priority; note?: string; date: string; createdAt: number; /** Set when bought from the wishlist after the 48-hour wait. */ fromWish?: string; /** Set when the app added it from a recurring bill. */ recurringId?: string; ref?: string }
export interface Category extends Synced { id: string; name: string; bucketId: string; priority: Priority; archived?: boolean; createdAt?: number }
export interface Transfer extends Synced { id: string; fromWallet: string; toWallet: string; amount: number; fee: number; date: string; note?: string; createdAt: number; ref?: string }
export interface BucketMove extends Synced { id: string; fromBucket: string; toBucket: string; amount: number; date: string; /** 'move' = a plain transfer between jars (any direction, no repayment owed). */ kind: 'cover' | 'loan' | 'repay' | 'sweep' | 'move'; createdAt: number }
export interface Goal extends Synced { id: string; name: string; target: number; deadline?: string; createdAt: number; done?: boolean }
export interface GoalDeposit extends Synced { id: string; goalId: string; amount: number; date: string; createdAt: number }
export interface Wish extends Synced { id: string; name: string; price: number; categoryId?: string; addedAt: number; coolUntil: number; status: 'waiting' | 'bought' | 'cancelled'; resolvedAt?: number }
/** A bill that repeats (rent, subscriptions…). The app adds the expense by itself on each due date. */
export interface Recurring extends Synced { id: string; name: string; amount: number; categoryId: string; bucketId: string; walletId: string; priority: Priority; cadence: 'monthly' | 'weekly'; /** day of month (1-28) or weekday (0-6) */ day: number; /** next date an expense will be added */ nextDate: string; active?: boolean; createdAt: number }
/** A small challenge: spend nothing on something, or stay under a cap, between two dates. */
export interface Challenge extends Synced { id: string; name: string; kind: 'nospend' | 'cap'; categoryId?: string; /** with no category: 'p4' = the "neither important nor urgent" purchases, otherwise everything */ scope?: 'p4' | 'all'; limit?: number; startDate: string; endDate: string; status: 'active' | 'won' | 'lost'; createdAt: number; settledAt?: number }
/** Synced app settings (split preset, income period, onboarding done). */
export interface Setting extends Synced { key: string; value: unknown }
/** Device-only values (PIN, last backup, sync cursor). Never synced. */
export interface Meta { key: string; value: unknown }

export class MizanDB extends Dexie {
  wallets!: Table<Wallet, string>;
  buckets!: Table<Bucket, string>;
  incomes!: Table<Income, string>;
  allocations!: Table<Allocation, string>;
  expenses!: Table<Expense, string>;
  categories!: Table<Category, string>;
  transfers!: Table<Transfer, string>;
  moves!: Table<BucketMove, string>;
  goals!: Table<Goal, string>;
  deposits!: Table<GoalDeposit, string>;
  wishes!: Table<Wish, string>;
  recurring!: Table<Recurring, string>;
  challenges!: Table<Challenge, string>;
  settings!: Table<Setting, string>;
  meta!: Table<Meta, string>;

  constructor() {
    super('mizan-v2');
    this.version(1).stores({
      wallets: 'id, _dirty',
      buckets: 'id, order, _dirty',
      incomes: 'id, date, walletId, _dirty',
      allocations: 'id, incomeId, bucketId, date, _dirty',
      expenses: 'id, date, bucketId, categoryId, walletId, _dirty',
      categories: 'id, bucketId, _dirty',
      transfers: 'id, date, _dirty',
      moves: 'id, date, _dirty',
      goals: 'id, _dirty',
      deposits: 'id, goalId, date, _dirty',
      wishes: 'id, status, _dirty',
      settings: 'key, _dirty',
      meta: 'key',
    });
    this.version(2).stores({ recurring: 'id, nextDate, _dirty', challenges: 'id, status, _dirty' });
  }
}

export const db = new MizanDB();

export const SYNCED = ['wallets', 'buckets', 'incomes', 'allocations', 'expenses', 'categories', 'transfers', 'moves', 'goals', 'deposits', 'wishes', 'recurring', 'challenges', 'settings'] as const;
export type SyncedTable = (typeof SYNCED)[number];
export const pkOf = (tbl: SyncedTable) => (tbl === 'settings' ? 'key' : 'id');

export function uid() {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80;
  const h = Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/* ---------- change tracking ---------- */

type Tagged = Transaction & { __source?: 'remote' | 'sync' };
let onLocalChange: () => void = () => {};
export const setLocalChangeListener = (f: () => void) => { onLocalChange = f; };

/** Run writes that come from the server (or the sync engine) without marking rows dirty. */
export function untracked<T>(tables: Table[], fn: () => Promise<T>, source: 'remote' | 'sync' = 'remote') {
  return db.transaction('rw', tables, async (tx) => { (tx as Tagged).__source = source; return fn(); });
}

for (const name of SYNCED) {
  const t = db.table(name);
  t.hook('creating', function (_pk, obj, tx) {
    if ((tx as Tagged).__source) return;
    obj.updatedAt = Date.now();
    obj._dirty = 1;
    onLocalChange();
  });
  t.hook('updating', function (mods, _pk, _obj, tx) {
    if ((tx as Tagged).__source) return undefined;
    onLocalChange();
    return { updatedAt: Date.now(), _dirty: 1 };
  });
}

export const live = <T extends Synced>(rows: T[]) => rows.filter((r) => !r.deleted);
