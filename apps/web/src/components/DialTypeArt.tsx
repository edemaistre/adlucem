import type { PresetId } from '@adlucem/document';
import equatorial from '../assets/dial-types/equatorial.svg?url';
import horizontal from '../assets/dial-types/horizontal.svg?url';
import inclinedDeclining from '../assets/dial-types/inclinedDeclining.svg?url';
import meridian from '../assets/dial-types/meridian.svg?url';
import polar from '../assets/dial-types/polar.svg?url';
import verticalDeclining from '../assets/dial-types/verticalDeclining.svg?url';
import verticalDirect from '../assets/dial-types/verticalDirect.svg?url';

/**
 * Illustrations of the dial types: flat vector drawings made with Nano Banana 3 SVG Layering on Scenario, in the AdLucem palette
 * (blue style, orange shadow, grey plate). Files are in src/assets/dial-types, background removed. Decorative: the label names the type.
 * The art sits on a light tile (`.gn-typeart`) so the dark lines stay readable in the dark theme too.
 */
const SRC: Record<PresetId, string> = { horizontal, verticalDirect, verticalDeclining, inclinedDeclining, polar, equatorial, meridian };

export function DialTypeArt({ preset, width }: { preset: PresetId; width?: number }) {
  return <img className="gn-typeart" src={SRC[preset]} alt="" width={width} draggable={false} />;
}
