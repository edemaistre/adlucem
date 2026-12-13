/**
 * The 30 icons of the AdLucem design system (grid 24, stroke 1.6, round caps and joins, currentColor), inlined from
 * design/adlucem-design-system-0.1-source/icons. Sizes: 20 px in the rail, 18 px in icon buttons, 16 px in buttons with a label.
 * For a missing icon draw one in the same style here rather than mixing another library.
 */
import type { CSSProperties, JSX } from 'react';

const PATHS = {
  calendar: () => (
    <>
      <rect x="4" y="5.5" width="16" height="14.5" rx="2" />
      <path d="M4 10h16M8.5 3.5v4M15.5 3.5v4" />
    </>
  ),
  check: () => (
    <>
      <path d="M5.5 12.5l4.2 4.2L18.5 7.5" />
    </>
  ),
  chev: () => (
    <>
      <path d="M7 9.5l5 5 5-5" />
    </>
  ),
  clock: () => (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 7.8V12l2.8 2" />
    </>
  ),
  close: () => (
    <>
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" />
    </>
  ),
  compass: () => (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M15 9l-1.6 4.4L9 15l1.6-4.4z" />
    </>
  ),
  contour: () => (
    <>
      <rect x="4.5" y="4.5" width="15" height="15" rx="2" strokeDasharray="3 2.6" />
    </>
  ),
  contrast: () => (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 4a8 8 0 0 1 0 16z" fill="currentColor" />
    </>
  ),
  copy: () => (
    <>
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" />
      <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
    </>
  ),
  doc: () => (
    <>
      <path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-11A.5.5 0 0 1 6 20V4.5a1 1 0 0 1 1-1z" />
      <path d="M14 3.5v4h4" />
    </>
  ),
  export: () => (
    <>
      <path d="M12 4v11M7.8 10.8L12 15l4.2-4.2M5 19.5h14" />
    </>
  ),
  fit: () => (
    <>
      <path d="M4.5 9V4.5H9M19.5 9V4.5H15M4.5 15v4.5H9M19.5 15v4.5H15" />
    </>
  ),
  floor: () => (
    <>
      <path d="M3.5 15.5L12 11l8.5 4.5L12 20z" />
    </>
  ),
  gnomon: () => (
    <>
      <path d="M5 19h14L5 6z" />
    </>
  ),
  info: () => (
    <>
      <circle cx="12" cy="12" r="8" />
      <path d="M12 11v5M12 7.8v.4" />
    </>
  ),
  layout: () => (
    <>
      <rect x="4" y="4" width="16" height="16" rx="2" />
      <path d="M4 9.5h16M9.5 9.5V20" />
    </>
  ),
  left: () => (
    <>
      <path d="M14.5 7l-5 5 5 5" />
    </>
  ),
  lines: () => (
    <>
      <path d="M12 4.5L4.5 19.5M12 4.5v15M12 4.5l7.5 15" />
    </>
  ),
  locate: () => (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3" />
    </>
  ),
  minus: () => (
    <>
      <path d="M5.5 12h13" />
    </>
  ),
  north: () => (
    <>
      <path d="M12 3.5l5.5 16-5.5-3.6-5.5 3.6z" />
    </>
  ),
  pin: () => (
    <>
      <path d="M12 21s-6-5.6-6-10.2a6 6 0 1 1 12 0C18 15.4 12 21 12 21z" />
      <circle cx="12" cy="10.6" r="2.2" />
    </>
  ),
  play: () => (
    <>
      <path d="M8 5.5l10.5 6.5L8 18.5z" />
    </>
  ),
  plus: () => (
    <>
      <path d="M12 5.5v13M5.5 12h13" />
    </>
  ),
  redo: () => (
    <>
      <path d="M15.5 6l4 4-4 4M19.5 10H10a5 5 0 0 0 0 10h2.5" />
    </>
  ),
  right: () => (
    <>
      <path d="M9.5 7l5 5-5 5" />
    </>
  ),
  share: () => (
    <>
      <path d="M12 14.5V4M8 8l4-4 4 4M6 12v6a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2v-6" />
    </>
  ),
  tilt: () => (
    <>
      <path d="M4.5 19.5h15M6 19.5L17 6" />
    </>
  ),
  undo: () => (
    <>
      <path d="M8.5 6L4.5 10l4 4M4.5 10H14a5 5 0 0 1 0 10h-2.5" />
    </>
  ),
  wall: () => (
    <>
      <rect x="4" y="5" width="16" height="14" rx="1.5" />
      <path d="M4 9.7h16M4 14.3h16M10 5v4.7M14 9.7v4.6M9 14.3V19" />
    </>
  ),} satisfies Record<string, () => JSX.Element>;

export type IconName = keyof typeof PATHS;
export const ICON_NAMES = Object.keys(PATHS) as IconName[];

export interface IconProps {
  name: IconName;
  /** Pixel size; the default comes from .gn-ic (18). */
  size?: number;
  className?: string;
  /** When set the icon is named for assistive technology, otherwise it is decorative (aria-hidden). */
  title?: string;
  style?: CSSProperties;
}

export function Icon({ name, size, className, title, style }: IconProps) {
  const Body = PATHS[name];
  const sized: CSSProperties | undefined = size ? { width: size, height: size, ...style } : style;
  return (
    <svg className={`gn-ic${className ? ` ${className}` : ''}`} viewBox="0 0 24 24" style={sized} aria-hidden={title ? undefined : true} role={title ? 'img' : undefined} aria-label={title} focusable="false">
      <Body />
    </svg>
  );
}

/**
 * The AdLucem mark: a circle in ink, a centre dot, an orange shadow towards the lower left. It reads the tokens, so it follows the theme
 * (in the dark theme the circle and the dot take --ink and the shadow --sun, which is what the light version does too).
 */
export function Logo({ size = 22, className }: { size?: number; className?: string }) {
  return (
    <svg className={`gn-logo${className ? ` ${className}` : ''}`} viewBox="0 0 24 24" width={size} height={size} aria-hidden="true" focusable="false">
      <circle cx="12" cy="12" r="9.2" className="gn-logo-ring" />
      <path d="M12 12L6.4 17.6" className="gn-logo-shadow" />
      <circle cx="12" cy="12" r="1.7" className="gn-logo-dot" />
    </svg>
  );
}
