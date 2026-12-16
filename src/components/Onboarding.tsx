'use client';
import { LogoMark } from './Logo';
import { useRef, useState } from 'react';
import type { WalletType } from '@/lib/db';
import { finishOnboarding, importBackup, PRESETS, type PresetId } from '@/lib/actions';
import { DEFAULT_PERIOD, fmt, parseAmount, type Period } from '@/lib/money';
import { PeriodChooser } from './views/Settings';
import { AuthForm } from './Account';
import { syncAvailable } from '@/lib/backend';
import { Button, Icon, inputCls, Sheet } from './ui';
import { play } from '@/lib/sound';

type W = { name: string; type: WalletType; opening: string };

export function Onboarding() {
  const [step, setStep] = useState(0);
  const [wallets, setWallets] = useState<W[]>([
    { name: 'كاش', type: 'cash', opening: '' },
    { name: 'حساب البنك', type: 'bank', opening: '' },
    { name: 'فودافون كاش', type: 'mobile', opening: '' },
  ]);
  const [preset, setPreset] = useState<PresetId>('thirds');
  const [splitOpening, setSplitOpening] = useState(true);
  const [period, setPeriod] = useState<Period>(DEFAULT_PERIOD);
  const [busy, setBusy] = useState(false);
  const [restoreErr, setRestoreErr] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [authOpen, setAuthOpen] = useState(false);
  const total = wallets.reduce((s, w) => s + parseAmount(w.opening), 0);
  const validWallets = wallets.filter((w) => w.name.trim());

  const finish = async () => {
    setBusy(true);
    await finishOnboarding({
      wallets: validWallets.map((w) => ({ name: w.name.trim(), type: w.type, opening: parseAmount(w.opening) })),
      split: PRESETS[preset], presetId: preset, splitOpening, period,
    });
    play('celebrate');
  };

  return (
    <div className="min-h-dvh flex items-center justify-center p-5">
      <div className="w-full max-w-md flex flex-col gap-6">
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-2xl bg-accent text-bg flex items-center justify-center"><LogoMark size={26} /></div>
          <span className="text-2xl font-bold">Flosy</span>
          <span className="mr-auto text-sm text-mute num">{step + 1} / 4</span>
        </div>
        <div className="flex gap-1.5">{[0, 1, 2, 3].map((i) => <div key={i} className={`h-1 flex-1 rounded-full ${i <= step ? 'bg-accent' : 'bg-line'}`} />)}</div>

        {step === 0 && (
          <div className="flex flex-col gap-5 fade-in">
            <div>
              <h1 className="text-3xl font-bold leading-snug">اعرف فلوسك رايحة فين وجاية منين</h1>
              <p className="text-mute mt-3 leading-relaxed">أي دخل بيتقسم لوحده على 3 حصص، وكل مصروف بتحدد أولويته، والحاجات اللي مش مهمة بتستنى 48 ساعة قبل ما تشتريها.</p>
            </div>
            <ul className="flex flex-col gap-3 text-sm">
              {['بياناتك على جهازك بس، من غير حساب ولا سيرفر', 'بيشتغل من غير نت', 'مجاني بالكامل'].map((t) => (
                <li key={t} className="flex items-center gap-3"><span className="size-7 rounded-full bg-accent/15 text-accent flex items-center justify-center"><Icon name="check" size={16} /></span>{t}</li>
              ))}
            </ul>
            <Button variant="primary" onClick={() => setStep(1)}>يلا نبدأ</Button>
            {syncAvailable() && <Button onClick={() => setAuthOpen(true)}><Icon name="user" size={18} />عندي حساب</Button>}
            <Button onClick={() => fileRef.current?.click()}><Icon name="upload" size={18} />عندي نسخة احتياطية</Button>
            <Sheet open={authOpen} onClose={() => setAuthOpen(false)} title="الحساب"><AuthForm onDone={() => setAuthOpen(false)} /></Sheet>
            <input ref={fileRef} type="file" hidden aria-label="اختار ملف النسخة الاحتياطية" onChange={async (e) => {
              const f = e.target.files?.[0]; e.target.value = '';
              if (!f) return;
              setRestoreErr('');
              try { await importBackup(await f.text()); } catch (err) { setRestoreErr((err as Error).message || 'الملف ده مش نسخة احتياطية من Flosy'); }
            }} />
            {restoreErr && <p role="alert" className="text-sm text-danger text-center">{restoreErr}</p>}
          </div>
        )}

        {step === 1 && (
          <div className="flex flex-col gap-5 fade-in">
            <div>
              <h1 className="text-2xl font-bold">فلوسك موجودة فين؟</h1>
              <p className="text-mute mt-2 text-sm">اكتب الرصيد اللي في كل محفظة دلوقتي. تقدر تسيبه فاضي وتعدّله بعدين.</p>
            </div>
            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-[minmax(0,1fr)_8rem_2.75rem] gap-2 text-sm text-mute px-1">
                <span>اسم المحفظة</span><span>الرصيد (ج.م)</span><span />
              </div>
              {wallets.map((w, i) => (
                <div key={i} className="grid grid-cols-[minmax(0,1fr)_8rem_2.75rem] gap-2 items-center">
                  <input aria-label="اسم المحفظة" placeholder="مثلًا: إنستاباي" value={w.name} onChange={(e) => setWallets(wallets.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} className={inputCls} />
                  <input aria-label={`رصيد ${w.name || 'المحفظة'}`} inputMode="decimal" placeholder="0" value={w.opening} onChange={(e) => setWallets(wallets.map((x, j) => (j === i ? { ...x, opening: e.target.value } : x)))} className={inputCls + ' num text-right'} />
                  <button type="button" aria-label={`حذف ${w.name || 'المحفظة'}`} onClick={() => setWallets(wallets.filter((_, j) => j !== i))} className="size-11 rounded-xl text-mute hover:text-danger hover:bg-raise flex items-center justify-center cursor-pointer"><Icon name="x" size={18} /></button>
                </div>
              ))}
              <Button variant="soft" onClick={() => setWallets([...wallets, { name: '', type: 'other', opening: '' }])}><Icon name="plus" size={18} />محفظة تانية</Button>
            </div>
            {total > 0 && (
              <label className="flex items-start gap-3 rounded-2xl bg-panel border border-line p-4 cursor-pointer">
                <input type="checkbox" checked={splitOpening} onChange={(e) => setSplitOpening(e.target.checked)} className="mt-1 size-5 accent-[#F4BE38]" />
                <span className="text-sm"><b>قسّم رصيدي الحالي (<span className="num">{fmt(total)}</span> ج.م) على الحصص كمان</b><br /><span className="text-mute">لو شلتها، الحصص هتبدأ من صفر وتتملي من الدخل الجاي بس.</span></span>
              </label>
            )}
            <div className="flex gap-3">
              <Button onClick={() => setStep(0)}>رجوع</Button>
              <Button variant="primary" className="flex-1" disabled={validWallets.length === 0} onClick={() => setStep(2)}>التالي</Button>
            </div>
          </div>
        )}

        {step === 2 && (
          <div className="flex flex-col gap-5 fade-in">
            <div>
              <h1 className="text-2xl font-bold">دخلك بييجي إمتى؟</h1>
              <p className="text-mute mt-2 text-sm">لو بتقبض كل أسبوع، الداشبورد والتقارير هتتحسب أسبوع بأسبوع. وأي دخل بيتقسم على الحصص أول ما تسجله في الحالتين.</p>
            </div>
            <PeriodChooser value={period} onChange={setPeriod} />
            <div className="flex gap-3">
              <Button onClick={() => setStep(1)}>رجوع</Button>
              <Button variant="primary" className="flex-1" onClick={() => setStep(3)}>التالي</Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="flex flex-col gap-5 fade-in">
            <div>
              <h1 className="text-2xl font-bold">هنقسم الدخل إزاي؟</h1>
              <p className="text-mute mt-2 text-sm">تقدر تغيّر النسب بعدين من الإعدادات.</p>
            </div>
            <div className="flex flex-col gap-2">
              {(Object.keys(PRESETS) as PresetId[]).map((k) => {
                const p = PRESETS[k];
                return (
                  <button key={k} type="button" onClick={() => setPreset(k)} aria-pressed={preset === k}
                    className={`text-right rounded-2xl border p-4 flex flex-col gap-3 cursor-pointer transition ${preset === k ? 'border-accent bg-accent/5' : 'border-line2 hover:bg-raise'}`}>
                    <div className="flex justify-between items-center"><span className="font-semibold">{p.name}</span>{k === 'thirds' && <span className="text-xs text-accent">مقترح</span>}</div>
                    <div className="text-sm text-mute">{p.desc}</div>
                    <div className="flex h-2 rounded-full overflow-hidden gap-0.5"><div style={{ flex: p.needs, background: '#EDDA5E' }} /><div style={{ flex: p.savings, background: '#94BA2E' }} /><div style={{ flex: p.wants, background: '#F39A3D' }} /></div>
                    <div className="flex justify-between text-xs text-mute"><span>أساسيات <span className="num">{p.needs}%</span></span><span>ادخار <span className="num">{p.savings}%</span></span><span>حياة <span className="num">{p.wants}%</span></span></div>
                  </button>
                );
              })}
            </div>
            <div className="flex gap-3">
              <Button onClick={() => setStep(2)}>رجوع</Button>
              <Button variant="primary" className="flex-1" disabled={busy} onClick={finish}>ابدأ استخدم Flosy</Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

