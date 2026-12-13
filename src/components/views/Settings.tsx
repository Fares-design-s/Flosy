'use client';
import { setMode, useThemeMode, type ThemeMode } from '@/lib/themeMode';
import { setLuciaOn, useLuciaOn } from '@/lib/lucia';
import { LuciaAvatar } from '../LuciaAvatar';
import { LuciaPrivacyPanel } from '../LuciaPrivacySettings';
import { useEffect, useRef, useState } from 'react';
import type { Data } from '@/lib/useData';
import type { Category, Priority, Wallet, WalletType } from '@/lib/db';
import { correctWalletBalance, exportBackup, hashPin, importBackup, PRESETS, resetDevice, saveCategory, saveWallet, setMeta, setSetting, updateSplit, type PresetId } from '@/lib/actions';
import { DAYS, fmt, parseAmount, PRIORITIES, todayISO, type Period } from '@/lib/money';
import { Button, Card, Chips, Dot, Field, Icon, inputCls, Sheet, Switch } from '../ui';
import { setCalm } from '@/lib/motion';
import { toast } from '../Toast';
import { ask } from '../Confirm';
import { SyncCard } from '../Account';
import { NotifyCard } from '../NotifyCard';
import { signOut, useSync } from '@/lib/sync';
import { useInstall } from '../useInstall';
import { play, setMuted, type SoundName } from '@/lib/sound';

type WalletDraft = Omit<Wallet, 'id'> & { id?: string };
type CategoryDraft = Omit<Category, 'id'> & { id?: string };

const WTYPES: { value: WalletType; label: string }[] = [
  { value: 'cash', label: 'كاش' }, { value: 'bank', label: 'بنك' }, { value: 'mobile', label: 'محفظة موبايل' }, { value: 'other', label: 'تاني' },
];

export function Settings({ data }: { data: Data }) {
  const sync = useSync();
  return (
    <div className="stagger flex flex-col gap-5">
      <h1 className="text-2xl font-bold">الإعدادات</h1>
      <SyncCard />
      <InstallCard />
      <NotifyCard data={data} />
      <SoundCard data={data} />
      <LuciaCard />
      <ThemeCard />
      <MotionCard data={data} />
      <PeriodCard data={data} />
      <SplitCard data={data} />
      <WalletsCard data={data} />
      <CategoriesCard data={data} />
      <PinCard data={data} />
      <BackupCard data={data} />
      <Card title="مسح كل البيانات">
        <p className="text-sm text-mute">{sync.user ? 'هيسجل خروج ويمسح البيانات من على الجهاز ده بس. البيانات اللي في حسابك بتفضل زي ما هي.' : 'هيمسح كل حاجة من على الجهاز ده ويرجعك لأول خطوة. خد نسخة احتياطية الأول.'}</p>
        <Button variant="danger" onClick={async () => { if (await ask(sync.user ? 'هيسجل خروج ويمسح البيانات من على الجهاز ده بس. حسابك والبيانات اللي فيه مش هيتأثروا.' : 'متأكد؟ كل البيانات اللي على الجهاز ده هتتمسح ومش هترجع.', 'امسح كل حاجة')) { if (sync.user) await signOut(true); await resetDevice(); location.reload(); } }}>امسح كل حاجة</Button>
      </Card>
      <p className="text-xs text-mute text-center pb-4">ميزان · النسخة 2 · {sync.user ? 'بياناتك متزامنة مع حسابك' : 'بياناتك محفوظة على الجهاز ده بس'}</p>
    </div>
  );
}

function InstallCard() {
  const { canPrompt, prompt, installed, isIOS } = useInstall();
  if (installed) return null;
  return (
    <Card title="ثبّت ميزان على جهازك">
      {canPrompt ? (
        <>
          <p className="text-sm text-mute">هيبقى ليه أيقونة ويفتح في شاشة كاملة ويشتغل من غير نت.</p>
          <Button variant="primary" onClick={prompt}><Icon name="download" size={18} />ثبّت التطبيق</Button>
        </>
      ) : isIOS ? (
        <ol className="text-sm text-soft list-decimal pr-5 flex flex-col gap-1.5">
          <li>افتح الصفحة دي من Safari</li>
          <li>اضغط زرار المشاركة (المربع اللي طالع منه سهم)</li>
          <li>اختار &quot;إضافة إلى الشاشة الرئيسية&quot;</li>
        </ol>
      ) : (
        <p className="text-sm text-mute">من Chrome على الموبايل: القائمة (⋮) ← &quot;تثبيت التطبيق&quot; أو &quot;إضافة للشاشة الرئيسية&quot;. على الكمبيوتر: أيقونة التثبيت في شريط العنوان.</p>
      )}
    </Card>
  );
}

function SoundCard({ data }: { data: Data }) {
  const on = !data.device.soundMuted;
  const toggle = async () => {
    setMuted(on);
    await setMeta('soundMuted', on);
    if (!on) play('save');
  };
  const tries: [SoundName, string][] = [['save', 'حفظ'], ['income', 'دخل جديد'], ['warn', 'تنبيه'], ['celebrate', 'احتفال']];
  return (
    <Card title="الأصوات">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`size-10 rounded-xl flex items-center justify-center ${on ? 'bg-accent/15 text-accent' : 'bg-raise text-mute'}`}><Icon name={on ? 'sound' : 'mute'} size={20} /></span>
          <div className="flex flex-col">
            <span className="font-semibold">{on ? 'الأصوات شغالة' : 'الأصوات مكتومة'}</span>
            <span className="text-xs text-mute">للضغطات والحفظ والدخل والتنبيهات · للجهاز ده بس</span>
          </div>
        </div>
        <Switch on={on} onChange={toggle} label="الأصوات" />
      </div>
      {on && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-sm text-mute">جرّب:</span>
          {tries.map(([s, l]) => <Button key={s} variant="soft" className="min-h-9 px-3 text-sm" onClick={() => play(s)}>{l}</Button>)}
        </div>
      )}
      <p className="text-xs text-mute">على الآيفون الأصوات مش بتشتغل لما الموبايل يكون على الصامت.</p>
    </Card>
  );
}

function LuciaCard() {
  const on = useLuciaOn();
  return (
    <Card title="لوسيا">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3 min-w-0">
          <span className="size-12 rounded-full bg-panel2 border border-line overflow-hidden shrink-0"><LuciaAvatar mood="happy" size={48} /></span>
          <div className="flex flex-col"><span className="font-semibold">المساعدة لوسيا</span><span className="text-xs text-mute">بتعلّق على اللي بيحصل وبتجاوب عن أرقامك من جهازك.</span></div>
        </div>
        <Switch on={on} label="لوسيا" onChange={() => setLuciaOn(!on)} />
      </div>
      {on && <div className="mt-4 pt-4 border-t border-line"><LuciaPrivacyPanel /></div>}
    </Card>
  );
}

function ThemeCard() {
  const mode = useThemeMode();
  return (
    <Card title="شكل التطبيق">
      <Chips label="الثيم" value={mode} onChange={setMode} options={[{ value: 'auto' as ThemeMode, label: 'تلقائي' }, { value: 'dark' as ThemeMode, label: 'غامق' }, { value: 'light' as ThemeMode, label: 'فاتح' }]} />
      <p className="text-xs text-mute">&quot;تلقائي&quot; بيمشي على إعداد الموبايل أو اللابتوب. الاختيار للجهاز ده بس.</p>
    </Card>
  );
}

function MotionCard({ data }: { data: Data }) {
  const on = !data.device.calmMotion;
  const reduced = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  return (
    <Card title="الحركة والتأثيرات">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`size-10 rounded-xl flex items-center justify-center ${on ? 'bg-accent/15 text-accent' : 'bg-raise text-mute'}`}><Icon name="motion" size={20} /></span>
          <div className="flex flex-col">
            <span className="font-semibold">{on ? 'التأثيرات شغالة' : 'وضع هادي'}</span>
            <span className="text-xs text-mute">الخلفية المتحركة، والحصص المتعلقة، وتأثيرات الماوس · للجهاز ده بس</span>
          </div>
        </div>
        <Switch on={on} label="الحركة والتأثيرات" onChange={async () => { setCalm(on); await setMeta('calmMotion', on); }} />
      </div>
      <p className="text-xs text-mute">{reduced ? 'جهازك مضبوط على تقليل الحركة، فالتطبيق هيفضل هادي.' : 'لو الموبايل تقيل أو بتحب الهدوء، اقفلها. كل حاجة هتفضل شغالة بس من غير حركة.'}</p>
    </Card>
  );
}

function PeriodCard({ data }: { data: Data }) {
  const cur = data.period;
  const [p, setP] = useState<Period>(cur);
  const changed = JSON.stringify(p) !== JSON.stringify(cur);
  return (
    <Card title="دخلك بييجي إمتى؟">
      <p className="text-sm text-mute -mt-1">الداشبورد والتقارير بتتحسب على أساسه: شهر بشهر، أو أسبوع بأسبوع.</p>
      <PeriodChooser value={p} onChange={setP} />
      {changed && <Button variant="primary" onClick={async () => { await setSetting('period', p); toast('اتغيرت فترة الدخل'); }}>احفظ</Button>}
    </Card>
  );
}

export function PeriodChooser({ value, onChange }: { value: Period; onChange: (p: Period) => void }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-2 gap-2">
        {([['month', 'شهري', 'بقبض كل شهر'], ['week', 'أسبوعي', 'بقبض كل أسبوع']] as const).map(([k, t, d]) => (
          <button key={k} type="button" aria-pressed={value.type === k} onClick={() => onChange(k === 'month' ? { type: 'month' } : { type: 'week', startDay: value.type === 'week' ? value.startDay : 4 })}
            className={`text-right rounded-2xl border p-4 cursor-pointer transition ${value.type === k ? 'border-accent bg-accent/10 ring-1 ring-accent' : 'border-line2 hover:bg-raise'}`}>
            <div className="font-semibold flex items-center justify-between">{t}{value.type === k && <Icon name="check" size={18} className="text-accent" />}</div><div className="text-sm text-mute mt-1">{d}</div>
          </button>
        ))}
      </div>
      {value.type === 'week' && (
        <Field label="بتقبض يوم إيه؟ الأسبوع هيبدأ من اليوم ده" group>
          <Chips label="يوم القبض" value={value.startDay} onChange={(d) => onChange({ type: 'week', startDay: d })}
            options={[6, 0, 1, 2, 3, 4, 5].map((d) => ({ value: d, label: DAYS[d] }))} />
        </Field>
      )}
    </div>
  );
}

function SplitCard({ data }: { data: Data }) {
  const current = (data.setting.preset as PresetId | 'custom') ?? 'thirds';
  const pct = (id: string) => data.bucketById.get(id)?.percent ?? 0;
  const [mode, setMode] = useState<PresetId | 'custom'>(current);
  const [custom, setCustom] = useState({ needs: String(pct('needs')), savings: String(pct('savings')), wants: String(pct('wants')) });
  const nums = { needs: Number(custom.needs) || 0, savings: Number(custom.savings) || 0, wants: Number(custom.wants) || 0 };
  const total = nums.needs + nums.savings + nums.wants;
  const split = mode === 'custom' ? nums : PRESETS[mode];
  const changed = mode !== current || (mode === 'custom' && (nums.needs !== pct('needs') || nums.savings !== pct('savings') || nums.wants !== pct('wants')));
  const valid = mode !== 'custom' || total === 100;
  return (
    <Card title="نظام تقسيم الدخل">
      <p className="text-sm text-mute -mt-1">التغيير بيأثر على الدخل الجاي بس، مش اللي اتقسم قبل كده.</p>
      <div className="grid gap-2">
        {(Object.keys(PRESETS) as PresetId[]).map((k) => (
          <button key={k} type="button" onClick={() => setMode(k)} aria-pressed={mode === k}
            className={`text-right rounded-2xl border p-4 cursor-pointer transition ${mode === k ? 'border-accent bg-accent/5' : 'border-line2 hover:bg-raise'}`}>
            <div className="flex justify-between items-center"><span className="font-semibold">{PRESETS[k].name}</span><span className="text-xs text-mute">أساسيات <span className="num">{PRESETS[k].needs}</span> · ادخار <span className="num">{PRESETS[k].savings}</span> · حياة <span className="num">{PRESETS[k].wants}</span></span></div>
            <div className="text-sm text-mute mt-1">{PRESETS[k].desc}</div>
          </button>
        ))}
        <button type="button" onClick={() => setMode('custom')} aria-pressed={mode === 'custom'}
          className={`text-right rounded-2xl border p-4 cursor-pointer transition ${mode === 'custom' ? 'border-accent bg-accent/5' : 'border-line2 hover:bg-raise'}`}>
          <span className="font-semibold">نسب مخصصة</span>
        </button>
      </div>
      {mode === 'custom' && (
        <div className="grid grid-cols-3 gap-3">
          {(['needs', 'savings', 'wants'] as const).map((k) => (
            <Field key={k} label={data.bucketById.get(k)?.name ?? k}>
              <input inputMode="numeric" value={custom[k]} onChange={(e) => setCustom({ ...custom, [k]: e.target.value.replace(/\D/g, '') })} className={inputCls + ' num text-center'} />
            </Field>
          ))}
          <div className={`col-span-3 text-sm ${total === 100 ? 'text-mute' : 'text-danger'}`}>المجموع <span className="num">{total}%</span>{total !== 100 && ' · لازم يبقى 100%'}</div>
        </div>
      )}
      <div className="flex h-2.5 rounded-full overflow-hidden gap-0.5">
        <div style={{ flex: split.needs, background: '#EDDA5E' }} /><div style={{ flex: split.savings, background: '#94BA2E' }} /><div style={{ flex: split.wants, background: '#F39A3D' }} />
      </div>
      {changed && <Button variant="primary" disabled={!valid} onClick={async () => { await updateSplit(split, mode); toast('اتغير نظام التقسيم'); }}>احفظ النظام الجديد</Button>}
    </Card>
  );
}

function WalletsCard({ data }: { data: Data }) {
  const [edit, setEdit] = useState<WalletDraft | null>(null);
  return (
    <Card title="المحافظ" action={<Button onClick={() => setEdit({ name: '', type: 'cash', opening: 0 })}><Icon name="plus" size={18} />محفظة</Button>}>
      {data.wallets.map((w) => (
        <button key={w.id} type="button" onClick={() => setEdit(w)} className={`text-right flex items-center justify-between py-3 border-b border-raise cursor-pointer ${w.archived ? 'opacity-50' : ''}`}>
          <span className="inline-flex items-center gap-3"><span className="size-10 rounded-xl bg-raise flex items-center justify-center text-soft"><Icon name="wallet" size={18} /></span>
            <span className="flex flex-col"><span className="font-semibold">{w.name}</span><span className="text-xs text-mute">{WTYPES.find((t) => t.value === w.type)?.label}{w.archived ? ' · مخفية' : ''}</span></span></span>
          <span className="num font-semibold">{fmt(data.walletBalance(w))}</span>
        </button>
      ))}
      <WalletSheet data={data} wallet={edit} onClose={() => setEdit(null)} />
    </Card>
  );
}

function WalletSheet({ data, wallet, onClose }: { data: Data; wallet: WalletDraft | null; onClose: () => void }) {
  const [w, setW] = useState<WalletDraft | null>(wallet);
  const [amount, setAmount] = useState('');
  const current = wallet?.id ? data.walletBalance(wallet as Wallet) : 0;
  useEffect(() => {
    setW(wallet);
    setAmount(wallet?.id ? String(data.walletBalance(wallet as Wallet) / 100) : '');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wallet]);
  if (!w) return null;
  const isNew = !w.id;
  const typed = amount.trim() === '' ? null : parseBalance(amount);
  const save = async () => {
    if (isNew) {
      await saveWallet({ ...w, name: w.name.trim(), opening: typed ?? 0 });
    } else {
      await saveWallet({ ...w, name: w.name.trim() });
      if (typed !== null && typed !== current) await correctWalletBalance(w.id!, typed, current);
    }
    toast('اتحفظت المحفظة');
    onClose();
  };
  return (
    <Sheet open={!!wallet} onClose={onClose} title={isNew ? 'محفظة جديدة' : 'تعديل المحفظة'}>
      <div className="flex flex-col gap-4">
        <Field label="الاسم"><input value={w.name} onChange={(e) => setW({ ...w, name: e.target.value })} placeholder="مثلًا: إنستاباي" className={inputCls} /></Field>
        <Field label="النوع" group><Chips label="النوع" value={w.type} onChange={(type) => setW({ ...w, type })} options={WTYPES} /></Field>
        {isNew ? (
          <Field label="الرصيد اللي فيها دلوقتي" hint="الفلوس اللي فيها قبل ما تبدأ تسجلها في ميزان (مش بتتقسم على الحصص)">
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0" className={inputCls + ' num text-right'} />
          </Field>
        ) : (
          <Field label="الرصيد اللي فيها فعلًا دلوقتي" hint={<>ميزان شايف فيها <span className="num">{fmt(current)}</span> ج.م. لو الرقم غلط اكتب الصح، والفرق هيتصلّح في رصيد البداية.</>}>
            <input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className={inputCls + ' num text-right text-lg'} />
          </Field>
        )}
        {!isNew && typed !== null && typed !== current && (
          <div className="rounded-2xl bg-panel2 border border-line p-3.5 text-sm">
            رصيد البداية هيتعدل بـ <b className={`num ${typed > current ? 'text-accent' : 'text-danger'}`}>{fmt(typed - current, { sign: true })}</b> ج.م{data.incomes.some((i) => i.walletId === w.id && i.kind === 'opening') && '، والحصص هتتعدل معاه بنفس النسب'}.
          </div>
        )}
        <div className="flex gap-2">
          <Button variant="primary" className="flex-1" disabled={!w.name.trim()} onClick={save}>احفظ</Button>
          {w.id && <Button onClick={async () => { await saveWallet({ ...w, archived: !w.archived }); toast(w.archived ? 'المحفظة رجعت' : 'المحفظة اتخفت'); onClose(); }}>{w.archived ? 'إظهار' : 'إخفاء'}</Button>}
        </div>
      </div>
    </Sheet>
  );
}

/** Like parseAmount but accepts 0. Returns null when the text isn't a number. */
function parseBalance(text: string): number | null {
  if (/^\s*[0٠]+([.٫][0٠]*)?\s*$/.test(text)) return 0;
  const p = parseAmount(text);
  return p > 0 ? p : null;
}

function CategoriesCard({ data }: { data: Data }) {
  const [edit, setEdit] = useState<CategoryDraft | null>(null);
  return (
    <Card title="التصنيفات" action={<Button onClick={() => setEdit({ name: '', bucketId: 'needs', priority: 1 })}><Icon name="plus" size={18} />تصنيف</Button>}>
      <p className="text-sm text-mute -mt-1">كل تصنيف ليه حصة وأولوية افتراضية، فمش هتختار كل مرة.</p>
      {data.buckets.map((b) => (
        <div key={b.id} className="flex flex-col gap-2">
          <div className="text-sm text-mute inline-flex items-center gap-2"><Dot color={b.color} />{b.name}</div>
          <div className="flex flex-wrap gap-2">
            {data.categories.filter((c) => c.bucketId === b.id).map((c) => (
              <button key={c.id} type="button" onClick={() => setEdit(c)} className={`min-h-10 px-3.5 rounded-full border border-line2 text-sm inline-flex items-center gap-2 hover:bg-raise cursor-pointer ${c.archived ? 'opacity-40 line-through' : ''}`}>
                {c.name}<span className="size-2 rounded-full" style={{ background: PRIORITIES[c.priority].color }} />
              </button>
            ))}
          </div>
        </div>
      ))}
      <CategorySheet data={data} cat={edit} onClose={() => setEdit(null)} />
    </Card>
  );
}

function CategorySheet({ data, cat, onClose }: { data: Data; cat: CategoryDraft | null; onClose: () => void }) {
  const [c, setC] = useState<CategoryDraft | null>(cat);
  useEffect(() => setC(cat), [cat]);
  if (!c) return null;
  return (
    <Sheet open={!!cat} onClose={onClose} title={c.id ? 'تعديل التصنيف' : 'تصنيف جديد'}>
      <div className="flex flex-col gap-4">
        <Field label="الاسم"><input value={c.name} onChange={(e) => setC({ ...c, name: e.target.value })} className={inputCls} /></Field>
        <Field label="الحصة" group><Chips label="الحصة" value={c.bucketId} onChange={(bucketId) => setC({ ...c, bucketId })} options={data.buckets.map((b) => ({ value: b.id, label: b.name, color: b.color }))} /></Field>
        <Field label="الأولوية الافتراضية" group><Chips label="الأولوية" value={c.priority} onChange={(priority) => setC({ ...c, priority: priority as Priority })} options={([1, 2, 3, 4] as Priority[]).map((p) => ({ value: p, label: PRIORITIES[p].name, color: PRIORITIES[p].color }))} /></Field>
        <div className="flex gap-2">
          <Button variant="primary" className="flex-1" disabled={!c.name.trim()} onClick={async () => { await saveCategory({ ...c, name: c.name.trim() }); toast('اتحفظ التصنيف'); onClose(); }}>احفظ</Button>
          {c.id && <Button onClick={async () => { await saveCategory({ ...c, archived: !c.archived }); onClose(); }}>{c.archived ? 'إظهار' : 'إخفاء'}</Button>}
        </div>
      </div>
    </Sheet>
  );
}

function PinCard({ data }: { data: Data }) {
  const has = !!data.device.pinHash;
  const [pin, setPin] = useState('');
  return (
    <Card title="قفل برقم سري">
      <p className="text-sm text-mute -mt-1">{has ? 'التطبيق مقفول برقم سري. هيطلبه كل ما تفتحه.' : 'حط رقم سري من 4 أرقام يتطلب كل ما تفتح التطبيق.'}</p>
      {has ? (
        <Button variant="danger" onClick={async () => { await setMeta('pinHash', null); toast('اتشال القفل'); }}><Icon name="lock" size={18} />شيل القفل</Button>
      ) : (
        <div className="flex gap-2">
          <input aria-label="الرقم السري" inputMode="numeric" type="password" maxLength={6} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))} placeholder="••••" className={inputCls + ' num text-center tracking-[0.5em] max-w-40'} />
          <Button variant="primary" disabled={pin.length < 4} onClick={async () => { await setMeta('pinHash', await hashPin(pin)); setPin(''); toast('اتقفل التطبيق برقم سري'); }}>فعّل القفل</Button>
        </div>
      )}
    </Card>
  );
}

function BackupCard({ data }: { data: Data }) {
  const fileRef = useRef<HTMLInputElement>(null);
  const last = data.device.lastBackup as string | undefined;
  return (
    <Card title="النسخة الاحتياطية">
      <p className="text-sm text-mute -mt-1">بياناتك على الجهاز ده بس. خد نسخة كل أسبوع واحفظها في Google Drive أو ابعتها لنفسك. وتقدر تستخدمها عشان تنقل بياناتك لجهاز تاني.</p>
      <div className="text-sm">آخر نسخة: <span className="text-soft">{last ?? 'لسه ماخدتش نسخة'}</span></div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" onClick={async () => {
          const json = await exportBackup();
          const url = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
          const a = document.createElement('a'); a.href = url; a.download = `mizan-backup-${todayISO()}.json`; a.click(); URL.revokeObjectURL(url);
          await setMeta('lastBackup', todayISO()); toast('اتحفظت النسخة');
        }}><Icon name="download" size={18} />نزّل نسخة</Button>
        <Button onClick={() => fileRef.current?.click()}><Icon name="upload" size={18} />استرجع من نسخة</Button>
        <input ref={fileRef} type="file" hidden aria-label="اختار ملف النسخة الاحتياطية" onChange={async (e) => {
          const f = e.target.files?.[0]; if (!f) return;
          if (!(await ask('الاسترجاع هيمسح البيانات الحالية ويحط مكانها اللي في النسخة. نكمل؟', 'استرجع'))) { e.target.value = ''; return; }
          try { await importBackup(await f.text()); toast('اترجعت البيانات'); } catch (err) { toast((err as Error).message || 'الملف مش سليم', 'warn'); }
          e.target.value = '';
        }} />
      </div>
    </Card>
  );
}
