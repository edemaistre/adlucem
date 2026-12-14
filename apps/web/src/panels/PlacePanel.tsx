import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useLocale, useT } from '../i18n/index.ts';
import { docLang } from '../i18n/docLang.ts';
import { Button } from '../components/Button.tsx';
import { Field } from '../components/controls.tsx';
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
    const p = parseCoordinate(draftRef.current, axis, locale === 'de');
    if (!(p.ok && Math.abs(p.value - value) < 1e-9)) {
      setDraft(String(value));
      setError(null);
    }
  }, [value, axis]);
  const onText = (text: string): void => {
    setDraft(text);
    const p = parseCoordinate(text, axis, locale === 'de');
    if (!p.ok) {
      setError(t(`error.coord.${p.reason}.${axis}`));
      return;
    }
    const r = setPlaceCoordinate(store, field, p.value, { coalesceKey: `coord:${axis}`, adapt });
    setError(r.ok ? null : t('error.invalidValue', { message: r.error }));
  };
  const p = parseCoordinate(draft, axis, locale === 'de');
  return (
    <FieldShell id={id} label={t(`f.place.${field}`)} error={error} help={t(`help.coord.${axis}`) + (p.ok ? ` ${formatCoordinate(p.value, axis, 4, docLang(locale))}` : '')}>
      <input
        id={id}
        type="text"
        className="gn-input gn-mono"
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
    <div className="gn-geo">
      <Button sm variant="secondary" icon="locate" onClick={locate} disabled={state.kind === 'busy'} aria-describedby="geo-status">
        {t('geo.button')}
      </Button>
      <p id="geo-status" className="gn-hint" role="status">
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
    <div className="gn-set" role="group" aria-labelledby={`${id}-h`}>
      <h3 className="gn-over" id={`${id}-h`}>{t('f.place.timeZone')}</h3>
      <p className="gn-tz-current" data-testid="timezone-current">
        {t('tz.current', { zone })}
      </p>
      <Field id={`${id}-q`} label={t('tz.search')}>
        <input id={`${id}-q`} type="search" className="gn-input" value={query} onChange={(e) => setQuery(e.target.value)} autoComplete="off" spellCheck={false} />
      </Field>
      <Field id={`${id}-sel`} label={t('tz.list', { count: matches.length })}>
        <select id={`${id}-sel`} size={5} className="gn-input gn-listbox gn-mono" value={zone} onChange={(e) => choose(e.target.value)}>
          {options.map((z) => (
            <option key={z} value={z}>
              {z}
            </option>
          ))}
        </select>
      </Field>
      <div className="gn-cluster">
        <Button sm variant="secondary" onClick={() => choose(detected)} disabled={zone === detected}>
          {t('tz.useBrowser', { zone: detected })}
        </Button>
        <Button sm variant="secondary" onClick={() => choose(nominalZoneForLongitude(lon))}>
          {t('tz.useNominal', { zone: nominalZoneForLongitude(lon) })}
        </Button>
      </div>
    </div>
  );
}

export function PlacePanel({ adapt = false, compact = false }: { adapt?: boolean; compact?: boolean }) {
  const t = useT();
  return (
    <div className="panel-section gn-place">
      <TextField path="place.name" label={t('f.place.name')} maxLength={200} />
      <div className="gn-pair">
        <CoordField axis="lat" adapt={adapt} />
        <CoordField axis="lon" adapt={adapt} />
      </div>
      <GeolocationButton adapt={adapt} />
      {compact ? null : <NumberField path="place.elevationM" label={t('f.place.elevationM')} unit="m" optional min={-1000} max={9000} />}
      <TimeZonePicker />
    </div>
  );
}
