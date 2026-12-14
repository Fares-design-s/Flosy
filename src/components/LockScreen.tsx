'use client';
import { useState } from 'react';
import { hashPin } from '@/lib/actions';
import { Icon } from './ui';
import { play } from '@/lib/sound';

export function LockScreen({ pinHash, onUnlock }: { pinHash: string; onUnlock: () => void }) {
  const [pin, setPin] = useState('');
  const [err, setErr] = useState(false);
  const press = async (d: string) => {
    const next = (pin + d).slice(0, 6);
    setPin(next); setErr(false);
    if (next.length >= 4 && (await hashPin(next)) === pinHash) onUnlock();
    else if (next.length === 6) { setErr(true); setPin(''); play('warn'); }
  };
  return (
    <div className="min-h-dvh flex flex-col items-center justify-center gap-8 p-6">
      <div className="size-14 rounded-2xl bg-accent text-bg flex items-center justify-center"><Icon name="lock" size={26} /></div>
      <div className="text-center"><div className="text-xl font-bold">ميزان مقفول</div><div className={`text-sm mt-1 ${err ? 'text-danger' : 'text-mute'}`}>{err ? 'الرقم غلط، جرب تاني' : 'اكتب الرقم السري'}</div></div>
      <div className="flex gap-3" aria-live="polite">{Array.from({ length: Math.max(4, pin.length) }).map((_, i) => <span key={i} className={`size-3.5 rounded-full ${i < pin.length ? 'bg-accent' : 'bg-line2'}`} />)}</div>
      <div dir="ltr" className="grid grid-cols-3 gap-3">
        {['1', '2', '3', '4', '5', '6', '7', '8', '9', '', '0', '⌫'].map((k, i) => k === '' ? <span key={i} /> : (
          <button key={i} type="button" aria-label={k === '⌫' ? 'مسح' : k} onClick={() => (k === '⌫' ? setPin(pin.slice(0, -1)) : press(k))}
            className="size-18 rounded-full bg-panel border border-line text-2xl font-semibold num hover:bg-raise active:scale-95 transition cursor-pointer flex items-center justify-center">{k === '⌫' ? <Icon name="backspace" size={24} /> : k}</button>
        ))}
      </div>
    </div>
  );
}
