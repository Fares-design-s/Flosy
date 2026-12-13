'use client';
import { useEffect, useState, type ReactNode } from 'react';
import { useSync } from '@/lib/sync';
import { aiAvailable, aiConsent, AIError, aiErrorText, aiRevoke, aiStatus, type AIStatus } from '@/lib/lucia-ai';
import { clearConsent, saveConsent, useConsentUser } from '@/lib/lucia-privacy';
import { clearMessages, countMessages } from '@/lib/lucia-memory';
import { Icon } from './ui';

/**
 * What the consent screen promises about the provider. If you switch provider (LUCIA_AI_BASE_URL on the server),
 * update this text and raise CONSENT_VERSION in lucia-privacy.ts and in the lucia-ai function, so people read it again.
 */
const PROVIDER = {
  name: 'Groq',
  where: 'شركة أمريكية، والسيرفرات في أمريكا',
  retention: 'Groq بتقول إنها مابتحتفظش بالطلبات عادةً، بس ممكن تسجّلها لحد 30 يوم لو في عطل أو اشتباه إساءة، إلا لو صاحب التطبيق فعّل عندها خيار "عدم الاحتفاظ بالبيانات".',
};

const btn = 'min-h-11 px-4 rounded-xl text-[14.5px] font-semibold cursor-pointer disabled:opacity-40 transition';

/** Lucia's privacy: local-only facts, the outside-AI consent (give / withdraw), and clearing her saved chats. */
export function LuciaPrivacyPanel({ onConsented }: { onConsented?: () => void }) {
  const { user } = useSync();
  const consentFor = useConsentUser();
  const on = !!user && consentFor === user.id;
  const [step, setStep] = useState<'main' | 'consent'>('main');
  const [status, setStatus] = useState<AIStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [adult, setAdult] = useState(false);
  const [saved, setSaved] = useState<number | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => { countMessages().then(setSaved); const f = () => countMessages().then(setSaved); window.addEventListener('mizan-lucia-cleared', f); return () => window.removeEventListener('mizan-lucia-cleared', f); }, []);
  // Today's use, only while it's on (this asks our own server, not the AI provider).
  useEffect(() => { if (on) aiStatus().then((s) => { setStatus(s); if (!s.consent) clearConsent(); }).catch(() => {}); }, [on]);

  const agree = async () => {
    if (!user || !adult) return;
    setBusy(true); setErr('');
    try {
      const s = await aiConsent();
      if (!s.enabled) { setErr('السيرفر لسه مش متجهّز للمحادثة الحرة (مفتاح المزود مش متحط). مفيش حاجة اتبعتت.'); return; }
      saveConsent(user.id); setStatus(s); setStep('main'); onConsented?.();
    } catch (e) {
      setErr(e instanceof AIError ? (e.code === 'error' || e.code === 'unavailable' ? 'السيرفر لسه مش جاهز للمحادثة الحرة. راجع خطوات إعداد lucia-ai في Supabase.' : aiErrorText(e.code)) : 'حصلت مشكلة. جرّب تاني.');
    } finally { setBusy(false); }
  };

  const withdraw = async () => {
    clearConsent(); // stops every outside request right away
    setStatus(null);
    try { await aiRevoke(); } catch { /* the device already stopped; the server also refuses without its own record */ }
  };

  if (step === 'consent') {
    return (
      <div className="flex flex-col gap-3 text-[14px] leading-relaxed" data-testid="lucia-consent">
        <div className="font-bold text-[16px]">المحادثة الحرة مع لوسيا</div>
        <p className="text-soft">لما تسأل لوسيا حاجة عامة مش عن فلوسك (دردشة أو سؤال عام)، رسالتك هتتبعت لنموذج ذكاء اصطناعي خارجي علشان ترد بالمصري بشكل طبيعي.</p>
        <ul className="flex flex-col gap-2">
          <Li icon="info" title="المزود">{PROVIDER.name} ({PROVIDER.where})، عن طريق سيرفر ميزان. مفتاح المزود على السيرفر بس، مش في التطبيق.</Li>
          <Li icon="send" title="اللي بيتبعت">نص رسالتك العامة بعد ما التطبيق يشيل منها أي أرقام وإيميلات وروابط، وآخر كام رسالة من نفس الدردشة العامة علشان تفهم السياق.</Li>
          <Li icon="lock" title="اللي عمره ما بيتبعت">أرصدتك، مصاريفك، دخلك، محافظك، حصصك، أهدافك، ملاحظاتك، وإيميل حسابك. أي سؤال فيه كلام عن فلوس بيتجاوب على جهازك بس.</Li>
          <Li icon="clock" title="الاحتفاظ">{PROVIDER.retention} ماتكتبش أسماء حقيقية أو أسرار.</Li>
          <Li icon="flag" title="الحدود">مجانية، بعدد رسايل محدود لكل شخص في اليوم، وممكن تقف لو حدود المزود المجانية خلصت.</Li>
          <Li icon="alert" title="خد بالك">الذكاء الاصطناعي ممكن يغلط. لوسيا مش بتدي نصايح مالية أو استثمارية، والأرقام كلها من حسابات ميزان على جهازك.</Li>
        </ul>
        <p className="text-mute text-[13px]">تقدر تقفلها في أي وقت من هنا، والطلبات بتقف فورًا. الموافقة دي منفصلة عن المزامنة والإشعارات.</p>
        <label className="flex items-start gap-2.5 cursor-pointer select-none rounded-xl border border-line2 p-3">
          <input type="checkbox" checked={adult} onChange={(e) => setAdult(e.target.checked)} className="mt-1 size-4 accent-[#F4BE38] shrink-0" />
          <span>عندي 18 سنة أو أكتر، وقريت وفهمت الكلام اللي فوق.</span>
        </label>
        {err && <p role="alert" className="text-[13.5px] text-(color:--p4)">{err}</p>}
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!adult || busy} onClick={agree} className={`${btn} bg-accent text-bg`}>{busy ? 'لحظة…' : 'موافق، فعّلها'}</button>
          <button type="button" onClick={() => { setStep('main'); setErr(''); }} className={`${btn} border border-line2 text-soft hover:bg-raise`}>لأ، خليها محلي</button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3 text-[14px] leading-relaxed" data-testid="lucia-privacy">
      <div className="flex items-start gap-2.5">
        <Icon name="lock" size={18} className="text-accent mt-0.5 shrink-0" />
        <p className="text-soft">أسئلة الفلوس والاقتراحات بتتحسب على جهازك دايمًا، ومابتتبعتش لأي مكان.</p>
      </div>

      <div className="rounded-xl border border-line2 p-3 flex flex-col gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="font-semibold">المحادثة الحرة (ذكاء اصطناعي خارجي)</span>
          <span className={`text-[12px] px-2 py-0.5 rounded-full border ${on ? 'border-accent text-accent' : 'border-line2 text-mute'}`} data-testid="ai-state">{on ? 'شغالة' : 'مقفولة'}</span>
        </div>
        {!aiAvailable() ? <p className="text-mute text-[13px]">مش متاحة في النسخة دي.</p>
          : !user ? <p className="text-mute text-[13px]">محتاجة تسجّل دخول بحساب ميزان الأول (من كارت الحساب والمزامنة).</p>
          : on ? (
            <>
              <p className="text-mute text-[13px]">الكلام العام بيروح لـ {status?.provider ?? PROVIDER.name} بعد تنقيته. {status ? `استخدمت النهارده ${status.used} من ${status.limit} رسالة.` : ''}</p>
              <button type="button" onClick={withdraw} className={`${btn} self-start border border-line2 text-soft hover:bg-raise`}>اقفل المحادثة الحرة</button>
            </>
          ) : (
            <>
              <p className="text-mute text-[13px]">مقفولة: لوسيا بترد من جهازك بس. لو فعّلتها، الكلام العام (مش الفلوس) يروح لمزود خارجي بعد موافقتك.</p>
              <button type="button" onClick={() => { setStep('consent'); setAdult(false); }} className={`${btn} self-start bg-accent/15 text-accent border border-accent/40`}>اعرف أكتر وفعّلها</button>
            </>
          )}
      </div>

      <div className="flex items-center justify-between gap-3 flex-wrap">
        <span className="text-mute text-[13px]">{saved === null ? '' : saved ? `${saved} رسالة محفوظة على الجهاز ده بس.` : 'مفيش محادثات محفوظة.'}</span>
        {!!saved && (confirmClear
          ? <span className="flex gap-2">
              <button type="button" onClick={async () => { await clearMessages(); setConfirmClear(false); }} className={`${btn} min-h-9 bg-(color:--p4) text-white`}>امسح</button>
              <button type="button" onClick={() => setConfirmClear(false)} className={`${btn} min-h-9 border border-line2 text-soft`}>لأ</button>
            </span>
          : <button type="button" onClick={() => setConfirmClear(true)} className={`${btn} min-h-9 border border-line2 text-soft hover:bg-raise inline-flex items-center gap-1.5`}><Icon name="trash" size={16} />امسح محادثات لوسيا</button>)}
      </div>
    </div>
  );
}

function Li({ icon, title, children }: { icon: string; title: string; children: ReactNode }) {
  return (
    <li className="flex gap-2.5 items-start">
      <span className="size-7 rounded-lg bg-panel2 border border-line flex items-center justify-center shrink-0 text-accent"><Icon name={icon} size={15} /></span>
      <span><b className="font-semibold">{title}: </b><span className="text-soft">{children}</span></span>
    </li>
  );
}
