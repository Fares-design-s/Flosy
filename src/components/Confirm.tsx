'use client';
import { useEffect, useState } from 'react';
import { Button } from './ui';

type Req = { text: string; yes: string; resolve: (ok: boolean) => void };

/** In-app replacement for window.confirm(), which some browsers block. */
export function ask(text: string, yes = 'أيوه، كمّل'): Promise<boolean> {
  return new Promise((resolve) => window.dispatchEvent(new CustomEvent('mizan-confirm', { detail: { text, yes, resolve } })));
}

export function ConfirmHost() {
  const [req, setReq] = useState<Req | null>(null);
  useEffect(() => {
    const on = (e: Event) => setReq((e as CustomEvent<Req>).detail);
    window.addEventListener('mizan-confirm', on);
    return () => window.removeEventListener('mizan-confirm', on);
  }, []);
  if (!req) return null;
  const done = (ok: boolean) => { req.resolve(ok); setReq(null); };
  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-5 fade-in" role="alertdialog" aria-modal="true" aria-label="تأكيد">
      <button type="button" aria-label="إلغاء" className="absolute inset-0 bg-black/60 cursor-default" onClick={() => done(false)} />
      <div className="relative w-full max-w-sm rounded-3xl bg-panel border border-line p-6 flex flex-col gap-5 sheet-in">
        <p className="text-[15px] leading-relaxed">{req.text}</p>
        <div className="flex gap-3">
          <Button variant="danger" className="flex-1" onClick={() => done(true)}>{req.yes}</Button>
          <Button className="flex-1" onClick={() => done(false)}>لأ</Button>
        </div>
      </div>
    </div>
  );
}
