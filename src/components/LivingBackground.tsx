'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Amphora, Banknote, Coins, Gem, HandCoins, Leaf, PiggyBank, Sparkles, Sprout, Star, Target, Wallet, type LucideIcon } from 'lucide-react';
import { useCalm, hasMouse } from '@/lib/motion';
import { C } from '@/lib/theme';

/**
 * Fixed layer behind the app: soft color fields and floating icons.
 * Icons drift, lean away from the cursor, scatter from taps, and react to app events
 * (income makes them jump, a celebration spins them, a warning shakes them).
 * Transforms are written straight to the DOM in one animation frame loop, never through React state.
 */

const SHAPES: LucideIcon[] = [Coins, PiggyBank, Wallet, Sparkles, Amphora, Banknote, Leaf, Star, HandCoins, Gem, Sprout, Target];
const COLORS = [C.gold, C.lemon, C.green, C.gold, C.amber, C.olive];

type Item = { Icon: LucideIcon; bx: number; by: number; size: number; depth: number; color: string; op: number; phase: number; speed: number; rot0: number; rotSpeed: number };
type Dyn = { ox: number; oy: number; vx: number; vy: number; spin: number; spinV: number; boost: number; glow: number };

function rand(seed: number) { let s = seed; return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; }; }

function makeItems(n: number): Item[] {
  const r = rand(7);
  const cols = Math.ceil(Math.sqrt(n * 0.7)), rows = Math.ceil(n / cols);
  return Array.from({ length: n }, (_, i) => {
    const cx = (i % cols + 0.2 + r() * 0.6) / cols;
    const cy = (Math.floor(i / cols) + 0.15 + r() * 0.7) / rows;
    const depth = 0.35 + r() * 0.65;
    return {
      Icon: SHAPES[i % SHAPES.length], bx: cx, by: cy, size: Math.round(16 + depth * 30), depth,
      color: COLORS[i % COLORS.length], op: 0.06 + depth * 0.11, phase: r() * Math.PI * 2, speed: 0.25 + r() * 0.35,
      rot0: (r() - 0.5) * 40, rotSpeed: 0.2 + r() * 0.3,
    };
  });
}

export function LivingBackground() {
  const calm = useCalm();
  const [count, setCount] = useState(0);
  useEffect(() => { setCount(window.innerWidth < 640 ? 11 : window.innerWidth < 1100 ? 16 : 20); }, []);
  const items = useMemo(() => makeItems(count), [count]);
  const refs = useRef<(HTMLDivElement | null)[]>([]);
  const blobs = useRef<(HTMLDivElement | null)[]>([]);
  const spot = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!items.length) return;
    let W = window.innerWidth, H = window.innerHeight;
    const dyn: Dyn[] = items.map(() => ({ ox: 0, oy: 0, vx: 0, vy: 0, spin: 0, spinV: 0, boost: 0, glow: 0 }));
    const place = (t: number, scroll: number, px: number, py: number, i: number) => {
      const it = items[i], d = dyn[i];
      const fx = Math.sin(t * it.speed + it.phase) * 16 * it.depth;
      const fy = Math.cos(t * it.speed * 0.8 + it.phase) * 20 * it.depth;
      const span = H + 140;
      const y = ((((it.by * H - scroll * 0.07 * it.depth + fy) % span) + span) % span) - 70;
      const x = it.bx * W + fx + (px - W / 2) * -0.03 * it.depth;
      return { x: x + d.ox, y: y + (py - H / 2) * -0.03 * it.depth + d.oy };
    };

    if (calm) {
      items.forEach((it, i) => {
        const el = refs.current[i]; if (!el) return;
        const p = place(0, 0, W / 2, H / 2, i);
        el.style.transform = `translate3d(${p.x}px,${p.y}px,0) rotate(${it.rot0}deg)`;
        el.style.opacity = String(it.op);
      });
      blobs.current.forEach((b, i) => { if (b) b.style.transform = `translate3d(${W * (0.15 + i * 0.35)}px,${H * (0.2 + (i % 2) * 0.45)}px,0)`; });
      return;
    }

    const mouse = hasMouse();
    let tx = W / 2, ty = H / 2, sx = tx, sy = ty, active = false;
    const onMove = (e: PointerEvent) => { tx = e.clientX; ty = e.clientY; active = e.pointerType === 'mouse'; };
    const onLeave = () => { active = false; };
    const kickFrom = (x: number, y: number, power: number, radius: number) => {
      const scroll = window.scrollY, t = performance.now() / 1000;
      items.forEach((it, i) => {
        const p = place(t, scroll, sx, sy, i);
        const dx = p.x - x, dy = p.y - y, dist = Math.hypot(dx, dy) || 1;
        if (dist > radius) return;
        const f = (1 - dist / radius) * power;
        dyn[i].vx += (dx / dist) * f; dyn[i].vy += (dy / dist) * f;
        dyn[i].spinV += (Math.random() < 0.5 ? -1 : 1) * f * 0.5;
      });
    };
    const onDown = (e: PointerEvent) => kickFrom(e.clientX, e.clientY, 900, 280);
    const onToast = (e: Event) => {
      const kind = (e as CustomEvent<{ kind: string }>).detail?.kind;
      dyn.forEach((d, i) => {
        const dep = items[i].depth;
        if (kind === 'income') { d.vy -= 380 + 420 * dep * Math.random(); d.glow = 0.22; d.boost = 0.35; }
        else if (kind === 'party') { d.spinV += (i % 2 ? 1 : -1) * (500 + Math.random() * 500); d.boost = 0.45; d.glow = 0.25; }
        else if (kind === 'warn' || kind === 'danger') { d.vx += (Math.random() - 0.5) * 1400 * dep; }
        else if (kind === 'remove') { d.vy += 260 * dep; }
        else if (kind === 'ok') { d.boost = Math.max(d.boost, 0.18); d.glow = 0.1; }
      });
      if (kind === 'party') kickFrom(W / 2, H / 2, 700, Math.max(W, H));
    };
    const onJar = (e: Event) => {
      const kind = (e as CustomEvent<{ kind: string }>).detail?.kind;
      dyn.forEach((d) => { if (kind === 'out') d.vy += 120; else d.vy -= 160; d.boost = Math.max(d.boost, 0.12); });
    };
    const onResize = () => { W = window.innerWidth; H = window.innerHeight; };
    window.addEventListener('pointermove', onMove, { passive: true });
    window.addEventListener('pointerdown', onDown, { passive: true });
    document.addEventListener('pointerleave', onLeave);
    window.addEventListener('mizan-toast', onToast);
    window.addEventListener('mizan-jar', onJar);
    window.addEventListener('resize', onResize);

    let raf = 0, last = performance.now();
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000); last = now;
      const t = now / 1000, scroll = window.scrollY;
      sx += (tx - sx) * Math.min(1, dt * 4); sy += (ty - sy) * Math.min(1, dt * 4);
      const damp = Math.exp(-4.2 * dt);
      for (let i = 0; i < items.length; i++) {
        const it = items[i], d = dyn[i], el = refs.current[i];
        if (!el) continue;
        if (active && mouse) {
          const p = place(t, scroll, sx, sy, i);
          const dx = p.x - tx, dy = p.y - ty, dist = Math.hypot(dx, dy) || 1, R = 170;
          if (dist < R) { const f = (1 - dist / R) ** 2 * 9000 * dt; d.vx += (dx / dist) * f; d.vy += (dy / dist) * f; }
        }
        d.vx += -d.ox * 26 * dt; d.vy += -d.oy * 26 * dt;
        d.vx *= damp; d.vy *= damp;
        d.ox += d.vx * dt; d.oy += d.vy * dt;
        d.spinV *= Math.exp(-2.5 * dt); d.spin += d.spinV * dt;
        d.boost *= Math.exp(-3 * dt); d.glow *= Math.exp(-2 * dt);
        const p = place(t, scroll, sx, sy, i);
        const rot = it.rot0 + Math.sin(t * it.rotSpeed + it.phase) * 12 + d.spin;
        el.style.transform = `translate3d(${p.x.toFixed(1)}px,${p.y.toFixed(1)}px,0) rotate(${rot.toFixed(1)}deg) scale(${(1 + d.boost).toFixed(3)})`;
        el.style.opacity = (it.op + d.glow).toFixed(3);
      }
      blobs.current.forEach((b, i) => {
        if (!b) return;
        const a = t * (0.05 + i * 0.02) + i * 2.1;
        b.style.transform = `translate3d(${(W * (0.5 + Math.cos(a) * 0.38)).toFixed(0)}px,${(H * (0.45 + Math.sin(a * 1.3) * 0.35)).toFixed(0)}px,0)`;
      });
      if (spot.current) spot.current.style.transform = `translate3d(${sx.toFixed(0)}px,${sy.toFixed(0)}px,0)`;
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointerleave', onLeave);
      window.removeEventListener('mizan-toast', onToast);
      window.removeEventListener('mizan-jar', onJar);
      window.removeEventListener('resize', onResize);
    };
  }, [items, calm]);

  return (
    <div aria-hidden="true" className="fixed inset-0 z-0 overflow-hidden pointer-events-none">
      {[`${C.gold}1F`, `${C.olive}2E`, `${C.lemon}14`].map((c, i) => (
        <div key={i} ref={(el) => { blobs.current[i] = el; }} className="absolute top-0 left-0 rounded-full"
          style={{ width: 640, height: 640, marginLeft: -320, marginTop: -320, background: `radial-gradient(closest-side, ${c}, transparent)` }} />
      ))}
      <div ref={spot} className="absolute top-0 left-0 rounded-full hidden [@media(hover:hover)_and_(pointer:fine)]:block"
        style={{ width: 520, height: 520, marginLeft: -260, marginTop: -260, background: `radial-gradient(closest-side, ${C.gold}17, transparent)` }} />
      {items.map((it, i) => (
        <div key={i} ref={(el) => { refs.current[i] = el; }} className="absolute top-0 left-0 will-change-transform" style={{ color: it.color, opacity: 0, marginLeft: -it.size / 2, marginTop: -it.size / 2 }}>
          <it.Icon size={it.size} strokeWidth={1.6} />
        </div>
      ))}
    </div>
  );
}
