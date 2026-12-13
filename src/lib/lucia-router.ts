/**
 * Decides who answers a message, on the device, before anything can leave it:
 *  1. Someone who may be in danger: a fixed local answer with real places to get help. Never sent out.
 *  2. A question Lucia understands (balances, jars, today's limit, goals…): answered from the person's data on the device.
 *  3. Anything about money that she didn't understand: still local (a short "ask it like this"). Never sent out.
 *  4. General talk: the outside AI, only if the person agreed to it; otherwise a local answer.
 * The outside AI never computes a number and never sees the person's data.
 */
import type { Data } from './useData';
import { fallback, has, isMoneyTalk, localAnswer, norm, SUGGESTIONS, type Reply } from './lucia';

export type Route =
  | { to: 'local'; why: 'answered' | 'money' | 'sensitive' | 'no-ai'; reply: Reply }
  | { to: 'ai' };

const DANGER = ['انتحر', 'انتحار', 'اموت نفسي', 'اقتل نفسي', 'اذي نفسي', 'اوذي نفسي', 'عايز اموت', 'عايزه اموت', 'نفسي اموت', 'عاوز اموت', 'مش عايز اعيش', 'مش عايزه اعيش', 'انهي حياتي', 'اخلص من حياتي', 'اخلص من نفسي', 'kill myself', 'suicide'];

export const dangerReply = (): Reply => ({
  text: 'أنا آسفة إنك حاسس كده، وإنت مش لوحدك 💛\nلو في خطر دلوقتي، كلّم الإسعاف على 123.\nولو محتاج تتكلم مع حد متخصص، الخط الساخن للصحة النفسية وعلاج الإدمان 16328 شغال 24 ساعة.\nوكلّم حد بتثق فيه دلوقتي لو تقدر.',
  mood: 'worried',
});

export const moneyFallback = (): Reply => ({
  text: 'ده سؤال عن فلوسك، وأسئلة الفلوس بجاوبها من جهازك بس ومابعتش منها حاجة برة. لسه مش فاهمة الصيغة دي بالظبط، جرّب واحدة من دول:',
  mood: 'thinking',
  chips: SUGGESTIONS.slice(0, 4),
});

export function route(raw: string, data: Data, aiReady: boolean): Route {
  const q = norm(raw);
  if (has(q, ...DANGER)) return { to: 'local', why: 'sensitive', reply: dangerReply() };
  const local = localAnswer(raw, data);
  if (local) return { to: 'local', why: 'answered', reply: local };
  if (isMoneyTalk(q)) return { to: 'local', why: 'money', reply: moneyFallback() };
  if (!aiReady) return { to: 'local', why: 'no-ai', reply: fallback() };
  return { to: 'ai' };
}
