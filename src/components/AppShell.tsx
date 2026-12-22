'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useData } from '@/lib/useData';
import { Icon } from './ui';
import { QuickAdd, type QuickAddInit } from './QuickAdd';
import { toast, Toaster } from './Toast';
import { celebrate, ConfettiHost } from './Confetti';
import { LivingBackground } from './LivingBackground';
import { Pointer } from './Pointer';
import { setCalm } from '@/lib/motion';
import { ConfirmHost } from './Confirm';
import { Onboarding } from './Onboarding';
import { LockScreen } from './LockScreen';
import { Dashboard } from './views/Dashboard';
import { Activity } from './views/Activity';
import { Buckets } from './views/Buckets';
import { Goals } from './views/Goals';
import { Reports } from './views/Reports';
import { Settings } from './views/Settings';
import { fmt, todayISO } from '@/lib/money';
import { installTapSound, setMuted } from '@/lib/sound';
import { daysText, jarUsage, pctText, LEVEL_RANK, streak, type JarLevel } from '@/lib/insights';
import { getMeta, setMeta, runRecurring, settleChallenge, ensureNewCategories } from '@/lib/actions';
import { settleable } from '@/lib/plans';
import { SummarySheet } from './Plans';
import { SmsImport } from './SmsImport';
import { LogoMark } from './Logo';
import { applyTheme, watchTheme, resolve, setMode, useThemeMode } from '@/lib/themeMode';
import { migrateOldDb } from '@/lib/migrate';
import { startSync } from '@/lib/sync';
import { ChoiceDialog, SyncBadge } from './Account';

/** Light/dark switch, one tap. "Auto" (follow the device) stays available in Settings. */
function ThemeToggle({ withLabel }: { withLabel?: boolean }) {
  const mode = useThemeMode();
  const dark = resolve(mode) === 'dark';
  return (
    <button type="button" onClick={() => setMode(dark ? 'light' : 'dark')} aria-label={dark ? 'غيّر للثيم الفاتح' : 'غيّر للثيم الغامق'}
      className={withLabel ? 'group flex items-center gap-3 min-h-11 px-3.5 rounded-xl text-[15px] text-mute hover:text-ink hover:bg-raise/60 cursor-pointer transition-colors w-full' : 'size-11 rounded-xl flex items-center justify-center text-mute cursor-pointer'}>
      <Icon name={dark ? 'sun' : 'moon'} size={withLabel ? 19 : 22} />{withLabel && (dark ? 'ثيم فاتح' : 'ثيم غامق')}
    </button>
  );
}

export type View = 'home' | 'activity' | 'buckets' | 'goals' | 'reports' | 'settings';
const NAV: { id: View; label: string; icon: string }[] = [
  { id: 'home', label: 'الرئيسية', icon: 'home' },
  { id: 'activity', label: 'العمليات', icon: 'list' },
  { id: 'buckets', label: 'الحصص', icon: 'jars' },
  { id: 'goals', label: 'الأهداف والرغبات', icon: 'target' },
  { id: 'reports', label: 'التقارير', icon: 'chart' },
  { id: 'settings', label: 'الإعدادات', icon: 'gear' },
];
const isView = (v: string): v is View => NAV.some((n) => n.id === v);

export function AppShell() {
  const data = useData();
  const [view, setView] = useState<View>('home');
  const [add, setAdd] = useState<QuickAddInit | null>(null);
  const [unlocked, setUnlocked] = useState(false);
  const [ready, setReady] = useState(false);
  const [summary, setSummary] = useState(false);
  const [sms, setSms] = useState<string | null>(null);

  useEffect(() => { migrateOldDb().catch((e) => console.warn('migration', e)).finally(() => { setReady(true); startSync().catch((e) => console.warn('sync', e)); }); }, []);

  useEffect(() => { applyTheme(); return watchTheme(); }, []);

  // Lucia was removed: clear what she left on this device (her saved chats and settings).
  useEffect(() => {
    try { ['mizan-lucia', 'mizan-lucia-ai', 'mizan-lucia-sug'].forEach((k) => localStorage.removeItem(k)); sessionStorage.removeItem('lucia-hello'); indexedDB.deleteDatabase('mizan-lucia'); } catch { /* ignore */ }
  }, []);

  // A message shared to the app from the phone's messages app, or the "from a message" buttons.
  useEffect(() => {
    const q = new URLSearchParams(location.search);
    const shared = [q.get('title'), q.get('text'), q.get('url')].filter(Boolean).join('\n\n');
    if (shared) { setSms(shared); history.replaceState(null, '', location.pathname + location.hash); }
    const open = () => setSms('');
    const sum = () => setSummary(true);
    window.addEventListener('mizan-sms', open);
    window.addEventListener('mizan-summary', sum);
    return () => { window.removeEventListener('mizan-sms', open); window.removeEventListener('mizan-summary', sum); };
  }, []);

  useEffect(() => {
    const read = () => {
      const h = location.hash.slice(1);
      if (h === 'summary') { history.replaceState(null, '', location.pathname); setSummary(true); setView('home'); return; }
      if (h === 'add-expense') { history.replaceState(null, '', location.pathname); setAdd({ mode: 'expense' }); setView('home'); return; }
      setView(isView(h) ? h : 'home'); window.scrollTo(0, 0);
    };
    read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV === 'production' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
    // A tapped notification, while the app is already open.
    const onMessage = (e: MessageEvent) => { if (e.data?.type === 'mizan-open') location.hash = e.data.hash; };
    navigator.serviceWorker?.addEventListener('message', onMessage);
    return () => navigator.serviceWorker?.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => installTapSound(), []);
  const muted = !!data?.device.soundMuted;
  useEffect(() => { setMuted(muted); }, [muted]);
  const calm = !!data?.device.calmMotion;
  useEffect(() => { setCalm(calm); }, [calm]);

  const active = !!data?.setting.onboarded && (!data.device.pinHash || unlocked);

  // Warn when a jar crosses 80% or runs out (only on changes, not when the app opens).
  const levels = useRef<Map<string, JarLevel> | null>(null);
  useEffect(() => {
    if (!data || !active) return;
    const now = new Map(data.buckets.filter((b) => !b.isSavings).map((b) => [b.id, jarUsage(data, b)] as const));
    const prev = levels.current;
    levels.current = new Map([...now].map(([id, u]) => [id, u.level]));
    if (!prev) return;
    for (const [id, u] of now) {
      if (LEVEL_RANK[u.level] <= LEVEL_RANK[prev.get(id) ?? 'ok']) continue;
      const name = data.bucketById.get(id)?.name ?? '';
      // A short delay so it comes after the "saved" message instead of on top of it.
      setTimeout(() => {
        if (u.level === 'warn') toast(`حصة ${name} قربت تخلص`, 'warn', `صرفت ${pctText(Math.round(u.usage * 100))} منها، وفاضل فيها ${fmt(u.available)} ج.م`);
        else toast(`حصة ${name} خلصت`, 'danger', u.available < 0 ? `بقت بالسالب ${fmt(Math.abs(u.available))} ج.م` : 'أي مصروف جاي منها هيحتاج تغطية من حصة تانية');
      }, 450);
    }
  }, [data, active]);

  // Bills that fell due since the app was last open become expenses; challenges that ended get their result.
  useEffect(() => {
    if (!active) return;
    ensureNewCategories().catch(() => {});
    const run = async () => {
      const names = await runRecurring();
      if (names.length) toast(names.length === 1 ? `اتسجل ${names[0]}` : `اتسجلوا ${names.length} مصروفات متكررة`, 'ok', names.length > 1 ? names.slice(0, 3).join('، ') : 'مصروف متكرر');
    };
    run().catch((e) => console.warn('recurring', e));
    const onVis = () => { if (document.visibilityState === 'visible') run().catch(() => {}); };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [active]);

  const settling = useRef(false);
  useEffect(() => {
    if (!data || !active || settling.current) return;
    const todo = settleable(data);
    if (!todo.length) return;
    settling.current = true;
    (async () => {
      for (const { c, status } of todo) await settleChallenge(c.id, status);
      const won = todo.filter((t) => t.status === 'won'), lost = todo.filter((t) => t.status === 'lost');
      setTimeout(() => {
        if (won.length) { toast(won.length === 1 ? `كسبت تحدي "${won[0].c.name}"` : `كسبت ${won.length} تحديات`, 'party', 'التزامك بيفرق. كمّل'); celebrate(); }
        else if (lost.length) toast(`التحدي "${lost[0].c.name}" فاتك`, 'warn', 'ماتزعلش، ابدأ واحد جديد');
      }, 600);
    })().finally(() => { settling.current = false; });
  }, [data, active]);

  // Celebrate streak milestones once per streak.
  const streakChecked = useRef(false);
  useEffect(() => {
    if (!data || !active || streakChecked.current) return;
    streakChecked.current = true;
    const s = streak(data);
    if (!s.reached) return;
    const key = `${s.runStart}:${s.reached}`;
    getMeta<string>('streakCelebrated', '').then(async (done) => {
      if (done === key) return;
      await setMeta('streakCelebrated', key);
      setTimeout(() => { toast(`${daysText(s.reached!)} ملتزم!`, 'party', 'ماشتريتش ولا حاجة لا مهمة ولا ضرورية من غير ما تستنى. كمّل كده'); celebrate(); }, 700);
    });
  }, [data, active]);

  const go = useCallback((v: View) => { location.hash = v === 'home' ? '' : v; if (v === 'home') setView('home'); }, []);
  const openAdd = useCallback((i: QuickAddInit) => setAdd(i), []);

  if (!data || !ready) return <div className="min-h-dvh flex items-center justify-center text-mute">...</div>;
  if (!data.setting.onboarded) return <><LivingBackground /><div className="relative z-[1]"><Onboarding /></div><ChoiceDialog /><ConfirmHost /><Toaster /><ConfettiHost /><Pointer /></>;
  if (data.device.pinHash && !unlocked) return <><LivingBackground /><div className="relative z-[1]"><LockScreen pinHash={data.device.pinHash as string} onUnlock={() => setUnlocked(true)} /></div><Pointer /></>;

  const last = data.device.lastBackup as string | undefined;
  const daysSinceBackup = last ? Math.floor((Date.parse(todayISO()) - Date.parse(last)) / 864e5) : 999;
  const firstUse = Math.min(Date.now(), ...data.activity.map((r) => r.ts));
  const usedForAWeek = Date.now() - firstUse >= 7 * 864e5;
  const needBackup = usedForAWeek && data.activity.length >= 10 && daysSinceBackup >= 7 && view === 'home';

  return (
    <>
    <LivingBackground />
    <div className="relative z-[1] min-h-dvh flex flex-col md:flex-row">
      {/* Sidebar (desktop) */}
      <nav aria-label="القائمة الرئيسية" className="hidden md:flex w-60 shrink-0 flex-col gap-7 p-5 border-l border-line sticky top-0 h-dvh bg-bg/70 backdrop-blur-md">
        <div className="flex items-center gap-3 px-1">
          <div className="float-slow size-10 rounded-xl bg-accent text-bg flex items-center justify-center shadow-[0_8px_24px_-8px_#F4BE38]"><LogoMark size={24} /></div>
          <span className="text-2xl font-bold">Flosy</span>
        </div>
        <div className="flex flex-col gap-1">
          {NAV.map((n) => {
            const on = view === n.id;
            return (
              <a key={n.id} href={n.id === 'home' ? '#' : `#${n.id}`} onClick={(e) => { e.preventDefault(); go(n.id); }} aria-current={on ? 'page' : undefined}
                className={`group relative flex items-center gap-3 min-h-11 px-3.5 rounded-xl text-[15px] transition-colors ${on ? 'bg-accent/12 text-ink font-semibold' : 'text-mute hover:text-ink hover:bg-raise/60'}`}>
                <span aria-hidden="true" className={`absolute right-0 top-2 bottom-2 w-1 rounded-full bg-accent transition-all duration-300 ${on ? 'opacity-100' : 'opacity-0 scale-y-0'}`} />
                <span className={`transition-transform duration-300 group-hover:-translate-y-0.5 group-hover:scale-110 ${on ? 'text-accent' : ''}`}><Icon name={n.icon} size={19} /></span>{n.label}
              </a>
            );
          })}
        </div>
        <div className="mt-auto flex flex-col gap-1"><ThemeToggle withLabel /><div className="-mb-4"><SyncBadge onClick={() => go('settings')} /></div></div>
        <div className="rounded-2xl surface border border-line p-4 flex flex-col gap-2">
          <div className="text-[13px] text-mute">نظام التقسيم</div>
          <div className="flex h-2 rounded-full overflow-hidden gap-0.5">{data.buckets.map((b) => <div key={b.id} style={{ flex: b.percent, background: b.color }} />)}</div>
          <div className="num text-[13px] text-mute">{data.buckets.map((b) => b.percent).join(' / ')}</div>
        </div>
      </nav>

      {/* Top bar (mobile) */}
      <div className="md:hidden sticky top-0 z-30 bg-bg/75 backdrop-blur-md border-b border-line flex items-center justify-between px-4 h-14">
        <a href="#" onClick={(e) => { e.preventDefault(); go('home'); }} className="flex items-center gap-2.5">
          <span className="float-slow size-8 rounded-lg bg-accent text-bg flex items-center justify-center shadow-[0_6px_18px_-6px_#F4BE38]"><LogoMark size={19} /></span>
          <span className="text-lg font-bold">Flosy</span>
        </a>
        <div className="flex gap-1">
          <SyncBadge onClick={() => go('settings')} />
          <ThemeToggle />
          <a href="#buckets" aria-label="الحصص" className={`size-11 rounded-xl flex items-center justify-center ${view === 'buckets' ? 'bg-raise text-ink' : 'text-mute'}`}><Icon name="jars" /></a>
          <a href="#settings" aria-label="الإعدادات" className={`size-11 rounded-xl flex items-center justify-center ${view === 'settings' ? 'bg-raise text-ink' : 'text-mute'}`}><Icon name="gear" /></a>
        </div>
      </div>

      <main className="flex-1 min-w-0 w-full max-w-[1240px] mx-auto px-4 md:px-8 pt-5 md:pt-7 pb-28 md:pb-12">
        {needBackup && (
          <a href="#settings" className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-(color:--t-wln) bg-(color:--t-wbg) px-4 py-3 text-sm">
            <span>{last ? `عدّى ${daysSinceBackup} يوم من آخر نسخة احتياطية` : 'لسه ماخدتش نسخة احتياطية من بياناتك'}</span>
            <span className="text-wants font-semibold shrink-0">خد نسخة</span>
          </a>
        )}
        <div key={view} className="contents">
        {view === 'home' && <Dashboard data={data} openAdd={openAdd} go={go} openSummary={() => setSummary(true)} />}
        {view === 'activity' && <Activity data={data} openAdd={openAdd} />}
        {view === 'buckets' && <Buckets data={data} go={go} />}
        {view === 'goals' && <Goals data={data} openAdd={openAdd} />}
        {view === 'reports' && <Reports data={data} />}
        {view === 'settings' && <Settings data={data} />}
        </div>
      </main>

      {/* Floating add (desktop, non-home) */}
      <button type="button" aria-label="إضافة سريعة" onClick={() => setAdd({ mode: 'expense' })} data-magnetic=""
        className="group halo hidden md:flex fixed bottom-8 left-8 size-14 rounded-2xl bg-accent text-bg items-center justify-center shadow-[0_12px_32px_-8px_#F4BE38aa] hover:brightness-110 cursor-pointer z-30"><span className="transition-transform duration-300 group-hover:rotate-90"><Icon name="plus" size={26} stroke={2.5} /></span></button>

      {/* Bottom nav (mobile) */}
      <nav aria-label="التنقل" className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-panel/80 backdrop-blur-lg border-t border-line safe-bottom">
        <div className="grid grid-cols-5 items-center h-16">
          {(['home', 'activity', null, 'goals', 'reports'] as (View | null)[]).map((id) => id === null ? (
            <div key="add" className="flex justify-center">
              <button type="button" aria-label="إضافة سريعة" onClick={() => setAdd({ mode: 'expense' })} className="halo -mt-7 size-14 rounded-2xl bg-accent text-bg flex items-center justify-center shadow-[0_10px_28px_-6px_#F4BE38aa] active:scale-95 transition cursor-pointer"><Icon name="plus" size={26} stroke={2.5} /></button>
            </div>
          ) : (() => {
            const n = NAV.find((x) => x.id === id)!;
            return (
              <a key={id} href={id === 'home' ? '#' : `#${id}`} onClick={(e) => { e.preventDefault(); go(id); }} aria-current={view === id ? 'page' : undefined}
                className={`relative flex flex-col items-center gap-1 text-[11px] transition-colors ${view === id ? 'text-accent font-semibold' : 'text-mute'}`}>
                <span aria-hidden="true" className={`absolute -top-2 h-1 rounded-full bg-accent transition-all duration-300 ${view === id ? 'w-6 opacity-100' : 'w-0 opacity-0'}`} />
                <span className={`transition-transform duration-300 ${view === id ? '-translate-y-0.5 scale-110' : ''}`}><Icon name={n.icon} size={21} /></span>{id === 'goals' ? 'الأهداف' : n.label}
              </a>
            );
          })())}
        </div>
      </nav>

      <SmsImport data={data} text={sms} onClose={() => setSms(null)} />
      <SummarySheet data={data} open={summary} onClose={() => setSummary(false)} />
      <QuickAdd init={add} onClose={() => setAdd(null)} data={data} />
      <ChoiceDialog />
      <ConfirmHost />
      <Toaster />
      <ConfettiHost />
    </div>
    <Pointer />
    </>
  );
}
