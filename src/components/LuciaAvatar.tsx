'use client';
import { useId, useState } from 'react';

export type Mood = 'happy' | 'celebrate' | 'worried' | 'sleepy' | 'thinking' | 'wink';

const SKIN = '#F1C7A2', SKIN_D = '#DDA97F', HAIR = '#3A2318', HAIR_L = '#5B3A2A', INK = '#2A1912', MOUTH = '#8E3B30';

/** لوسيا: the 3D-style portrait per mood (public/lucia/*.webp). If a picture fails to load we fall back to the SVG drawing below. */
export function LuciaAvatar({ mood = 'happy', size = 96, className = '' }: { mood?: Mood; size?: number; className?: string }) {
  const [failed, setFailed] = useState(false);
  if (!failed) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={`./lucia/${mood}.webp`} alt="لوسيا" width={size} height={size} draggable={false} onError={() => setFailed(true)}
        className={className} style={{ width: size, height: size, transform: 'scale(1.32)', transformOrigin: '50% 40%' }} />
    );
  }
  return <LuciaDrawing mood={mood} size={size} className={className} />;
}

function LuciaDrawing({ mood = 'happy', size = 96, className = '' }: { mood?: Mood; size?: number; className?: string }) {
  const id = useId().replace(/:/g, '');
  const closed = mood === 'celebrate' || mood === 'sleepy';
  const look = mood === 'thinking' ? { x: 2.2, y: -1.8 } : { x: 0, y: 0 };
  const eye = (cx: number, wink = false) =>
    closed || wink
      ? <path d={mood === 'sleepy' ? `M${cx - 6} 82 Q${cx} 87 ${cx + 6} 82` : `M${cx - 6} 84 Q${cx} 75 ${cx + 6} 84`} fill="none" stroke={INK} strokeWidth="2.6" strokeLinecap="round" />
      : <g className="lucia-blink"><ellipse cx={cx} cy={82} rx="6.2" ry="7.6" fill={INK} /><circle cx={cx - 2 + look.x} cy={79.2 + look.y} r="2.3" fill="#fff" /><circle cx={cx + 2.4 + look.x} cy={85 + look.y} r="1.1" fill="#fff" opacity=".8" /></g>;
  const brows: Record<Mood, [string, string]> = {
    happy: ['M58 70 Q66 66 74 69', 'M86 69 Q94 66 102 70'],
    celebrate: ['M58 68 Q66 63 74 67', 'M86 67 Q94 63 102 68'],
    worried: ['M57 74 Q64 68 74 68', 'M86 68 Q96 68 103 74'],
    sleepy: ['M58 72 Q66 71 74 72', 'M86 72 Q94 71 102 72'],
    thinking: ['M58 71 Q66 68 74 70', 'M86 64 Q94 61 102 65'],
    wink: ['M58 70 Q66 66 74 69', 'M86 67 Q94 63 102 67'],
  };
  const mouth = {
    happy: <path d="M71 99 Q80 108 89 99" fill="none" stroke={MOUTH} strokeWidth="2.6" strokeLinecap="round" />,
    wink: <path d="M71 99 Q80 108 89 99" fill="none" stroke={MOUTH} strokeWidth="2.6" strokeLinecap="round" />,
    celebrate: <><path d="M68 97 Q80 115 92 97 Z" fill={MOUTH} /><path d="M74 107 Q80 112 86 107 Q80 103 74 107 Z" fill="#E8756A" /></>,
    worried: <path d="M72 105 Q80 98 88 105" fill="none" stroke={MOUTH} strokeWidth="2.6" strokeLinecap="round" />,
    sleepy: <path d="M76 101 Q80 104 84 101" fill="none" stroke={MOUTH} strokeWidth="2.4" strokeLinecap="round" />,
    thinking: <ellipse cx="84" cy="102" rx="3" ry="3.4" fill={MOUTH} />,
  }[mood];

  return (
    <svg viewBox="0 0 160 160" width={size} height={size} className={className} role="img" aria-label="لوسيا" style={{ overflow: 'visible' }}>
      <defs>
        <linearGradient id={`h${id}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={HAIR_L} /><stop offset=".5" stopColor={HAIR} /></linearGradient>
      </defs>
      {/* hair behind */}
      <path d="M29 82 C26 38 52 12 80 12 C108 12 134 38 131 82 L133 130 C133 143 120 145 114 133 L109 104 L51 104 L46 133 C40 145 27 143 27 130 Z" fill={`url(#h${id})`} />
      {/* hoodie */}
      <path d="M22 160 C22 133 46 121 80 121 C114 121 138 133 138 160 Z" fill="#587529" />
      <path d="M52 124 C60 135 100 135 108 124 C100 119 60 119 52 124 Z" fill="#71951E" />
      <path d="M80 134 L80 160" stroke="#F4BE38" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M68 133 L66 150 M92 133 L94 150" stroke="#EDDA5E" strokeWidth="2.2" strokeLinecap="round" />
      {/* neck */}
      <path d="M69 108 L69 124 C75 130 85 130 91 124 L91 108 Z" fill={SKIN_D} />
      {/* ears + face */}
      <ellipse cx="45.5" cy="84" rx="5" ry="7" fill={SKIN} /><ellipse cx="114.5" cy="84" rx="5" ry="7" fill={SKIN} />
      <ellipse cx="80" cy="80" rx="35" ry="38" fill={SKIN} />
      {/* cheeks, nose */}
      <ellipse cx="57" cy="96" rx="7" ry="4.2" fill="#F0857A" opacity=".38" /><ellipse cx="103" cy="96" rx="7" ry="4.2" fill="#F0857A" opacity=".38" />
      <path d="M78 91 Q80 94 82.5 91" fill="none" stroke={SKIN_D} strokeWidth="2" strokeLinecap="round" />
      {/* eyes, brows, mouth */}
      {eye(66)}{eye(94, mood === 'wink')}
      <path d={brows[mood][0]} fill="none" stroke={HAIR} strokeWidth="2.6" strokeLinecap="round" /><path d={brows[mood][1]} fill="none" stroke={HAIR} strokeWidth="2.6" strokeLinecap="round" />
      {mouth}
      {/* fringe */}
      <path d="M43 72 C43 42 64 30 84 32 C106 34 119 50 118 74 C108 58 94 50 78 52 C64 54 52 62 43 72 Z" fill={`url(#h${id})`} />
      <path d="M52 52 C60 42 74 38 88 39" fill="none" stroke={HAIR_L} strokeWidth="2" strokeLinecap="round" opacity=".7" />
      {/* gold hair clip */}
      <g transform="rotate(-24 100 46)"><rect x="90" y="41" width="22" height="9" rx="4.5" fill="#F4BE38" /><path d="M95 41v9M101 41v9M107 41v9" stroke="#C9971B" strokeWidth="1.4" /></g>
      {/* extras per mood */}
      {mood === 'celebrate' && <g fill="#F4BE38"><path className="lucia-twinkle" d="M24 38 l3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 Z" /><path className="lucia-twinkle" style={{ animationDelay: '.5s' }} d="M136 28 l2.4 5.6 5.6 2.4 -5.6 2.4 -2.4 5.6 -2.4 -5.6 -5.6 -2.4 5.6 -2.4 Z" /><circle cx="140" cy="70" r="2.4" fill="#EDDA5E" /><circle cx="20" cy="74" r="2" fill="#94BA2E" /></g>}
      {mood === 'worried' && <path d="M122 60 q5 8 0 12 q-5 -4 0 -12 Z" fill="#8FD0F0" opacity=".9" />}
      {mood === 'sleepy' && <g fill="#8A8F74" fontFamily="inherit" fontWeight="700"><text x="124" y="48" fontSize="16" className="lucia-z">z</text><text x="136" y="32" fontSize="11" className="lucia-z" style={{ animationDelay: '.6s' }}>z</text></g>}
      {mood === 'thinking' && <g fill="#8A8F74" opacity=".8"><circle cx="124" cy="52" r="2.2" /><circle cx="132" cy="42" r="3.2" /><circle cx="143" cy="28" r="5" /></g>}
    </svg>
  );
}
