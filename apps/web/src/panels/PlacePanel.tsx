import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocale, useT } from '../i18n/index.ts';
import { FieldShell, NumberField, TextField } from '../components/fields.tsx';
import { setPlaceCoordinate } from '../state/actions.ts';
import { useDocValue, useStore } from '../state/hooks.tsx';
import { formatCoordinate, parseCoordinate, type CoordAxis } from '../state/parsers.ts';
import { detectTimeZone, isValidTimeZone, listTimeZones, nominalZoneForLongitude } from '../state/time.ts';

/** Latitude or longitude typed as people write it: decimal, comma, N/S/E/W, degrees minutes seconds. */
export function CoordField({ axis, adapt = false }: { axis: CoordAxis; adapt?: boolean }) {
  const t = useT();
  const locale = useLocale();
  const store = useStore();
  const field = axis === 'lat' ? 'latitudeDeg' : 'longitudeDeg';
  const value = useDocValue<number>(`place.${field}`) ?? 0;
  const id = `coord-${axis}-${useId()}`;
  const [draft, setDraft] = useState(String(value));
  const [error, setError] = useState<string | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(() => {
    const p = parseCoordinate(draftRef.current, axis);
    if (!(p.ok && Math.abs(p.value - value) < 1e-9)) {
      setDraft(String(value));
      setError(null);
    }
  }, [value, axis]);
  const onText = (text: string): void => {
    setDraft(text);
    const p = parseCoordinate(text, axis);
    if (!p.ok) {
      setError(t(`error.coord.${p.reason}.${axis}`));
      return;
    }
    const r = setPlaceCoordinate(store, field, p.value, { coalesceKey: `coord:${axis}`, adapt });
    setError(r.ok ? null : t('error.invalidValue', { message: r.error }));
  };
  const p = parseCoordinate(draft, axis);
  return (
    <FieldShell id={id} label={t(`f.place.${field}`)} error={error} help={t(`help.coord.${axis}`) + (p.ok ? ` ${formatCoordinate(p.value, axis, 4, locale === 'fr' ? 'fr' : 'en')}` : '')}>
      <input
        id={id}
        type="text"
        inputMode="text"
        autoComplete="off"
        spellCheck={false}
        value={draft}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-help${error ? ` ${id}-err` : ''}`}
        onChange={(e) => onText(e.target.value)}
        onBlur={() => {
          store.breakCoalescing();
          if (!error) setDraft(String(value));
        }}
      />
    </FieldShell>
  );
}

type GeoState = { kind: 'idle' } | { kind: 'busy' } | { kind: 'done' } | { kind: 'error'; key: string };

export function GeolocationButton({ adapt = false }: { adapt?: boolean }) {
  const t = useT();
  const store = useStore();
  const [state, setState] = useState<GeoState>({ kind: 'idle' });
  const supported = typeof navigator !== 'undefined' && !!navigator.geolocation;
  const locate = (): void => {
    if (!supported) {
      setState({ kind: 'error', key: 'geo.unavailable' });
      return;
    }
    setState({ kind: 'busy' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = Math.round(pos.coords.latitude * 1e4) / 1e4;
        const lon = Math.round(pos.coords.longitude * 1e4) / 1e4;
        store.breakCoalescing();
        setPlaceCoordinate(store, 'latitudeDeg', lat, { adapt });
        store.set('place.longitudeDeg', lon);
        store.breakCoalescing();
        setState({ kind: 'done' });
      },
      (err) => {
        const key = err.code === 1 ? 'geo.denied' : err.code === 2 ? 'geo.positionUnavailable' : err.code === 3 ? 'geo.timeout' : 'geo.unavailable';
        setState({ kind: 'error', key });
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  };
  return (
    <div className="geo">
      <button type="button" onClick={locate} disabled={state.kind === 'busy'} aria-describedby="geo-status">
        {t('geo.button')}
      </button>
      <p id="geo-status" className="field-help" role="status">
        {state.kind === 'busy' ? t('geo.busy') : state.kind === 'done' ? t('geo.done') : state.kind === 'error' ? t(state.key) : supported ? t('geo.hint') : t('geo.unavailable')}
      </p>
    </div>
  );
}

export function TimeZonePicker() {
  const t = useT();
  const store = useStore();
  const zone = useDocValue<string>('place.timeZone') ?? 'UTC';
  const lon = useDocValue<number>('place.longitudeDeg') ?? 0;
  const zones = useMemo(() => listTimeZones(), []);
  const [query, setQuery] = useState('');
  const id = useId();
  const matches = useMemo(() => {
    const q = query.trim().toLowerCase().replace(/ /g, '_');
    const list = q === '' ? zones : zones.filter((z) => z.toLowerCase().includes(q));
    return list.slice(0, 300);
  }, [zones, query]);
  const choose = (z: string): void => {
    if (isValidTimeZone(z)) store.set('place.timeZone', z);
  };
  const detected = detectTimeZone();
  const options = matches.includes(zone) ? matches : [zone, ...matches];
  return (
    <fieldset className="tzpicker">
      <legend>{t('f.place.timeZone')}</legend>
      <p className="current" data-testid="timezone-current">
        {t('tz.current', { zone })}
      </p>
      <div className="field">
        <label htmlFor={`${id}-q`} className="field-label">
          {t('tz.search')}
        </label>
        <input id={`${id}-q`} type="search" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" spellCheck={false} />
      </div>
      <div className="field">
        <label htmlFor={`${id}-sel`} className="field-label">
          {t('tz.list', { count: matches.length })}
        </label>
        <select id={`${id}-sel`} size={5} value={zone} onChange={(e) => choose(e.target.value)}>
          {options.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
      </div>
      <div className="row">
        <button type="button" onClick={() => choose(detected)} disabled={zone === detected}>
          {t('tz.useBrowser', { zone: detected })}
        </button>
        <button type="button" onClick={() => choose(nominalZoneForLongitude(lon))}>
          {t('tz.useNominal', { zone: nominalZoneForLongitude(lon) })}
        </button>
      </div>
    </fieldset>
  );
}

export function PlacePanel({ adapt = false, compact = false }: { adapt?: boolean; compact?: boolean }) {
  const t = useT();
  return (
    <div className="panel-section">
      <TextField path="place.name" label={t('f.place.name')} maxLength={200} />
      <div className="grid2">
        <CoordField axis="lat" adapt={adapt} />
        <CoordField axis="lon" adapt={adapt} />
      </div>
      <GeolocationButton adapt={adapt} />
      {compact ? null : <NumberField path="place.elevationM" label={t('f.place.elevationM')} unit="m" optional min={-1000} max={9000} />}
      <TimeZonePicker />
    </div>
  );
}
