'use client';
import { useEffect, useRef } from 'react';
import { hasMouse, useCalm } from '@/lib/motion';

const TAPPABLE = 'button, a[href], [role="radio"], [role="tab"], [role="switch"], summary, label, input, select, textarea';

/**
 * Everything that follows the pointer:
 * - a soft ring that trails the mouse and grows over things you can press (mouse only)
 * - a ripple where you tap or click (mouse and touch)
 * - [data-glow]: a light that follows the pointer across cards and their borders
 * - [data-tilt]: cards lean slightly toward the pointer (mouse only)
 * - [data-magnetic]: main buttons drift a little toward the pointer (mouse only)
 */
export function Pointer() {
  const calm = useCalm();
  const ring = useRef<HTMLDivElement>(null);
  const dot = useRef<HTMLDivElement>(null);
  const ripples = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const mouse = hasMouse();
    let tx = -100, ty = -100, rx = -100, ry = -100, hover = false, down = false, shown = false, raf = 0;
    let tiltEl: HTMLElement | null = null, magEl: HTMLElement | null = null;

    const resetTilt = () => { if (tiltEl) { tiltEl.style.transform = ''; tiltEl = null; } };
    const resetMag = () => { if (magEl) { magEl.style.transform = ''; magEl = null; } };

    const onMove = (e: PointerEvent) => {
      const target = e.target as Element | null;
      // Card light: always on (cheap), also for touch while dragging.
      const glow = target?.closest?.('[data-glow]') as HTMLElement | null;
      if (glow) { const r = glow.getBoundingClientRect(); glow.style.setProperty('--mx', `${e.clientX - r.left}px`); glow.style.setProperty('--my', `${e.clientY - r.top}px`); }
      if (e.pointerType !== 'mouse' || calm) return;
      tx = e.clientX; ty = e.clientY; shown = true;
      hover = !!target?.closest?.(TAPPABLE);
      const tilt = target?.closest?.('[data-tilt]') as HTMLElement | null;
      if (tilt !== tiltEl) resetTilt();
      if (tilt) {
        tiltEl = tilt;
        const r = tilt.getBoundingClientRect();
        const px = (e.clientX - r.left) / r.width - 0.5, py = (e.clientY - r.top) / r.height - 0.5;
        tilt.style.transform = `perspective(900px) rotateX(${(-py * 5).toFixed(2)}deg) rotateY(${(px * 6).toFixed(2)}deg) translateY(-2px)`;
      }
      const mag = target?.closest?.('[data-magnetic]') as HTMLElement | null;
      if (mag !== magEl) resetMag();
      if (mag) {
        magEl = mag;
        const r = mag.getBoundingClientRect();
        mag.style.transform = `translate(${((e.clientX - r.left - r.width / 2) * 0.18).toFixed(1)}px, ${((e.clientY - r.top - r.height / 2) * 0.25).toFixed(1)}px)`;
      }
    };

    const onDown = (e: PointerEvent) => {
      down = true;
      const box = ripples.current;
      if (!box || calm) return;
      const s = document.createElement('span');
      const big = !!(e.target as Element | null)?.closest?.(TAPPABLE);
      s.className = 'tap-ripple';
      s.style.left = `${e.clientX}px`; s.style.top = `${e.clientY}px`;
      s.style.setProperty('--size', big ? '90px' : '60px');
      box.appendChild(s);
      setTimeout(() => s.remove(), 650);
    };
    const onUp = () => { down = false; };
    const onOut = (e: PointerEvent) => { if (!e.relatedTarget) { shown = false; resetTilt(); resetMag(); } };

    document.addEventListener('pointermove', onMove, { passive: true });
    document.addEventListener('pointerdown', onDown, { passive: true });
    document.addEventListener('pointerup', onUp, { passive: true });
    document.addEventListener('pointerout', onOut, { passive: true });

    if (mouse && !calm) {
      const frame = () => {
        rx += (tx - rx) * 0.22; ry += (ty - ry) * 0.22;
        const s = down ? 0.75 : hover ? 1.7 : 1;
        if (ring.current) {
          ring.current.style.transform = `translate3d(${rx.toFixed(1)}px,${ry.toFixed(1)}px,0) scale(${s})`;
          ring.current.style.opacity = shown ? '1' : '0';
          ring.current.dataset.hover = hover ? '1' : '';
        }
        if (dot.current) { dot.current.style.transform = `translate3d(${tx}px,${ty}px,0)`; dot.current.style.opacity = shown && !hover ? '1' : '0'; }
        raf = requestAnimationFrame(frame);
      };
      raf = requestAnimationFrame(frame);
    }
    return () => {
      cancelAnimationFrame(raf); resetTilt(); resetMag();
      document.removeEventListener('pointermove', onMove);
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('pointerup', onUp);
      document.removeEventListener('pointerout', onOut);
    };
  }, [calm]);

  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-[90]">
      <div ref={ripples} />
      <div ref={ring} className="cursor-ring" />
      <div ref={dot} className="cursor-dot" />
    </div>
  );
}
