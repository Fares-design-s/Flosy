'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { isCalm } from '@/lib/motion';
import {
  Amphora, ArrowDownLeft, CalendarDays, Flag, Repeat, Send, ArrowLeftRight, ArrowUpRight, Bell, ChartColumn, Check, ChevronLeft, ChevronRight, CircleCheck, CloudCheck, CloudOff,
  Delete, Download, Flame, Hourglass, House, Info, Lock, PartyPopper, Pencil, PiggyBank, Plus, ReceiptText, RefreshCw, Scale, Search, Settings,
  Smartphone, Sparkles, Sun, Sunrise, Moon, Gauge, Target, Trash2, TrendingDown, TrendingUp, TriangleAlert, Trophy, Upload, UserRound, Volume2, VolumeX, Wallet, X,
  type LucideIcon,
} from 'lucide-react';
import { fmt } from '@/lib/money';

/** App icon names → Lucide icons. Only the icons listed here end up in the app bundle. */
const ICONS = {
  home: House,
  list: ReceiptText,
  jars: Amphora,
  target: Target,
  chart: ChartColumn,
  gear: Settings,
  plus: Plus,
  x: X,
  scale: Scale,
  arrowIn: ArrowDownLeft,
  arrowOut: ArrowUpRight,
  swap: ArrowLeftRight,
  trash: Trash2,
  edit: Pencil,
  clock: Hourglass,
  download: Download,
  upload: Upload,
  lock: Lock,
  wallet: Wallet,
  search: Search,
  check: Check,
  checkCircle: CircleCheck,
  phone: Smartphone,
  chevronL: ChevronLeft,
  chevronR: ChevronRight,
  cloud: CloudCheck,
  cloudOff: CloudOff,
  refresh: RefreshCw,
  user: UserRound,
  backspace: Delete,
  flame: Flame,
  bell: Bell,
  sound: Volume2,
  mute: VolumeX,
  party: PartyPopper,
  alert: TriangleAlert,
  up: TrendingUp,
  down: TrendingDown,
  sparkles: Sparkles,
  trophy: Trophy,
  piggy: PiggyBank,
  info: Info,
  sun: Sun,
  sunrise: Sunrise,
  moon: Moon,
  motion: Gauge,
  repeat: Repeat,
  send: Send,
  flag: Flag,
  calendar: CalendarDays,
} satisfies Record<string, LucideIcon>;

export type IconName = keyof typeof ICONS;

export function Icon({ name, size = 20, className = '', stroke = 2 }: { name: IconName | string; size?: number; className?: string; stroke?: number }) {
  const C = ICONS[name as IconName];
  if (!C) return <span aria-hidden="true" style={{ display: 'inline-block', width: size, height: size }} />;
  return <C size={size} strokeWidth={stroke} className={className} aria-hidden="true" />;
}

export function Card({ children, className = '', title, action }: { children: ReactNode; className?: string; title?: ReactNode; action?: ReactNode }) {
  return (
    <section data-glow className={`rounded-3xl surface border border-line p-5 md:p-6 flex flex-col gap-4 ${className}`}>
      {(title || action) && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="text-lg md:text-xl font-semibold">{title}</h2>}
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

type BtnProps = { children: ReactNode; onClick?: () => void; variant?: 'primary' | 'ghost' | 'danger' | 'soft'; className?: string; type?: 'button' | 'submit'; disabled?: boolean; ariaLabel?: string };
export function Button({ children, onClick, variant = 'ghost', className = '', type = 'button', disabled, ariaLabel }: BtnProps) {
  const v = {
    primary: 'bg-accent text-bg font-bold hover:brightness-110 shadow-[0_8px_24px_-10px_#F4BE38aa]',
    ghost: 'bg-panel border border-line2 text-ink hover:bg-raise',
    soft: 'bg-raise text-ink hover:brightness-125',
    danger: 'bg-(color:--t-dbg) border border-(color:--t-dln) text-(color:--t-dtx) hover:brightness-125',
  }[variant];
  return (
    <button type={type} onClick={onClick} disabled={disabled} aria-label={ariaLabel} data-magnetic={variant === 'primary' ? '' : undefined}
      className={`min-h-11 px-4 rounded-xl text-[15px] font-semibold inline-flex items-center justify-center gap-2 transition disabled:opacity-40 disabled:pointer-events-none cursor-pointer ${v} ${className}`}>
      {children}
    </button>
  );
}

/** Animates a number from its last value (or from zero the first time it appears). */
export function useCountUp(value: number, ms = 750) {
  const [shown, setShown] = useState(() => (isCalm() ? value : 0));
  const from = useRef(isCalm() ? value : 0);
  useEffect(() => {
    if (isCalm() || from.current === value) { from.current = value; setShown(value); return; }
    const start = performance.now(), a = from.current;
    let raf = 0;
    const step = (t: number) => {
      const k = Math.min(1, (t - start) / ms), e = 1 - (1 - k) ** 3;
      const v = Math.round(a + (value - a) * e);
      setShown(v); from.current = v;
      if (k < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [value, ms]);
  return shown;
}

export function Money({ p, className = '', unit = true, sign = false }: { p: number; className?: string; unit?: boolean; sign?: boolean }) {
  const v = useCountUp(p);
  return (
    <span className={`inline-flex items-baseline gap-1 ${className}`} aria-label={`${fmt(p, { sign })} جنيه`}>
      <span className="num" aria-hidden="true">{fmt(p % 100 === 0 ? Math.round(v / 100) * 100 : v, { sign })}</span>
      {unit && <span className="text-[0.55em] font-normal text-mute" aria-hidden="true">ج.م</span>}
    </span>
  );
}

export function Bar({ value, max, color, height = 10 }: { value: number; max: number; color: string; height?: number }) {
  const w = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <div className="rounded-full bg-line overflow-hidden" style={{ height }}>
      <div className="bar-fill h-full rounded-full transition-[width] duration-[900ms] ease-[cubic-bezier(.2,.8,.2,1)]" style={{ width: `${w}%`, background: `linear-gradient(90deg, color-mix(in srgb, ${color} 80%, transparent), ${color})`, boxShadow: w > 0 ? `0 0 12px color-mix(in srgb, ${color} 33%, transparent)` : undefined }} />
    </div>
  );
}

export function Sheet({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [open, onClose]);
  if (!open) return null;
  // Rendered on <body>: inside a card it would be trapped underneath the cards that follow.
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end md:items-center justify-center fade-in" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" aria-label="إغلاق" className="absolute inset-0 bg-black/55 backdrop-blur-[3px] cursor-default" onClick={onClose} />
      <div className="relative w-full md:max-w-lg max-h-[92vh] overflow-y-auto rounded-t-3xl md:rounded-3xl surface border border-line2 p-5 md:p-6 sheet-in safe-bottom shadow-[0_-20px_60px_-20px_#000]">
        <div aria-hidden="true" className="md:hidden mx-auto -mt-2 mb-3 h-1.5 w-11 rounded-full bg-line2" />
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-xl font-bold">{title}</h2>
          <button type="button" onClick={onClose} aria-label="إغلاق" className="size-10 rounded-full hover:bg-raise flex items-center justify-center text-mute cursor-pointer"><Icon name="x" /></button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

/** A labelled form row. Use `group` when the children are buttons/chips rather than one input. */
export function Field({ label, children, hint, group }: { label: string; children: ReactNode; hint?: ReactNode; group?: boolean }) {
  const inner = (
    <>
      <span className="text-sm text-mute">{label}</span>
      {children}
      {hint && <span className="text-xs text-mute">{hint}</span>}
    </>
  );
  return group
    ? <div role="group" aria-label={label} className="flex flex-col gap-1.5">{inner}</div>
    : <label className="flex flex-col gap-1.5">{inner}</label>;
}

export const inputCls = 'w-full min-h-11 rounded-xl bg-panel2 border border-line2 px-3.5 text-[15px] text-ink focus:outline-none focus:border-accent';

export function Chips<T extends string | number>({ options, value, onChange, label }: { options: { value: T; label: ReactNode; color?: string }[]; value: T; onChange: (v: T) => void; label?: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button key={String(o.value)} type="button" role="radio" aria-checked={on} onClick={() => onChange(o.value)}
            className={`min-h-10 px-3.5 rounded-full text-sm border transition cursor-pointer ${on ? 'bg-raise border-accent text-ink font-semibold' : 'border-line2 text-soft hover:bg-raise'}`}
            style={on && o.color ? { borderColor: o.color, color: o.color } : undefined}>
            {o.label}
          </button>
        );
      })}
    </div>
  );
}

export function Empty({ title, text, action, icon = 'sparkles' }: { title: string; text?: string; action?: ReactNode; icon?: string }) {
  return (
    <div className="flex flex-col items-center text-center gap-2 py-8 px-4">
      <span className="float size-14 mb-1 rounded-2xl bg-accent/10 text-accent flex items-center justify-center border border-accent/20"><Icon name={icon} size={26} stroke={1.7} /></span>
      <div className="font-semibold">{title}</div>
      {text && <div className="text-sm text-mute max-w-xs">{text}</div>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function Dot({ color, size = 10 }: { color: string; size?: number }) {
  return <span className="inline-block rounded-[4px] shrink-0" style={{ width: size, height: size, background: color }} />;
}

/** On/off switch. In RTL the knob slides to the left when on. */
export function Switch({ on, onChange, label }: { on: boolean; onChange: () => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} onClick={onChange}
      className={`relative shrink-0 w-14 h-8 rounded-full transition-colors duration-300 cursor-pointer ${on ? 'bg-accent shadow-[0_0_16px_-2px_#F4BE3888]' : 'bg-line2'}`}>
      <span className={`absolute top-1 right-1 size-6 rounded-full bg-white shadow transition-transform duration-300 ease-[cubic-bezier(.3,1.4,.5,1)] ${on ? '-translate-x-6' : ''}`} />
    </button>
  );
}
