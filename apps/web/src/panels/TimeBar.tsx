import { useEffect, useMemo, useRef, useState } from 'react';
import { sunRiseTransitSet } from '@adlucem/astro';
import { Button } from '../components/Button.tsx';
import { Chip } from '../components/Chip.tsx';
import { Icon } from '../components/icons.tsx';
import { RangeInput } from '../components/controls.tsx';
import { useLocale, useT, intlTag } from '../i18n/index.ts';
import { useDocValue, useShadow, useStore, useTime } from '../state/hooks.tsx';
import { fmtNum } from '../state/format.ts';
import { formatClock } from '../state/parsers.ts';
import { isoDateInZone, parseIsoDate, secondsOfDay, zonedToInstant } from '../state/time.ts';

const D2R = Math.PI / 180;
const MINUS = '\u2212';

/** Measured values use the true minus sign in both languages. */
const trueMinus = (s: string): string => s.replace(/^-/, MINUS);

/** Equation of time as signed minutes and seconds with the true minus sign ("min" and "s" are the symbols of both languages). */
function signedMinSec(minutes: number): string {
  const total = Math.round(Math.abs(minutes) * 60);
  const sign = minutes < 0 ? MINUS : '+';
  return `${sign}${Math.floor(total / 60)} min ${String(total % 60).padStart(2, '0')} s`;
}

interface DayBand {
  /** Stretches of the 24 h scale, as fractions from 0 to 1, where the sun is above the horizon. */
  bands: [number, number][];
  rise: string | null;
  set: string | null;
  state: 'normal' | 'polarDay' | 'polarNight';
}

/** Sunrise and sunset of the date and place from the astronomy engine (standard rise and set altitude), as fractions of the local day. */
export function dayBand(dateIso: string, zone: string, latitudeDeg: number, longitudeDeg: number): DayBand {
  const d = parseIsoDate(dateIso);
  if (!d) return { bands: [], rise: null, set: null, state: 'normal' };
  try {
    const t0 = zonedToInstant(d.year, d.month, d.day, 0, 0, 0, zone);
    const r = sunRiseTransitSet(t0, latitudeDeg * D2R, longitudeDeg * D2R);
    if (r.state === 'polarDay') return { bands: [[0, 1]], rise: null, set: null, state: 'polarDay' };
    if (r.state === 'polarNight') return { bands: [], rise: null, set: null, state: 'polarNight' };
    const frac = (ms: number): number => secondsOfDay(ms, zone) / 86400;
    const a = r.rise === null ? null : frac(r.rise);
    const b = r.set === null ? null : frac(r.set);
    const hhmm = (ms: number | null): string | null => (ms === null ? null : formatClock(secondsOfDay(ms, zone) / 3600));
    let bands: [number, number][];
    if (a !== null && b !== null) bands = a <= b ? [[a, b]] : [[0, b], [a, 1]];
    else if (a !== null) bands = [[a, 1]];
    else if (b !== null) bands = [[0, b]];
    else bands = [];
    return { bands, rise: hhmm(r.rise), set: hhmm(r.set), state: 'normal' };
  } catch {
    return { bands: [], rise: null, set: null, state: 'normal' };
  }
}

/**
 * Time bar. First row: date button, civil time in large figures with the zone, the day slider with the daylight band computed by the engine,
 * then Now, Day and Year. Second row: the readouts, separated by rules; the true solar time is the one in sun ink. On a phone the
 * readouts fold into a disclosure. The shadow announcements and the testids of the former bar are kept.
 */
export function TimeBar() {
  const t = useT();
  const locale = useLocale();
  const store = useStore();
  const time = useTime();
  const zone = useDocValue<string>('place.timeZone') ?? 'UTC';
  const sh = useShadow();
  const [announce, setAnnounce] = useState('');
  const dateIso = isoDateInZone(time.instantMs, zone);
  const secs = secondsOfDay(time.instantMs, zone);
  const minutes = Math.floor(secs / 60);
  // The kernel's civil time is zone time without daylight saving. When the zone clock differs (summer time), show the watch time too.
  const watchGap = sh ? ((((secs / 3600 - sh.civilTimeHours) % 24) + 36) % 24) - 12 : 0;

  const setLocal = (dateStr: string, minuteOfDay: number): void => {
    const d = parseIsoDate(dateStr);
    if (!d) return;
    store.scrubTo(zonedToInstant(d.year, d.month, d.day, Math.floor(minuteOfDay / 60), minuteOfDay % 60, 0, zone));
  };

  // Spoken readout: updated 700 ms after the last change and not while an animation plays.
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (!sh || time.playing !== 'off') return;
    timer.current = setTimeout(() => {
      setAnnounce(
        sh.sunlit
          ? t('time.announceLit', { apparent: formatClock(sh.apparentTimeHours), civil: formatClock(Math.abs(watchGap) > 1 / 120 ? secs / 3600 : sh.civilTimeHours), alt: fmtNum(locale, sh.sunAltitudeDeg, 0), az: fmtNum(locale, sh.sunAzimuthDeg, 0) })
          : t('time.announceDark', { apparent: formatClock(sh.apparentTimeHours) }),
      );
    }, 700);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [sh, time.playing, t]);

  const fmtDate = (() => {
    try {
      return new Intl.DateTimeFormat(intlTag(locale), { timeZone: zone, dateStyle: 'full' }).format(new Date(time.instantMs));
    } catch {
      return dateIso;
    }
  })();

  const lat = useDocValue<number>('place.latitudeDeg') ?? 0;
  const lon = useDocValue<number>('place.longitudeDeg') ?? 0;
  const band = useMemo(() => dayBand(dateIso, zone, lat, lon), [dateIso, zone, lat, lon]);
  const [showReadouts, setShowReadouts] = useState(false);
  const dateInput = useRef<HTMLInputElement>(null);
  const fmtShort = (() => {
    try {
      return new Intl.DateTimeFormat(intlTag(locale), { timeZone: zone, dateStyle: 'medium' }).format(new Date(time.instantMs));
    } catch {
      return dateIso;
    }
  })();
  const deg = (v: number, d: number): string => `${trueMinus(fmtNum(locale, v, d))}°`;
  const dayLabel = band.state === 'polarDay' ? t('timebar.polarDay') : band.state === 'polarNight' ? t('timebar.polarNight') : band.rise && band.set ? t('timebar.dayBand', { rise: band.rise, set: band.set }) : '';

  return (
    <section className="gn-timebar" aria-label={t('time.title')}>
      <div className="gn-timebar__row">
        <div className="gn-datebtn gn-btn gn-btn--secondary" onClick={() => {
          try {
            dateInput.current?.showPicker?.();
          } catch {
            // the browser may refuse outside a user gesture: the native control still works
          }
        }}>
          <Icon name="calendar" size={16} />
          <span>{fmtShort}</span>
          <input ref={dateInput} id="time-date" className="gn-datebtn__input" type="date" aria-label={t('time.date')} value={dateIso} onChange={(e) => setLocal(e.target.value, minutes)} min="1700-01-01" max="2500-12-31" />
        </div>
        <div className="gn-timebar__clock">
          <span className="gn-mono gn-timebar__big" data-testid="time-local">{formatClock(secs / 3600)}</span>
          <span className="gn-hint gn-timebar__zone">{zone}</span>
        </div>
        <div className="gn-daybar">
          <div className="gn-daybar__track" aria-hidden="true">
            {band.bands.map(([a, b], i) => (
              <span key={i} className="gn-daybar__band" style={{ insetInlineStart: `${a * 100}%`, inlineSize: `${(b - a) * 100}%` }} />
            ))}
          </div>
          <RangeInput time id="time-slider" aria-label={t('time.clock', { zone })} aria-describedby={dayLabel ? 'time-day-desc' : undefined} min={0} max={1439} step={1} value={minutes} onChange={(e) => setLocal(dateIso, Number(e.target.value))} aria-valuetext={formatClock(secs / 3600)} />
          <div className="gn-daybar__scale gn-mono" aria-hidden="true">
            {[0, 6, 12, 18, 24].map((h) => (
              <span key={h}>{`${h} h`}</span>
            ))}
          </div>
          <p id="time-day-desc" className="gn-sr-only">{dayLabel}</p>
        </div>
        <div className="gn-timebar__buttons">
          <Button sm variant="secondary" className={time.clock === 'now' ? 'is-now' : undefined} onClick={() => store.setClockNow(Date.now())} aria-pressed={time.clock === 'now'}>
            {t('time.now')}
          </Button>
          <Button sm variant="secondary" icon={time.playing === 'day' ? undefined : 'play'} onClick={() => store.play(time.playing === 'day' ? 'off' : 'day')} aria-pressed={time.playing === 'day'} aria-label={time.playing === 'day' ? t('time.pause') : t('time.playDay')}>
            {time.playing === 'day' ? t('time.pause') : t('timebar.day')}
          </Button>
          <Button sm variant="secondary" icon={time.playing === 'year' ? undefined : 'play'} onClick={() => store.play(time.playing === 'year' ? 'off' : 'year')} aria-pressed={time.playing === 'year'} aria-label={time.playing === 'year' ? t('time.pause') : t('time.playYear')}>
            {time.playing === 'year' ? t('time.pause') : t('timebar.year')}
          </Button>
        </div>
      </div>
      <p className="gn-sr-only" data-testid="time-date">{fmtDate}{time.clock === 'now' ? ` (${t('time.followingClock')})` : ''}</p>
      {sh ? (
        <>
          <button type="button" className="gn-btn gn-btn--sm gn-timebar__toggle" aria-expanded={showReadouts} aria-controls="timebar-readouts" onClick={() => setShowReadouts((v) => !v)}>
            {showReadouts ? t('timebar.hideReadouts') : t('timebar.showReadouts')}
            <Icon name="chev" size={16} />
          </button>
          <dl id="timebar-readouts" className="gn-readouts" data-open={showReadouts} data-testid="readout" aria-label={t('timebar.readouts')}>
            <div className="gn-readout is-live"><dt>{t('time.apparent')}</dt><dd className="gn-mono" data-testid="t-apparent">{formatClock(sh.apparentTimeHours, true)}</dd></div>
            <div className="gn-readout"><dt>{t('time.mean')}</dt><dd className="gn-mono" data-testid="t-mean">{formatClock(sh.meanTimeHours, true)}</dd></div>
            <div className="gn-readout"><dt>{t('time.civil')}</dt><dd className="gn-mono" data-testid="t-civil">{formatClock(sh.civilTimeHours, true)}</dd></div>
            {Math.abs(watchGap) > 1 / 120 ? <div className="gn-readout"><dt>{t('time.watch')}</dt><dd className="gn-mono" data-testid="t-watch">{formatClock(secs / 3600, true)}</dd></div> : null}
            <div className="gn-readout"><dt>{t('time.eot')}</dt><dd className="gn-mono">{signedMinSec(sh.equationOfTimeMinutes)}</dd></div>
            <div className="gn-readout"><dt>{t('time.altitude')}</dt><dd className="gn-mono">{deg(sh.sunAltitudeDeg, 1)}</dd></div>
            <div className="gn-readout"><dt>{t('time.azimuth')}</dt><dd className="gn-mono">{deg(sh.sunAzimuthDeg, 1)}</dd></div>
            <div className="gn-readout"><dt>{t('time.declination')}</dt><dd className="gn-mono">{deg(sh.declinationDeg, 2)}</dd></div>
            <div className="gn-readout gn-readout--shadow" data-testid="t-shadow">
              <dt>{t('time.shadow')}</dt>
              <dd>
                {sh.sunlit ? (
                  <Chip sun>{t('time.shadowOn')}</Chip>
                ) : (
                  <>
                    <Chip dot dotColour="var(--ink-3)">{t('time.shadowNone')}</Chip>
                    <span className="gn-hint gn-readout__why">{t(sh.sunAltitudeDeg <= 0 ? 'time.shadowNightWhy' : 'time.shadowOffWhy')}</span>
                  </>
                )}
              </dd>
            </div>
          </dl>
        </>
      ) : null}
      <p className="sr-only" role="status" aria-live="polite" data-testid="shadow-live">{announce}</p>
    </section>
  );
}
