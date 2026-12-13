'use client';
import { useEffect, useRef, useState } from 'react';
import type { Data } from '@/lib/useData';
import { greeting, homeLine, reaction, SUGGESTIONS, useLuciaOn, type Say } from '@/lib/lucia';
import { hideSuggestion, markSeen, nextSuggestions, quietHours, recordFeedback, type Suggestion } from '@/lib/suggest';
import { route } from '@/lib/lucia-router';
import { aiAvailable, AIError, aiErrorText, askAI } from '@/lib/lucia-ai';
import { aiAllowed, buildContext, clearConsent, useConsentUser } from '@/lib/lucia-privacy';
import { loadMessages, saveMessage } from '@/lib/lucia-memory';
import { useSync } from '@/lib/sync';
import { LuciaPrivacyPanel } from './LuciaPrivacySettings';
import { LuciaAvatar, type Mood } from './LuciaAvatar';
import { Icon, inputCls, Sheet } from './ui';
import type { View } from './AppShell';

type Msg = {
  from: 'me' | 'lu'; text: string; mood?: Mood; chips?: string[]; sug?: Suggestion; done?: boolean;
  /** Went to / came from the outside AI (only these are ever used as context for it). */
  ai?: boolean;
  /** Offer to turn on the outside AI. */
  offer?: boolean;
  /** Loaded from this device's saved history. */
  old?: boolean;
};

/** The floating character: tap her to ask something; she also comments on what happens in the app. */
export function Lucia({ data, view }: { data: Data; view: View }) {
  const on = useLuciaOn();
  const [open, setOpen] = useState(false);
  const [bubble, setBubble] = useState<(Say & { id: number }) | null>(null);
  const [mood, setMood] = useState<Mood>('happy');
  const [pending, setPending] = useState<Suggestion | null>(null);
  const last = useRef(0);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const dataRef = useRef(data); dataRef.current = data;

  const say = (s: Say, ms = 6500) => {
    clearTimeout(timer.current);
    setMood(s.mood); setBubble({ ...s, id: Date.now() });
    timer.current = setTimeout(() => { setBubble(null); setMood('happy'); }, ms);
  };

  // Once per visit: a line about what's going on, a few seconds after the app opens.
  useEffect(() => {
    if (!on) return;
    let seen = false; try { seen = sessionStorage.getItem('lucia-hello') === '1'; } catch { /* ignore */ }
    if (seen) return;
    const t = setTimeout(() => { try { sessionStorage.setItem('lucia-hello', '1'); } catch { /* ignore */ } const sug = nextSuggestions(dataRef.current, 1)[0];
      // Quiet hours (23:00–09:00): only something urgent, like a bill the wallet can't cover.
      if (sug && sug.score >= (quietHours() ? 85 : 55)) { markSeen(sug.key); setPending(sug); say({ text: sug.text, mood: sug.mood }, 11000); } else say(homeLine(dataRef.current), 8000);
    }, 2500);
    return () => clearTimeout(t);
  }, [on]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reacts to what the app announces (income saved, a win, a warning), at most once every 10 seconds.
  useEffect(() => {
    if (!on) return;
    const h = (e: Event) => {
      const kind = (e as CustomEvent<{ kind: string }>).detail?.kind;
      const r = kind && reaction(kind);
      if (!r || open || Date.now() - last.current < 10000) return;
      last.current = Date.now();
      setTimeout(() => say(r, 5000), 700);
    };
    window.addEventListener('mizan-toast', h);
    return () => window.removeEventListener('mizan-toast', h);
  }, [on, open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => clearTimeout(timer.current), []);
  if (!on) return null;

  return (
    <>
      <div className="fixed z-30 left-3 bottom-[88px] md:bottom-8 md:left-28 flex items-end gap-2 pointer-events-none" data-view={view}>
        <button type="button" onClick={() => { setOpen(true); setBubble(null); setMood('happy'); }} aria-label="اسأل لوسيا"
          className="pointer-events-auto float-slow size-16 rounded-full bg-panel border-2 border-accent/50 shadow-[0_10px_28px_-8px_#F4BE3888] overflow-hidden cursor-pointer active:scale-95 transition-transform">
          <LuciaAvatar mood={mood} size={64} className="-mt-0.5" />
        </button>
        {bubble && (
          <button key={bubble.id} type="button" onClick={() => { setOpen(true); setBubble(null); }} className="lucia-pop pointer-events-auto relative text-right max-w-[230px] md:max-w-[280px] mb-6 rounded-2xl rounded-br-sm bg-panel border border-line2 px-3.5 py-2.5 text-[13.5px] leading-relaxed shadow-lg cursor-pointer">
            {bubble.text}
          </button>
        )}
      </div>
      <Chat open={open} onClose={() => { setOpen(false); setPending(null); }} data={data} pending={pending} />
    </>
  );
}

function Chat({ open, onClose, data, pending }: { open: boolean; onClose: () => void; data: Data; pending: Suggestion | null }) {
  return <Sheet open={open} onClose={onClose} title="لوسيا">{open && <ChatBody data={data} pending={pending} onClose={onClose} />}</Sheet>;
}

const hello = (): Msg => ({ from: 'lu', ...greeting(), text: 'أهلًا! أنا لوسيا 💛 اسألني عن فلوسك، أو قولي "اقترحي عليا حاجة".', chips: SUGGESTIONS });
let offeredThisVisit = false;

function ChatBody({ data, pending, onClose }: { data: Data; pending: Suggestion | null; onClose: () => void }) {
  const { user } = useSync();
  const consentFor = useConsentUser();
  const aiOn = !!user && consentFor === user.id;
  const [msgs, setMsgs] = useState<Msg[]>(() => pending ? [{ from: 'lu', text: pending.text, mood: pending.mood, sug: pending }] : [hello()]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const [privacy, setPrivacy] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const msgsRef = useRef(msgs); msgsRef.current = msgs;
  useEffect(() => { if (!privacy) end.current?.scrollIntoView({ block: 'end' }); }, [msgs, typing, privacy]);

  // Earlier chats saved on this device.
  useEffect(() => {
    let live = true;
    loadMessages(30).then((h) => { if (live && h.length) setMsgs((m) => [...h.map((x): Msg => ({ from: x.from, text: x.text, mood: x.mood, ai: x.ai, old: true })), ...m]); });
    const cleared = () => setMsgs((m) => m.filter((x) => !x.old));
    window.addEventListener('mizan-lucia-cleared', cleared);
    return () => { live = false; window.removeEventListener('mizan-lucia-cleared', cleared); };
  }, []);

  const push = (m: Msg, keep = true) => {
    setMsgs((x) => [...x, m]);
    if (keep) void saveMessage({ ts: Date.now(), from: m.from, text: m.text, mood: m.mood, ai: m.ai });
  };

  const resolve = (i: number, kind: 'go' | 'later' | 'no') => {
    const m = msgs[i]; if (!m.sug) return;
    recordFeedback(m.sug.key, kind);
    if (kind === 'later') hideSuggestion(m.sug.key, 1); else if (kind === 'no') hideSuggestion(m.sug.key, 30); else markSeen(m.sug.key);
    if (kind === 'go' && m.sug.go) { window.dispatchEvent(new CustomEvent('mizan-go', { detail: m.sug.go.view })); onClose(); return; }
    const reply = kind === 'later' ? 'ماشي، هفكرك بكرة.' : 'تمام، مش هقولك على دي تاني.';
    setMsgs((x) => [...x.map((y, j) => (j === i ? { ...y, done: true } : y)), { from: 'lu', text: reply, mood: 'happy', chips: ['اقترحي عليا حاجة'] }]);
  };

  const ask = async (q: string) => {
    const t = q.trim();
    if (!t || typing) return;
    setMsgs((m) => m.map((x) => ({ ...x, chips: undefined })));
    setText(''); setTyping(true);
    const r = route(t, data, aiAllowed(user?.id));

    if (r.to === 'local') {
      push({ from: 'me', text: t });
      await new Promise((ok) => setTimeout(ok, 450));
      // Offer the outside AI once per visit, only where it could work and only for general talk.
      const offer = r.why === 'no-ai' && aiAvailable() && !!user && !aiOn && !offeredThisVisit;
      if (offer) offeredThisVisit = true;
      push(offer ? { ...r.reply, from: 'lu', text: r.reply.text + '\nولو عايزاني أرد على الكلام العام كمان، أقدر أستخدم ذكاء اصطناعي خارجي بعد موافقتك.', offer: true } : { from: 'lu', ...r.reply }, !r.reply.sug);
      setTyping(false);
      return;
    }

    // General talk → the outside AI (consent already checked by route(); askAI checks again).
    const ctx = buildContext(msgsRef.current);
    const mine: Msg = { from: 'me', text: t };
    setMsgs((x) => [...x, mine]);
    const ts = Date.now();
    try {
      const res = await askAI(t, ctx, user?.id);
      setMsgs((x) => x.map((y) => (y === mine ? { ...y, ai: true } : y)));
      void saveMessage({ ts, from: 'me', text: t, ai: true });
      push({ from: 'lu', text: res.reply, mood: 'happy', ai: true });
    } catch (e) {
      const code = e instanceof AIError ? e.code : 'error';
      if (code === 'no-consent' || code === 'signed-out') clearConsent();
      void saveMessage({ ts, from: 'me', text: t });
      push({ from: 'lu', text: aiErrorText(code), mood: 'thinking', chips: SUGGESTIONS.slice(1, 4) }, false);
    } finally { setTyping(false); }
  };

  if (privacy) {
    return (
      <div className="flex flex-col gap-3">
        <button type="button" onClick={() => setPrivacy(false)} className="self-start inline-flex items-center gap-1 text-[13.5px] text-soft hover:text-ink cursor-pointer"><Icon name="chevronR" size={16} />ارجع للمحادثة</button>
        <LuciaPrivacyPanel onConsented={() => { setPrivacy(false); setMsgs((m) => [...m, { from: 'lu', text: 'تمام! دلوقتي أقدر أدردش معاك في أي حاجة عامة. أسئلة فلوسك لسه بتتحسب على جهازك بس 💛', mood: 'celebrate' }]); }} />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <button type="button" onClick={() => setPrivacy(true)} data-testid="lucia-mode"
        className="self-start max-w-full inline-flex items-center gap-1.5 text-[12.5px] px-2.5 py-1 rounded-full border border-line2 text-mute hover:bg-raise cursor-pointer">
        <Icon name={aiOn ? 'sparkles' : 'lock'} size={14} className={aiOn ? 'text-accent' : ''} />
        {aiOn ? 'المحادثة الحرة شغالة · الخصوصية' : 'كل حاجة على جهازك · الخصوصية'}
      </button>
      <div className="flex flex-col gap-3 max-h-[52vh] overflow-y-auto pr-0.5" aria-live="polite">
        {msgs.map((m, i) => (
          <div key={i} className={`flex gap-2 items-end ${m.from === 'me' ? 'justify-end' : ''} ${m.old ? 'opacity-75' : ''}`}>
            {m.from === 'lu' && <span className="size-9 rounded-full bg-panel2 border border-line overflow-hidden shrink-0"><LuciaAvatar mood={m.mood} size={36} /></span>}
            <div className="flex flex-col gap-2 min-w-0 max-w-[85%]">
              <div className={`rounded-2xl px-3.5 py-2.5 text-[14.5px] leading-relaxed whitespace-pre-line break-words ${m.from === 'me' ? 'bg-accent text-bg rounded-bl-sm' : 'bg-panel2 border border-line rounded-br-sm'}`}>{m.text}</div>
              {m.from === 'lu' && m.ai && <span className="text-[11.5px] text-mute -mt-1 inline-flex items-center gap-1"><Icon name="sparkles" size={12} />رد من ذكاء اصطناعي، ممكن يغلط</span>}
              {m.offer && <button type="button" onClick={() => setPrivacy(true)} className="self-start text-[13px] px-3 py-1.5 rounded-full bg-accent text-bg font-semibold cursor-pointer">اعرف أكتر</button>}
              {m.sug && !m.done && (
                <div className="flex flex-wrap gap-1.5">
                  {m.sug.go && <button type="button" onClick={() => resolve(i, 'go')} className="text-[13px] px-3 py-1.5 rounded-full bg-accent text-bg font-semibold cursor-pointer">{m.sug.go.label}</button>}
                  <button type="button" onClick={() => resolve(i, 'later')} className="text-[13px] px-3 py-1.5 rounded-full border border-line2 text-soft hover:bg-raise cursor-pointer">فكّرني بكرة</button>
                  <button type="button" onClick={() => resolve(i, 'no')} className="text-[13px] px-3 py-1.5 rounded-full border border-line2 text-mute hover:bg-raise cursor-pointer">مش مهتم</button>
                </div>
              )}
              {m.chips && <div className="flex flex-wrap gap-1.5">{m.chips.map((c) => <button key={c} type="button" onClick={() => ask(c)} className="text-[13px] px-3 py-1.5 rounded-full border border-line2 text-soft hover:bg-raise cursor-pointer">{c}</button>)}</div>}
            </div>
          </div>
        ))}
        {typing && <div className="flex gap-2 items-end"><span className="size-9 rounded-full bg-panel2 border border-line overflow-hidden shrink-0"><LuciaAvatar mood="thinking" size={36} /></span><div className="rounded-2xl rounded-br-sm bg-panel2 border border-line px-4 py-3 text-mute tracking-widest" aria-label="بتكتب">• • •</div></div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(text); }} className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="اسأل لوسيا..." className={inputCls + ' flex-1'} maxLength={300} aria-label="سؤالك" />
        <button type="submit" disabled={!text.trim() || typing} aria-label="ابعت" className="size-12 rounded-xl bg-accent text-bg flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"><Icon name="send" size={20} className="-scale-x-100" /></button>
      </form>
    </div>
  );
}
