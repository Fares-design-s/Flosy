'use client';
import { useEffect, useRef, useState } from 'react';
import type { Data } from '@/lib/useData';
import { answer, greeting, homeLine, reaction, SUGGESTIONS, useLuciaOn, type Say } from '@/lib/lucia';
import { LuciaAvatar, type Mood } from './LuciaAvatar';
import { Icon, inputCls, Sheet } from './ui';
import type { View } from './AppShell';

type Msg = { from: 'me' | 'lu'; text: string; mood?: Mood; chips?: string[] };

/** The floating character: tap her to ask something; she also comments on what happens in the app. */
export function Lucia({ data, view }: { data: Data; view: View }) {
  const on = useLuciaOn();
  const [open, setOpen] = useState(false);
  const [bubble, setBubble] = useState<(Say & { id: number }) | null>(null);
  const [mood, setMood] = useState<Mood>('happy');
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
    const t = setTimeout(() => { try { sessionStorage.setItem('lucia-hello', '1'); } catch { /* ignore */ } say(homeLine(dataRef.current), 8000); }, 2500);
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
      <Chat open={open} onClose={() => setOpen(false)} data={data} />
    </>
  );
}

function Chat({ open, onClose, data }: { open: boolean; onClose: () => void; data: Data }) {
  return <Sheet open={open} onClose={onClose} title="لوسيا">{open && <ChatBody data={data} />}</Sheet>;
}

function ChatBody({ data }: { data: Data }) {
  const [msgs, setMsgs] = useState<Msg[]>(() => [{ from: 'lu', ...greeting(), text: 'أهلًا! أنا لوسيا 💛 اسألني عن فلوسك وأنا أجاوبك من أرقامك.', chips: SUGGESTIONS }]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [msgs, typing]);

  const ask = (q: string) => {
    const t = q.trim();
    if (!t || typing) return;
    setMsgs((m) => [...m.map((x) => ({ ...x, chips: undefined })), { from: 'me', text: t }]);
    setText(''); setTyping(true);
    setTimeout(() => { const r = answer(t, data); setMsgs((m) => [...m, { from: 'lu', ...r }]); setTyping(false); }, 550);
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-3 max-h-[52vh] overflow-y-auto pr-0.5" aria-live="polite">
        {msgs.map((m, i) => (
          <div key={i} className={`flex gap-2 items-end ${m.from === 'me' ? 'justify-end' : ''}`}>
            {m.from === 'lu' && <span className="size-9 rounded-full bg-panel2 border border-line overflow-hidden shrink-0"><LuciaAvatar mood={m.mood} size={36} /></span>}
            <div className="flex flex-col gap-2 min-w-0 max-w-[85%]">
              <div className={`rounded-2xl px-3.5 py-2.5 text-[14.5px] leading-relaxed whitespace-pre-line ${m.from === 'me' ? 'bg-accent text-bg rounded-bl-sm' : 'bg-panel2 border border-line rounded-br-sm'}`}>{m.text}</div>
              {m.chips && <div className="flex flex-wrap gap-1.5">{m.chips.map((c) => <button key={c} type="button" onClick={() => ask(c)} className="text-[13px] px-3 py-1.5 rounded-full border border-line2 text-soft hover:bg-raise cursor-pointer">{c}</button>)}</div>}
            </div>
          </div>
        ))}
        {typing && <div className="flex gap-2 items-end"><span className="size-9 rounded-full bg-panel2 border border-line overflow-hidden shrink-0"><LuciaAvatar mood="thinking" size={36} /></span><div className="rounded-2xl rounded-br-sm bg-panel2 border border-line px-4 py-3 text-mute tracking-widest" aria-label="بتكتب">• • •</div></div>}
        <div ref={end} />
      </div>
      <form onSubmit={(e) => { e.preventDefault(); ask(text); }} className="flex gap-2">
        <input value={text} onChange={(e) => setText(e.target.value)} placeholder="اسأل لوسيا..." className={inputCls + ' flex-1'} maxLength={200} aria-label="سؤالك" />
        <button type="submit" disabled={!text.trim() || typing} aria-label="ابعت" className="size-12 rounded-xl bg-accent text-bg flex items-center justify-center disabled:opacity-40 cursor-pointer shrink-0"><Icon name="send" size={20} className="-scale-x-100" /></button>
      </form>
    </div>
  );
}
