import type { ReactElement } from 'react';
import type { PresetId } from '@adlucem/document';

/**
 * Small illustrations of the dial types (oblique view of the plate, its lines, the style and the shadow). Drawn here from simple shapes,
 * only design tokens for colour, so they follow the light and dark themes. Decorative: the label next to them names the type.
 */
const HOURS = 'var(--ink-3)';

function fan(cx: number, cy: number, ends: [number, number][]): ReactElement[] {
  return ends.map(([x, y], i) => <line key={i} x1={cx} y1={cy} x2={x} y2={y} stroke={HOURS} strokeWidth="1" />);
}

const ART: Record<PresetId, () => ReactElement> = {
  horizontal: () => (
    <>
      <polygon points="10,58 62,72 110,50 58,38" fill="var(--paper)" stroke="var(--ink-2)" strokeWidth="1.4" strokeLinejoin="round" />
      {fan(58, 54, [[24, 60], [36, 66], [50, 70], [72, 68], [88, 62], [100, 54], [82, 44], [66, 41], [48, 43]])}
      <polygon points="58,54 58,22 74,50" fill="var(--sky-soft)" stroke="var(--sky)" strokeWidth="1.2" strokeLinejoin="round" />
      <line x1="58" y1="54" x2="90" y2="62" stroke="var(--sun)" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  verticalDirect: () => (
    <>
      <rect x="18" y="8" width="84" height="68" rx="2" fill="var(--well)" stroke="var(--line-strong)" strokeWidth="1.2" />
      <rect x="30" y="14" width="60" height="56" rx="1.5" fill="var(--paper)" stroke="var(--ink-2)" strokeWidth="1.4" />
      {fan(60, 22, [[34, 64], [42, 67], [52, 68], [60, 68], [70, 68], [80, 66], [88, 62], [36, 40], [84, 40]])}
      <polygon points="60,22 76,30 60,31" fill="var(--sky-soft)" stroke="var(--sky)" strokeWidth="1.2" strokeLinejoin="round" />
      <line x1="60" y1="22" x2="49" y2="66" stroke="var(--sun)" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  verticalDeclining: () => (
    <>
      <polygon points="14,14 100,4 100,74 14,68" fill="var(--well)" stroke="var(--line-strong)" strokeWidth="1.2" strokeLinejoin="round" />
      <polygon points="26,19 90,12 90,64 26,60" fill="var(--paper)" stroke="var(--ink-2)" strokeWidth="1.4" strokeLinejoin="round" />
      {fan(52, 24, [[30, 56], [38, 59], [48, 61], [60, 62], [72, 62], [84, 61], [88, 44], [34, 38]])}
      <polygon points="52,24 72,26 52,33" fill="var(--sky-soft)" stroke="var(--sky)" strokeWidth="1.2" strokeLinejoin="round" />
      <line x1="52" y1="24" x2="40" y2="58" stroke="var(--sun)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M8 78 q16 -6 34 -3" fill="none" stroke="var(--ink-3)" strokeWidth="1" strokeDasharray="3 3" />
    </>
  ),
  inclinedDeclining: () => (
    <>
      <polygon points="22,24 94,8 112,58 34,74" fill="var(--well)" stroke="var(--line-strong)" strokeWidth="1.2" strokeLinejoin="round" />
      <polygon points="34,28 88,16 102,52 42,64" fill="var(--paper)" stroke="var(--ink-2)" strokeWidth="1.4" strokeLinejoin="round" />
      {fan(58, 30, [[44, 60], [54, 58], [66, 55], [78, 52], [92, 49], [96, 36], [44, 38]])}
      <polygon points="58,30 76,28 66,38" fill="var(--sky-soft)" stroke="var(--sky)" strokeWidth="1.2" strokeLinejoin="round" />
      <line x1="58" y1="30" x2="50" y2="59" stroke="var(--sun)" strokeWidth="2.4" strokeLinecap="round" />
      <path d="M14 70 h14 M14 70 l8 -8" fill="none" stroke="var(--ink-3)" strokeWidth="1" />
    </>
  ),
  polar: () => (
    <>
      <polygon points="24,66 86,72 102,30 40,24" fill="var(--paper)" stroke="var(--ink-2)" strokeWidth="1.4" strokeLinejoin="round" />
      {fan(63, 48, [[30, 64], [44, 69], [62, 71], [80, 71], [96, 42], [86, 28], [64, 26], [44, 26]])}
      <line x1="63" y1="48" x2="86" y2="10" stroke="var(--sky)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="86" cy="10" r="2.4" fill="var(--sky)" />
      <line x1="63" y1="48" x2="40" y2="62" stroke="var(--sun)" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  equatorial: () => (
    <>
      <ellipse cx="60" cy="48" rx="46" ry="17" fill="var(--paper)" stroke="var(--ink-2)" strokeWidth="1.4" />
      <ellipse cx="60" cy="48" rx="30" ry="10" fill="none" stroke={HOURS} strokeWidth="1" />
      {fan(60, 48, [[16, 48], [24, 38], [40, 33], [60, 31], [80, 33], [96, 38], [104, 48], [96, 58], [80, 63], [60, 65], [40, 63], [24, 58]])}
      <line x1="60" y1="70" x2="60" y2="8" stroke="var(--sky)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="60" cy="8" r="2.4" fill="var(--sky)" />
      <line x1="60" y1="48" x2="100" y2="58" stroke="var(--sun)" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
  meridian: () => (
    <>
      <polygon points="36,10 86,22 86,72 36,64" fill="var(--paper)" stroke="var(--ink-2)" strokeWidth="1.4" strokeLinejoin="round" />
      <polygon points="30,10 36,10 36,64 30,62" fill="var(--well)" stroke="var(--line-strong)" strokeWidth="1" strokeLinejoin="round" />
      <path d="M40 22 Q62 32 84 28 M40 34 Q62 44 84 40 M40 46 Q62 56 84 52 M40 58 Q62 66 84 64" fill="none" stroke={HOURS} strokeWidth="1" />
      <line x1="36" y1="36" x2="64" y2="40" stroke="var(--sky)" strokeWidth="2" strokeLinecap="round" />
      <circle cx="64" cy="40" r="2.2" fill="var(--sky)" />
      <line x1="64" y1="40" x2="70" y2="58" stroke="var(--sun)" strokeWidth="2.4" strokeLinecap="round" />
    </>
  ),
};

export function DialTypeArt({ preset, width = 120 }: { preset: PresetId; width?: number }) {
  const Art = ART[preset];
  return (
    <svg viewBox="0 0 120 84" width={width} height={(width * 84) / 120} aria-hidden="true" focusable="false" className="gn-typeart">
      <Art />
    </svg>
  );
}
