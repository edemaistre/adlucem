import { useMemo, useState } from 'react';
import { sunLowPrecision, julianCenturiesFromInstant } from '@gnomon/astro';
import { horizontalDialSkeleton } from '@gnomon/gnomonics';

const D2R = Math.PI / 180;

export function App() {
  const [lat, setLat] = useState(45.76);
  const [lon, setLon] = useState(4.84);
  const [instant, setInstant] = useState(() => Date.UTC(2026, 5, 21, 10, 0, 0));

  const dial = useMemo(() => {
    const sun = sunLowPrecision(instant);
    // Skeleton: hour angle from UTC, mean sun, no equation of time (replaced in Phase 1 and 2).
    const utHours = (instant % 86_400_000) / 3_600_000;
    const H = ((utHours - 12) * 15 + lon) * D2R;
    void julianCenturiesFromInstant;
    return horizontalDialSkeleton({
      latitudeDeg: lat,
      sizeMm: 200,
      nodusHeightMm: 50,
      sunDeclinationRad: sun.declinationRad,
      sunHourAngleRad: H,
    });
  }, [lat, lon, instant]);

  const half = 100;
  return (
    <main style={{ fontFamily: 'system-ui', padding: 16 }}>
      <h1>Gnomon</h1>
      <label>
        Latitude <input aria-label="Latitude" type="number" value={lat} step="0.01" onChange={(e) => setLat(Number(e.target.value))} />
      </label>{' '}
      <label>
        Longitude <input aria-label="Longitude" type="number" value={lon} step="0.01" onChange={(e) => setLon(Number(e.target.value))} />
      </label>{' '}
      <label>
        UTC hour{' '}
        <input aria-label="UTC hour" type="range" min={0} max={24} step={0.1} value={(instant % 86_400_000) / 3_600_000}
          onChange={(e) => setInstant(Math.floor(instant / 86_400_000) * 86_400_000 + Number(e.target.value) * 3_600_000)} />
      </label>
      <svg data-testid="dial" viewBox={`${-half} ${-half} ${2 * half} ${2 * half}`} width={480} height={480} style={{ border: '1px solid #ccc', display: 'block', marginTop: 12 }}>
        {dial.ir.entities.map((e) =>
          e.type === 'polyline' ? (
            <polyline key={e.id} points={e.points.map(([x, y]) => `${x},${-y}`).join(' ')} fill="none" stroke="#111" strokeWidth={e.style?.strokeMm ?? 0.3} />
          ) : null,
        )}
        {dial.shadowTip && <line data-testid="shadow" x1={0} y1={0} x2={dial.shadowTip[0]} y2={-dial.shadowTip[1]} stroke="#c33" strokeWidth={1} />}
      </svg>
    </main>
  );
}
