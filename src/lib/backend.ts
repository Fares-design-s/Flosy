import { createClient, type SupabaseClient } from '@supabase/supabase-js';

/** One synced row as stored on the server. */
export type RemoteRow = { tbl: string; id: string; data: Record<string, unknown>; deleted: boolean; client_ts: number; updated_at?: string };
export type User = { id: string; email: string };

export interface Backend {
  getUser(): Promise<User | null>;
  signUp(email: string, password: string): Promise<{ user: User | null; needsConfirm: boolean }>;
  signIn(email: string, password: string): Promise<User>;
  signOut(): Promise<void>;
  push(user: User, rows: RemoteRow[]): Promise<void>;
  /** Rows changed after `since` (server time), oldest first. */
  pull(since: string | null, offset: number, limit: number): Promise<RemoteRow[]>;
  count(): Promise<number>;
}

export class BackendError extends Error {
  constructor(public code: 'invalid' | 'exists' | 'confirm' | 'weak' | 'network' | 'other', message: string) { super(message); }
}

/* ---------- Supabase ---------- */

const TABLE = 'mizan_records';

class SupabaseBackend implements Backend {
  sb: SupabaseClient;
  constructor(url: string, key: string) {
    this.sb = createClient(url, key, { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'mizan-auth' } });
  }
  private fail(e: { message?: string; status?: number; code?: string } | null): never {
    const msg = e?.message ?? '';
    if (/invalid login credentials/i.test(msg)) throw new BackendError('invalid', msg);
    if (/already registered|already exists/i.test(msg)) throw new BackendError('exists', msg);
    if (/not confirmed/i.test(msg)) throw new BackendError('confirm', msg);
    if (/password/i.test(msg) && /(least|weak|short)/i.test(msg)) throw new BackendError('weak', msg);
    if (/fetch|network|Failed to/i.test(msg) || e?.status === 0) throw new BackendError('network', msg);
    throw new BackendError('other', msg || 'unknown error');
  }
  async getUser() {
    const { data } = await this.sb.auth.getSession();
    const u = data.session?.user;
    return u ? { id: u.id, email: u.email ?? '' } : null;
  }
  async signUp(email: string, password: string) {
    const { data, error } = await this.sb.auth.signUp({ email, password });
    if (error) this.fail(error);
    const u = data.user;
    // With "Confirm email" on, Supabase returns a user but no session.
    return { user: u && data.session ? { id: u.id, email: u.email ?? email } : null, needsConfirm: !data.session };
  }
  async signIn(email: string, password: string) {
    const { data, error } = await this.sb.auth.signInWithPassword({ email, password });
    if (error) this.fail(error);
    return { id: data.user.id, email: data.user.email ?? email };
  }
  async signOut() { await this.sb.auth.signOut(); }
  async push(user: User, rows: RemoteRow[]) {
    const { error } = await this.sb.from(TABLE).upsert(
      rows.map((r) => ({ user_id: user.id, tbl: r.tbl, id: r.id, data: r.data, deleted: r.deleted, client_ts: r.client_ts })),
      { onConflict: 'user_id,tbl,id' },
    );
    if (error) this.fail(error);
  }
  async pull(since: string | null, offset: number, limit: number) {
    let q = this.sb.from(TABLE).select('tbl,id,data,deleted,client_ts,updated_at');
    if (since) q = q.gt('updated_at', since);
    const { data, error } = await q.order('updated_at').order('tbl').order('id').range(offset, offset + limit - 1);
    if (error) this.fail(error);
    return (data ?? []) as RemoteRow[];
  }
  async count() {
    const { count, error } = await this.sb.from(TABLE).select('id', { count: 'exact', head: true }).eq('deleted', false);
    if (error) this.fail(error);
    return count ?? 0;
  }
}

/* ---------- Local test server (only in builds made for automated tests) ---------- */

class HttpBackend implements Backend {
  constructor(private base: string) {}
  private get token() { try { return localStorage.getItem('mizan-test-auth'); } catch { return null; } }
  private async req(path: string, init?: RequestInit) {
    let res: Response;
    try {
      res = await fetch(this.base + path, { ...init, headers: { 'content-type': 'application/json', ...(this.token ? { authorization: 'Bearer ' + this.token } : {}) } });
    } catch (e) { throw new BackendError('network', String(e)); }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new BackendError(body.code ?? 'other', body.message ?? String(res.status));
    return body;
  }
  async getUser() { if (!this.token) return null; try { return (await this.req('/auth/me')).user; } catch { return null; } }
  async signUp(email: string, password: string) {
    const b = await this.req('/auth/signup', { method: 'POST', body: JSON.stringify({ email, password }) });
    localStorage.setItem('mizan-test-auth', b.token); return { user: b.user, needsConfirm: false };
  }
  async signIn(email: string, password: string) {
    const b = await this.req('/auth/signin', { method: 'POST', body: JSON.stringify({ email, password }) });
    localStorage.setItem('mizan-test-auth', b.token); return b.user;
  }
  async signOut() { localStorage.removeItem('mizan-test-auth'); }
  async push(_u: User, rows: RemoteRow[]) { await this.req('/records', { method: 'POST', body: JSON.stringify(rows) }); }
  async pull(since: string | null, offset: number, limit: number) {
    return (await this.req(`/records?since=${encodeURIComponent(since ?? '')}&offset=${offset}&limit=${limit}`)).rows;
  }
  async count() { return (await this.req('/count')).count; }
}

let instance: Backend | null | undefined;
export function getBackend(): Backend | null {
  if (instance !== undefined) return instance;
  const test = process.env.NEXT_PUBLIC_TEST_BACKEND;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  instance = test ? new HttpBackend(test) : url && key ? new SupabaseBackend(url, key) : null;
  return instance;
}
/** The Supabase client itself (push notifications use it). Null when sync isn't set up. */
export const supabaseClient = () => { const b = getBackend(); return b instanceof SupabaseBackend ? b.sb : null; };
export const syncAvailable = () => !!(process.env.NEXT_PUBLIC_TEST_BACKEND || (process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY));
