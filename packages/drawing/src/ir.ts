/**
 * Drawing IR: resolution-independent entities in millimetres, y up (conventions.md section 5).
 * Screen, PDF, DXF and laser outputs all read this structure. Provenance on every entity.
 */
export type Layer = 'hours' | 'declination' | 'analemma' | 'furniture' | 'construction' | 'text' | 'cut' | 'engrave';

export interface Provenance {
  /** Machine kind: 'hour', 'declination', 'analemma', 'outline', 'style', ... */
  kind: string;
  /** Human label, e.g. "10 h apparent solar time". */
  label: string;
  /** Hour angle in degrees, when the entity represents one. */
  hourAngleDeg?: number;
  /** Declination in degrees, when the entity represents one. */
  declinationDeg?: number;
  /** ISO date (UTC) when the entity represents a date. */
  dateIso?: string;
}

export interface Style {
  strokeMm?: number;
  dash?: number[];
  /** Semantic colour name, resolved by the renderer. */
  tone?: 'ink' | 'accent' | 'muted';
}

interface Base {
  id: string;
  layer: Layer;
  provenance: Provenance;
  style?: Style;
}

export interface PolylineEntity extends Base {
  type: 'polyline';
  points: [number, number][];
  closed?: boolean;
}

export interface CircleEntity extends Base {
  type: 'circle';
  center: [number, number];
  radiusMm: number;
}

export interface TextEntity extends Base {
  type: 'text';
  position: [number, number];
  text: string;
  heightMm: number;
  /** Counter-clockwise degrees. */
  angleDeg?: number;
  anchor?: 'start' | 'middle' | 'end';
}

export type Entity = PolylineEntity | CircleEntity | TextEntity;

export interface DrawingIR {
  version: 1;
  /** Bounding box of the receiver outline: [minX, minY, maxX, maxY], mm. */
  bounds: [number, number, number, number];
  entities: Entity[];
}

export function emptyIR(): DrawingIR {
  return { version: 1, bounds: [0, 0, 0, 0], entities: [] };
}
