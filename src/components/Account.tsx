'use client';
import { useState } from 'react';
import { errorText, resolveChoice, signIn, signOut, syncNow, useSync } from '@/lib/sync';
import { syncAvailable } from '@/lib/backend';
import { Button, Card, Field, Icon, inputCls, Sheet } from './ui';
import { toast } from './Toast';
import { ask } from './Confirm';
import { play } from '@/lib/sound';

/** Email + password form for signing in or creating an account. */
export function AuthForm({ initialMode = 'signin', onDone }: { initialMode?: 'signin' | 'signup'; onDone?: () => void }) {
  const [mode, setMode] = useState<'signin' | 'signup'>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; ok?: boolean } | null>(null);
  const valid = /\S+@\S+\.\S+/.test(email) && password.length >= 6;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!valid || busy) return;
    setBusy(true); setMsg(null);
    try {
      const r = await signIn(email.trim(), password, mode);
      if (r.needsConfirm) setMsg({ ok: true, text: 'بعتنالك رسالة على الإيميل. افتحها واضغط على رابط التأكيد، وبعدين ارجع سجّل دخول.' });
      else { toast(mode === 'signup' ? 'اتعمل الحساب' : 'اتسجل الدخول'); onDone?.(); }
    } catch (err) {
      setMsg({ text: errorText(err) });
      play('warn');
    } finally { setBusy(false); }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-1 p-1 rounded-2xl bg-panel2 border border-line" role="tablist" aria-label="نوع الدخول">
        {([['signin', 'عندي حساب'], ['signup', 'حساب جديد']] as const).map(([k, l]) => (
          <button key={k} type="button" role="tab" aria-selected={mode === k} onClick={() => { setMode(k); setMsg(null); }}
            className={`min-h-10 rounded-xl text-sm font-semibold cursor-pointer ${mode === k ? 'bg-raise text-ink' : 'text-mute'}`}>{l}</button>
        ))}
      </div>
      <Field label="الإيميل"><input type="email" autoComplete="email" dir="ltr" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" className={inputCls + ' text-left'} /></Field>
      <Field label="الباسورد" hint={mode === 'signup' ? '6 حروف أو أرقام على الأقل' : undefined}>
        <input type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} dir="ltr" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls + ' text-left'} />
      </Field>
      {msg && <p role="status" className={`text-sm ${msg.ok ? 'text-accent' : 'text-danger'}`}>{msg.text}</p>}
      <Button type="submit" variant="primary" disabled={!valid || busy}>{busy ? 'لحظة…' : mode === 'signup' ? 'اعمل الحساب' : 'سجّل دخول'}</Button>
    </form>
  );
}

/** Shown when both this device and the account already have data. */
export function ChoiceDialog() {
  const s = useSync();
  const [busy, setBusy] = useState(false);
  if (s.status !== 'needs-choice') return null;
  const go = async (c: 'account' | 'merge') => { setBusy(true); await resolveChoice(c); setBusy(false); toast('اتزامنت البيانات'); };
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-5 fade-in bg-black/60" role="alertdialog" aria-modal="true" aria-label="الحساب والجهاز فيهم بيانات">
      <div className="w-full max-w-md rounded-3xl bg-panel border border-line p-6 flex flex-col gap-4 sheet-in">
        <h2 className="text-xl font-bold">الحساب فيه بيانات، والجهاز ده كمان</h2>
        <p className="text-sm text-mute leading-relaxed">لو الجهاز ده عليه نفس البيانات اللي في الحساب (مثلًا استرجعتها من نسخة احتياطية)، اختار الأولى.</p>
        <button type="button" disabled={busy} onClick={() => go('account')} className="text-right rounded-2xl border border-accent bg-accent/5 p-4 cursor-pointer disabled:opacity-50">
          <div className="font-semibold">استخدم بيانات الحساب</div>
          <div className="text-sm text-mute mt-1">اللي على الجهاز ده هيتشال ويتبدل باللي في الحساب. الأنسب في أغلب الأحوال.</div>
        </button>
        <button type="button" disabled={busy} onClick={() => go('merge')} className="text-right rounded-2xl border border-line2 p-4 cursor-pointer hover:bg-raise disabled:opacity-50">
          <div className="font-semibold">ضيف بيانات الجهاز ده للحساب</div>
          <div className="text-sm text-mute mt-1">الاتنين هيتجمعوا مع بعض. لو نفس العمليات متسجلة في المكانين ممكن تتكرر.</div>
        </button>
      </div>
    </div>
  );
}

function ago(ts: number | null) {
  if (!ts) return 'لسه';
  const s = Math.round((Date.now() - ts) / 1000);
  if (s < 60) return 'دلوقتي';
  const m = Math.round(s / 60);
  if (m < 60) return `من ${m} دقيقة`;
  const h = Math.round(m / 60);
  return h < 24 ? `من ${h} ساعة` : `من ${Math.round(h / 24)} يوم`;
}

export const STATUS: Record<string, { text: string; color: string; icon: string }> = {
  idle: { text: 'متزامن', color: 'var(--color-accent)', icon: 'cloud' },
  syncing: { text: 'بيزامن…', color: 'var(--color-mute)', icon: 'refresh' },
  offline: { text: 'مفيش نت، هيزامن لما يرجع', color: 'var(--color-wants)', icon: 'cloudOff' },
  error: { text: 'المزامنة وقفت', color: 'var(--color-danger)', icon: 'cloudOff' },
  'needs-choice': { text: 'محتاج قرار منك', color: 'var(--color-wants)', icon: 'cloud' },
};

export function SyncCard() {
  const s = useSync();
  const [open, setOpen] = useState(false);
  if (!syncAvailable()) {
    return (
      <Card title="الحساب والمزامنة">
        <p className="text-sm text-mute">المزامنة مش متفعلة في النسخة دي. بعد ما تجهز Supabase وتحط مفاتيحه في Vercel (الخطوات في README)، هيظهر هنا تسجيل الدخول.</p>
      </Card>
    );
  }
  if (!s.user) {
    return (
      <Card title="الحساب والمزامنة">
        <p className="text-sm text-mute -mt-1">اعمل حساب عشان بياناتك تتزامن بين موبايلك واللابتوب، وتبقى محفوظة لو الموبايل ضاع. كل حساب بياناته ليه لوحده.</p>
        <Button variant="primary" onClick={() => setOpen(true)}><Icon name="user" size={18} />سجّل دخول أو اعمل حساب</Button>
        <Sheet open={open} onClose={() => setOpen(false)} title="الحساب"><AuthForm onDone={() => setOpen(false)} /></Sheet>
      </Card>
    );
  }
  const st = STATUS[s.status] ?? STATUS.idle;
  return (
    <Card title="الحساب والمزامنة">
      <div className="flex items-center justify-between gap-3">
        <div className="flex flex-col gap-1 min-w-0">
          <span className="font-semibold truncate" dir="ltr">{s.user.email}</span>
          <span className="text-sm inline-flex items-center gap-1.5" style={{ color: st.color }}><Icon name={st.icon} size={16} />{st.text}</span>
          <span className="text-xs text-mute">آخر مزامنة: {ago(s.lastSync)}</span>
        </div>
        <Button onClick={() => syncNow()} disabled={s.status === 'syncing'} ariaLabel="زامن دلوقتي"><Icon name="refresh" size={18} /></Button>
      </div>
      {s.status === 'error' && s.error && <p className="text-xs text-danger break-words" dir="ltr">{s.error}</p>}
      <Button variant="danger" onClick={async () => {
        const wipe = await ask('تسجيل الخروج هيوقف المزامنة على الجهاز ده. تمسح البيانات من على الجهاز كمان؟ (هتفضل محفوظة في حسابك)', 'أيوه، امسحها من الجهاز');
        await signOut(wipe);
        if (wipe) location.reload(); else toast('اتسجل الخروج');
      }}>تسجيل خروج</Button>
    </Card>
  );
}

/** Small status dot for the top bar / sidebar. */
export function SyncBadge({ onClick }: { onClick: () => void }) {
  const s = useSync();
  if (!s.user) return null;
  const st = STATUS[s.status] ?? STATUS.idle;
  return (
    <button type="button" onClick={onClick} aria-label={`المزامنة: ${st.text}`} title={st.text}
      className="size-11 rounded-xl flex items-center justify-center hover:bg-raise cursor-pointer" style={{ color: st.color }}>
      <span className={s.status === 'syncing' ? 'animate-spin' : ''}><Icon name={st.icon} size={20} /></span>
    </button>
  );
}
