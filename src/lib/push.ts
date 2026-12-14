'use client';
/**
 * Push notifications that arrive while the app is closed. The server side is
 * supabase/functions/mizan-notify; this file only registers (or removes) this device.
 */
import { db } from './db';
import { supabaseClient } from './backend';

export const PUSH_TYPES = [
  { id: 'jars', label: 'تحذير الحصص', hint: 'لما حصة توصل 80% أو تخلص' },
  { id: 'wishes', label: 'قائمة الرغبات', hint: 'لما الـ 48 ساعة تخلص على حاجة' },
  { id: 'payday', label: 'يوم القبض', hint: 'الساعة 10 الصبح لو لسه ماسجلتش الدخل' },
  { id: 'daily', label: 'تفكير يومي', hint: 'الساعة 9 بالليل لو ماسجلتش حاجة النهارده' },
  { id: 'recurring', label: 'مصروفات متكررة', hint: 'قبل ميعاد أي مصروف متكرر بيوم' },
  { id: 'summary', label: 'ملخص الفترة', hint: 'أول يوم في الأسبوع أو الشهر الجديد' },
] as const;
export type PushType = (typeof PUSH_TYPES)[number]['id'];
export type PushPrefs = Record<PushType, boolean>;
export type PushInfo = { endpoint: string; userId: string; prefs: PushPrefs };

export const ALL_ON: PushPrefs = { jars: true, wishes: true, payday: true, daily: true, recurring: true, summary: true };

export type PushSupport = 'ok' | 'ios-install' | 'unsupported';
export function pushSupport(): PushSupport {
  const ios = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  if (ios && !standalone) return 'ios-install';
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window ? 'ok' : 'unsupported';
}

export class PushError extends Error {}
const DENIED = 'الإشعارات مقفولة من إعدادات المتصفح أو الموبايل. اسمح بيها لميزان وجرّب تاني.';
const SERVER = 'السيرفر لسه مش جاهز للإشعارات. راجع خطوات الإعداد في Supabase، واتأكد إن النت شغال.';

/** A browser or network step that never answers must not leave the card waiting forever. */
async function step<T>(name: string, p: PromiseLike<T>, seconds = 20): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  const late = new Promise<never>((_, no) => { timer = setTimeout(() => no(new PushError(`وقفت عند: ${name} (مفيش رد بعد ${seconds} ثانية)`)), seconds * 1000); });
  try { return await Promise.race([p, late]); }
  catch (e) {
    if (e instanceof PushError) throw e;
    throw new PushError(`وقفت عند: ${name} (${(e as Error)?.name}: ${(e as Error)?.message})`);
  } finally { clearTimeout(timer!); }
}

async function call<T>(body: Record<string, unknown>): Promise<T> {
  const sb = supabaseClient();
  if (!sb) throw new PushError(SERVER);
  const { data, error } = await step('الاتصال بدالة mizan-notify', sb.functions.invoke('mizan-notify', { body }));
  if (error) {
    const status = (error as { context?: { status?: number } }).context?.status;
    throw new PushError(`${SERVER} (الدالة${status ? `: ${status}` : ': مفيش رد'})`);
  }
  return data as T;
}

async function registration() {
  const reg = await step('قراءة خدمة الخلفية', navigator.serviceWorker.getRegistration());
  if (!reg) await step('تسجيل خدمة الخلفية', navigator.serviceWorker.register('./sw.js'));
  return step('تشغيل خدمة الخلفية', navigator.serviceWorker.ready);
}

const keyBytes = (b64url: string) => Uint8Array.from(atob(b64url.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (b64url.length % 4)) % 4)), (c) => c.charCodeAt(0));

async function save(sub: PushSubscription, prefs: PushPrefs) {
  const j = sub.toJSON();
  const { error } = await step('حفظ الجهاز في قاعدة البيانات', supabaseClient()!.rpc('mizan_push_save', {
    p_endpoint: sub.endpoint, p_p256dh: j.keys!.p256dh, p_auth: j.keys!.auth,
    p_tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Africa/Cairo', p_prefs: prefs,
  }));
  if (error) throw new PushError(`${SERVER} (قاعدة البيانات: ${error.message})`);
}

async function subscribe(): Promise<PushSubscription> {
  const { publicKey } = await call<{ publicKey: string }>({ action: 'key' });
  const reg = await registration();
  const key = keyBytes(publicKey);
  let sub = await step('قراءة اشتراك الإشعارات', reg.pushManager.getSubscription());
  // A subscription made with another server key can't be used.
  const old = sub?.options?.applicationServerKey;
  if (sub && old && new Uint8Array(old).join() !== key.join()) { await sub.unsubscribe(); sub = null; }
  return sub ?? step('الاشتراك في خدمة إشعارات المتصفح', reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key }), 30);
}

/** Must be called from a tap: the browser only shows the permission question then. */
export async function enablePush(userId: string, prefs: PushPrefs = ALL_ON) {
  if ((await step('إذن الإشعارات', Notification.requestPermission(), 40)) !== 'granted') throw new PushError(DENIED);
  const sub = await subscribe();
  await save(sub, prefs);
  await db.meta.put({ key: 'push', value: { endpoint: sub.endpoint, userId, prefs } satisfies PushInfo });
}

export async function setPushPrefs(info: PushInfo, prefs: PushPrefs) {
  const sub = await subscribe();
  await save(sub, prefs);
  await db.meta.put({ key: 'push', value: { ...info, endpoint: sub.endpoint, prefs } satisfies PushInfo });
}

/** On every app start: keep the server's copy of this device fresh (address and time zone can change). */
export async function refreshPush(userId: string) {
  const info = (await db.meta.get('push'))?.value as PushInfo | undefined;
  if (!info || info.userId !== userId || pushSupport() !== 'ok' || Notification.permission !== 'granted') return;
  await setPushPrefs(info, info.prefs);
}

/** Stop notifications on this device. Works offline too (the server drops dead devices itself). */
export async function disablePush() {
  const info = (await db.meta.get('push'))?.value as PushInfo | undefined;
  await db.meta.delete('push');
  if (!info) return;
  const quick = <T,>(p: PromiseLike<T>) => Promise.race([p, new Promise<void>((r) => setTimeout(r, 4000))]);
  try {
    await quick(supabaseClient()!.rpc('mizan_push_remove', { p_endpoint: info.endpoint }));
    const reg = await navigator.serviceWorker?.getRegistration();
    await (await reg?.pushManager.getSubscription())?.unsubscribe();
  } catch { /* offline: unsubscribing is enough once it happens */ }
}

export async function testPush(info: PushInfo) {
  await call({ action: 'test', endpoint: info.endpoint });
}
