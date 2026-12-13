'use client';
/**
 * The device side of Lucia's outside AI. It only talks to our own Supabase function `lucia-ai`,
 * which holds the provider key as a server secret and calls the provider. No key is ever in the app.
 *
 * Every chat request passes aiAllowed() first, so withdrawing consent (or signing out) stops them at once.
 */
import { supabaseClient } from './backend';
import { aiAllowed, CONSENT_VERSION, sanitize, type AIContext } from './lucia-privacy';

export type AIStatus = { enabled: boolean; provider: string; consent: boolean; used: number; limit: number };
export type AIErrorCode = 'unavailable' | 'signed-out' | 'no-consent' | 'disabled' | 'limit' | 'busy' | 'too-fast' | 'offline' | 'bad-reply' | 'error';
export class AIError extends Error { constructor(public code: AIErrorCode) { super(code); } }

/** The app was built with a server (Supabase) it can reach. */
export const aiAvailable = () => !!supabaseClient() || !!process.env.NEXT_PUBLIC_TEST_BACKEND;

const SERVER_CODES: Record<string, AIErrorCode> = {
  'not signed in': 'signed-out', 'no-consent': 'no-consent', disabled: 'disabled', 'limit-user': 'limit', 'limit-total': 'limit',
  'too-fast': 'too-fast', 'provider-busy': 'busy', 'provider-down': 'busy', 'bad-reply': 'bad-reply', 'bad-input': 'error',
};

function late<T>(p: Promise<T>, seconds: number): Promise<T> {
  let t: ReturnType<typeof setTimeout>;
  return Promise.race([p, new Promise<never>((_, no) => { t = setTimeout(() => no(new AIError('busy')), seconds * 1000); })]).finally(() => clearTimeout(t));
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new AIError('offline');
  const sb = supabaseClient();
  if (sb) {
    const { data: s } = await sb.auth.getSession();
    if (!s.session) throw new AIError('signed-out');
    let res: { data: unknown; error: unknown };
    try { res = await late(sb.functions.invoke('lucia-ai', { body }), 25); } catch (e) { throw e instanceof AIError ? e : new AIError('offline'); }
    if (res.error) {
      const err = res.error as { name?: string; context?: unknown };
      if (err.name === 'FunctionsFetchError') throw new AIError('offline');
      let code = '';
      try { code = (await (err.context as Response).json())?.error ?? ''; } catch { /* no body */ }
      throw new AIError(SERVER_CODES[code] ?? 'error');
    }
    return res.data as T;
  }
  // Builds made for automated tests talk to a local fake server instead.
  const test = process.env.NEXT_PUBLIC_TEST_BACKEND;
  if (test) {
    let token: string | null = null; try { token = localStorage.getItem('mizan-test-auth'); } catch { /* ignore */ }
    if (!token) throw new AIError('signed-out');
    let res: Response;
    try { res = await late(fetch(test + '/lucia-ai', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + token }, body: JSON.stringify(body) }), 25); }
    catch (e) { throw e instanceof AIError ? e : new AIError('offline'); }
    const json = await res.json().catch(() => ({}));
    if (!res.ok) throw new AIError(SERVER_CODES[json.error] ?? 'error');
    return json as T;
  }
  throw new AIError('unavailable');
}

/** What the server says: is a provider set up, does this account have consent on record, today's use. */
export const aiStatus = () => call<AIStatus>({ action: 'status' });

/** Records consent on the server (the server refuses chat without it). */
export const aiConsent = () => call<AIStatus>({ action: 'consent', version: CONSENT_VERSION });

/** Withdraws consent on the server. The device has already stopped sending before this is called. */
export const aiRevoke = () => call<{ ok: boolean }>({ action: 'revoke' });

/** One general (non-money) message to the outside AI. Throws AIError; the caller falls back to a local answer. */
export async function askAI(message: string, ctx: AIContext, userId: string | null | undefined): Promise<{ reply: string; used: number; limit: number }> {
  if (!aiAllowed(userId)) throw new AIError('no-consent');
  const clean = sanitize(message);
  if (!clean) throw new AIError('error');
  return call({ action: 'chat', message: clean, history: ctx.history.map((h) => ({ role: h.role, text: sanitize(h.text, 500) })), version: CONSENT_VERSION });
}

export function aiErrorText(code: AIErrorCode): string {
  return {
    unavailable: 'المحادثة الحرة مش متاحة في النسخة دي.',
    'signed-out': 'المحادثة الحرة محتاجة تسجّل دخول بحساب ميزان الأول (من الإعدادات).',
    'no-consent': 'المحادثة الحرة مقفولة. تقدر تفعّلها من الإعدادات.',
    disabled: 'المحادثة الحرة لسه مش متفعّلة على السيرفر.',
    limit: 'خلّصنا رسايل المحادثة الحرة لليوم 🌙 بكرة نكمّل. أسئلة فلوسك شغالة عادي.',
    busy: 'الخدمة مشغولة دلوقتي. جرّب كمان شوية. أسئلة فلوسك شغالة عادي.',
    'too-fast': 'استنى ثانيتين وابعت تاني.',
    offline: 'مفيش نت دلوقتي. أسئلة فلوسك شغالة عادي من غير نت.',
    'bad-reply': 'ماعرفتش أرد على دي كويس. جرّب تسألها بشكل تاني.',
    error: 'حصلت مشكلة. جرّب تاني بعد شوية.',
  }[code];
}
