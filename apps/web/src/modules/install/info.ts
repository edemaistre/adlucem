/**
 * buildInstallInfo(doc, { language, instantMs }): the content of the build-and-install sheet, from the document and the kernel.
 * Strings come from installCatalog through a TFunction; numbers come from the kernel (planeFrame, buildContext, the Sun).
 */
import { planeToWall, hemisphereOf, type DialDocument } from '@adlucem/document';
import type { BuildInstallInfo, LabeledValue } from '@adlucem/exporters';
import { buildContext, fromPlane, outlineRegion, planeFrame } from '@adlucem/gnomonics';
import { createIntlTimeZoneProvider, sunDirectionEnu, type TimeZoneProvider } from '@adlucem/astro';
import { regionBounds } from '@adlucem/drawing';
import { translatorFor, type Language, type TFunction } from '../types.ts';
import { installCatalog } from './catalog.ts';
import { localApparentNoon } from './noon.ts';
import { equationOfTimeTable, formatSignedDuration } from '../watch/explain.ts';

const D2R = Math.PI / 180;
const R2D = 180 / Math.PI;

export interface InstallInfoOptions {
  language: Language;
  /** The date the noon check and the zone offsets are computed for. */
  instantMs: number;
  /** Application translator. Default: a translator over installCatalog for `language`. */
  t?: TFunction;
  /** Spacing of the equation of time table, days. Default 15. */
  tableStepDays?: number;
  timeZone?: TimeZoneProvider;
}

export type InstallSheetInfo = BuildInstallInfo;

/**
 * Angle between the polar axis and the dial plane, degrees in [0, 90]: asin(|n . a|) with n from planeFrame and
 * a = (0, cos latitude, sin latitude) in ENU (conventions.md sections 4 and 5).
 */
export function styleAngleDeg(doc: DialDocument): number {
  const n = planeFrame(doc.plane).n;
  const phi = doc.place.latitudeDeg * D2R;
  const nDotA = n[1] * Math.cos(phi) + n[2] * Math.sin(phi);
  return Math.asin(Math.min(1, Math.abs(nDotA))) * R2D;
}

const mod = (x: number, m: number): number => ((x % m) + m) % m;

function num(x: number, digits: number, lang: Language): string {
  const r = Math.round(x * 10 ** digits) / 10 ** digits;
  const s = (Object.is(r, -0) ? 0 : r).toFixed(digits);
  return lang === 'en' ? s : s.replace('.', ',');
}

function compass(bearingDeg: number, t: TFunction): string {
  const names = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
  return t(`install.compass.${names[Math.round(mod(bearingDeg, 360) / 45) % 8]!}`);
}

function latText(lat: number, lang: Language): string {
  return `${num(Math.abs(lat), 3, lang)}° ${lat >= 0 ? 'N' : 'S'}`;
}
function lonText(lon: number, lang: Language): string {
  return `${num(Math.abs(lon), 3, lang)}\u00b0 ${lon >= 0 ? (lang === 'de' ? 'O' : 'E') : lang === 'fr' || lang === 'es' || lang === 'it' ? 'O' : 'W'}`;
}

function sub(a: [number, number, number], b: [number, number, number]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

/** Seconds to add to the dial reading to get zone time (without daylight saving), by time basis. */
function correctionSeconds(doc: DialDocument, eotSeconds: number, lonCorrSeconds: number): number {
  const { basis } = doc.time;
  if (basis === 'civil') return doc.lines.analemmas.enabled ? 0 : -eotSeconds;
  if (basis === 'mean') return -lonCorrSeconds;
  return -eotSeconds - (doc.lines.hours.longitudeCorrected ? 0 : lonCorrSeconds);
}

export function buildInstallInfo(doc: DialDocument, options: InstallInfoOptions): InstallSheetInfo {
  const lang = options.language;
  const t = options.t ?? translatorFor(installCatalog, lang);
  const tz = options.timeZone ?? createIntlTimeZoneProvider();
  const instantMs = options.instantMs;
  const zone = doc.place.timeZone;
  const lat = doc.place.latitudeDeg;
  const lon = doc.place.longitudeDeg;
  const north = hemisphereOf(lat) === 'north';
  const ctx = buildContext(doc);
  const frame = ctx.frame;
  const caster = ctx.caster;
  const mm = (v: number): string => t('install.dim.mm', { value: num(v, 1, lang) });
  const mm2 = (x: number, y: number): string => t('install.dim.mm2', { x: num(x, 1, lang), y: num(y, 1, lang) });

  // Place and orientation.
  const placeVars = { lat: latText(lat, lang), lon: lonText(lon, lang), zone };
  const place: LabeledValue = {
    label: t('install.place'),
    value: doc.place.name ? t('install.place.value', { ...placeVars, name: doc.place.name }) : t('install.place.valueNoName', placeVars),
  };

  const tilt = doc.plane.tiltDeg;
  const bearing = mod(doc.plane.normalAzimuthDeg, 360);
  const isHorizontal = Math.abs(tilt) < 1;
  const isVertical = Math.abs(tilt - 90) < 1;
  const wall = planeToWall(bearing, tilt, north ? 'north' : 'south');
  let orientationText: string;
  if (isHorizontal) orientationText = t('install.orientation.horizontal');
  else if (isVertical) {
    const d = wall.declinationDeg;
    const declination =
      Math.abs(d) < 0.05
        ? t(north ? 'install.wall.direct.north' : 'install.wall.direct.south')
        : t('install.wall.declination', {
            degrees: num(Math.abs(d), 1, lang),
            direction: t(north ? (d > 0 ? 'install.wall.dir.westOfSouth' : 'install.wall.dir.eastOfSouth') : d > 0 ? 'install.wall.dir.eastOfNorth' : 'install.wall.dir.westOfNorth'),
          });
    orientationText = t('install.orientation.vertical', { bearing: num(bearing, 1, lang), compass: compass(bearing, t), declination });
  } else {
    orientationText = t('install.orientation.inclined', { tilt: num(tilt, 1, lang), bearing: num(bearing, 1, lang), compass: compass(bearing, t), reclination: num(wall.reclinationDeg, 1, lang) });
  }

  // Dimensions.
  const rows: LabeledValue[] = [];
  const o = doc.outline;
  const bounds = regionBounds(outlineRegion(o));
  const bw = bounds[2] - bounds[0];
  const bh = bounds[3] - bounds[1];
  const plate =
    o.kind === 'rect' ? t('install.dim.plate.rect', { width: num(o.widthMm, 1, lang), height: num(o.heightMm, 1, lang) })
    : o.kind === 'circle' ? t('install.dim.plate.circle', { diameter: num(o.diameterMm, 1, lang) })
    : o.kind === 'ellipse' ? t('install.dim.plate.ellipse', { width: num(o.widthMm, 1, lang), height: num(o.heightMm, 1, lang) })
    : t('install.dim.plate.polygon', { count: o.pointsMm.length, width: num(bw, 1, lang), height: num(bh, 1, lang) });
  rows.push({ label: t('install.dim.plate'), value: plate });
  if (caster.kind === 'polarStyle') {
    rows.push({ label: t('install.dim.styleLength'), value: mm(caster.styleLengthMm) });
    rows.push({ label: t('install.dim.styleStandOff'), value: mm(caster.styleBase![2]) });
    rows.push({ label: t('install.dim.nodusAlong'), value: mm(Math.hypot(...sub(caster.nodus, caster.styleBase!))) });
    rows.push({ label: t('install.dim.foot'), value: mm2(caster.styleBase![0], caster.styleBase![1]) });
    rows.push({ label: t('install.dim.nodusHeight'), value: mm(caster.nodus[2]) });
  } else if (caster.kind === 'perpendicular') {
    rows.push({ label: t('install.dim.gnomonHeight'), value: mm(caster.nodus[2]) });
    rows.push({ label: t('install.dim.foot'), value: mm2(caster.foot[0], caster.foot[1]) });
  } else {
    rows.push({ label: t('install.dim.nodusPosition'), value: t('install.dim.mm3', { x: num(caster.nodus[0], 1, lang), y: num(caster.nodus[1], 1, lang), z: num(caster.nodus[2], 1, lang) }) });
  }
  rows.push({ label: t('install.dim.centre'), value: caster.centre ? mm2(caster.centre[0], caster.centre[1]) : t('install.dim.centre.none') });

  // Style angle.
  const angle = styleAngleDeg(doc);

  // Alignment. The noon check is computed for the date of instantMs.
  const noon = localApparentNoon(lon, zone, instantMs);
  const noonSun = sunDirectionEnu(noon.instantMs, lat * D2R, lon * D2R);
  const noonAzimuth = mod(Math.atan2(noonSun[0], noonSun[1]) * R2D, 360);
  const noonVars = { date: noon.dateIso, noon: noon.clock, zone };

  const steps: string[] = [];
  if (isHorizontal) steps.push(t('install.align.horizontal.level'));
  else if (isVertical) steps.push(t('install.align.vertical.plumb'));
  else steps.push(t('install.align.inclined.tilt', { tilt: num(tilt, 1, lang), reclination: num(wall.reclinationDeg, 1, lang) }));

  if (!isHorizontal) {
    const angleToNormal = Math.abs(mod(noonAzimuth - bearing + 180, 360) - 180);
    steps.push(
      t('install.align.wall.declination', {
        bearing: num(bearing, 1, lang), compass: compass(bearing, t), ...noonVars,
        noonDirection: t(Math.abs(mod(noonAzimuth + 180, 360) - 180) < 90 ? 'install.align.noonDirection.north' : 'install.align.noonDirection.south'),
        angle: num(angleToNormal, 1, lang),
      }),
    );
  }

  if (caster.kind === 'polarStyle' && caster.styleDir) {
    const e = fromPlane(frame, caster.styleDir);
    const az = mod(Math.atan2(e[0], e[1]) * R2D, 360);
    const el = Math.asin(Math.max(-1, Math.min(1, e[2]))) * R2D;
    steps.push(t('install.align.style.free', { azimuth: num(az, 1, lang), compass: compass(az, t), elevation: num(Math.abs(el), 1, lang), side: t(el >= 0 ? 'install.align.side.above' : 'install.align.side.below') }));
  } else if (caster.kind === 'perpendicular') {
    steps.push(t('install.align.gnomon.perpendicular', { height: num(caster.nodus[2], 1, lang) }));
  } else {
    steps.push(t('install.align.nodus.free', { x: num(caster.nodus[0], 1, lang), y: num(caster.nodus[1], 1, lang), z: num(caster.nodus[2], 1, lang) }));
  }

  if (isHorizontal) {
    steps.push(t('install.align.horizontal.north', noonVars));
    steps.push(t('install.align.horizontal.fix'));
  } else {
    steps.push(t('install.align.wall.noon', noonVars));
  }

  // Reading the dial.
  const stdMin = tz.standardOffsetMinutes(zone, instantMs);
  const zoneMeridian = (stdMin / 60) * 15;
  const lonDiff = mod(lon - zoneMeridian + 180, 360) - 180;
  const lonCorrSeconds = lonDiff * 240;
  const addLongitudeSeconds = -lonCorrSeconds;
  const longitudeText =
    Math.round(addLongitudeSeconds) === 0
      ? t('install.read.longitude.none')
      : t(lonDiff < 0 ? 'install.read.longitude.west' : 'install.read.longitude.east', { value: formatSignedDuration(addLongitudeSeconds, { plus: true }), degrees: num(Math.abs(lonDiff), 2, lang) });

  const basis = doc.time.basis;
  const lonCorrected = doc.lines.hours.longitudeCorrected;
  const paragraphs: string[] = [];
  if (basis === 'apparent') paragraphs.push(lonCorrected ? t('install.read.basis.apparentLongitude', { meridian: num(zoneMeridian, 2, lang) }) : t('install.read.basis.apparent'));
  else if (basis === 'mean') paragraphs.push(t('install.read.basis.mean'));
  else paragraphs.push(t('install.read.basis.civil', { zone, dst: t(doc.time.daylightSaving ? 'install.read.dst.applied' : 'install.read.dst.notApplied') }));
  paragraphs.push(t(caster.kind === 'polarStyle' ? 'install.read.shadow.style' : 'install.read.shadow.nodus'));
  if (basis === 'apparent') paragraphs.push(t(lonCorrected ? 'install.read.correction.apparentLongitude' : 'install.read.correction.apparent', { longitude: longitudeText }));
  else if (basis === 'mean') paragraphs.push(t('install.read.correction.mean', { longitude: longitudeText }));
  else paragraphs.push(t('install.read.correction.civil'));
  const year = doc.time.epochYear;
  const jan = tz.utcOffsetMinutes(zone, Date.UTC(year, 0, 15, 12));
  const jul = tz.utcOffsetMinutes(zone, Date.UTC(year, 6, 15, 12));
  if (jan !== jul && !(basis === 'civil' && doc.time.daylightSaving)) paragraphs.push(t('install.read.dst', { zone, minutes: Math.abs(jan - jul) }));

  // Equation of time table.
  const table = equationOfTimeTable(year, options.tableStepDays ?? 15, { leapCycleMean: doc.time.leapCycleMean });
  const tableRows = table.map((r) => [
    r.dateIso,
    formatSignedDuration(r.equationOfTimeSeconds, { plus: true }),
    formatSignedDuration(correctionSeconds(doc, r.equationOfTimeSeconds, lonCorrSeconds), { plus: true }),
  ]);

  const title = doc.meta.title.trim() !== '' ? doc.meta.title : t('install.title.fallback');
  return {
    title,
    subtitle: t('install.subtitle'),
    place,
    orientation: { label: t('install.orientation'), value: orientationText },
    dimensions: { heading: t('install.dim.heading'), rows },
    styleAngle: { heading: t('install.angle.heading'), label: t('install.angle.label'), value: t('install.angle.value', { degrees: num(angle, 2, lang) }), note: t('install.angle.note') },
    alignment: { heading: t('install.align.heading'), steps },
    howToRead: { heading: t('install.read.heading'), paragraphs },
    equationOfTime: {
      heading: t('install.eot.heading'),
      columns: [t('install.eot.col.date'), t('install.eot.col.eot'), t('install.eot.col.correction')],
      rows: tableRows,
      note: t('install.eot.note', { year, mean: doc.time.leapCycleMean ? t('install.eot.note.mean') : '' }),
    },
    footer: t('install.footer', { title, page: '{page}', pages: '{pages}' }),
  };
}
