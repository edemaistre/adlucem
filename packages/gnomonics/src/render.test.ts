import { describe, expect, it } from 'vitest';
import { buildContext, generalHourLine, nodusShadow, nodusShadowAzAlt, render, renderDetailed, simulate, outlineRegion, sunsetHourAngle, planeFrame, toPlane, fromPlane, isSunlit, hourRayTrig, hourRayVector, classicalHourDirection, closedFormCentre, classifyPlane, litHourAngles } from './index.ts';
import { checkInvariants, type Entity, type DrawingIR } from '@gnomon/drawing';
import type { DialDocument } from '@gnomon/document';
import { createIntlTimeZoneProvider } from '@gnomon/astro';
import { baseDoc, fullDoc } from '../test/helpers.ts';

const D2R = Math.PI / 180;
const poly = (ir: DrawingIR, kind: string): Extract<Entity, { type: 'polyline' }>[] => ir.entities.filter((e): e is Extract<Entity, { type: 'polyline' }> => e.type === 'polyline' && e.provenance.kind === kind);

describe('frames', () => {
  it('south-facing vertical wall: n = -north, v = up, u = east (conventions.md section 5)', () => {
    const f = planeFrame({ normalAzimuthDeg: 180, tiltDeg: 90, rotationDeg: 0 });
    const close = (a: number[], b: number[]): void => a.forEach((x, i) => expect(x).toBeCloseTo(b[i]!, 12));
    close(f.n, [0, -1, 0]);
    close(f.v, [0, 0, 1]);
    close(f.u, [1, 0, 0]);
  });
  it('horizontal preset: u east, v north; rotation turns the drawing axes counter-clockwise', () => {
    const f = planeFrame({ normalAzimuthDeg: 180, tiltDeg: 0, rotationDeg: 90 });
    // drawing x axis = cos90 u - sin90 v = -v = south; y axis = u = east
    expect(f.U[1]).toBeCloseTo(-1, 12);
    expect(f.V[0]).toBeCloseTo(1, 12);
    const enu: [number, number, number] = [0.3, -0.5, 0.2];
    const p = toPlane(f, enu);
    const back = fromPlane(f, p);
    back.forEach((x, i) => expect(x).toBeCloseTo(enu[i]!, 12));
  });
  it('sunlit test needs altitude above 0 and the Sun in front', () => {
    const f = planeFrame({ normalAzimuthDeg: 180, tiltDeg: 90, rotationDeg: 0 });
    expect(isSunlit(f, [0, -0.6, 0.8])).toBe(true);
    expect(isSunlit(f, [0, 0.6, 0.8])).toBe(false);
    expect(isSunlit(f, [0, -0.6, -0.8])).toBe(false);
  });
});

describe('render: every line family', () => {
  const full = fullDoc({ lat: 48.85, lon: 2.35, An: 190, tau: 75 });
  full.lines.sidereal.enabled = true;
  full.lines.declination.sets.push('zodiac');
  const { ir, info } = renderDetailed(full);
  it('emits every family with provenance and passes the invariants', () => {
    expect(checkInvariants(ir, outlineRegion(full.outline))).toEqual([]);
    const fams = new Set(ir.entities.map((e) => e.provenance.family ?? e.provenance.kind));
    for (const f of ['hour', 'declination', 'analemma', 'noon', 'noonOtherPlace', 'babylonian', 'italian', 'unequal', 'sidereal', 'azimuth', 'altitude', 'horizon', 'furniture', 'outline', 'border']) expect(fams.has(f), f).toBe(true);
    const layers = new Set(ir.entities.map((e) => e.layer));
    for (const l of ['hours', 'declination', 'analemma', 'furniture', 'construction', 'text', 'cut', 'engrave']) expect(layers.has(l as never), l).toBe(true);
  });
  it('hour lines of a polar style are read at the style edge, others at the nodus', () => {
    expect(poly(ir, 'hour').every((e) => e.provenance.reads === 'styleEdge')).toBe(true);
    expect(poly(ir, 'declination').every((e) => e.provenance.reads === 'nodus')).toBe(true);
    const g = fullDoc();
    g.caster = { kind: 'perpendicular', footMm: [0, 0], heightMm: 40 };
    expect(poly(render(g), 'hour').every((e) => e.provenance.reads === 'nodus')).toBe(true);
  });
  it('subdivisions down to 1 minute', () => {
    const d = baseDoc();
    d.lines.hours = { enabled: true, firstHour: 11, lastHour: 12, stepMinutes: 1, longitudeCorrected: false };
    const hours = poly(render(d), 'hour');
    expect(hours.length).toBe(61);
    expect(new Set(hours.map((e) => e.id)).size).toBe(61);
  });
  it('numerals on whole hours in Roman or Arabic, anchored inside the outline', () => {
    const numerals = ir.entities.filter((e) => e.type === 'text' && e.provenance.kind === 'numeral');
    expect(numerals.length).toBeGreaterThan(5);
    expect(numerals.some((e) => e.type === 'text' && e.text === 'XII')).toBe(true);
    expect(info.anchors.length).toBe(numerals.length);
    const a = baseDoc();
    a.layout.numerals = { enabled: true, style: 'arabic', heightMm: 6 };
    expect(render(a).entities.some((e) => e.type === 'text' && e.text === '12')).toBe(true);
    const r = baseDoc({ lat: 60 });
    r.lines.hours.firstHour = 0;
    r.lines.hours.lastHour = 24;
    r.layout.numerals = { enabled: true, style: 'roman', heightMm: 6 };
    const txt = render(r).entities.filter((e) => e.type === 'text').map((e) => (e as { text: string }).text);
    expect(txt).toContain('IV');
    expect(txt).toContain('IX');
  });
  it('furniture: centre, substyle, foot and style footprint, with thickness when given', () => {
    expect(info.centreMm).not.toBeNull();
    expect(info.styleHeightDeg).toBeCloseTo((Math.asin(Math.abs(buildContext(full).nDotA)) * 180) / Math.PI, 9);
    expect(renderDetailed(baseDoc({ lat: 48.85 })).info.styleHeightDeg).toBeCloseTo(48.85, 9);
    expect(info.substyleDir).not.toBeNull();
    const kinds = new Set(ir.entities.filter((e) => e.layer === 'furniture').map((e) => e.provenance.kind));
    for (const k of ['centre', 'substyle', 'nodusFoot', 'style']) expect(kinds.has(k)).toBe(true);
    const t = baseDoc({ caster: { kind: 'polarStyle', footMm: [0, 0], standOffMm: 0, nodusAlongStyleMm: 40, lengthMm: 60, thicknessMm: 2 } });
    t.lines.furniture = { centreMark: true, substyleLine: true, nodusFoot: true, styleOutline: true };
    const r = render(t);
    const style = poly(r, 'style')[0]!;
    expect(style.points).toHaveLength(5);
    // a parallel style gets no dial centre but a substyle line
    const par = baseDoc({ lat: 45, An: 180, tau: 45, caster: { kind: 'polarStyle', footMm: [0, 0], standOffMm: 30, nodusAlongStyleMm: 40 } });
    par.lines.furniture = { centreMark: true, substyleLine: true, nodusFoot: true, styleOutline: true };
    const rp = renderDetailed(par);
    expect(rp.info.centreMm).toBeNull();
    expect(poly(rp.ir, 'substyle').length).toBe(1);
    // a zero-length footprint still draws
    const z = baseDoc({ caster: { kind: 'polarStyle', footMm: [0, 0], standOffMm: 0, nodusAlongStyleMm: 0, lengthMm: 0 } });
    z.lines.furniture = { centreMark: false, substyleLine: true, nodusFoot: false, styleOutline: true };
    expect(poly(render(z), 'style').length).toBe(1);
    expect(render(z).entities.some((e) => e.provenance.kind === 'substyle')).toBe(true);
    // perpendicular gnomon has no style footprint nor centre mark
    const pg = baseDoc({ caster: { kind: 'perpendicular', footMm: [0, 0], heightMm: 30 } });
    pg.lines.furniture = { centreMark: true, substyleLine: true, nodusFoot: true, styleOutline: true };
    const rg = renderDetailed(pg);
    expect(rg.ir.entities.filter((e) => e.provenance.kind === 'centre' || e.provenance.kind === 'style' || e.provenance.kind === 'substyle')).toHaveLength(0);
    expect(rg.info.substyleDir).toBeNull();
  });
  it('declination sets: solstices, equinoxes, zodiac, months and dates, de-duplicated, with dates and declinations', () => {
    const d = baseDoc({ outline: { kind: 'rect', widthMm: 1200, heightMm: 1200, centerMm: [0, 0] } });
    d.lines.hours.enabled = false;
    d.lines.declination = { enabled: true, sets: ['solstices', 'equinoxes', 'zodiac', 'months', { kind: 'date', month: 5, day: 4 }, { kind: 'date', month: 5, day: 4 }, 'solstices'] };
    const lines = poly(render(d), 'declination');
    const decs = lines.map((l) => l.provenance.declinationDeg!);
    expect(Math.max(...decs)).toBeGreaterThan(23.3);
    expect(Math.min(...decs)).toBeLessThan(-23.3);
    expect(lines.some((l) => l.provenance.dateIso === '2026-05-04')).toBe(true);
    expect(lines.filter((l) => l.provenance.dateIso === '2026-05-04').length).toBe(1);
    expect(lines.some((l) => l.id.startsWith('decl-zodiac'))).toBe(true);
    expect(lines.filter((l) => l.id.startsWith('decl-month')).length).toBeGreaterThanOrEqual(10);
  });
});

describe('time bases', () => {
  const analemmaDoc = (mut: (d: DialDocument) => void): DialDocument => {
    const d = baseDoc({ lat: 48.85, lon: 2.35, outline: { kind: 'rect', widthMm: 600, heightMm: 600, centerMm: [0, 0] } });
    d.lines.hours.enabled = false;
    d.lines.analemmas = { enabled: true, hours: [12], branches: 'full' };
    mut(d);
    return d;
  };
  it('half-year branches split the analemma at the solstices', () => {
    const full = poly(render(analemmaDoc(() => {})), 'analemma');
    const half = poly(render(analemmaDoc((d) => { d.lines.analemmas.branches = 'halfYear'; })), 'analemma');
    expect(full.every((e) => e.provenance.branch === 'full')).toBe(true);
    const branches = new Set(half.map((e) => e.provenance.branch));
    expect(branches.has('winter')).toBe(true);
    expect(branches.has('summer')).toBe(true);
  });
  it('civil time shifts the analemma by the longitude difference to the zone meridian, and daylight saving splits it', () => {
    const tz = createIntlTimeZoneProvider();
    const mean = poly(render(analemmaDoc(() => {}), { timeZone: tz }), 'analemma');
    const civil = poly(render(analemmaDoc((d) => { d.time.basis = 'civil'; }), { timeZone: tz }), 'analemma');
    expect(civil[0]!.provenance.timeBasis).toBe('civil');
    expect(mean[0]!.provenance.timeBasis).toBe('mean');
    // Paris is at 2.35 E on the 15 E meridian: civil noon is 12.7 deg of hour angle earlier than mean noon -> lines differ by far
    expect(civil[0]!.points[0]![0]).not.toBeCloseTo(mean[0]!.points[0]![0], 0);
    const dst = poly(render(analemmaDoc((d) => { d.time.basis = 'civil'; d.time.daylightSaving = true; }), { timeZone: tz }), 'analemma');
    expect(dst.length).toBeGreaterThan(civil.length);
    expect(dst.some((e) => e.provenance.label.includes('daylight saving'))).toBe(true);
    // explicit zone meridian
    const zm = poly(render(analemmaDoc((d) => { d.time.basis = 'civil'; d.time.zoneMeridianDeg = 2.35; }), { timeZone: tz }), 'analemma');
    expect(zm[0]!.points[0]![0]).toBeCloseTo(mean[0]!.points[0]![0], 6);
  });
  it('longitude-corrected hour lines are shifted by lon minus zone meridian', () => {
    const d = baseDoc({ lat: 48.85, lon: 2.35 });
    d.lines.hours = { enabled: true, firstHour: 12, lastHour: 12, stepMinutes: 60, longitudeCorrected: true };
    d.time.zoneMeridianDeg = 15;
    const h = poly(render(d), 'hour')[0]!;
    expect(h.provenance.hourAngleDeg).toBeCloseTo(2.35 - 15, 12);
    expect(h.provenance.label).toContain('longitude-corrected');
    const nz = baseDoc({ lat: 48.85, lon: 2.35 });
    nz.lines.hours = { enabled: true, firstHour: 12, lastHour: 12, stepMinutes: 60, longitudeCorrected: true };
    const h2 = poly(render(nz, { timeZone: createIntlTimeZoneProvider() }), 'hour')[0]!;
    expect(h2.provenance.hourAngleDeg).toBeCloseTo(2.35 - 15, 12);
  });
  it('apparent noon of another place is the hour line at lon minus lon2', () => {
    const d = baseDoc({ lat: 45, lon: 5 });
    d.lines.hours.enabled = false;
    d.lines.noonOtherPlace = { enabled: true, longitudeDeg: -20 };
    const e = poly(render(d), 'noonOtherPlace')[0]!;
    expect(e.provenance.hourAngleDeg).toBeCloseTo(25, 12);
  });
});

describe('helpers and corner cases', () => {
  it('sunset hour angle is null in polar day and night, and 90 deg at the equinox', () => {
    const ctx = buildContext(baseDoc({ lat: 80 }));
    expect(sunsetHourAngle(ctx, 0.3)).toBeNull();
    expect(sunsetHourAngle(ctx, -0.3)).toBeNull();
    expect(sunsetHourAngle(buildContext(baseDoc({ lat: 40 })), 0)).toBeCloseTo(Math.PI / 2, 12);
    expect(sunsetHourAngle(buildContext(baseDoc({ lat: 90 })), 0.1)).toBeNull();
  });
  it('azimuth and altitude shadows follow the nodus geometry', () => {
    const ctx = buildContext(baseDoc({ lat: 45, An: 180, tau: 0, caster: { kind: 'perpendicular', footMm: [0, 0], heightMm: 50 } }));
    const p = nodusShadowAzAlt(ctx, 180 * D2R, 45 * D2R)!;
    // Sun due south at 45 deg: shadow 50 mm due north
    expect(p[0]).toBeCloseTo(0, 9);
    expect(p[1]).toBeCloseTo(50, 9);
    expect(nodusShadowAzAlt(ctx, 0, -0.1)).toBeNull();
    expect(nodusShadow(ctx, 0, Math.PI)).toBeNull();
  });
  it('no hour line when the Sun never lights it; hour lines never emitted with step 0', () => {
    const ctx = buildContext(baseDoc({ lat: 45, An: 0, tau: 90 }));
    expect(generalHourLine(ctx, 0)).toBeNull();
    const d = baseDoc();
    d.lines.hours.stepMinutes = 0;
    expect(poly(render(d), 'hour')).toHaveLength(0);
  });
  it('border: shapes, too large an offset and a notch that cannot be inset', () => {
    const shapes: DialDocument['outline'][] = [
      { kind: 'rect', widthMm: 100, heightMm: 80, centerMm: [0, 0] },
      { kind: 'circle', diameterMm: 100, centerMm: [0, 0] },
      { kind: 'ellipse', widthMm: 100, heightMm: 60, centerMm: [0, 0] },
      { kind: 'polygon', pointsMm: [[-50, -40], [50, -40], [0, 50]] },
    ];
    for (const o of shapes) {
      const d = baseDoc({ outline: o });
      d.layout.border = { enabled: true, offsetMm: 5 };
      const ir = render(d);
      expect(ir.entities.some((e) => e.provenance.kind === 'border')).toBe(true);
      expect(checkInvariants(ir, outlineRegion(o))).toEqual([]);
      d.layout.border = { enabled: true, offsetMm: 500 };
      expect(render(d).entities.some((e) => e.provenance.kind === 'border')).toBe(false);
      d.layout.border = { enabled: true, offsetMm: 0 };
      expect(render(d).entities.some((e) => e.provenance.kind === 'border')).toBe(false);
    }
    const d = baseDoc({ outline: { kind: 'polygon', pointsMm: [[0, 0], [10, 0]] } });
    d.layout.border = { enabled: true, offsetMm: 1 };
    expect(render(d).entities.some((e) => e.provenance.kind === 'border')).toBe(false);
    // concave L polygon: inset of the reflex vertex stays inside, so the border exists
    const L = baseDoc({ outline: { kind: 'polygon', pointsMm: [[-50, -50], [50, -50], [50, 0], [0, 0], [0, 50], [-50, 50]] } });
    L.layout.border = { enabled: true, offsetMm: 5 };
    expect(render(L).entities.some((e) => e.provenance.kind === 'border')).toBe(true);
    // a sliver where mitres cross: no border
    const sliver = baseDoc({ outline: { kind: 'polygon', pointsMm: [[-50, -1], [50, -1], [50, 1], [-50, 1]] } });
    sliver.layout.border = { enabled: true, offsetMm: 5 };
    expect(render(sliver).entities.some((e) => e.provenance.kind === 'border')).toBe(false);
  });
  it('closed-form helpers: classification fallbacks', () => {
    expect(classifyPlane({ normalAzimuthDeg: 180, tiltDeg: 0, rotationDeg: 0 }, 90)).toBe('equatorial');
    expect(classifyPlane({ normalAzimuthDeg: 45, tiltDeg: 100, rotationDeg: 0 }, 30)).toBe('inclinedDeclining');
    expect(classicalHourDirection('general', { normalAzimuthDeg: 45, tiltDeg: 100, rotationDeg: 0 }, 0.5, 0.3)).toBeNull();
    expect(classicalHourDirection('horizontal', { normalAzimuthDeg: 180, tiltDeg: 0, rotationDeg: 0 }, 0, 0.3)).toBeNull();
    expect(closedFormCentre({ normalAzimuthDeg: 180, tiltDeg: 45, rotationDeg: 0 }, 45 * D2R, [0, 0, 10])).toBeNull();
    expect(hourRayTrig({ normalAzimuthDeg: 180, tiltDeg: 0, rotationDeg: 0 }, 45 * D2R, [0, 0, 10], 0.2).kind).toBe('ray');
    expect(hourRayVector({ normalAzimuthDeg: 180, tiltDeg: 0, rotationDeg: 0 }, 0, [0, 0, 10], 0.2).kind).toBe('line');
    expect(litHourAngles(buildContext(baseDoc({ lat: 45, An: 180, tau: 0 })), 0).length).toBe(1);
  });
});

describe('simulate', () => {
  const doc = baseDoc({ lat: 48.85, lon: 2.35, caster: { kind: 'polarStyle', footMm: [0, 0], standOffMm: 20, nodusAlongStyleMm: 40, lengthMm: 80 } });
  it('summer solstice noon in Paris: Sun due south, about 64 degrees up, tip north of the foot', () => {
    // 11:52 UTC is about local apparent noon at 2.35 E on 21 June (mean noon 11:50.6 UTC, equation of time about -2 min)
    const s = simulate(doc, Date.UTC(2026, 5, 21, 11, 52));
    expect(s.sunlit).toBe(true);
    expect(Math.abs(s.sunAzimuthDeg - 180)).toBeLessThan(2);
    expect(s.sunAltitudeDeg).toBeGreaterThan(63);
    expect(s.sunAltitudeDeg).toBeLessThan(65);
    expect(s.declinationDeg).toBeGreaterThan(23.3);
    expect(Math.abs(s.apparentTimeHours - 12)).toBeLessThan(0.05);
    expect(s.shadowTipMm![1]).toBeGreaterThan(s.styleShadowMm!.from[1] - 1);
    expect(s.styleShadowMm).not.toBeNull();
    expect(Math.abs(s.equationOfTimeMinutes)).toBeLessThan(3);
    // Paris summer: clock 13:xx with DST in the zone, 12:xx standard
    const std = simulate(doc, Date.UTC(2026, 5, 21, 11, 52), { timeZone: createIntlTimeZoneProvider() });
    expect(Math.floor(std.civilTimeHours)).toBe(12);
    const dstDoc = { ...doc, time: { ...doc.time, daylightSaving: true } };
    expect(Math.floor(simulate(dstDoc, Date.UTC(2026, 5, 21, 11, 52), { timeZone: createIntlTimeZoneProvider() }).civilTimeHours)).toBe(13);
    const zm = { ...doc, time: { ...doc.time, zoneMeridianDeg: 30 } };
    expect(Math.floor(simulate(zm, Date.UTC(2026, 5, 21, 11, 52)).civilTimeHours)).toBe(13);
  });
  it('night: not lit, no tip; gnomon shadow runs from the foot to the tip', () => {
    const n = simulate(doc, Date.UTC(2026, 5, 21, 0, 0));
    expect(n.sunlit).toBe(false);
    expect(n.shadowTipMm).toBeNull();
    expect(n.styleShadowMm).toBeNull();
    const g = baseDoc({ lat: 48.85, lon: 2.35, caster: { kind: 'perpendicular', footMm: [5, 6], heightMm: 30 } });
    const s = simulate(g, Date.UTC(2026, 5, 21, 11, 52));
    expect(s.styleShadowMm!.from).toEqual([5, 6]);
    expect(s.styleShadowMm!.to).toEqual(s.shadowTipMm);
  });
  it('agrees with the geometry: the tip lies on the shadow of the nodus for the reported declination and hour angle', () => {
    const ctx = buildContext(doc);
    const s = simulate(doc, Date.UTC(2026, 8, 1, 9, 30));
    const tip = nodusShadow(ctx, s.declinationDeg * D2R, s.hourAngleDeg * D2R)!;
    expect(s.shadowTipMm![0]).toBeCloseTo(tip[0], 6);
    expect(s.shadowTipMm![1]).toBeCloseTo(tip[1], 6);
  });
});

describe('gallery', () => {
  it('renders every gallery document with the IR invariants intact', async () => {
    const mod = (await import('@gnomon/document')) as unknown as { gallery?: { id: string; document: DialDocument }[] };
    const entries = mod.gallery ?? [];
    expect(entries.length).toBeGreaterThan(5);
    const empty: string[] = [];
    for (const g of entries) {
      const ir = render(g.document);
      expect(checkInvariants(ir, outlineRegion(g.document.outline)), g.id).toEqual([]);
      if (ir.entities.filter((e) => e.layer === 'hours' || e.layer === 'analemma' || e.layer === 'declination').length === 0) empty.push(g.id);
    }
    // Known: equatorial-rome has a 90 mm gnomon on a 300 mm circle; its declination circles (radius z cot(dec) >= 208 mm) fall outside the plate.
    expect(empty.filter((id) => id !== 'equatorial-rome')).toEqual([]);
  });
});

describe('horizon-mask hook', () => {
  it('trims declination lines and the live shadow to the Sun above the mask', () => {
    const doc = baseDoc({ lat: 45, lon: 5, outline: { kind: 'rect', widthMm: 1500, heightMm: 1500, centerMm: [0, 0] } });
    doc.lines.hours.enabled = false;
    doc.lines.declination = { enabled: true, sets: ['solstices'] };
    doc.lines.azimuth = { enabled: true, valuesDeg: [120] };
    const open = render(doc);
    const masked = render(doc, { horizonMask: () => 20 * D2R });
    const length = (ir: DrawingIR): number => ir.entities.filter((e) => e.provenance.kind === 'declination').reduce((s, e) => s + (e as { points: [number, number][] }).points.length, 0);
    expect(length(masked)).toBeGreaterThan(0);
    const total = (ir: DrawingIR): number => ir.entities.filter((e) => e.provenance.kind === 'declination').reduce((sum, e) => {
      const p = (e as { points: [number, number][] }).points;
      let l = 0;
      for (let i = 0; i + 1 < p.length; i++) l += Math.hypot(p[i + 1]![0] - p[i]![0], p[i + 1]![1] - p[i]![1]);
      return sum + l;
    }, 0);
    expect(total(masked)).toBeLessThan(total(open));
    expect(checkInvariants(masked, outlineRegion(doc.outline))).toEqual([]);
    const lowSun = Date.UTC(2026, 11, 21, 15, 30);
    expect(simulate(doc, lowSun).sunlit).toBe(true);
    expect(simulate(doc, lowSun, { horizonMask: () => 80 * D2R }).sunlit).toBe(false);
    expect(simulate(doc, lowSun, { horizonMask: () => 80 * D2R }).shadowTipMm).toBeNull();
    const az = render(doc, { horizonMask: () => 10 * D2R }).entities.filter((e) => e.provenance.kind === 'azimuth');
    expect(az.length).toBeGreaterThan(0);
  });
});

describe('unknown time zone names do not throw', () => {
  it('render and simulate fall back to the whole-hour meridian of the place', () => {
    const d = baseDoc({ lat: 45, lon: 7 });
    d.place.timeZone = 'Nowhere/Land';
    d.time = { basis: 'civil', daylightSaving: true, epochYear: 2026, leapCycleMean: false };
    d.lines.analemmas = { enabled: true, hours: [12], branches: 'full' };
    d.lines.hours = { enabled: true, firstHour: 12, lastHour: 12, stepMinutes: 60, longitudeCorrected: true };
    const r = renderDetailed(d);
    expect(r.info.zoneMeridianDeg).toBe(0);
    expect(checkInvariants(r.ir, outlineRegion(d.outline))).toEqual([]);
    const s = simulate(d, Date.UTC(2026, 5, 21, 10));
    expect(Math.floor(s.civilTimeHours)).toBe(10);
  });
  it('a different provider for the same zone name gets its own date table', () => {
    const d = baseDoc({ lat: 45, lon: 5 });
    d.time = { basis: 'civil', daylightSaving: true, epochYear: 2026, leapCycleMean: false };
    d.lines.hours.enabled = false;
    d.lines.analemmas = { enabled: true, hours: [12], branches: 'full' };
    const never: import('@gnomon/astro').TimeZoneProvider = { utcOffsetMinutes: () => 60, standardOffsetMinutes: () => 60 };
    const always: import('@gnomon/astro').TimeZoneProvider = { utcOffsetMinutes: () => 120, standardOffsetMinutes: () => 60 };
    const a = render(d, { timeZone: never }).entities.filter((e) => e.provenance.kind === 'analemma');
    const b = render(d, { timeZone: always }).entities.filter((e) => e.provenance.kind === 'analemma');
    expect(a.length).toBeGreaterThan(0);
    expect(b.length).toBeGreaterThan(0);
    expect(a[0]!.provenance.label).not.toContain('daylight saving');
    expect(b[0]!.provenance.label).toContain('daylight saving');
  });
});
