// Flosy: دالة الإشعارات. اسم الدالة في Supabase لازم يبقى: mizan-notify
// واقفل خيار "Verify JWT" ليها (الدالة بتتحقق من كل طلب بنفسها).
//
// Actions (POST body):
//   {action:"key"}             public push key, used by the app when turning notifications on
//   {action:"test", endpoint}  send a test notification to the signed-in person's device
//   {action:"run"}             send what is due (called by cron with the x-mizan-cron password)
import { createClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const URL_ = Deno.env.get('SUPABASE_URL')!;
const secretKey = () => {
  try { const k = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}'); if (k.default) return k.default as string; } catch { /* older projects */ }
  return Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
};
const db = createClient(URL_, secretKey(), { auth: { persistSession: false, autoRefreshToken: false } });

const PUSH_HOSTS = /^https:\/\/(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)\//;
const allowed = (endpoint: string) => {
  const test = Deno.env.get('MIZAN_TEST_PUSH_PREFIX'); // only set in automated tests
  return PUSH_HOSTS.test(endpoint) || (!!test && endpoint.startsWith(test));
};

type Sub = { endpoint: string; user_id: string; p256dh: string; auth: string; tz: string; prefs: Record<string, boolean>; checked_at: string | null };
type Note = { key: string; title: string; body: string; url: string; skipIf?: string };
// deno-lint-ignore no-explicit-any
type Row = any;

/* ---------- config ---------- */

async function config(key: string): Promise<string | null> {
  const { data, error } = await db.from('mizan_config').select('value').eq('key', key).maybeSingle();
  if (error) throw new Error('run supabase/notifications.sql first: ' + error.message);
  return data?.value ?? null;
}

/** The push key pair is created the first time and then kept. */
async function vapid(): Promise<{ publicKey: string; privateKey: string }> {
  let saved = await config('vapid');
  if (!saved) {
    const { error } = await db.from('mizan_config').upsert({ key: 'vapid', value: JSON.stringify(webpush.generateVAPIDKeys()) }, { onConflict: 'key', ignoreDuplicates: true });
    if (error) throw new Error(error.message);
    saved = await config('vapid');
  }
  return JSON.parse(saved!);
}

/* ---------- sending ---------- */

/** true = delivered to the push service, false = try again later. Dead devices are removed. */
async function send(sub: Sub, note: Note): Promise<boolean> {
  if (!allowed(sub.endpoint)) return false;
  const keys = await vapid();
  const req = webpush.generateRequestDetails(
    { endpoint: sub.endpoint, keys: { p256dh: sub.p256dh, auth: sub.auth } },
    JSON.stringify({ title: note.title, body: note.body, url: note.url, tag: note.key }),
    { vapidDetails: { subject: URL_.startsWith('https://') ? URL_ : 'https://supabase.com', ...keys }, TTL: 6 * 3600, urgency: 'normal' },
  );
  const headers = Object.fromEntries(Object.entries(req.headers).filter(([k]) => k.toLowerCase() !== 'content-length').map(([k, v]) => [k, String(v)]));
  const res = await fetch(req.endpoint, { method: 'POST', headers, body: req.body ? new Uint8Array(req.body) : undefined, redirect: 'manual', signal: AbortSignal.timeout(10_000) });
  await res.body?.cancel();
  if (res.status === 404 || res.status === 410) await db.from('mizan_push').delete().eq('endpoint', sub.endpoint);
  if (!res.ok) console.warn('push failed', res.status, new URL(sub.endpoint).host);
  return res.ok;
}

/* ---------- dates in the person's time zone ---------- */

function localNow(tz: string) {
  let f: Intl.DateTimeFormat;
  const opts: Intl.DateTimeFormatOptions = { year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' };
  try { f = new Intl.DateTimeFormat('en-CA', { ...opts, timeZone: tz }); } catch { f = new Intl.DateTimeFormat('en-CA', { ...opts, timeZone: 'Africa/Cairo' }); }
  const now = Deno.env.get('MIZAN_TEST_NOW'); // only set in automated tests
  const p = Object.fromEntries(f.formatToParts(now ? new Date(now) : new Date()).map((x) => [x.type, x.value]));
  return { today: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), ms: now ? Date.parse(now) : Date.now() };
}

type Period = { type: 'month' } | { type: 'week'; startDay: number };
const weekday = (iso: string) => new Date(iso + 'T12:00:00Z').getUTCDay();
function periodKey(iso: string, p: Period) {
  if (p.type !== 'week') return iso.slice(0, 7);
  const d = new Date(iso + 'T12:00:00Z');
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() - p.startDay + 7) % 7));
  return d.toISOString().slice(0, 10);
}

/* ---------- what is due ---------- */

async function records(userId: string, tables: string[]): Promise<Record<string, Row[]>> {
  const out: Record<string, Row[]> = Object.fromEntries(tables.map((t) => [t, []]));
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('mizan_records').select('tbl,data').eq('user_id', userId).in('tbl', tables).eq('deleted', false)
      .order('tbl').order('id').range(from, from + 999);
    if (error) throw new Error(error.message);
    for (const r of data ?? []) out[r.tbl].push(r.data);
    if ((data?.length ?? 0) < 1000) return out;
  }
}

const sum = (xs: Row[]) => xs.reduce((s, x) => s + (Number(x.amount) || 0), 0);
const periodOf = (settings: Row[]): Period => settings.find((s) => s.key === 'period')?.value ?? { type: 'month' };

/** Same rule as the app: 80% of the period's money spent, or nothing left. Never the savings jar. */
function jarNotes(d: Record<string, Row[]>, today: string): Note[] {
  const P = periodOf(d.settings);
  const cp = periodKey(today, P);
  const inNow = (r: Row) => periodKey(r.date, P) === cp;
  const incomes = new Set(d.incomes.map((i) => i.id));
  const notes: Note[] = [];
  for (const b of d.buckets) {
    if (b.isSavings) continue;
    const spentRows = d.expenses.filter((e) => e.bucketId === b.id);
    const available = sum(d.allocations.filter((a) => a.bucketId === b.id && incomes.has(a.incomeId))) - sum(spentRows)
      + sum(d.moves.filter((m) => m.toBucket === b.id)) - sum(d.moves.filter((m) => m.fromBucket === b.id));
    const spent = sum(spentRows.filter(inNow));
    if (spent <= 0) continue; // nothing spent from it this period, nothing new to say
    const swept = sum(d.moves.filter((m) => m.fromBucket === b.id && m.kind === 'sweep' && inNow(m)));
    const cap = available + spent + swept;
    const empty = available < 0 || (available === 0 && swept === 0);
    const warn = !empty && (cap > 0 ? spent / cap : 1) >= 0.8;
    const emptyKey = `jar:${b.id}:${cp}:empty`;
    // No amounts: notifications show on the lock screen.
    if (empty) notes.push({ key: emptyKey, title: `حصة ${b.name} خلصت`, body: 'افتح Flosy وشوف هتغطيها إزاي.', url: './#buckets' });
    if (warn) notes.push({ key: `jar:${b.id}:${cp}:warn`, skipIf: emptyKey, title: `حصة ${b.name} قربت تخلص`, body: 'صرفت أكتر من 80% منها. خلّي بالك من اللي جاي.', url: './#buckets' });
  }
  return notes;
}

const shiftISO = (iso: string, n: number) => { const d = new Date(iso + 'T12:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

/** Bills charged tomorrow. Worked out from the schedule (not the saved next date), which only moves when the app is opened. */
function recurringNotes(rows: Row[], today: string): Note[] {
  const tomorrow = shiftISO(today, 1);
  return rows.filter((r) => r.active !== false && (r.cadence === 'weekly' ? weekday(tomorrow) === r.day : Number(tomorrow.slice(8)) === Math.min(28, r.day)))
    // A bill made today for tomorrow still counts; one made for today does not.
    .map((r) => ({ key: `rec:${r.id}:${tomorrow}`, title: 'بكرة ميعاد مصروف متكرر', body: `"${String(r.name).slice(0, 60)}" هيتسجل بكرة. جهّز الفلوس.`, url: './#buckets' }));
}

async function dueFor(sub: Sub, sent: Set<string>): Promise<Note[]> {
  const { today, hour, ms } = localNow(sub.tz);
  const on = (k: string) => sub.prefs?.[k] !== false;
  const notes: Note[] = [];
  const awake = hour >= 9 && hour < 23;
  if (!awake) return notes;

  if (on('wishes')) {
    const { wishes } = await records(sub.user_id, ['wishes']);
    for (const w of wishes) {
      // Ready now, and not so long ago that it is old news.
      if (w.status !== 'waiting' || w.coolUntil > ms || ms - w.coolUntil > 3 * 864e5) continue;
      notes.push({ key: `wish:${w.id}`, title: 'الـ 48 ساعة خلصت', body: `لسه عايز "${String(w.name).slice(0, 60)}"؟`, url: './#goals' });
    }
  }

  // Jars are only looked at when something changed since the last look.
  if (on('jars')) {
    let q = db.from('mizan_records').select('id', { count: 'exact', head: true }).eq('user_id', sub.user_id);
    if (sub.checked_at) q = q.gt('updated_at', sub.checked_at);
    const { count, error } = await q;
    if (error) throw new Error(error.message);
    if (count) notes.push(...jarNotes(await records(sub.user_id, ['buckets', 'incomes', 'allocations', 'expenses', 'moves', 'settings']), today));
  }

  if (on('recurring')) {
    const { recurring } = await records(sub.user_id, ['recurring']);
    notes.push(...recurringNotes(recurring, today));
  }

  // First day of a new period: the summary of the one that just ended is ready.
  if (on('summary') && hour < 14 && !sent.has(`sum:${today}`)) {
    const d = await records(sub.user_id, ['settings', 'incomes', 'expenses']);
    const P = periodOf(d.settings);
    const isFirst = P.type === 'week' ? weekday(today) === P.startDay : today.endsWith('-01');
    const prev = periodKey(shiftISO(today, -1), P);
    const hadActivity = [...d.incomes.filter((i) => i.kind !== 'opening'), ...d.expenses].some((r) => periodKey(r.date, P) === prev);
    if (isFirst && hadActivity) {
      notes.push({ key: `sum:${today}`, title: P.type === 'week' ? 'ملخص الأسبوع اللي فات جاهز' : 'ملخص الشهر اللي فات جاهز', body: 'شوف صرفت إزاي وحوّشت كام.', url: './#summary' });
    }
  }

  const payTime = on('payday') && hour >= 10 && hour < 14;
  const dailyTime = on('daily') && hour >= 21;
  if (payTime && !sent.has(`pay:${today}`)) {
    const d = await records(sub.user_id, ['settings', 'incomes']);
    const P = periodOf(d.settings);
    const isPayday = P.type === 'week' ? weekday(today) === P.startDay : today.endsWith('-01');
    if (isPayday && !d.incomes.some((i) => i.kind !== 'opening' && i.date === today)) {
      notes.push({ key: `pay:${today}`, title: P.type === 'week' ? 'يوم القبض' : 'أول الشهر', body: 'لما دخلك يوصل، سجّله عشان يتقسم على الحصص.', url: './' });
    }
  }
  if (dailyTime && !sent.has(`day:${today}`)) {
    const d = await records(sub.user_id, ['incomes', 'expenses']);
    if (![...d.incomes, ...d.expenses].some((r) => r.date === today && r.kind !== 'opening')) {
      notes.push({ key: `day:${today}`, title: 'صرفت حاجة النهارده؟', body: 'سجّلها في دقيقة قبل ما تنساها.', url: './#add-expense' });
    }
  }
  return notes;
}

async function run() {
  let sent = 0, failed = 0;
  const subs: Sub[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('mizan_push').select('*').order('endpoint').range(from, from + 999);
    if (error) throw new Error(error.message);
    subs.push(...(data as Sub[]));
    if ((data?.length ?? 0) < 1000) break;
  }
  for (const sub of subs) {
    try {
      const started = new Date(Date.now() - 2 * 60_000).toISOString(); // overlap, in case the clocks differ a little
      const { data: log, error } = await db.from('mizan_push_sent').select('key').eq('endpoint', sub.endpoint).order('sent_at', { ascending: false }).limit(500);
      if (error) throw new Error(error.message);
      const done = new Set((log ?? []).map((r) => r.key as string));
      const notes = await dueFor(sub, done);
      let retry = false;
      for (const note of notes) {
        if (done.has(note.key) || (note.skipIf && done.has(note.skipIf))) continue;
        // Claim it first, so two runs at the same time can't both send it.
        const claim = await db.from('mizan_push_sent').insert({ endpoint: sub.endpoint, key: note.key });
        if (claim.error) continue;
        const ok = await send(sub, note).catch((e) => { console.warn('push error', String(e)); return false; });
        if (ok) { sent++; done.add(note.key); } else { failed++; retry = true; await db.from('mizan_push_sent').delete().eq('endpoint', sub.endpoint).eq('key', note.key); }
      }
      const { hour } = localNow(sub.tz);
      if (!retry && hour >= 9 && hour < 23) await db.from('mizan_push').update({ checked_at: started }).eq('endpoint', sub.endpoint);
    } catch (e) {
      failed++;
      console.error('device failed', String(e));
    }
  }
  return { devices: subs.length, sent, failed };
}

/* ---------- HTTP ---------- */

const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'authorization, apikey, content-type, x-client-info',
  'access-control-allow-methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...CORS, 'content-type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
  if (req.method !== 'POST') return json({ error: 'POST only' }, 405);
  try {
    const body = await req.json().catch(() => ({}));

    if (body.action === 'key') {
      // Remember our own address so the scheduled job knows where to call.
      const name = new URL(req.url).pathname.split('/').filter(Boolean).pop() ?? 'mizan-notify';
      const { publicKey } = await vapid();
      const { error } = await db.from('mizan_config').upsert({ key: 'fn_url', value: `${URL_}/functions/v1/${name}` });
      if (error) throw new Error(error.message);
      return json({ publicKey });
    }

    if (body.action === 'run') {
      const secret = await config('cron_secret');
      if (!secret || req.headers.get('x-mizan-cron') !== secret) return json({ error: 'not allowed' }, 401);
      return json(await run());
    }

    // A manual notification to one person's devices (for checking things). Same password as the scheduled job.
    if (body.action === 'ping') {
      const secret = await config('cron_secret');
      if (!secret || req.headers.get('x-mizan-cron') !== secret) return json({ error: 'not allowed' }, 401);
      const email = String(body.email ?? '').trim().toLowerCase();
      if (!email) return json({ error: 'email is required' }, 400);
      const { data: list, error: lerr } = await db.auth.admin.listUsers({ page: 1, perPage: 1000 });
      if (lerr) throw new Error(lerr.message);
      const user = list.users.find((u) => (u.email ?? '').toLowerCase() === email);
      if (!user) return json({ error: 'no such user' }, 404);
      const { data: subs, error } = await db.from('mizan_push').select('*').eq('user_id', user.id);
      if (error) throw new Error(error.message);
      let sent = 0, failed = 0;
      for (const sub of (subs ?? []) as Sub[]) {
        try {
          const ok = await send(sub, { key: `ping:${Date.now()}`, title: String(body.title ?? 'Flosy').slice(0, 80), body: String(body.body ?? 'إشعار تجربة من Supabase').slice(0, 200), url: './' });
          if (ok) sent++; else failed++;
        } catch { failed++; }
      }
      return json({ devices: subs?.length ?? 0, sent, failed });
    }

    // One announcement to every registered device. Without `confirm: true` it only counts them.
    if (body.action === 'broadcast') {
      const secret = await config('cron_secret');
      if (!secret || req.headers.get('x-mizan-cron') !== secret) return json({ error: 'not allowed' }, 401);
      const title = String(body.title ?? '').trim().slice(0, 80);
      const text = String(body.body ?? '').trim().slice(0, 200);
      if (!title || !text) return json({ error: 'title and body are required' }, 400);
      const { data: subs, error } = await db.from('mizan_push').select('*');
      if (error) throw new Error(error.message);
      const all = (subs ?? []) as Sub[];
      const users = new Set(all.map((s) => (s as unknown as { user_id: string }).user_id)).size;
      if (body.confirm !== true) return json({ dry_run: true, devices: all.length, users, title, body: text });
      const id = String(body.id ?? Date.now());
      let sent = 0, failed = 0;
      for (const sub of all) {
        try {
          const ok = await send(sub, { key: `broadcast:${id}`, title, body: text, url: './' });
          if (ok) sent++; else failed++;
        } catch { failed++; }
      }
      return json({ devices: all.length, users, sent, failed });
    }

    if (body.action === 'test') {
      const token = (req.headers.get('authorization') ?? '').replace(/^Bearer /i, '');
      const { data: { user } } = await db.auth.getUser(token);
      if (!user) return json({ error: 'not signed in' }, 401);
      const { data: sub } = await db.from('mizan_push').select('*').eq('endpoint', String(body.endpoint)).eq('user_id', user.id).maybeSingle();
      if (!sub) return json({ error: 'device not registered' }, 404);
      const ok = await send(sub as Sub, { key: 'test', title: 'Flosy', body: 'الإشعارات شغالة على الجهاز ده.', url: './' });
      return json({ ok }, ok ? 200 : 502);
    }

    return json({ error: 'unknown action' }, 400);
  } catch (e) {
    console.error(e);
    return json({ error: 'server error' }, 500);
  }
});
