/**
 * Reads wallet messages (Vodafone Cash, InstaPay…) so a transaction can be logged from the text.
 * Everything runs on the device. Nothing is sent anywhere.
 */
import { toP, pad } from './money';

export type Parsed = {
  /** out = spent or sent, in = received, withdraw = cash taken out of the wallet */
  dir: 'out' | 'in' | 'withdraw';
  amount: number;   // piasters
  fee: number;      // piasters
  balance?: number; // piasters, wallet balance after the operation
  date: string;     // YYYY-MM-DD
  ref?: string;     // the operation number in the message
  service: 'vodafone' | 'instapay' | 'other';
  who?: string;     // last digits of the other number, when the message has one
  raw: string;
};

const AR = '٠١٢٣٤٥٦٧٨٩';
const latin = (s: string) => s.replace(/[٠-٩]/g, (d) => String(AR.indexOf(d))).replace(/٫/g, '.').replace(/٬/g, ',');
const money = (s?: string) => (s ? toP(parseFloat(s.replace(/,/g, ''))) : 0);
const NUM = '(\\d[\\d,]*(?:\\.\\d+)?)';

/** Message dates look like "26-12-08" (year-month-day) next to the time. */
function dateOf(t: string, fallback: string) {
  const m = t.match(/\b(\d{2})-(\d{2})-(\d{2})\b/);
  if (m) { const mo = +m[2], d = +m[3]; if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `20${m[1]}-${m[2]}-${m[3]}`; }
  const n = t.match(/\b(\d{4})-(\d{2})-(\d{2})\b/) ?? t.match(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/);
  if (n) return n[1].length === 4 ? `${n[1]}-${n[2]}-${n[3]}` : `${n[3]}-${pad(+n[2])}-${pad(+n[1])}`;
  return fallback;
}

function one(block: string, today: string): Parsed | null {
  const t = latin(block).replace(/\s+/g, ' ').trim();
  const out = (p: Omit<Parsed, 'raw' | 'date' | 'ref' | 'service' | 'balance'>): Parsed => ({
    ...p,
    date: dateOf(t, today),
    ref: t.match(/(?:رقم العملية|Transaction ID|Ref(?:erence)?(?: ?(?:No|ID))?)\W*(\d{6,})/i)?.[1],
    balance: (() => { const b = t.match(new RegExp(`(?:رصيد[^\\d]{0,30}|balance (?:is|:)?\\s*)${NUM}`, 'i')); return b ? money(b[1]) : undefined; })(),
    service: /instapay|انستا/i.test(t) ? 'instapay' : /vodafone|فودافون/i.test(t) ? 'vodafone' : 'other',
    raw: block.trim(),
  });
  const fee = money(t.match(new RegExp(`(?:fee is|رسوم(?: التحويل)?(?: هي| =|:)?)\\s*${NUM}`, 'i'))?.[1]);
  const who = t.match(/\b(01\d{9})\b/)?.[1]?.slice(-4);

  // Cash taken out of the wallet at an agent or ATM.
  let m = t.match(new RegExp(`تم سحب\\s*${NUM}`)) ?? t.match(new RegExp(`${NUM}\\s*(?:L\\.?E\\.?|EGP|جنيه|جنية)[^.]*?(?:were |was )?successfully withdrawn`, 'i'));
  if (m) return out({ dir: 'withdraw', amount: money(m[1]), fee: 0 });

  // Sent to someone, or paid.
  m = t.match(new RegExp(`${NUM}\\s*(?:L\\.?E\\.?|EGP|جنيه|جنية)\\s*(?:were |was )?successfully (?:transferred|sent|paid)`, 'i'))
    ?? t.match(new RegExp(`تم (?:تحويل|دفع|إرسال|ارسال)\\s*${NUM}`))
    ?? t.match(new RegExp(`(?:تم )?(?:خصم|دفع)\\s*${NUM}`));
  if (m) return out({ dir: 'out', amount: money(m[1]), fee, who });

  // Received.
  m = t.match(new RegExp(`(?:تم استلام|استلمت|تم إضافة|تم اضافة|تم ايداع|تم إيداع)\\s*${NUM}`))
    ?? t.match(new RegExp(`(?:you (?:have )?received|received)\\s*${NUM}`, 'i'))
    ?? t.match(new RegExp(`${NUM}\\s*(?:L\\.?E\\.?|EGP|جنيه|جنية)\\s*(?:were |was )?(?:successfully )?(?:received|deposited|added)`, 'i'));
  if (m) return out({ dir: 'in', amount: money(m[1]), fee: 0, who });
  return null;
}

/** Takes pasted or shared text with one or several messages. Anything that isn't a transaction is skipped. */
export function parseMessages(text: string, today: string): Parsed[] {
  const blocks = text.split(/\n\s*\n+/).map((b) => b.trim()).filter(Boolean);
  const seen = new Set<string>();
  return blocks.flatMap((b) => {
    const p = one(b, today);
    if (!p || p.amount <= 0) return [];
    const key = p.ref ?? `${p.date}|${p.dir}|${p.amount}|${p.raw}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [p];
  });
}
