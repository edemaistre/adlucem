/** A measured value: 11 px label over a gn-mono value. `live` (sun ink) is reserved for the true solar time, the one value the dial reads. Write the unit and the locale format in `value`. */
export function Readout({ label, value, live, className }: { label: string; value: string; live?: boolean; className?: string }) {
  return (
    <div className={`gn-readout${live ? ' is-live' : ''}${className ? ` ${className}` : ''}`}>
      <span>{label}</span>
      <span>{value}</span>
    </div>
  );
}
