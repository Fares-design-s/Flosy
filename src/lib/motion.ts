'use client';
import { useSyncExternalStore } from 'react';

/**
 * "Calm" turns off the moving background, swaying jars, cursor effects and count-ups.
 * On when the person picks it in Settings (per device, db.meta 'calmMotion') or when the
 * device asks for reduced motion.
 */
let chosen = false;
let reduced = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

if (typeof window !== 'undefined') {
  const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
  reduced = mq.matches;
  mq.addEventListener?.('change', (e) => { reduced = e.matches; apply(); });
  queueMicrotask(apply);
}

function apply() {
  if (typeof document !== 'undefined') document.documentElement.classList.toggle('calm', isCalm());
  emit();
}

export const isCalm = () => chosen || reduced;
export function setCalm(v: boolean) { if (chosen === v) return; chosen = v; apply(); }
export const useCalm = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, isCalm, () => false);

/** Fine pointer (mouse / trackpad) vs. touch. */
export const hasMouse = () => typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
