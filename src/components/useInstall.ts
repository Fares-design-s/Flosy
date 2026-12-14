'use client';
import { useEffect, useState } from 'react';

type BIPEvent = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: BIPEvent | null = null;
const subs = new Set<() => void>();

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e as BIPEvent; subs.forEach((f) => f()); });
  window.addEventListener('appinstalled', () => { deferred = null; subs.forEach((f) => f()); });
}

export function useInstall() {
  const [, force] = useState(0);
  const [env, setEnv] = useState({ installed: false, isIOS: false });
  useEffect(() => {
    const f = () => force((n) => n + 1);
    subs.add(f);
    const standalone = window.matchMedia('(display-mode: standalone)').matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    setEnv({ installed: standalone, isIOS: /iPhone|iPad|iPod/.test(navigator.userAgent) });
    return () => { subs.delete(f); };
  }, []);
  return {
    ...env,
    canPrompt: !!deferred,
    prompt: async () => { if (!deferred) return; await deferred.prompt(); deferred = null; force((n) => n + 1); },
  };
}
