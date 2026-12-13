import { useEffect, useId, useRef, useState, type ChangeEvent, type KeyboardEvent, type ReactNode } from 'react';
import { removePath, type JsonValue } from '@adlucem/document';
import { useT } from '../i18n/index.ts';
import { useDocValue, useStore } from '../state/hooks.tsx';
import { formatFieldNumber, parseNumber } from '../state/parsers.ts';
import { HelpToggle, useHelp } from './HelpToggle.tsx';
import { Checkbox, NumberInput, SelectInput, Switch, TextArea, TextInput, describedBy } from './controls.tsx';

/** Kernel error text without the "command rejected: <path>" prefix. */
export function friendlyKernelMessage(error: string, path: string): string {
  let m = error.replace(/^command rejected:\s*/, '');
  if (path && m.startsWith(path)) m = m.slice(path.length).trim();
  return m;
}

interface FieldShellProps {
  id: string;
  label: string;
  unit?: string;
  error?: string | null;
  help?: string;
  children: ReactNode;
  after?: ReactNode;
}

export function FieldShell({ id, label, unit, error, help, children, after }: FieldShellProps) {
  const tip = useHelp();
  return (
    <div className={`gn-field${error ? ' has-error' : ''}`}>
      <div className="gn-helprow">
        <label htmlFor={id} className="gn-label">
          {label}
          {unit ? <span className="gn-mono"> ({unit})</span> : null}
        </label>
        {help ? <HelpToggle open={tip.open} onToggle={tip.toggle} helpId={`${id}-help`} name={label} /> : null}
      </div>
      <div className="gn-control">{children}</div>
      {after}
      {help ? (
        <p className="gn-hint gn-hint--tip" id={`${id}-help`} hidden={!tip.open}>
          {help}
        </p>
      ) : null}
      {error ? (
        <p className="gn-error" id={`${id}-err`} role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export interface NumberFieldProps {
  path: string;
  label: string;
  unit?: string;
  min?: number;
  max?: number;
  step?: number;
  /** Show a slider with this range (the number field keeps the full validated range). */
  slider?: { min: number; max: number; step?: number };
  /** Empty text removes the key (optional document fields). */
  optional?: boolean;
  help?: string;
  /** Replaces the default document edit (for fields that map to several document values). */
  value?: number | undefined;
  onCommit?: (v: number, coalesceKey: string) => string | null;
  idPrefix?: string;
}

const roundStep = (x: number): number => Math.round(x * 1e9) / 1e9;

export function NumberField(props: NumberFieldProps) {
  const { path, label, unit, min, max, step = 1, slider, optional, help, onCommit, idPrefix = 'f' } = props;
  const t = useT();
  const store = useStore();
  const docValue = useDocValue<number>(path);
  const value = props.value !== undefined ? props.value : docValue;
  const id = `${idPrefix}-${useId()}`;
  const [draft, setDraft] = useState(() => (value === undefined ? '' : formatFieldNumber(value)));
  const [error, setError] = useState<string | null>(null);
  const draftRef = useRef(draft);
  draftRef.current = draft;
  const coalesceKey = `field:${path}`;

  useEffect(() => {
    const parsed = parseNumber(draftRef.current);
    const same = value === undefined ? draftRef.current === '' : parsed.ok && parsed.value === value;
    if (!same) {
      setDraft(value === undefined ? '' : formatFieldNumber(value));
      setError(null);
    }
  }, [value]);

  const commit = (n: number): boolean => {
    let err: string | null;
    if (onCommit) err = onCommit(n, coalesceKey);
    else {
      const r = store.set(path, n, { coalesceKey });
      err = r.ok ? null : friendlyKernelMessage(r.error, r.path);
    }
    setError(err === null ? null : t('error.invalidValue', { message: err }));
    return err === null;
  };

  const onText = (text: string): void => {
    setDraft(text);
    if (text.trim() === '' && optional) {
      store.apply(removePath(path, { coalesceKey }));
      setError(null);
      return;
    }
    const p = parseNumber(text);
    if (!p.ok) {
      setError(t(p.reason === 'empty' ? 'error.empty' : 'error.notNumber'));
      return;
    }
    if ((min !== undefined && p.value < min) || (max !== undefined && p.value > max)) {
      // Let the kernel validation word the range error, so the limits stay in one place.
      commit(p.value);
      return;
    }
    commit(p.value);
  };

  const onKey = (e: KeyboardEvent<HTMLInputElement>): void => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown' && e.key !== 'PageUp' && e.key !== 'PageDown') return;
    e.preventDefault();
    const p = parseNumber(draft);
    const base = p.ok ? p.value : (value ?? 0);
    const mult = e.key.startsWith('Page') ? 10 : e.shiftKey ? 10 : e.altKey ? 0.1 : 1;
    const dir = e.key === 'ArrowUp' || e.key === 'PageUp' ? 1 : -1;
    let next = roundStep(base + dir * step * mult);
    if (min !== undefined) next = Math.max(min, next);
    if (max !== undefined) next = Math.min(max, next);
    setDraft(formatFieldNumber(next));
    commit(next);
  };

  const sliderEl = slider ? (
    <input
      type="range"
      className="gn-range"
      aria-label={t('field.slider', { label })}
      min={slider.min}
      max={slider.max}
      step={slider.step ?? step}
      value={Math.min(slider.max, Math.max(slider.min, value ?? slider.min))}
      onChange={(e: ChangeEvent<HTMLInputElement>) => {
        const n = Number(e.target.value);
        setDraft(formatFieldNumber(n));
        commit(n);
      }}
      onPointerUp={() => store.breakCoalescing()}
      onKeyUp={() => store.breakCoalescing()}
      onBlur={() => store.breakCoalescing()}
    />
  ) : null;

  return (
    <FieldShell id={id} label={label} error={error} help={help}>
      <NumberInput
        id={id}
        data-path={path}
        unit={unit}
        unitId={`${id}-unit`}
        value={draft}
        invalid={Boolean(error)}
        aria-describedby={describedBy(id, { hint: help, error, unit })}
        onChange={(e) => onText(e.target.value)}
        onKeyDown={onKey}
        onBlur={() => {
          store.breakCoalescing();
          if (!error) setDraft(value === undefined ? '' : formatFieldNumber(value));
        }}
      />
      {sliderEl}
    </FieldShell>
  );
}

export interface Option {
  value: string;
  label: string;
}

export function SelectField({ path, label, options, help, onChange, value: valueProp }: { path: string; label: string; options: Option[]; help?: string; onChange?: (v: string) => void; value?: string }) {
  const store = useStore();
  const docValue = useDocValue<string>(path);
  const value = valueProp ?? docValue;
  const id = `s-${useId()}`;
  return (
    <FieldShell id={id} label={label} help={help}>
      <SelectInput
        id={id}
        data-path={path}
        value={value ?? ''}
        aria-describedby={describedBy(id, { hint: help })}
        onChange={(e) => {
          if (onChange) onChange(e.target.value);
          else store.set(path, e.target.value, { label: path });
        }}
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </SelectInput>
    </FieldShell>
  );
}

export function CheckField({ path, label, help, onChange, checked: checkedProp, disabled, variant = 'check' }: { path: string; label: string; help?: string; onChange?: (v: boolean) => void; checked?: boolean; disabled?: boolean; variant?: 'check' | 'switch' }) {
  const store = useStore();
  const docValue = useDocValue<boolean>(path);
  const checked = checkedProp ?? Boolean(docValue);
  const id = `c-${useId()}`;
  const Control = variant === 'switch' ? Switch : Checkbox;
  return (
    <Control
      id={id}
      data-path={path}
      label={label}
      hint={help}
      checked={checked}
      disabled={disabled}
      onChange={(e) => {
        if (onChange) onChange(e.target.checked);
        else store.set(path, e.target.checked, { label: path });
      }}
    />
  );
}

export function TextField({ path, label, maxLength, help, multiline }: { path: string; label: string; maxLength?: number; help?: string; multiline?: boolean }) {
  const store = useStore();
  const t = useT();
  const value = useDocValue<string>(path);
  const id = `t-${useId()}`;
  const [error, setError] = useState<string | null>(null);
  const common = {
    id,
    'data-path': path,
    value: value ?? '',
    maxLength,
    invalid: Boolean(error),
    'aria-describedby': describedBy(id, { hint: help, error }),
    onBlur: () => store.breakCoalescing(),
  };
  const onText = (text: string): void => {
    if (text === '' && path === 'meta.notes') {
      store.apply(removePath(path, { coalesceKey: `field:${path}` }));
      return;
    }
    const r = store.set(path, text as JsonValue, { coalesceKey: `field:${path}` });
    setError(r.ok ? null : t('error.invalidValue', { message: friendlyKernelMessage(r.error, r.path) }));
  };
  return (
    <FieldShell id={id} label={label} error={error} help={help}>
      {multiline ? <TextArea rows={3} {...common} onChange={(e) => onText(e.target.value)} /> : <TextInput {...common} onChange={(e) => onText(e.target.value)} />}
    </FieldShell>
  );
}

/** Comma separated list of numbers stored as a JSON array. */
export function NumberListField({ path, label, help, min, max, unit }: { path: string; label: string; help?: string; min?: number; max?: number; unit?: string }) {
  const store = useStore();
  const t = useT();
  const value = useDocValue<number[]>(path) ?? [];
  const id = `l-${useId()}`;
  const [draft, setDraft] = useState(value.join(', '));
  const [error, setError] = useState<string | null>(null);
  const joined = value.join(', ');
  const draftRef = useRef(draft);
  draftRef.current = draft;
  useEffect(() => {
    const parsed = draftRef.current
      .split(/[;,\s]+/)
      .filter(Boolean)
      .map((x) => parseNumber(x));
    const same = parsed.every((p) => p.ok) && parsed.map((p) => (p.ok ? p.value : NaN)).join(', ') === joined;
    if (!same) {
      setDraft(joined);
      setError(null);
    }
  }, [joined]);
  const onText = (text: string): void => {
    setDraft(text);
    const parts = text.split(/[;,\s]+/).filter(Boolean);
    const nums: number[] = [];
    for (const p of parts) {
      const r = parseNumber(p);
      if (!r.ok) {
        setError(t('error.notNumber'));
        return;
      }
      if ((min !== undefined && r.value < min) || (max !== undefined && r.value > max)) {
        setError(t('error.range', { min: min ?? '-', max: max ?? '-' }));
        return;
      }
      nums.push(r.value);
    }
    const r = store.set(path, nums, { coalesceKey: `field:${path}` });
    setError(r.ok ? null : t('error.invalidValue', { message: friendlyKernelMessage(r.error, r.path) }));
  };
  return (
    <FieldShell id={id} label={label} unit={unit} error={error} help={help ?? t('field.listHelp')}>
      <TextInput id={id} data-path={path} className="gn-mono" value={draft} spellCheck={false} invalid={Boolean(error)} aria-describedby={describedBy(id, { hint: help ?? t('field.listHelp'), error })} onChange={(e) => onText(e.target.value)} onBlur={() => store.breakCoalescing()} />
    </FieldShell>
  );
}
