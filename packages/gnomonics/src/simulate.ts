/** simulate(doc, instant): the state of the shadow at one instant (pure; time is an argument). */
import type { DialDocument } from '@adlucem/document';
import { equationOfTimeSeconds, sunDirectionEnu, sunHourAngleRad, type TimeZoneProvider } from '@adlucem/astro';
import { buildContext, defaultTimeZoneProvider, guardedTimeZone } from './context.ts';
import { isSunlit, toPlane } from './frames.ts';
import { shadowPoint } from './general.ts';
import { R2D, dot, type V2 } from './vec.ts';

export interface ShadowState {
  instantMs: number;
  /** Sun above the horizon and in front of the receiver plane. */
  sunlit: boolean;
  sunAzimuthDeg: number;
  sunAltitudeDeg: number;
  hourAngleDeg: number;
  declinationDeg: number;
  equationOfTimeMinutes: number;
  /** Hours in [0, 24). */
  apparentTimeHours: number;
  meanTimeHours: number;
  civilTimeHours: number;
  /** Shadow of the nodus on the drawing axes, mm, or null when not lit. */
  shadowTipMm: V2 | null;
  /** Shadow of the style (polar style) or of the gnomon (foot to nodus), or null when not lit. */
  styleShadowMm: { from: V2; to: V2 } | null;
}

const wrap24 = (h: number): number => ((h % 24) + 24) % 24;

export function simulate(doc: DialDocument, instant: number, opts: { timeZone?: TimeZoneProvider; horizonMask?: (azimuthRad: number) => number } = {}): ShadowState {
  const ctx = buildContext(doc, opts.horizonMask ? { horizonMask: opts.horizonMask } : {});
  const s = sunDirectionEnu(instant, ctx.latRad, ctx.lonRad);
  const Hrad = sunHourAngleRad(instant, ctx.lonRad);
  const eotSec = equationOfTimeSeconds(instant);
  const az = Math.atan2(s[0], s[1]) * R2D;
  const alt = Math.asin(Math.max(-1, Math.min(1, s[2]))) * R2D;
  const dec = Math.asin(Math.max(-1, Math.min(1, dot(s, ctx.axisEnu)))) * R2D;
  const apparent = wrap24(12 + (Hrad * R2D) / 15);
  const mean = wrap24(apparent - eotSec / 3600);
  const utHours = (((instant % 86_400_000) + 86_400_000) % 86_400_000) / 3_600_000;
  const tz = guardedTimeZone(opts.timeZone ?? defaultTimeZoneProvider(), doc.place.longitudeDeg);
  const std = doc.time.zoneMeridianDeg !== undefined ? (doc.time.zoneMeridianDeg * 60) / 15 : tz.standardOffsetMinutes(doc.place.timeZone, instant);
  const dstMin = doc.time.daylightSaving ? tz.utcOffsetMinutes(doc.place.timeZone, instant) - tz.standardOffsetMinutes(doc.place.timeZone, instant) : 0;
  const civil = wrap24(utHours + (std + dstMin) / 60);
  const lit = isSunlit(ctx.frame, s) && !(ctx.horizonMask && s[2] <= Math.sin(ctx.horizonMask(Math.atan2(s[0], s[1]))));
  let tip: V2 | null = null;
  let style: { from: V2; to: V2 } | null = null;
  if (lit) {
    const sp = toPlane(ctx.frame, s);
    tip = shadowPoint(ctx.caster.nodus, sp);
    if (tip) {
      if (ctx.caster.kind === 'polarStyle' && ctx.caster.styleBase && ctx.caster.styleDir) {
        const from = shadowPoint(ctx.caster.styleBase, sp);
        const end: [number, number, number] = [
          ctx.caster.styleBase[0] + ctx.caster.styleLengthMm * ctx.caster.styleDir[0],
          ctx.caster.styleBase[1] + ctx.caster.styleLengthMm * ctx.caster.styleDir[1],
          ctx.caster.styleBase[2] + ctx.caster.styleLengthMm * ctx.caster.styleDir[2],
        ];
        const to = shadowPoint(end, sp);
        if (from && to) style = { from, to };
      } else {
        style = { from: [ctx.caster.foot[0], ctx.caster.foot[1]], to: tip };
      }
    }
  }
  return {
    instantMs: instant, sunlit: lit, sunAzimuthDeg: ((az % 360) + 360) % 360, sunAltitudeDeg: alt, hourAngleDeg: Hrad * R2D, declinationDeg: dec,
    equationOfTimeMinutes: eotSec / 60, apparentTimeHours: apparent, meanTimeHours: mean, civilTimeHours: civil, shadowTipMm: tip, styleShadowMm: style,
  };
}

