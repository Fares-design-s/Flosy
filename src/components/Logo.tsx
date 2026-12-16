/** Flosy's mark: an F whose top arm ends in a coin. Draws in the text color of its parent (currentColor). */
export function LogoMark({ size = 24, className = '' }: { size?: number; className?: string }) {
  return (
    <svg viewBox="140 70 300 370" height={size} width={(size * 300) / 370} className={className} aria-hidden="true" fill="none">
      <path d="M196 392V152M196 152H300M196 280H312" stroke="currentColor" strokeWidth="54" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="356" cy="152" r="60" fill="currentColor" fillOpacity=".72" />
      <circle cx="356" cy="152" r="38" stroke="rgba(255,255,255,.55)" strokeWidth="8" />
    </svg>
  );
}
