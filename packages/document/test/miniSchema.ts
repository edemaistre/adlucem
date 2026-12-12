/**
 * A small JSON Schema validator for the subset dial.schema.json uses: $ref to #/$defs, type,
 * enum, const, properties, required, items (schema or false), prefixItems, minItems, maxItems,
 * minimum, maximum, exclusiveMinimum, minLength, maxLength, pattern, oneOf. Any other keyword in the
 * schema makes the validator throw, so the schema cannot silently grow beyond what is checked here.
 */
type S = Record<string, unknown>;

const KNOWN = new Set([
  '$schema', '$id', '$ref', '$defs', 'title', 'description', 'type', 'enum', 'const', 'properties', 'required', 'items', 'prefixItems',
  'minItems', 'maxItems', 'minimum', 'maximum', 'exclusiveMinimum', 'minLength', 'maxLength', 'pattern', 'oneOf',
]);

export function validateAgainst(schema: S, value: unknown): string[] {
  const errors: string[] = [];
  const resolve = (s: S): S => {
    const r = s['$ref'];
    if (typeof r !== 'string') return s;
    if (!r.startsWith('#/$defs/')) throw new Error(`unsupported $ref ${r}`);
    const target = (schema['$defs'] as Record<string, S>)[r.slice('#/$defs/'.length)];
    if (!target) throw new Error(`unresolved $ref ${r}`);
    return target;
  };
  const typeOk = (t: string, v: unknown): boolean => {
    switch (t) {
      case 'object': return typeof v === 'object' && v !== null && !Array.isArray(v);
      case 'array': return Array.isArray(v);
      case 'string': return typeof v === 'string';
      case 'number': return typeof v === 'number' && Number.isFinite(v);
      case 'integer': return typeof v === 'number' && Number.isInteger(v);
      case 'boolean': return typeof v === 'boolean';
      case 'null': return v === null;
      default: throw new Error(`unsupported type ${t}`);
    }
  };
  const walk = (s0: S, v: unknown, path: string): void => {
    const s = resolve(s0);
    for (const k of Object.keys(s)) if (!KNOWN.has(k)) throw new Error(`unsupported keyword ${k}`);
    const bad = (m: string): void => void errors.push(`${path || '(root)'}: ${m}`);
    if ('const' in s && JSON.stringify(s['const']) !== JSON.stringify(v)) bad(`must equal ${JSON.stringify(s['const'])}`);
    if (Array.isArray(s['enum']) && !s['enum'].some((e) => JSON.stringify(e) === JSON.stringify(v))) bad('not in enum');
    if (typeof s['type'] === 'string' && !typeOk(s['type'], v)) return bad(`must be ${s['type']}`);
    if (typeof v === 'number') {
      if (typeof s['minimum'] === 'number' && v < s['minimum']) bad(`below minimum ${s['minimum']}`);
      if (typeof s['maximum'] === 'number' && v > s['maximum']) bad(`above maximum ${s['maximum']}`);
      if (typeof s['exclusiveMinimum'] === 'number' && !(v > s['exclusiveMinimum'])) bad(`not above ${s['exclusiveMinimum']}`);
    }
    if (typeof v === 'string') {
      if (typeof s['minLength'] === 'number' && v.length < s['minLength']) bad('too short');
      if (typeof s['maxLength'] === 'number' && v.length > s['maxLength']) bad('too long');
      if (typeof s['pattern'] === 'string' && !new RegExp(s['pattern']).test(v)) bad('pattern mismatch');
    }
    if (Array.isArray(v)) {
      if (typeof s['minItems'] === 'number' && v.length < s['minItems']) bad('too few items');
      if (typeof s['maxItems'] === 'number' && v.length > s['maxItems']) bad('too many items');
      const prefix = Array.isArray(s['prefixItems']) ? (s['prefixItems'] as S[]) : [];
      v.forEach((item, i) => {
        if (i < prefix.length) walk(prefix[i]!, item, `${path}[${i}]`);
        else if (s['items'] === false) bad(`item ${i} not allowed`);
        else if (s['items'] && typeof s['items'] === 'object') walk(s['items'] as S, item, `${path}[${i}]`);
      });
    }
    if (typeof v === 'object' && v !== null && !Array.isArray(v)) {
      const rec = v as Record<string, unknown>;
      for (const r of (s['required'] as string[] | undefined) ?? []) if (!(r in rec)) bad(`missing ${r}`);
      const props = (s['properties'] as Record<string, S> | undefined) ?? {};
      for (const [k, sub] of Object.entries(props)) if (k in rec) walk(sub, rec[k], path ? `${path}.${k}` : k);
    }
    if (Array.isArray(s['oneOf'])) {
      const matches = (s['oneOf'] as S[]).filter((sub) => {
        const save = errors.length;
        walk(sub, v, path);
        const ok = errors.length === save;
        errors.length = save;
        return ok;
      });
      if (matches.length !== 1) bad(`must match exactly one alternative, matched ${matches.length}`);
    }
  };
  walk(schema, value, '');
  return errors;
}
