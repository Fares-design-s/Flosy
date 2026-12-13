'use client';
import { useSyncExternalStore } from 'react';
import { db, pkOf, setLocalChangeListener, SYNCED, untracked, type SyncedTable } from './db';
import { disablePush, refreshPush } from './push';
import { BackendError, getBackend, type RemoteRow, type User } from './backend';
import { clearConsent } from './lucia-privacy';
import { clearMessages } from './lucia-memory';

export type SyncStatus = 'off' | 'idle' | 'syncing' | 'offline' | 'error' | 'needs-choice';
export type SyncState = { status: SyncStatus; user: User | null; lastSync: number | null; error: string | null };

let state: SyncState = { status: 'off', user: null, lastSync: null, error: null };
const listeners = new Set<() => void>();
const set = (s: Partial<SyncState>) => { state = { ...state, ...s }; listeners.forEach((f) => f()); };
export const useSync = () => useSyncExternalStore((f) => { listeners.add(f); return () => listeners.delete(f); }, () => state, () => state);

const meta = {
  get: async <T,>(k: string) => (await db.meta.get(k))?.value as T | undefined,
  set: (k: string, v: unknown) => db.meta.put({ key: k, value: v }),
  del: (k: string) => db.meta.delete(k),
};

const PAGE = 500;
const OVERLAP_MS = 2 * 60 * 1000; // re-read the last 2 minutes so rows committed late are never missed

/* ---------- push / pull ---------- */

async function push(user: User) {
  const b = getBackend()!;
  for (const tbl of SYNCED) {
    const table = db.table(tbl);
    const pk = pkOf(tbl);
    const rows = await table.where('_dirty').equals(1).toArray();
    for (let i = 0; i < rows.length; i += PAGE) {
      const chunk = rows.slice(i, i + PAGE);
      await b.push(user, chunk.map((r): RemoteRow => {
        const { _dirty, ...data } = r;
        return { tbl, id: String(r[pk]), data, deleted: !!r.deleted, client_ts: r.updatedAt ?? Date.now() };
      }));
      // Clear the flag only where the row hasn't changed again while we were pushing.
      await untracked([table], async () => {
        for (const r of chunk) {
          const cur = await table.get(r[pk]);
          if (cur && cur.updatedAt === r.updatedAt) await table.update(r[pk], { _dirty: 0 });
        }
      }, 'sync');
    }
  }
}

async function pull() {
  const b = getBackend()!;
  const cursor = await meta.get<string>('syncCursor');
  // Postgres sends microseconds; trim to milliseconds so every browser can parse it.
  const t = cursor ? Date.parse(cursor.replace(/(\.\d{3})\d+/, '$1')) : NaN;
  const since = cursor ? (Number.isNaN(t) ? cursor : new Date(t - OVERLAP_MS).toISOString()) : null;
  const rows: RemoteRow[] = [];
  for (let offset = 0; ; offset += PAGE) {
    const page = await b.pull(since, offset, PAGE);
    rows.push(...page);
    if (page.length < PAGE) break;
  }
  if (!rows.length) return 0;
  const tables = SYNCED.map((t) => db.table(t));
  let applied = 0;
  await untracked(tables, async () => {
    for (const r of rows) {
      if (!(SYNCED as readonly string[]).includes(r.tbl)) continue;
      const tbl = r.tbl as SyncedTable;
      const table = db.table(tbl);
      const local = await table.get(r.id);
      // A newer change made on this device and not pushed yet wins.
      if (local && local._dirty === 1 && (local.updatedAt ?? 0) > r.client_ts) continue;
      if (local && local.updatedAt === r.client_ts && local._dirty !== 1) continue; // already have it
      await table.put({ ...r.data, [pkOf(tbl)]: r.id, updatedAt: r.client_ts, _dirty: 0, deleted: r.deleted ? 1 : 0 });
      applied++;
    }
  });
  const newest = rows.reduce((m, r) => (r.updated_at && r.updated_at > m ? r.updated_at : m), cursor ?? '');
  if (newest) await meta.set('syncCursor', newest);
  return applied;
}

/* ---------- running a sync ---------- */

let running: Promise<void> | null = null;
let again = false;

export async function syncNow() {
  if (!state.user || state.status === 'needs-choice') return;
  if (running) { again = true; return running; }
  running = (async () => {
    set({ status: 'syncing', error: null });
    try {
      do {
        again = false;
        await push(state.user!);
        await pull();
      } while (again);
      set({ status: 'idle', lastSync: Date.now(), error: null });
      await meta.set('lastSync', Date.now());
    } catch (e) {
      const offline = (e instanceof BackendError && e.code === 'network') || (typeof navigator !== 'undefined' && !navigator.onLine);
      set({ status: offline ? 'offline' : 'error', error: offline ? null : String((e as Error).message ?? e) });
    } finally {
      running = null;
    }
  })();
  return running;
}

let timer: ReturnType<typeof setTimeout> | null = null;
function schedule(ms = 2500) {
  if (!state.user) return;
  if (timer) clearTimeout(timer);
  timer = setTimeout(() => { timer = null; syncNow(); }, ms);
}

let started = false;
/** Call once when the app opens. */
export async function startSync() {
  const b = getBackend();
  if (!b || started) return;
  started = true;
  setLocalChangeListener(() => schedule());
  window.addEventListener('online', () => schedule(500));
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') schedule(300); });
  setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 60_000);
  const user = await b.getUser().catch(() => null);
  const linked = await meta.get<string>('syncUser');
  const lastSync = (await meta.get<number>('lastSync')) ?? null;
  if (user && linked === user.id) {
    set({ user, status: 'idle', lastSync });
    syncNow();
    refreshPush(user.id).catch((e) => console.warn('push', e));
  } else if (user) {
    await afterSignIn(user);
  } else {
    set({ status: 'off', user: null });
  }
}

/* ---------- accounts ---------- */

async function localHasData() {
  const n = await Promise.all([db.incomes.count(), db.expenses.count(), db.wallets.count(), db.goals.count()]);
  return n.some((x) => x > 0);
}

async function wipeLocal() {
  await untracked(SYNCED.map((t) => db.table(t)), async () => { for (const t of SYNCED) await db.table(t).clear(); });
}

async function markAllDirty() {
  await untracked(SYNCED.map((t) => db.table(t)), async () => {
    for (const t of SYNCED) await db.table(t).toCollection().modify((r: { _dirty?: number; updatedAt?: number }) => { r._dirty = 1; r.updatedAt = r.updatedAt ?? Date.now(); });
  }, 'sync');
}

async function link(user: User) {
  await meta.set('syncUser', user.id);
  await meta.del('syncCursor');
  set({ user, status: 'idle' });
}

/** Decide what to do the first time this device signs in to an account. */
async function afterSignIn(user: User) {
  const b = getBackend()!;
  const linked = await meta.get<string>('syncUser');
  if (linked === user.id) { set({ user, status: 'idle' }); return syncNow(); }
  const [remote, local] = await Promise.all([b.count(), localHasData()]);
  if (!local) { await wipeLocal(); await link(user); return syncNow(); }
  if (remote === 0) { await markAllDirty(); await link(user); return syncNow(); }
  set({ user, status: 'needs-choice' });
}

/** Both the account and this device have data: keep the account's, or add this device's to it. */
export async function resolveChoice(choice: 'account' | 'merge') {
  const user = state.user;
  if (!user) return;
  if (choice === 'account') await wipeLocal(); else await markAllDirty();
  await link(user);
  await syncNow();
}

export async function signIn(email: string, password: string, mode: 'signin' | 'signup') {
  const b = getBackend();
  if (!b) throw new BackendError('other', 'sync not configured');
  if (mode === 'signup') {
    const r = await b.signUp(email, password);
    if (r.needsConfirm || !r.user) return { needsConfirm: true };
    await afterSignIn(r.user);
    return { needsConfirm: false };
  }
  const user = await b.signIn(email, password);
  await afterSignIn(user);
  return { needsConfirm: false };
}

/** Stop syncing on this device. Optionally remove this device's copy of the data. */
export async function signOut(wipe: boolean) {
  const b = getBackend();
  if (state.user && !wipe) await syncNow();
  await disablePush(); // while still signed in, so the server forgets this device
  clearConsent(); // Lucia's outside-AI consent belongs to the account
  await b?.signOut();
  await meta.del('syncUser'); await meta.del('syncCursor'); await meta.del('lastSync');
  if (wipe) { await wipeLocal(); await clearMessages(); }
  set({ status: 'off', user: null, lastSync: null, error: null });
}

export function errorText(e: unknown) {
  const code = e instanceof BackendError ? e.code : 'other';
  return {
    invalid: 'الإيميل أو الباسورد غلط',
    exists: 'الإيميل ده عليه حساب بالفعل. سجّل دخول بدل ما تعمل حساب جديد.',
    confirm: 'لازم تأكد الإيميل الأول من الرسالة اللي وصلتك',
    weak: 'الباسورد ضعيف. خليه 6 حروف أو أرقام على الأقل.',
    network: 'مفيش اتصال بالنت. جرّب تاني.',
    other: 'حصلت مشكلة. جرّب تاني بعد شوية.',
  }[code];
}
