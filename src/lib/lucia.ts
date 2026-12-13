'use client';
/**
 * لوسيا: the voice of the app. Everything here runs on the device and costs nothing:
 * greetings, reactions to what happens in the app, and answers to questions about the person's own numbers.
 * Nothing is sent anywhere. She never talks about a number she didn't read from the data.
 */
import { useSyncExternalStore } from 'react';
import type { Data } from './useData';
import type { Mood } from '@/components/LuciaAvatar';
import { fmt, todayISO, unitWord } from './money';
import { jarAlerts, streak, daysText } from './insights';
import { allowance, challengeProgress, upcoming, periodEnd, cadenceText } from './plans';
import { DAYS } from './money';
import { markSeen, nextSuggestions, noSuggestionText, type Suggestion } from './suggest';

export type Say = { text: string; mood: Mood };
export type Reply = Say & { chips?: string[]; sug?: Suggestion };

const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];
const money = (p: number) => `${fmt(p)} ج.م`;

/* ---------- on / off (per device) ---------- */
const KEY = 'mizan-lucia';
const subs = new Set<() => void>();
export const luciaOn = () => { try { return localStorage.getItem(KEY) !== 'off'; } catch { return true; } };
export function setLuciaOn(v: boolean) { try { if (v) localStorage.removeItem(KEY); else localStorage.setItem(KEY, 'off'); } catch { /* ignore */ } subs.forEach((f) => f()); }
export const useLuciaOn = () => useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, luciaOn, () => true);

/* ---------- what she says by herself ---------- */

export function greeting(): Say {
  const h = new Date().getHours();
  if (h < 5) return { text: 'لسه صاحي؟ خد بالك من النوم يا باشا، الفلوس مش هتهرب بكرة 🌙', mood: 'sleepy' };
  if (h < 12) return { text: pick(['صباح الخير! يوم جديد وحسابات مظبوطة ☀️', 'صباح النور! أنا جاهزة لو احتجتني.']), mood: 'happy' };
  if (h < 18) return { text: pick(['أهلًا! عاملة إيه الدنيا النهارده؟', 'مساء الخير! لو صرفت حاجة النهارده سجّلها وأنا هظبط الباقي.']), mood: 'happy' };
  return { text: pick(['مساء الخير! خلّينا نقفل اليوم صح.', 'مساء النور! سجّلت كل مصاريف النهارده؟']), mood: 'happy' };
}

/** One line for the home page, picked from what is actually going on. */
export function homeLine(data: Data): Say {
  const noIncome = data.incomes.filter((i) => i.kind !== 'opening').length === 0;
  if (noIncome) return { text: 'أهلًا بيك! سجّل أول دخل وأنا هقسمهولك على الحصص تلقائي.', mood: 'happy' };
  const a = allowance(data);
  if (a.state === 'over') return { text: `عدّيت حد النهارده بـ ${money(Math.abs(a.remaining))}. مفيش مشكلة، بكرة هيبقى الحد أقل شوية.`, mood: 'worried' };
  const alert = jarAlerts(data).find((x) => x.level !== 'ok');
  if (alert) return { text: alert.level === 'empty' || alert.usage >= 1 ? `حصة "${alert.bucket.name}" خلصت. خد بالك من الصرف الجاي.` : `حصة "${alert.bucket.name}" قربت تخلص. هدّي شوية.`, mood: 'worried' };
  const ch = data.challenges.filter((c) => c.status === 'active')[0];
  if (ch) { const p = challengeProgress(data, ch); return { text: `تحدي "${ch.name}" ماشي تمام! اليوم ${p.day} من ${p.total}. كمّل.`, mood: 'happy' }; }
  const s = streak(data);
  if (s.current >= 3 && !s.slipToday) return { text: `${daysText(s.current)} ملتزم! أنا فخورة بيك.`, mood: 'celebrate' };
  if (a.state === 'ok') return { text: `النهارده تقدر تصرف ${money(a.remaining)} من حصة الحياة والرغبات.`, mood: 'happy' };
  return greeting();
}

const REACT: Record<string, Say[]> = {
  income: [
    { text: 'ألف مبروك الدخل! قسمتهولك على الحصص.', mood: 'celebrate' },
    { text: 'جميل! الفلوس نزلت وأنا وزعتها.', mood: 'happy' },
  ],
  party: [
    { text: 'برافو عليك! ده إنجاز حقيقي 🎉', mood: 'celebrate' },
    { text: 'أنا فرحانة بيك أوي!', mood: 'celebrate' },
  ],
  warn: [
    { text: 'خد بالك شوية، بس مفيش حاجة مش بتتصلح.', mood: 'worried' },
    { text: 'ممكن نبطّأ شوية؟ أنا معاك.', mood: 'worried' },
  ],
};
export const reaction = (kind: string): Say | null => (REACT[kind === 'danger' ? 'warn' : kind] ? pick(REACT[kind === 'danger' ? 'warn' : kind]) : null);

/* ---------- questions ---------- */

export const norm = (s: string) => s.toLowerCase().replace(/[ً-ْـ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[؟?!.,،]/g, ' ').replace(/\s+/g, ' ').trim();
/** Words that make a message about money. Such a message is always answered on the device and never sent anywhere. */
const MONEY_WORDS = ['فلوس', 'جنيه', 'مرتب', 'راتب', 'دخل', 'صرف', 'مصروف', 'مصاريف', 'رصيد', 'حصه', 'حصص', 'ميزانيه', 'ادخار', 'ادخر', 'احوش', 'حوش', 'توفير', 'اوفر', 'وفر', 'دين', 'ديون', 'قرض', 'سلف', 'قسط', 'اقساط', 'فيزا', 'كارت', 'بنك', 'محفظ', 'فودافون', 'انستا', 'تحويل', 'حولت', 'فاتور', 'ايجار', 'استثمار', 'استثمر', 'ذهب', 'دهب', 'دولار', 'يورو', 'بورصه', 'سهم', 'اسهم', 'كريبتو', 'بيتكوين', 'عملات', 'سعر', 'اسعار', 'تمن', 'ثمن', 'مبلغ', 'اشتري', 'اشتريت', 'شرا', 'هدف', 'اهداف', 'جمعيه', 'قبض', 'قبضت', 'عربون', 'ضريب', 'رسوم', 'غرامه', 'مديون', 'اسلف', 'فكه', 'كاش', 'ميزان'];
/** Matched at the start of each word, after "و / ب / ف / ل / ال…", so "مدينه" doesn't count as "دين". Errs on the side of money. */
export function isMoneyTalk(q: string) {
  if (/[$€£]|ج\.م|ج م|egp|usd/i.test(q)) return true;
  const words = q.split(' ').flatMap((w) => [w, w.replace(/^(وال|بال|فال|كال|لل|ال|و|ب|ف|ك|ل)(?=..)/, '')]);
  return words.some((w) => MONEY_WORDS.some((m) => w.startsWith(m)));
}
export const has = (q: string, ...words: string[]) => words.some((w) => q.includes(w));

export const SUGGESTIONS = ['اقترحي عليا حاجة', 'أقدر أصرف كام النهارده؟', 'الحصص عاملة إيه؟', 'صرفت كام الشهر ده؟', 'عندي كام دلوقتي؟'];

/** Lucia's answer from the person's own numbers, worked out on the device. */
export function answer(raw: string, data: Data): Reply {
  return localAnswer(raw, data) ?? fallback();
}

export const fallback = (): Reply => ({ text: 'لسه بتعلّم أرد على الأسئلة الحرة 🌱 بس أقدر أجاوبك عن أرقامك: الحد اليومي، الحصص، مصروفك، الأهداف، والتحديات.', mood: 'thinking', chips: SUGGESTIONS.slice(0, 4) });

/** null = nothing here matched (the router then decides what to do with the message). */
export function localAnswer(raw: string, data: Data): Reply | null {
  const q = norm(raw);
  const unit = unitWord(data.period);
  const more = ['أقدر أصرف كام النهارده؟', 'الحصص عاملة إيه؟', 'صرفت كام الشهر ده؟'];

  if (!q) return { text: 'اسألني أي حاجة عن فلوسك 💛', mood: 'happy', chips: more };

  if (has(q, 'مين انت', 'مين انتي', 'اسمك', 'انتي مين', 'انت مين', 'عرفيني')) return { text: 'أنا لوسيا! بساعدك تتابع فلوسك في ميزان وبفرح لما تلتزم. أنا بقرا أرقامك على جهازك بس، وأرقامك مابتتبعتش لأي مكان.', mood: 'happy', chips: more };
  // Short courtesy lines only: a longer message that starts with "أهلًا" is a real question.
  const short = q.split(' ').length <= 3;
  if (short && has(q, 'شكرا', 'تسلمي', 'تسلم', 'ميرسي')) return { text: 'العفو! أنا موجودة في أي وقت 💛', mood: 'happy' };
  if (short && has(q, 'صباح الخير', 'مساء', 'ازيك', 'اهلا', 'هاي', 'السلام', 'مرحبا')) return { ...greeting(), chips: more };
  const money_ = isMoneyTalk(q);

  // suggestions: always from the person's own numbers, never the same one twice in a row
  if (has(q, 'اقترح', 'اقتراح', 'انصحني', 'ايه الجديد', 'في حاجه لازم') || (has(q, 'رايك', 'اعمل ايه') && (short || money_))) {
    const s = nextSuggestions(data, 1, true)[0];
    if (!s) return { text: noSuggestionText(), mood: 'happy', chips: more };
    markSeen(s.key);
    return { text: s.text, mood: s.mood, sug: s };
  }

  // spent on one day (before "today's allowance": "صرفت كام النهارده" asks what was spent, not what is left)
  if (has(q, 'صرفت', 'مصروفي', 'مصاريف') && has(q, 'النهارده', 'امبارح', 'انهارده')) {
    const yesterday = has(q, 'امبارح');
    const day = yesterday ? shiftDay(todayISO(), -1) : todayISO();
    const xs = data.expenses.filter((e) => e.date === day);
    const total = xs.reduce((s, e) => s + e.amount, 0);
    const when = yesterday ? 'امبارح' : 'النهارده';
    if (!total) return { text: `ماسجلتش أي مصروف ${when}.`, mood: 'happy', chips: ['أقدر أصرف كام النهارده؟'] };
    return { text: `صرفت ${when} ${money(total)} في ${xs.length === 1 ? 'مصروف واحد' : `${xs.length} مصروفات`}.`, mood: 'thinking', chips: ['أقدر أصرف كام النهارده؟'] };
  }

  // this period against the last one
  if (has(q, 'قارن', 'مقارنه', 'اللي فات', 'اللي فاتت', 'الفتره اللي', 'الشهر اللي', 'الاسبوع اللي')) {
    const t = data.thisPeriod, p = data.prevPeriod;
    if (!p.spent && !p.income) return { text: `مفيش أرقام مسجّلة في ${unit} اللي فات عشان أقارن بيها.`, mood: 'thinking' };
    return { text: `${unit} اللي فات: صرفت ${money(p.spent)}${p.income ? ` من دخل ${money(p.income)}` : ''}.\n${unit} ده لحد دلوقتي: صرفت ${money(t.spent)}${t.income ? ` من دخل ${money(t.income)}` : ''}.\n(${unit} ده لسه ماخلصش، فالمقارنة مش نهائية.)`, mood: 'thinking', chips: ['صرفت كام الشهر ده؟'] };
  }

  // today
  if (has(q, 'اصرف', 'مصروف النهارده', 'حد النهارده', 'النهارده') && has(q, 'كام', 'قد ايه', 'اقدر', 'حد')) {
    const a = allowance(data);
    if (a.state === 'none') return { text: 'مفيش فلوس فاضلة في حصة الحياة والرغبات دلوقتي، فمفيش رقم أقولهولك. سجّل دخل أو استنى الفترة الجاية.', mood: 'worried', chips: ['الحصص عاملة إيه؟'] };
    if (a.state === 'over') return { text: `عدّيت حد النهارده (${money(a.perDay)}) بـ ${money(Math.abs(a.remaining))}. بكرة هيبقى الحد أقل شوية.`, mood: 'worried' };
    return { text: `تقدر تصرف النهارده ${money(a.remaining)}. الحد اليومي ${money(a.perDay)} من الفاضل في حصة الحياة والرغبات، مقسوم على ${daysText(a.daysLeft)} باقيين في ${unit} ده.`, mood: 'happy', chips: ['الحصص عاملة إيه؟'] };
  }

  // balance
  if (has(q, 'عندي كام', 'معايا كام', 'رصيد', 'فلوسي', 'محفظت', 'محافظ')) {
    const ws = data.activeWallets;
    if (!ws.length) return { text: 'لسه مفيش محافظ. ضيف أول محفظة من الحصص أو الإعدادات.', mood: 'thinking' };
    return { text: `إجمالي رصيدك ${money(data.totalBalance)}.\n${ws.map((w) => `• ${w.name}: ${money(data.walletBalance(w))}`).join('\n')}`, mood: 'happy', chips: ['الحصص عاملة إيه؟'] };
  }

  // spend this period (by category when one is named)
  if (has(q, 'صرفت', 'مصروفي', 'مصاريف', 'صرف')) {
    const cat = data.activeCategories.find((c) => q.includes(norm(c.name)) || norm(c.name).split(' ').some((w) => w.length > 3 && q.includes(w)));
    if (cat) {
      const amount = data.thisPeriod.byCategory.find((x) => x.id === cat.id)?.amount ?? 0;
      return { text: amount ? `صرفت ${money(amount)} على "${cat.name}" ${unit} ده.` : `ماصرفتش حاجة على "${cat.name}" ${unit} ده.`, mood: amount ? 'thinking' : 'celebrate' };
    }
    const t = data.thisPeriod;
    if (!t.spent) return { text: `ماصرفتش حاجة ${unit} ده لسه.`, mood: 'happy' };
    const top = t.byCategory[0];
    return { text: `صرفت ${money(t.spent)} ${unit} ده${t.income ? ` من دخل ${money(t.income)}` : ''}.${top?.category ? ` أكتر حاجة صرفت عليها: ${top.category.name} (${money(top.amount)}).` : ''}`, mood: 'thinking', chips: more.slice(0, 2) };
  }
  if (has(q, 'دخل', 'مرتب', 'قبضت')) {
    const t = data.thisPeriod;
    return { text: t.income ? `دخلك ${unit} ده ${money(t.income)}${t.bySource[0] ? `، أكبر مصدر: ${t.bySource[0].source}` : ''}.` : `لسه ماسجلتش دخل ${unit} ده.`, mood: 'happy' };
  }

  // jars
  const jarWord = has(q, 'حصه', 'حصص', 'الحصص');
  const bucket = data.buckets.find((b) => q.includes(norm(b.name)) || (b.id === 'needs' && has(q, 'اساسيات')) || (b.id === 'wants' && has(q, 'رغبات', 'حياه')) || (b.isSavings && has(q, 'ادخار', 'استثمار')));
  if (jarWord || bucket) {
    const list = bucket ? [bucket] : data.buckets;
    const lines = list.map((b) => {
      const s = data.bucketStats(b);
      return `• ${b.name}: فاضل ${money(s.available)}`;
    });
    const al = jarAlerts(data)[0];
    return { text: `${lines.join('\n')}${al && !bucket ? `\nخد بالك: "${al.bucket.name}" ${al.level === 'empty' ? 'خلصت' : 'قربت تخلص'}.` : ''}`, mood: al ? 'worried' : 'happy', chips: ['أقدر أصرف كام النهارده؟'] };
  }

  // goals
  if (has(q, 'هدف', 'اهداف')) {
    const gs = data.goals.filter((g) => !g.done);
    if (!gs.length) return { text: 'مفيش أهداف لسه. اعمل هدف من صفحة الأهداف وأنا هشجعك.', mood: 'happy' };
    return { text: gs.map((g) => `• ${g.name}: ${money(data.goalSaved(g))} من ${money(g.target)} (${Math.min(100, Math.round((data.goalSaved(g) / Math.max(g.target, 1)) * 100))}%)`).join('\n'), mood: 'happy' };
  }

  // recurring
  if (has(q, 'متكرر', 'فواتير', 'فاتوره', 'اقساط', 'ايجار', 'اشتراك')) {
    const rs = data.recurring.filter((r) => r.active !== false);
    if (!rs.length) return { text: 'مفيش مصروفات متكررة. ضيف الإيجار أو الاشتراكات من صفحة الحصص وأنا هفكرك.', mood: 'happy' };
    const end = periodEnd(data.currentPeriod, data.period);
    return { text: rs.map((r) => `• ${r.name}: ${money(r.amount)} (${cadenceText(r, DAYS)}${upcoming(r, end).length ? '، جاي' : ''})`).join('\n'), mood: 'thinking' };
  }

  // challenges, streak, wishlist
  if (has(q, 'تحدي', 'تحديات')) {
    const cs = data.challenges.filter((c) => c.status === 'active');
    if (!cs.length) return { text: 'مفيش تحدي شغال. جرّب تعمل واحد من الرئيسية، مثلًا أسبوع من غير ترفيه.', mood: 'happy' };
    return { text: cs.map((c) => { const p = challengeProgress(data, c); return `• ${c.name}: اليوم ${p.day} من ${p.total}`; }).join('\n'), mood: 'happy' };
  }
  if (has(q, 'التزام', 'سلسله', 'عداد')) {
    const s = streak(data);
    return { text: s.slipToday ? 'النهارده اشتريت حاجة لا مهمة ولا ضرورية، فالعداد هيبدأ من بكرة. مفيش مشكلة!' : `عداد الالتزام ${daysText(s.current)}، وأطول مدة ${daysText(s.best)}.`, mood: s.current >= 3 ? 'celebrate' : 'happy' };
  }
  if (has(q, 'رغبات', 'رغبه', 'استني 48')) {
    const w = data.waitingWishes;
    return { text: w.length ? `عندك ${w.length} في قائمة الرغبات بيستنوا: ${w.slice(0, 3).map((x) => x.name).join('، ')}.` : 'قائمة الرغبات فاضية.', mood: 'thinking' };
  }

  // how-to
  if (has(q, 'ازاي') && has(q, 'اسجل', 'اضيف', 'سجل')) return { text: 'من زرار + الأصفر: اختار مصروف أو دخل، اكتب المبلغ واختار التصنيف. ولو عندك رسالة من فودافون كاش، استخدم زرار "من رسالة" في الرئيسية.', mood: 'happy' };
  if (has(q, 'ازاي') && has(q, 'احوش', 'ادخر', 'وفر', 'اوفر') || (has(q, 'نصيحه', 'نصايح', 'ساعديني') && money_)) {
    const tips = [
      'سجّل كل مصروف في وقته، حتى الصغير. الصغير هو اللي بيضيّع الميزانية من غير ما تحس.',
      'لو عايز تشتري حاجة مش ضرورية، حطها في قائمة الرغبات واستنى 48 ساعة. كتير بتتنسي.',
      'ادخل الادخار الأول: بمجرد ما الدخل ينزل، حصة الادخار بتتفصل لوحدها قبل ما تلمسها.',
      'جرّب تحدي صغير، مثلًا أسبوع من غير توصيل أكل. الالتزام القصير أسهل من النية الكبيرة.',
    ];
    return { text: `${pick(tips)}\n(ده كلام عام، مش نصيحة مالية متخصصة.)`, mood: 'happy', chips: more };
  }
  if (has(q, 'الحصص يعني') || (has(q, 'ايه الفرق', 'يعني ايه', 'ازاي بتشتغل') && has(q, 'حصه', 'حصص', 'ميزان', 'الحصص'))) return { text: 'أي دخل بينزل بيتقسم على 3 حصص: أساسيات (إيجار وأكل)، ادخار، وحياة ورغبات. كل مصروف بتسجله بيتخصم من حصته، فبتعرف دايمًا فاضل كام في كل حاجة.', mood: 'happy' };
  if (has(q, 'اشتري', 'استثمر', 'ذهب', 'دولار', 'بورصه', 'سهم', 'عملات', 'كريبتو')) return { text: 'مش هقدر أنصحك تشتري أو تستثمر في إيه، ده قرار محتاج متخصص يعرف ظروفك. اللي أقدر أساعدك فيه إنك تعرف فاضل عندك كام وتخطط للادخار.', mood: 'thinking', chips: ['الحصص عاملة إيه؟'] };

  return null;
}

function shiftDay(iso: string, n: number) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}
