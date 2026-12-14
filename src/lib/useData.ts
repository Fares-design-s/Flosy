'use client';
import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo } from 'react';
import { db, live, type Bucket, type Category, type Expense, type Goal, type Income, type Priority, type Transfer, type Wallet, type Wish } from './db';
import { currentPeriod, DEFAULT_PERIOD, periodKey, shiftPeriod, type Period } from './money';
import { JAR_COLOR } from './theme';

const sum = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);

export function useData() {
  const raw = useLiveQuery(async () => {
    const [wallets, buckets, incomes, allocations, expenses, categories, transfers, moves, goals, deposits, wishes, recurring, challenges, settings, meta] = await Promise.all([
      db.wallets.toArray(), db.buckets.orderBy('order').toArray(), db.incomes.toArray(), db.allocations.toArray(),
      db.expenses.toArray(), db.categories.toArray(), db.transfers.toArray(), db.moves.toArray(), db.goals.toArray(),
      db.deposits.toArray(), db.wishes.toArray(), db.recurring.toArray(), db.challenges.toArray(), db.settings.toArray(), db.meta.toArray(),
    ]);
    const byAge = <T extends { createdAt?: number; name: string }>(xs: T[]) => xs.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0) || a.name.localeCompare(b.name, 'ar'));
    return {
      wallets: byAge(live(wallets)), buckets: live(buckets).map((b) => ({ ...b, color: JAR_COLOR[b.id] ?? b.color })), incomes: live(incomes), allocations: live(allocations), expenses: live(expenses),
      categories: byAge(live(categories)), transfers: live(transfers), moves: live(moves), goals: live(goals), deposits: live(deposits),
      wishes: live(wishes), recurring: live(recurring).sort((a, b) => a.nextDate.localeCompare(b.nextDate)), challenges: live(challenges), settings: live(settings), meta,
    };
  }, []);

  return useMemo(() => {
    if (!raw) return null;
    const { wallets, buckets, incomes, allocations, expenses, categories, transfers, moves, goals, deposits, wishes, settings, meta } = raw;
    const setting = Object.fromEntries(settings.map((s) => [s.key, s.value])) as Record<string, unknown>;
    const device = Object.fromEntries(meta.map((s) => [s.key, s.value])) as Record<string, unknown>;
    const period = (setting.period as Period) ?? DEFAULT_PERIOD;
    const pk = (iso: string) => periodKey(iso, period);
    const catById = new Map(categories.map((c) => [c.id, c]));
    const walletById = new Map(wallets.map((w) => [w.id, w]));
    const bucketById = new Map(buckets.map((b) => [b.id, b]));
    const incomeById = new Map(incomes.map((i) => [i.id, i]));

    const walletBalance = (w: Wallet) =>
      w.opening +
      sum(incomes.filter((i) => i.walletId === w.id)) -
      sum(expenses.filter((e) => e.walletId === w.id)) -
      transfers.filter((t) => t.fromWallet === w.id).reduce((s, t) => s + t.amount + t.fee, 0) +
      sum(transfers.filter((t) => t.toWallet === w.id));

    // Allocations whose income was deleted don't count.
    const liveAlloc = allocations.filter((a) => incomeById.has(a.incomeId));

    const bucketStats = (b: Bucket) => {
      const allocated = sum(liveAlloc.filter((a) => a.bucketId === b.id));
      const spent = sum(expenses.filter((e) => e.bucketId === b.id));
      const toGoals = b.isSavings ? sum(deposits.filter((d) => goals.some((g) => g.id === d.goalId))) : 0;
      const movedIn = sum(moves.filter((m) => m.toBucket === b.id));
      const movedOut = sum(moves.filter((m) => m.fromBucket === b.id));
      const available = allocated - spent - toGoals + movedIn - movedOut;
      return { allocated, spent, toGoals, movedIn, movedOut, available };
    };

    const periodStats = (key: string) => {
      const inc = incomes.filter((i) => i.kind !== 'opening' && pk(i.date) === key);
      const exp = expenses.filter((e) => pk(e.date) === key);
      const byBucket = buckets.map((b) => {
        const allocated = sum(liveAlloc.filter((a) => a.bucketId === b.id && pk(a.date) === key && incomeById.get(a.incomeId)?.kind !== 'opening'));
        const spent = sum(exp.filter((e) => e.bucketId === b.id)) + (b.isSavings ? sum(deposits.filter((d) => pk(d.date) === key)) : 0);
        return { bucket: b, allocated, spent };
      });
      const byCategory = new Map<string, number>();
      for (const e of exp) byCategory.set(e.categoryId, (byCategory.get(e.categoryId) ?? 0) + e.amount);
      const bySource = new Map<string, number>();
      for (const i of inc) bySource.set(i.source, (bySource.get(i.source) ?? 0) + i.amount);
      const byPriority = ([1, 2, 3, 4] as Priority[]).map((p) => ({ p, amount: sum(exp.filter((e) => e.priority === p)) }));
      return {
        income: sum(inc), spent: sum(exp), incomes: inc, expenses: exp, byBucket, byPriority,
        byCategory: [...byCategory.entries()].map(([id, amount]) => ({ id, category: catById.get(id), amount })).sort((a, b) => b.amount - a.amount),
        bySource: [...bySource.entries()].map(([source, amount]) => ({ source, amount })).sort((a, b) => b.amount - a.amount),
      };
    };

    const goalSaved = (g: Goal) => sum(deposits.filter((d) => d.goalId === g.id));
    const loans = sum(moves.filter((m) => m.kind === 'loan')) - sum(moves.filter((m) => m.kind === 'repay'));

    const lastIncome = [...incomes].filter((i) => i.kind !== 'opening').sort((a, b) => b.createdAt - a.createdAt)[0];
    const lastIncomeSplit = lastIncome ? liveAlloc.filter((a) => a.incomeId === lastIncome.id) : [];

    type Row = { kind: 'income'; item: Income; date: string; ts: number } | { kind: 'expense'; item: Expense; date: string; ts: number } | { kind: 'transfer'; item: Transfer; date: string; ts: number };
    const activity: Row[] = [
      ...incomes.map((i) => ({ kind: 'income' as const, item: i, date: i.date, ts: i.createdAt })),
      ...expenses.map((e) => ({ kind: 'expense' as const, item: e, date: e.date, ts: e.createdAt })),
      ...transfers.map((t) => ({ kind: 'transfer' as const, item: t, date: t.date, ts: t.createdAt })),
    ].sort((a, b) => (a.date === b.date ? b.ts - a.ts : a.date < b.date ? 1 : -1));

    const cp = currentPeriod(period);
    return {
      ...raw, setting, device, period, pk, catById, walletById, bucketById,
      activeWallets: wallets.filter((w) => !w.archived),
      activeCategories: categories.filter((c) => !c.archived),
      walletBalance, bucketStats, periodStats, goalSaved, loans, lastIncome, lastIncomeSplit, activity,
      totalBalance: wallets.reduce((s, w) => s + walletBalance(w), 0),
      thisPeriod: periodStats(cp), prevPeriod: periodStats(shiftPeriod(cp, -1, period)), currentPeriod: cp,
      waitingWishes: wishes.filter((w) => w.status === 'waiting').sort((a, b) => a.coolUntil - b.coolUntil),
      savedByWishlist: wishes.filter((w) => w.status === 'cancelled').reduce((s, w) => s + w.price, 0),
    };
  }, [raw]);
}

export type Data = NonNullable<ReturnType<typeof useData>>;
export type { Category, Wish };
