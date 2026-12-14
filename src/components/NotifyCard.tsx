'use client';
import { useEffect, useState } from 'react';
import type { Data } from '@/lib/useData';
import { syncAvailable } from '@/lib/backend';
import { useSync } from '@/lib/sync';
import { disablePush, enablePush, PUSH_TYPES, pushSupport, setPushPrefs, testPush, type PushInfo, type PushSupport } from '@/lib/push';
import { Button, Card, Icon, Switch } from './ui';
import { toast } from './Toast';

export function NotifyCard({ data }: { data: Data }) {
  const { user } = useSync();
  const [support, setSupport] = useState<PushSupport | null>(null);
  const [allowed, setAllowed] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    const s = pushSupport();
    setSupport(s);
    if (s === 'ok') setAllowed(Notification.permission !== 'denied');
  }, [busy]);

  if (!syncAvailable() || !support) return null;
  const saved = data.device.push as PushInfo | undefined;
  const info = saved && user && saved.userId === user.id ? saved : null;
  const on = !!info && allowed;

  const act = async (f: () => Promise<unknown>, done?: string) => {
    setBusy(true); setError('');
    try { await f(); if (done) toast(done); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  };

  return (
    <Card title="الإشعارات">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <span className={`size-10 rounded-xl flex items-center justify-center shrink-0 ${on ? 'bg-accent/15 text-accent' : 'bg-raise text-mute'}`}><Icon name="bell" size={20} /></span>
          <div className="flex flex-col">
            <span className="font-semibold">{on ? 'الإشعارات شغالة' : 'الإشعارات مقفولة'}</span>
            <span className="text-xs text-mute">بتوصلك والتطبيق مقفول · للجهاز ده بس</span>
          </div>
        </div>
        {support === 'ok' && user && (
          <Switch on={on} label="الإشعارات" onChange={() => { if (!busy) act(() => (on ? disablePush() : enablePush(user.id)), on ? 'اتقفلت الإشعارات' : 'اتشغلت الإشعارات'); }} />
        )}
      </div>

      {support === 'ios-install' && <p className="text-sm text-soft">على الآيفون لازم تضيف ميزان للشاشة الرئيسية الأول (من Safari: مشاركة ← إضافة إلى الشاشة الرئيسية)، وتفتحه من الأيقونة. ومحتاج iOS 16.4 أو أحدث.</p>}
      {support === 'unsupported' && <p className="text-sm text-soft">المتصفح ده مش بيدعم الإشعارات.</p>}
      {support === 'ok' && !user && <p className="text-sm text-soft">الإشعارات محتاجة حساب، عشان السيرفر يعرف امتى يبعتلك. سجّل دخول من كارت الحساب والمزامنة.</p>}
      {busy && <p className="text-sm text-mute">ثانية واحدة...</p>}
      {error && <p className="text-sm text-danger" role="alert">{error}</p>}
      {!allowed && user && <p className="text-sm text-danger">الإشعارات ممنوعة لميزان من إعدادات المتصفح أو الموبايل.</p>}

      {on && info && (
        <>
          <div className="flex flex-col">
            {PUSH_TYPES.map((t) => (
              <div key={t.id} className="flex items-center justify-between gap-4 py-3 border-b border-raise">
                <span className="flex flex-col"><span className="text-[15px]">{t.label}</span><span className="text-xs text-mute">{t.hint}</span></span>
                <Switch on={info.prefs[t.id] !== false} label={t.label} onChange={() => { if (!busy) act(() => setPushPrefs(info, { ...info.prefs, [t.id]: info.prefs[t.id] === false })); }} />
              </div>
            ))}
          </div>
          <Button variant="soft" disabled={busy} onClick={() => act(() => testPush(info), 'اتبعت إشعار تجربة')}><Icon name="bell" size={18} />ابعت إشعار تجربة</Button>
          <p className="text-xs text-mute">ممكن يتأخر الإشعار لحد ربع ساعة. ومفيش إشعارات بين 11 بالليل و9 الصبح (ماعدا التجربة). اللي بتسجله من غير نت بيتحسب بعد ما يتزامن.</p>
        </>
      )}
    </Card>
  );
}
