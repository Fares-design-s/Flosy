'use client';
import { useEffect, useState } from 'react';
import { play, type SoundName } from '@/lib/sound';
import { Icon } from './ui';

/**
 * ok: saved · income: new income · warn: jar almost empty / error · danger: jar empty
 * party: goal reached, wish cancelled · remove: something deleted · info: no sound
 */
export type ToastKind = 'ok' | 'income' | 'warn' | 'danger' | 'party' | 'remove' | 'info';

type Item = { id: number; text: string; kind: ToastKind; detail?: string };

const STYLE: Record<ToastKind, { icon: string; cls: string; iconCls: string; sound?: SoundName; ms: number }> = {
  ok: { icon: 'checkCircle', cls: 'bg-ink text-bg', iconCls: 'text-[#587529]', sound: 'save', ms: 2600 },
  income: { icon: 'arrowIn', cls: 'bg-ink text-bg', iconCls: 'text-[#587529]', sound: 'income', ms: 3200 },
  remove: { icon: 'trash', cls: 'bg-ink text-bg', iconCls: 'text-(color:--t-ph)', sound: 'remove', ms: 2600 },
  info: { icon: 'info', cls: 'bg-ink text-bg', iconCls: 'text-[#58602F]', ms: 3000 },
  warn: { icon: 'alert', cls: 'bg-(color:--t-wbg) border border-(color:--t-wln) text-(color:--t-wtx)', iconCls: 'text-wants', sound: 'warn', ms: 5000 },
  danger: { icon: 'alert', cls: 'bg-(color:--t-dbg) border border-(color:--t-dln) text-(color:--t-dtx)', iconCls: 'text-danger', sound: 'warn', ms: 5500 },
  party: { icon: 'party', cls: 'bg-(color:--t-wbg) border border-accent/60 text-ink', iconCls: 'text-accent', sound: 'celebrate', ms: 5000 },
};

/** Shows a message and plays the matching sound. Deletions ("اتحذف…" / "اتشال…") get the delete sound by default. */
export function toast(text: string, kind?: ToastKind, detail?: string) {
  const k: ToastKind = kind ?? (/^(اتحذف|اتشال)/.test(text) ? 'remove' : 'ok');
  const s = STYLE[k].sound;
  if (s) play(s);
  window.dispatchEvent(new CustomEvent('mizan-toast', { detail: { text, kind: k, detail } }));
}

export function Toaster() {
  const [items, setItems] = useState<Item[]>([]);
  useEffect(() => {
    const on = (e: Event) => {
      const id = Date.now() + Math.random();
      const d = (e as CustomEvent<Omit<Item, 'id'>>).detail;
      setItems((xs) => [...xs.slice(-2), { id, ...d }]);
      setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), STYLE[d.kind].ms);
    };
    window.addEventListener('mizan-toast', on);
    return () => window.removeEventListener('mizan-toast', on);
  }, []);
  return (
    <div aria-live="polite" className="fixed z-[80] inset-x-0 top-[max(16px,env(safe-area-inset-top))] px-4 flex flex-col gap-2 items-center pointer-events-none">
      {items.map((t) => {
        const st = STYLE[t.kind];
        return (
          <div key={t.id} role={t.kind === 'warn' || t.kind === 'danger' ? 'alert' : undefined}
            className={`sheet-in rounded-2xl px-4 py-2.5 shadow-lg shadow-black/40 max-w-md flex items-start gap-2.5 ${st.cls}`}>
            <Icon name={st.icon} size={t.kind === 'party' ? 22 : 19} className={`shrink-0 mt-px ${st.iconCls}`} />
            <div className="flex flex-col gap-0.5">
              <span className="text-sm font-semibold">{t.text}</span>
              {t.detail && <span className="text-[13px] opacity-80">{t.detail}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}
