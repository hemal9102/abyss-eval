export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="logo" aria-label="ABYSS">
      <svg className="logo-mark" viewBox="0 0 40 40" fill="none" aria-hidden="true">
        <rect x="1" y="1" width="38" height="38" rx="11" stroke="#2b2d38" />
        <path d="M9 29 20 9l11 20" stroke="#c8ff3d" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M14.5 23.5h11" stroke="#c8ff3d" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="20" cy="16.6" r="2.1" fill="#c8ff3d" />
      </svg>
      {!compact && <span>ABYSS</span>}
    </span>
  );
}
