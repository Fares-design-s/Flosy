/**
 * Small UI sounds, synthesized with the Web Audio API (no audio files).
 * Mute is a per-device setting kept in db.meta ('soundMuted'); AppShell keeps `muted` in sync.
 */

export type SoundName = 'tap' | 'save' | 'income' | 'warn' | 'remove' | 'celebrate';

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let muted = false;
let lastTap = 0;

export const setMuted = (m: boolean) => { muted = m; };
export const isMuted = () => muted;

function getCtx() {
  if (typeof window === 'undefined') return null;
  if (!ctx) {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    // iPhone: follow the silent switch and don't stop music that's already playing.
    const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) { try { session.type = 'ambient'; } catch { /* not supported */ } }
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = 0.8;
    master.connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

type Tone = { f: number; f2?: number; at?: number; dur: number; type?: OscillatorType; gain: number; attack?: number };

function tone(c: BaseAudioContext, out: AudioNode, t0: number, { f, f2, at = 0, dur, type = 'sine', gain, attack = 0.006 }: Tone) {
  const start = t0 + at;
  const osc = c.createOscillator();
  const g = c.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f, start);
  if (f2) osc.frequency.exponentialRampToValueAtTime(f2, start + dur);
  g.gain.setValueAtTime(0.0001, start);
  g.gain.exponentialRampToValueAtTime(gain, start + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, start + dur);
  osc.connect(g).connect(out);
  osc.start(start);
  osc.stop(start + dur + 0.02);
}

/** The notes for each sound. Also used by the tests with an OfflineAudioContext. */
export function render(name: SoundName, c: BaseAudioContext, out: AudioNode, t0 = c.currentTime + 0.005) {
  switch (name) {
    case 'tap':
      tone(c, out, t0, { f: 1250, f2: 900, dur: 0.045, gain: 0.045, attack: 0.002 });
      break;
    case 'save':
      tone(c, out, t0, { f: 784, dur: 0.14, gain: 0.08 });
      tone(c, out, t0, { f: 1175, at: 0.075, dur: 0.22, gain: 0.08 });
      tone(c, out, t0, { f: 587, at: 0.075, dur: 0.22, type: 'triangle', gain: 0.03 });
      break;
    case 'income':
      tone(c, out, t0, { f: 988, dur: 0.1, type: 'triangle', gain: 0.07 });
      tone(c, out, t0, { f: 1319, at: 0.08, dur: 0.42, gain: 0.09 });
      tone(c, out, t0, { f: 2637, at: 0.08, dur: 0.3, gain: 0.018 });
      tone(c, out, t0, { f: 1976, at: 0.16, dur: 0.38, gain: 0.03 });
      break;
    case 'warn':
      tone(c, out, t0, { f: 554, dur: 0.18, type: 'triangle', gain: 0.1 });
      tone(c, out, t0, { f: 415, at: 0.16, dur: 0.28, type: 'triangle', gain: 0.1 });
      break;
    case 'remove':
      tone(c, out, t0, { f: 520, f2: 240, dur: 0.16, gain: 0.07 });
      break;
    case 'celebrate': {
      [523, 659, 784, 1047].forEach((f, i) => tone(c, out, t0, { f, at: i * 0.075, dur: 0.18, type: 'triangle', gain: 0.07 }));
      [1047, 1319, 1568].forEach((f) => tone(c, out, t0, { f, at: 0.32, dur: 0.75, gain: 0.04, attack: 0.012 }));
      tone(c, out, t0, { f: 2093, at: 0.32, dur: 0.5, gain: 0.012 });
      break;
    }
  }
}

export function play(name: SoundName) {
  if (muted) return;
  if (name === 'tap') {
    const now = performance.now();
    if (now - lastTap < 45) return;
    lastTap = now;
  }
  try {
    const c = getCtx();
    if (!c || !master || c.state !== 'running') {
      // First touch on a phone: the context starts now; skip this sound rather than play it late.
      return;
    }
    render(name, c, master);
  } catch { /* sound is never worth an error */ }
}

const TAPPABLE = 'button, a[href], [role="radio"], [role="tab"], [role="switch"], summary, input[type="checkbox"], input[type="file"]';

/** Soft tick on every press, and unlock audio on the first user gesture. Call once. */
export function installTapSound() {
  const unlock = () => { if (!muted) getCtx(); };
  const onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const el = (e.target as Element | null)?.closest?.(TAPPABLE) as HTMLButtonElement | null;
    if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    play('tap');
  };
  document.addEventListener('pointerdown', onDown, { capture: true, passive: true });
  for (const ev of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'] as const) {
    document.addEventListener(ev, unlock, { capture: true, passive: true });
  }
  return () => {
    document.removeEventListener('pointerdown', onDown, { capture: true });
    for (const ev of ['pointerdown', 'pointerup', 'touchend', 'keydown', 'click'] as const) document.removeEventListener(ev, unlock, { capture: true });
  };
}
