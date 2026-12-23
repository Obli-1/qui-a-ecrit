const P: Record<string, string> = {
  play: "M7 4l13 8-13 8V4Z",
  plus: "M12 5v14M5 12h14", close: "M6 6l12 12M18 6 6 18", back: "M15 5l-7 7 7 7", edit: "M4 20h4L19 9l-4-4L4 16v4Z", trash: "M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13",
  up: "M6 15l6-6 6 6", down: "M6 9l6 6 6-6", copy: "M9 9h11v11H9zM5 15H4V4h11v1", eye: "M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12ZM12 9a3 3 0 1 0 .1 0Z",
  eyeOff: "M3 3l18 18M10 5.3A10 10 0 0 1 12 5c6 0 10 7 10 7a17 17 0 0 1-3 3.6M6.5 7A17 17 0 0 0 2 12s4 7 10 7a10 10 0 0 0 4-.9", dice: "M4 4h16v16H4zM8.5 8.5h.01M15.5 8.5h.01M12 12h.01M8.5 15.5h.01M15.5 15.5h.01",
  sound: "M4 9v6h4l5 4V5L8 9H4ZM16 9a4 4 0 0 1 0 6M19 6a8 8 0 0 1 0 12", mute: "M4 9v6h4l5 4V5L8 9H4ZM17 10l4 4M21 10l-4 4", rank: "M4 20v-7h5v7M9.5 20V5h5v15M15 20v-10h5v10", history: "M4 12a8 8 0 1 0 2.5-5.8L4 8.5M4 4v4.5h4.5M12 8v4l3 2",
  exit: "M14 4h5v16h-5M4 12h11M11 8l4 4-4 4", check: "M5 13l4 4L19 7", grip: "M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01", image: "M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 4M15 9h.01",
  download: "M12 4v11M7 11l5 5 5-5M4 20h16", upload: "M12 16V5M7 9l5-5 5 5M4 20h16", crown: "M4 18h16M4 15 3 7l5 4 4-6 4 6 5-4-1 8Z", reply: "M9 7 4 12l5 5M4 12h9a7 7 0 0 1 7 7", smile: "M12 3a9 9 0 1 0 .1 0ZM8 14q4 4 8 0M9 9h.01M15 9h.01", share: "M12 4v11M8 8l4-4 4 4M5 13v7h14v-7", bot: "M5 9h14v10H5zM12 9V5M9 13h.01M15 13h.01M9 16h6",
};
export type IconName = keyof typeof P;
export function Icon({ n, size = 22, className }: { n: string; size?: number; className?: string }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden><path d={P[n]} /></svg>;
}
export function Logo({ size = 44 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden className="shrink-0">
      <path d="M14 4h36a11 11 0 0 1 11 11v24a11 11 0 0 1-11 11H33L18 61V50h-4A11 11 0 0 1 3 39V15A11 11 0 0 1 14 4Z" fill="#2e5bff" />
      <circle cx="32" cy="27" r="16" fill="#ffd233" /><rect x="10" y="19" width="44" height="11" rx="2" /><path d="M25 36q7 5 14 0" stroke="#000" strokeWidth="3" fill="none" strokeLinecap="round" />
    </svg>
  );
}
