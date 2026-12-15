// Vlastní ikony (inline SVG) – žádné převzaté sady ani loga jiných aplikací.
import type { Topic } from '@zablesk/shared';

type P = { size?: number; className?: string };
const base = (size = 20) => ({
  width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor',
  strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true,
});

/** Znak aplikace: lomený záblesk vepsaný do kapky světla. */
export function Mark({ size = 22, className }: P) {
  return (
    <svg {...base(size)} className={className} strokeWidth={2}>
      <path d="M13.5 2.5 6.5 13h5l-1 8.5 7-10.5h-5z" fill="currentColor" stroke="none" />
    </svg>
  );
}

const topicPaths: Record<Topic, React.ReactNode> = {
  // AI novinky: hvězdicový výboj
  'ai-news': <><path d="M12 3v4M12 17v4M3 12h4M17 12h4" /><path d="m6.5 6.5 2.2 2.2M15.3 15.3l2.2 2.2M17.5 6.5l-2.2 2.2M8.7 15.3l-2.2 2.2" /><circle cx="12" cy="12" r="2.2" /></>,
  // AI návody: vrstvy kontextu
  'ai-howto': <><path d="m12 3 9 4.5-9 4.5-9-4.5z" /><path d="m3 12 9 4.5 9-4.5" /><path d="m3 16.5 9 4.5 9-4.5" /></>,
  // Historie: přesýpací hodiny
  history: <><path d="M6 3h12M6 21h12" /><path d="M7 3c0 5 10 5 10 9s-10 4-10 9" /><path d="M17 3c0 5-10 5-10 9s10 4 10 9" /></>,
  // Popkultura: filmové políčko
  popculture: <><rect x="3.5" y="5" width="17" height="14" rx="2" /><path d="M7.5 5v14M16.5 5v14M3.5 9.5h4M3.5 14.5h4M16.5 9.5h4M16.5 14.5h4" /></>,
  // Technologie: čip
  tech: <><rect x="7" y="7" width="10" height="10" rx="1.5" /><path d="M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4" /></>,
  // Věda: oběžné dráhy
  science: <><circle cx="12" cy="12" r="1.6" fill="currentColor" /><ellipse cx="12" cy="12" rx="9" ry="3.6" /><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(60 12 12)" /><ellipse cx="12" cy="12" rx="9" ry="3.6" transform="rotate(120 12 12)" /></>,
};

export function TopicIcon({ topic, size, className }: P & { topic: Topic }) {
  return <svg {...base(size)} className={className}>{topicPaths[topic]}</svg>;
}

export const BookmarkIcon = ({ filled, size }: P & { filled?: boolean }) => (
  <svg {...base(size)}><path d="M6.5 3.5h11v17l-5.5-4-5.5 4z" fill={filled ? 'currentColor' : 'none'} /></svg>
);
export const ShareIcon = ({ size }: P) => (
  <svg {...base(size)}><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8" /><path d="M5 12.5v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" /></svg>
);
export const LessIcon = ({ size }: P) => (
  <svg {...base(size)}><circle cx="12" cy="12" r="8.5" /><path d="M8 12h8" /></svg>
);
export const ExternalIcon = ({ size = 14 }: P) => (
  <svg {...base(size)}><path d="M14 4h6v6M20 4l-9 9" /><path d="M18 14v4.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 4 18.5v-11A1.5 1.5 0 0 1 5.5 6H10" /></svg>
);
export const BrainIcon = ({ size }: P) => (
  <svg {...base(size)}><path d="M9 4.5a3 3 0 0 0-3 3 3 3 0 0 0-2 5.2A3.2 3.2 0 0 0 9 18v1.5M15 4.5a3 3 0 0 1 3 3 3 3 0 0 1 2 5.2A3.2 3.2 0 0 1 15 18v1.5M9 4.5a3 3 0 0 1 3 1.5 3 3 0 0 1 3-1.5M12 6v14" /></svg>
);
export const SettingsIcon = ({ size }: P) => (
  <svg {...base(size)}><path d="M4 7h10M18 7h2M4 17h4M12 17h8" /><circle cx="16" cy="7" r="2" /><circle cx="10" cy="17" r="2" /></svg>
);
export const BackIcon = ({ size }: P) => (
  <svg {...base(size)}><path d="M15 5 8 12l7 7" /></svg>
);
export const FlameIcon = ({ size = 16 }: P) => (
  <svg {...base(size)}><path d="M12 21c-3.9 0-6.5-2.6-6.5-6.1 0-3.4 2.6-5.3 3.8-8.4.4 2.1 1.6 3.2 2.7 3.8.2-2.6 1.3-4.6 3-6.3.3 3.2 3.5 5.6 3.5 10.6 0 3.6-2.6 6.4-6.5 6.4z" /></svg>
);
