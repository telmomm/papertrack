/** The ORCID iD icon, as ORCID asks integrators to show next to an iD. */
export function OrcidIcon({ className = 'h-4 w-4' }: { className?: string }) {
  return (
    <svg viewBox="0 0 256 256" className={className} aria-hidden="true" focusable="false">
      <circle cx="128" cy="128" r="128" fill="#A6CE39" />
      <g fill="#fff">
        <rect x="70.5" y="79" width="17" height="105" />
        <circle cx="79" cy="57" r="11" />
        <path d="M108 79h42c40 0 58 29 58 52.5 0 25.5-20 52.5-58 52.5h-42zm17 89.5h25c35 0 41.5-26.5 41.5-37 0-17-11-37-42-37H125z" />
      </g>
    </svg>
  );
}
