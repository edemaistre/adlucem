/**
 * Presentational form controls of the design system (no document store): Field, TextInput, NumberInput, SelectInput, RangeInput,
 * TextArea, Checkbox and Switch. The path-bound versions used by the panels (TextField, NumberField, SelectField, CheckField) are in fields.tsx and build on these.
 *
 * States the kit does not draw and that are covered here: disabled (opacity .38, not-allowed), error (aria-invalid + gn-error text with role="alert",
 * the border alone never carries the error), read-only, focus-within (the label turns to ink), indeterminate (native checkbox, sets .indeterminate).
 */
import { useEffect, useId, useRef, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from 'react';
import { HelpToggle, useHelp } from './HelpToggle.tsx';
import { Icon } from './icons.tsx';

const cx = (...c: (string | false | null | undefined)[]): string => c.filter(Boolean).join(' ');

export interface FieldProps {
  id: string;
  label: ReactNode;
  /** One line under the control, 12 px. Keep it to a line or two. */
  hint?: ReactNode;
  /** Error message; when set the control must carry aria-invalid. */
  error?: string | null;
  /** Value shown at the end of the label row (slider value, for instance). */
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}

/** Label above, control, hint and error below. The ids of the hint and of the error are `${id}-help` and `${id}-err`: wire them with describedBy(). */
export function Field({ id, label, hint, error, aside, className, children }: FieldProps) {
  const tip = useHelp();
  const name = typeof label === 'string' ? label : undefined;
  const labelEl = (
    <span className="gn-helprow">
      <label htmlFor={id} className="gn-label">{label}</label>
      {hint ? <HelpToggle open={tip.open} onToggle={tip.toggle} helpId={`${id}-help`} name={name} /> : null}
    </span>
  );
  return (
    <div className={cx('gn-field', className)}>
      {aside ? (
        <div className="gn-labelrow">
          {labelEl}
          {aside}
        </div>
      ) : (
        labelEl
      )}
      {children}
      {hint ? <p className="gn-hint gn-hint--tip" id={`${id}-help`} hidden={!tip.open}>{hint}</p> : null}
      {error ? <p className="gn-error" id={`${id}-err`} role="alert">{error}</p> : null}
    </div>
  );
}

/** aria-describedby value for a control inside a Field. */
export function describedBy(id: string, o: { hint?: unknown; error?: unknown; unit?: unknown }): string | undefined {
  const ids = [o.hint ? `${id}-help` : '', o.error ? `${id}-err` : '', o.unit ? `${id}-unit` : ''].filter(Boolean);
  return ids.length ? ids.join(' ') : undefined;
}

type InputProps = Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { invalid?: boolean };

export function TextInput({ invalid, className, ...rest }: InputProps) {
  return <input type="text" className={cx('gn-input', className)} aria-invalid={invalid ? true : undefined} {...rest} />;
}

/** Number typed as text (the panels parse with the locale rules), in gn-mono, with an optional unit at the end of the field. */
export function NumberInput({ invalid, unit, unitId, className, ...rest }: InputProps & { unit?: string; unitId?: string }) {
  return (
    <span className="gn-inwrap">
      <input type="text" inputMode="decimal" autoComplete="off" spellCheck={false} className={cx('gn-input gn-mono', unit && 'gn-has-unit', className)} aria-invalid={invalid ? true : undefined} {...rest} />
      {unit ? <span className="gn-unit" id={unitId}>{unit}</span> : null}
    </span>
  );
}

export function TextArea({ invalid, className, ...rest }: TextareaHTMLAttributes<HTMLTextAreaElement> & { invalid?: boolean }) {
  return <textarea className={cx('gn-input gn-textarea', className)} aria-invalid={invalid ? true : undefined} {...rest} />;
}

/** Native <select> with the chevron of the kit. */
export function SelectInput({ invalid, className, children, ...rest }: SelectHTMLAttributes<HTMLSelectElement> & { invalid?: boolean }) {
  return (
    <span className="gn-inwrap">
      <select className={cx('gn-input gn-select', className)} aria-invalid={invalid ? true : undefined} {...rest}>
        {children}
      </select>
      <Icon name="chev" size={16} />
    </span>
  );
}

/** Slider. `time` is the variant of the time bar (transparent track over the day band, sun-coloured thumb). */
export function RangeInput({ time, className, ...rest }: Omit<InputHTMLAttributes<HTMLInputElement>, 'type'> & { time?: boolean }) {
  return <input type="range" className={cx('gn-range', time && 'gn-range--time', className)} {...rest} />;
}

interface ChoiceProps extends Omit<InputHTMLAttributes<HTMLInputElement>, 'type' | 'children'> {
  label: ReactNode;
  hint?: ReactNode;
  /** Checkbox only: the mixed state of a parent option. */
  indeterminate?: boolean;
  className?: string;
}

function ChoiceBase({ kind, label, hint, indeterminate, className, id: idProp, ...rest }: ChoiceProps & { kind: 'check' | 'switch' }) {
  const gen = useId();
  const id = idProp ?? gen;
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = Boolean(indeterminate);
  }, [indeterminate]);
  const tip = useHelp();
  return (
    <div className="gn-check-field">
      <div className="gn-helprow gn-helprow--check">
        <label className={cx('gn-check', className)} htmlFor={id}>
          <input ref={ref} id={id} type="checkbox" role={kind === 'switch' ? 'switch' : undefined} className={kind === 'switch' ? 'gn-switch' : undefined} aria-describedby={hint ? `${id}-help` : undefined} {...rest} />
          <span>{label}</span>
        </label>
        {hint ? <HelpToggle open={tip.open} onToggle={tip.toggle} helpId={`${id}-help`} name={typeof label === 'string' ? label : undefined} /> : null}
      </div>
      {hint ? <p className="gn-hint gn-hint--tip" id={`${id}-help`} hidden={!tip.open}>{hint}</p> : null}
    </div>
  );
}

/** For display options in a list. */
export function Checkbox(props: ChoiceProps) {
  return <ChoiceBase kind="check" {...props} />;
}

/** For one setting that applies at once. The input keeps type="checkbox" and gets role="switch". */
export function Switch(props: ChoiceProps) {
  return <ChoiceBase kind="switch" {...props} />;
}
