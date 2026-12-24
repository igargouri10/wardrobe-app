/** A padlock whose shackle swings open and shut. */
export default function LockIcon({ isLocked }: { isLocked: boolean }) {
  return (
    <svg className="mo-lock" data-locked={isLocked || undefined} viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor"
      strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path className="mo-shackle" d="M7.5 11V7.5a4.5 4.5 0 0 1 9 0V11" />
      <rect x="4.5" y="11" width="15" height="10" rx="2.5" />
      <path className="mo-keyhole" d="M12 15v2" />
    </svg>
  );
}
