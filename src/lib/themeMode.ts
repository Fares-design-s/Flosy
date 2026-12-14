'use client';
import { useSyncExternalStore } from 'react';

/** Light or dark. "auto" follows the device. Kept in localStorage so it is applied before the first paint. */
export type ThemeMode = 'auto' | 'dark' | 'light';
const KEY = 'mizan-theme';
const COLORS = { dark: '#0D100A', light: '#F5F1E2' };
const subs = new Set<() => void>();

export function getMode(): ThemeMode {
  try { const v = localStorage.getItem(KEY); return v === 'dark' || v === 'light' ? v : 'auto'; } catch { return 'auto'; }
}
export const resolve = (m: ThemeMode): 'dark' | 'light' =>
  m === 'auto' ? (window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark') : m;

export function applyTheme() {
  const r = resolve(getMode());
  document.documentElement.dataset.theme = r;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', COLORS[r]);
  subs.forEach((f) => f());
}
export function setMode(m: ThemeMode) {
  try { if (m === 'auto') localStorage.removeItem(KEY); else localStorage.setItem(KEY, m); } catch { /* private mode: applies until reload */ }
  applyTheme();
}
export function watchTheme() {
  const mq = window.matchMedia('(prefers-color-scheme: light)');
  mq.addEventListener('change', applyTheme);
  return () => mq.removeEventListener('change', applyTheme);
}
const subscribe = (f: () => void) => { subs.add(f); return () => { subs.delete(f); }; };
export const useThemeMode = () => useSyncExternalStore(subscribe, getMode, () => 'auto' as ThemeMode);
