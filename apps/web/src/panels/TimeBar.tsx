import { useEffect, useRef, useState } from 'react';
import { useLocale, useT, intlTag } from '../i18n/index.ts';
import { useDocValue, useShadow, useStore, useTime } from '../state/hooks.tsx';
import { fmtNum } from '../state/format.ts';
import { formatClock, formatSignedMinutes } from '../state/parsers.ts';
import { isoDateInZone, parseIsoDate, secondsOfDay, zonedToInstant } from '../state/time.ts';

/** Time scrubber, date picker, "now" mode, play and pause, and the apparent, mean and civil time readout. */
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

  return (
    <section className="timebar" aria-label={t('time.title')}>
      <div className="time-controls">
        <div className="field">
          <label htmlFor="time-date" className="field-label">{t('time.date')}</label>
          <input id="time-date" type="date" value={dateIso} onChange={(e) => setLocal(e.target.value, minutes)} min="1700-01-01" max="2500-12-31" />
        </div>
        <div className="field grow">
          <label htmlFor="time-slider" className="field-label">
            {t('time.clock', { zone })}: <span data-testid="time-local">{formatClock(secs / 3600)}</span>
          </label>
          <input id="time-slider" className="slider" type="range" min={0} max={1439} step={1} value={minutes} onChange={(e) => setLocal(dateIso, Number(e.target.value))} aria-valuetext={formatClock(secs / 3600)} />
        </div>
        <div className="row">
          <button type="button" onClick={() => store.setClockNow(Date.now())} aria-pressed={time.clock === 'now'}>
            {t('time.now')}
          </button>
          <button type="button" onClick={() => store.play(time.playing === 'day' ? 'off' : 'day')} aria-pressed={time.playing === 'day'}>
            {time.playing === 'day' ? t('time.pause') : t('time.playDay')}
          </button>
          <button type="button" onClick={() => store.play(time.playing === 'year' ? 'off' : 'year')} aria-pressed={time.playing === 'year'}>
            {time.playing === 'year' ? t('time.pause') : t('time.playYear')}
          </button>
        </div>
      </div>
      <p className="time-date" data-testid="time-date">{fmtDate}{time.clock === 'now' ? ` (${t('time.followingClock')})` : ''}</p>
      {sh ? (
        <dl className="readout" data-testid="readout">
          <div><dt>{t('time.apparent')}</dt><dd data-testid="t-apparent">{formatClock(sh.apparentTimeHours, true)}</dd></div>
          <div><dt>{t('time.mean')}</dt><dd data-testid="t-mean">{formatClock(sh.meanTimeHours, true)}</dd></div>
          <div><dt>{t('time.civil')}</dt><dd data-testid="t-civil">{formatClock(sh.civilTimeHours, true)}</dd></div>
          {Math.abs(watchGap) > 1 / 120 ? <div><dt>{t('time.watch')}</dt><dd data-testid="t-watch">{formatClock(secs / 3600, true)}</dd></div> : null}
          <div><dt>{t('time.eot')}</dt><dd>{formatSignedMinutes(sh.equationOfTimeMinutes)}</dd></div>
          <div><dt>{t('time.altitude')}</dt><dd>{fmtNum(locale, sh.sunAltitudeDeg, 1)}°</dd></div>
          <div><dt>{t('time.azimuth')}</dt><dd>{fmtNum(locale, sh.sunAzimuthDeg, 1)}°</dd></div>
          <div><dt>{t('time.declination')}</dt><dd>{fmtNum(locale, sh.declinationDeg, 2)}°</dd></div>
          <div><dt>{t('time.shadow')}</dt><dd>{sh.sunlit ? t('time.shadowOn') : t(sh.sunAltitudeDeg <= 0 ? 'time.shadowNight' : 'time.shadowOff')}</dd></div>
        </dl>
      ) : null}
      <p className="sr-only" role="status" aria-live="polite" data-testid="shadow-live">{announce}</p>
    </section>
  );
}
