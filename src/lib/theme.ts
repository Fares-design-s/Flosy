/**
 * Mizan colors, built on the palette #F4BE38 · #EDDA5E · #71951E · #587529 over dark olive surfaces.
 * The same values are in globals.css (@theme) for Tailwind classes.
 */
export const C = {
  gold: '#F4BE38', // brand, buttons, money coming in
  lemon: '#EDDA5E',
  olive: '#71951E',
  moss: '#587529',
  green: '#94BA2E', // olive, lifted so it reads on dark backgrounds
  amber: '#F39A3D', // gold, pushed warmer so the wants jar stands apart
  danger: '#F2735E',
  bg: '#0D100A',
  panel: '#151A10',
  raise: '#1D2417',
  line: '#242C1B',
  line2: '#323D25',
  ink: '#F5F2E3',
  soft: '#D9D8C0',
  mute: '#A5A88C',
  spent: '#8A8F74', // neutral bars for money going out
};

/** Jar colors by bucket id. Stored bucket colors (from older versions) are replaced with these when read. */
export const JAR_COLOR: Record<string, string> = { needs: 'var(--jar-needs)', savings: 'var(--jar-savings)', wants: 'var(--jar-wants)' };

/** Categories in charts. */
export const CHART = [C.lemon, C.green, C.amber, C.gold, '#C8DE7C', '#B8862C', C.moss, '#F8DC8C', '#DE7F52', '#9DA47F'];
