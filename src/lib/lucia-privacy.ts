'use client';
/**
 * Lucia's outside AI: the person's consent and what may leave the device.
 *
 * - Nothing goes out unless the person said yes on this device, for this account, to the current consent text.
 * - Saying no (or signing out) stops every outside request at once: askAI() checks aiAllowed() before each call.
 * - Only the text of a general (non-money) message goes out, after `sanitize`. Never balances, transactions,
 *   wallet or category names, notes, or anything read from the database.
 * This consent is separate from sync and from notifications.
 */
import { useSyncExternalStore } from 'react';

/** Raise when the consent text changes in a way people must read again. Must match CONSENT_VERSION in supabase/functions/lucia-ai. */
export const CONSENT_VERSION = 1;

const KEY = 'mizan-lucia-ai';
type Stored = { v: number; user: string; at: number };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function read(): Stored | null {
  try { const x = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return x && typeof x.v === 'number' && typeof x.user === 'string' ? x : null; } catch { return null; }
}

/** The account the consent was given for. */
export function consentUser(): string | null { const c = read(); return c && c.v === CONSENT_VERSION ? c.user : null; }

export function saveConsent(userId: string) {
  try { localStorage.setItem(KEY, JSON.stringify({ v: CONSENT_VERSION, user: userId, at: Date.now() } satisfies Stored)); } catch { /* ignore */ }
  emit();
}
export function clearConsent() {
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  emit();
}

let snap = '';
const snapshot = () => { snap = localStorage.getItem(KEY) ?? ''; return snap; };
/** Re-renders when consent changes (in this tab). Returns the account id it was given for, or null. */
export function useConsentUser(): string | null {
  useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => { try { return snapshot(); } catch { return ''; } }, () => '');
  return typeof window === 'undefined' ? null : consentUser();
}

/** The final gate before any outside request. */
export function aiAllowed(currentUserId: string | null | undefined) {
  if (!currentUserId) return false;
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
  return consentUser() === currentUserId;
}

/* ---------- what may leave the device ---------- */

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
const HANDLE = /@[\w.]{2,}/g;
// Any run of digits (Western or Arabic-Indic), with the separators people put inside numbers and phone numbers.
const NUMBER = /[+]?[\d٠-٩۰-۹](?:[\d٠-٩۰-۹\s\-.,٫٬،/]*[\d٠-٩۰-۹])?/g;

/**
 * Removes what could identify the person or their money: emails, links, @handles, and every number
 * (amounts, phone and account numbers, dates). Also trims to the length the server accepts.
 */
export function sanitize(text: string, max = 300) {
  return text
    .replace(EMAIL, '[إيميل]')
    .replace(URL_RE, '[رابط]')
    .replace(HANDLE, '[حساب]')
    .replace(NUMBER, '[رقم]')
    .replace(/[\u0000-\u001f\u007f]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

/** The only things the outside model ever sees, besides the fixed instructions on the server. */
export type AIContext = { history: { role: 'user' | 'assistant'; text: string }[] };

/**
 * Builds the context from an allowlist: the last few turns of the *general* conversation that already went out
 * (and Lucia's AI replies to them), sanitized again. Money answers worked out on the device are never included.
 */
export function buildContext(msgs: { from: 'me' | 'lu'; text: string; ai?: boolean }[], turns = 6): AIContext {
  const out: AIContext['history'] = [];
  for (const m of msgs) {
    if (!m.ai) continue; // only messages that were part of the outside conversation
    out.push({ role: m.from === 'me' ? 'user' : 'assistant', text: sanitize(m.text, 500) });
  }
  return { history: out.slice(-turns) };
}
