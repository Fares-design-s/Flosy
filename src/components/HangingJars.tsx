'use client';
import { useEffect, useId, useRef } from 'react';
import type { Data } from '@/lib/useData';
import type { Bucket } from '@/lib/db';
import { fmt, unitWord } from '@/lib/money';
import { jarPeriod, jarUsage } from '@/lib/insights';
import { useCalm } from '@/lib/motion';
import { C } from '@/lib/theme';
import { Money } from './ui';
import { JarBadge } from './Insights';

/**
 * The three jars, hanging from a rail. Each one swings on its string (spring physics), the
 * liquid inside shows how much of this period's money is left and stays level while the jar swings. Swipe the mouse
 * across a jar or tap it to set it swinging. New income drops coins into every jar; an expense
 * shakes the jar it came from.
 */

const STRING = [44, 64, 52];
const WAVE = 'M0 0 Q17.5 -5 35 0 T70 0 T105 0 T140 0 T175 0 T210 0 T245 0 T280 0 V240 H0 Z';
const BODY = 'M44 22 h52 v10 q0 6 8 10 q22 12 22 40 v92 q0 24 -24 24 h-64 q-24 0 -24 -24 v-92 q0 -28 22 -40 q8 -4 8 -10 z';
const TOP = 40, BOTTOM = 198;

export function HangingJars({ data }: { data: Data }) {
  return (
    <div className="relative pt-1">
      <div aria-hidden="true" className="absolute top-0 inset-x-2 h-[3px] rounded-full bg-[linear-gradient(90deg,transparent,#4A5A33_12%,#6B7F45_50%,#4A5A33_88%,transparent)]" />
      <div className="grid grid-cols-3 gap-2 sm:gap-6 md:gap-10 max-w-[640px] mx-auto">
        {data.buckets.map((b, i) => <Jar key={b.id} data={data} bucket={b} index={i} />)}
      </div>
    </div>
  );
}

function Jar({ data, bucket: b, index }: { data: Data; bucket: Bucket; index: number }) {
  const calm = useCalm();
  const id = useId().replace(/:/g, '');
  const u = jarUsage(data, b);
  const p = jarPeriod(data, b);
  const unit = unitWord(data.period); // الشهر / الأسبوع
  const len = STRING[index % STRING.length];
  // Waiting for income: only a little liquid, so leftovers never look like a full jar.
  const level = p.funded ? p.fill : p.available > 0 ? 0.14 : 0;
  const yTop = BOTTOM - level * (BOTTOM - TOP);
  const pct = Math.round(p.fill * 100);
  const edge = u.level === 'empty' ? C.danger : u.level === 'warn' ? C.amber : b.color;

  const swing = useRef<HTMLDivElement>(null);
  const liquid = useRef<SVGGElement>(null);
  const drops = useRef<HTMLDivElement>(null);
  const yTopRef = useRef(yTop);
  yTopRef.current = yTop;

  useEffect(() => {
    if (calm) { swing.current?.style.removeProperty('transform'); return; }
    let a = (index - 1) * 2, w = 0, raf = 0, last = performance.now();
    let px = 0, pvx = 0, ptime = 0;
    const phase = index * 1.9, freq = 0.55 + index * 0.08;
    const kick = (v: number) => { w += v; };

    const onMove = (e: PointerEvent) => {
      const now = performance.now();
      if (ptime) pvx = (e.clientX - px) / Math.max(8, now - ptime);
      px = e.clientX; ptime = now;
      const el = swing.current; if (!el || e.pointerType !== 'mouse') return;
      const r = el.getBoundingClientRect();
      if (e.clientX > r.left && e.clientX < r.right && e.clientY > r.top + len && e.clientY < r.bottom) kick(Math.max(-1, Math.min(1, pvx)) * 9);
    };
    const onDown = (e: PointerEvent) => {
      const el = swing.current; if (!el) return;
      const r = el.getBoundingClientRect();
      if (e.clientX > r.left && e.clientX < r.right && e.clientY > r.top && e.clientY < r.bottom) {
        kick((e.clientX < r.left + r.width / 2 ? 1 : -1) * 55);
        burst(drops.current, 'pop', b.color);
      }
    };
    const onToast = (e: Event) => {
      if ((e as CustomEvent<{ kind: string }>).detail?.kind !== 'income') return;
      burst(drops.current, 'in', C.gold);
      setTimeout(() => kick((index - 1 || 1) * 28), 520 + index * 90);
    };
    const onJar = (e: Event) => {
      const d = (e as CustomEvent<{ kind: string; bucketId?: string }>).detail;
      if (d?.kind === 'out' && d.bucketId === b.id) {
        burst(drops.current, 'out', b.color);
        let n = 0; const t = setInterval(() => { kick(n % 2 ? -40 : 40); if (++n > 3) clearInterval(t); }, 90);
      }
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    window.addEventListener('mizan-toast', onToast);
    window.addEventListener('mizan-jar', onJar);

    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const t = now / 1000;
      const idle = Math.sin(t * freq * Math.PI + phase) * 40; // a gentle breeze, about ±2°
      w += (-a * 22 - w * 2.2 + idle) * dt;
      a += w * dt;
      a = Math.max(-28, Math.min(28, a));
      if (swing.current) swing.current.style.transform = `rotate(${a.toFixed(2)}deg)`;
      liquid.current?.setAttribute('transform', `rotate(${(-a * 0.85).toFixed(2)} 70 ${yTopRef.current.toFixed(1)})`);
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      window.removeEventListener('mizan-toast', onToast);
      window.removeEventListener('mizan-jar', onJar);
    };
  }, [calm, index, len, b.id, b.color]);

  return (
    <div className="flex flex-col items-center gap-2 min-w-0">
      <div ref={swing} className="jar-swing relative w-full max-w-[150px] cursor-grab select-none" style={{ transformOrigin: '50% 0' }}
        role="img" aria-label={`حصة ${b.name}: فيها ${fmt(p.available)} جنيه، ${p.funded ? `فاضل ${pct}% من فلوس ${unit} ده` : `مستنية دخل ${unit}`}`}>
        <div ref={drops} className="absolute inset-x-0 z-10 pointer-events-none" style={{ top: `${(len / (200 + len)) * 100}%` }} />
        <svg viewBox={`0 ${-len} 140 ${206 + len}`} className="w-full h-auto overflow-visible">
          <defs>
            <clipPath id={`c${id}`}><path d={BODY} /></clipPath>
            <linearGradient id={`g${id}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor={b.color} stopOpacity="0.95" />
              <stop offset="1" stopColor={b.color} stopOpacity="0.55" />
            </linearGradient>
            <radialGradient id={`h${id}`} cx="0.5" cy="0.5" r="0.5"><stop offset="0" stopColor={b.color} stopOpacity="0.35" /><stop offset="1" stopColor={b.color} stopOpacity="0" /></radialGradient>
          </defs>
          {/* string and hook */}
          <line x1="70" y1={-len} x2="70" y2="8" stroke="#6B7F45" strokeWidth="1.6" />
          <circle cx="70" cy={-len + 1} r="3.2" fill="var(--color-bg)" stroke="#8A9A5E" strokeWidth="1.6" />
          <ellipse cx="70" cy="120" rx="80" ry="90" fill={`url(#h${id})`} className="jar-aura" />
          {/* lid */}
          <rect x="36" y="6" width="68" height="18" rx="6" fill={C.moss} />
          <rect x="36" y="6" width="68" height="6" rx="3" fill="#FFFFFF" opacity="0.12" />
          <path d="M60 8 q10 -10 20 0" fill="none" stroke="#8A9A5E" strokeWidth="2" />
          {/* glass */}
          <path d={BODY} fill={b.color} fillOpacity="0.06" />
          <g clipPath={`url(#c${id})`}>
            <g ref={liquid}>
              <g className="jar-level" style={{ transform: `translateY(${yTop}px)` }}>
                <g className="wave-b"><path d={WAVE} fill={b.color} opacity="0.35" transform="translate(-35 -3)" /></g>
                <g className="wave-a"><path d={WAVE} fill={`url(#g${id})`} /></g>
                {level > 0.2 && [0, 1, 2].map((k) => <circle key={k} className="bubble" cx={40 + k * 28} cy={BOTTOM - yTop - 8} r={2 + k * 0.6} fill="#FFFFFF" opacity="0.35" style={{ animationDelay: `${k * 1.1 + index * 0.4}s`, ['--rise' as string]: `${-(BOTTOM - yTop - 14)}px` }} />)}
              </g>
            </g>
          </g>
          <path d={BODY} fill="none" stroke={edge} strokeOpacity={u.level === 'ok' ? 0.55 : 0.95} strokeWidth="2.2" />
          <path d="M26 92 q-3 40 1 74" fill="none" stroke="#FFFFFF" strokeOpacity="0.22" strokeWidth="4" strokeLinecap="round" />
          <path d="M32 72 q4 -6 10 -9" fill="none" stroke="#FFFFFF" strokeOpacity="0.18" strokeWidth="3" strokeLinecap="round" />
          <text x="70" y="142" textAnchor="middle" className={p.funded ? 'num' : undefined} fontSize={p.funded ? 26 : 17} fontWeight="700" fill="var(--color-ink)" stroke="var(--color-bg)" strokeOpacity="0.55" strokeWidth="4" paintOrder="stroke">{p.funded ? `${pct}%` : 'مستني'}</text>
        </svg>
      </div>
      <div className="flex flex-col items-center gap-1 text-center min-w-0 w-full">
        <span className="inline-flex items-center gap-1.5 text-[13px] sm:text-sm font-semibold truncate max-w-full" style={{ color: b.color }}>{b.name}</span>
        <Money p={p.available} className={`text-lg sm:text-2xl font-bold ${p.available < 0 ? 'text-danger' : ''}`} />
        <JarNote p={p} unit={unit} />
        <JarBadge data={data} bucket={b} />
      </div>
    </div>
  );
}

/** The small lines under a jar. */
function JarNote({ p, unit }: { p: ReturnType<typeof jarPeriod>; unit: string }) {
  const n = (v: number) => <span className="num text-soft">{fmt(v)}</span>;
  const out = [
    p.spent > 0 && <span key="s">اتصرف {n(p.spent)}</span>,
    p.toGoals > 0 && <span key="g">للأهداف {n(p.toGoals)}</span>,
    p.movedOut > 0 && <span key="m">اتنقل منها {n(p.movedOut)}</span>,
  ].filter(Boolean);
  const cls = 'flex flex-col items-center text-[11px] sm:text-xs text-mute';

  if (p.funded) {
    return (
      <span className={cls}>
        {out.length ? out : <span>لسه ماصرفتش منها</span>}
        {p.had > 0 && <span>من {n(p.had)} {unit} ده</span>}
      </span>
    );
  }
  const carried = !p.hasHistory ? 'رصيد البداية'
    : p.available < 0 ? `سالب من ${unit} اللي فات`
    : p.available > 0 ? `فاضل من ${unit} اللي فات`
    : 'مفيهاش فلوس';
  return (
    <span className={cls}>
      {out.length ? <>{out}<span>{unit} ده</span></> : p.movedIn > 0 ? <span>اتنقلها {n(p.movedIn)} {unit} ده</span> : <span>{carried}</span>}
      <span className="text-soft">مستني دخل {unit}</span>
    </span>
  );
}

/** Coins dropping into the jar ('in'), flying out of it ('out'), or a little pop on tap. */
function burst(box: HTMLDivElement | null, kind: 'in' | 'out' | 'pop', color: string) {
  if (!box || document.documentElement.classList.contains('calm')) return;
  const n = kind === 'in' ? 3 : kind === 'out' ? 2 : 5;
  for (let i = 0; i < n; i++) {
    const el = document.createElement('span');
    el.className = `jar-fx jar-fx-${kind}`;
    el.style.setProperty('--c', color);
    el.style.setProperty('--dx', `${(Math.random() - 0.5) * (kind === 'pop' ? 90 : 30)}px`);
    el.style.setProperty('--dy', `${-30 - Math.random() * 40}px`);
    el.style.animationDelay = `${i * (kind === 'in' ? 140 : 60)}ms`;
    box.appendChild(el);
    setTimeout(() => el.remove(), 1400 + i * 140);
  }
}
