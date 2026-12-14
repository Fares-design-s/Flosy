'use client';
import { useEffect, useRef } from 'react';

/** Fire a short burst of confetti (skipped when the device asks for reduced motion). */
export function celebrate() {
  window.dispatchEvent(new Event('mizan-confetti'));
}

const COLORS = ['#F4BE38', '#EDDA5E', '#F39A3D', '#F8E3A0', '#F5F2E3', '#94BA2E'];
const DURATION = 2400;

type Piece = { x: number; y: number; vx: number; vy: number; r: number; vr: number; w: number; h: number; c: string; round: boolean };

export function ConfettiHost() {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    let raf = 0;
    const fire = () => {
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const cv = ref.current;
      const g = cv?.getContext('2d');
      if (!cv || !g) return;
      cancelAnimationFrame(raf);
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      const W = window.innerWidth, H = window.innerHeight;
      cv.width = W * dpr; cv.height = H * dpr;
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      const n = W < 600 ? 90 : 150;
      const pieces: Piece[] = Array.from({ length: n }, (_, i) => {
        const fromLeft = i % 2 === 0;
        const a = (fromLeft ? -60 : -120) * (Math.PI / 180) + (Math.random() - 0.5) * 0.9;
        const v = (H * 0.011) + Math.random() * (H * 0.011);
        return {
          x: fromLeft ? W * 0.08 : W * 0.92, y: H * 0.95,
          vx: Math.cos(a) * v, vy: Math.sin(a) * v,
          r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
          w: 6 + Math.random() * 6, h: 4 + Math.random() * 6,
          c: COLORS[i % COLORS.length], round: Math.random() < 0.3,
        };
      });
      const t0 = performance.now();
      const frame = (t: number) => {
        const k = (t - t0) / DURATION;
        g.clearRect(0, 0, W, H);
        if (k >= 1) return;
        g.globalAlpha = k > 0.75 ? (1 - k) / 0.25 : 1;
        for (const p of pieces) {
          p.vy += H * 0.00042; p.vx *= 0.985; p.vy *= 0.985;
          p.x += p.vx; p.y += p.vy; p.r += p.vr;
          g.save(); g.translate(p.x, p.y); g.rotate(p.r); g.fillStyle = p.c;
          if (p.round) { g.beginPath(); g.arc(0, 0, p.w / 2.4, 0, Math.PI * 2); g.fill(); }
          else g.fillRect(-p.w / 2, -p.h / 2, p.w, p.h * Math.abs(Math.cos(p.r * 2)) + 1);
          g.restore();
        }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    };
    window.addEventListener('mizan-confetti', fire);
    return () => { window.removeEventListener('mizan-confetti', fire); cancelAnimationFrame(raf); };
  }, []);
  return <canvas ref={ref} aria-hidden="true" className="fixed inset-0 w-full h-full pointer-events-none z-[75]" />;
}
