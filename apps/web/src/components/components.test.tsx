import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from './Button.tsx';
import { Callout } from './Callout.tsx';
import { Chip } from './Chip.tsx';
import { ChoiceCard, ChoiceGrid } from './ChoiceCard.tsx';
import { Checkbox, Field, NumberInput, SelectInput, Switch, describedBy } from './controls.tsx';
import { ICON_NAMES, Icon, Logo } from './icons.tsx';
import { LayerToggle } from './LayerToggle.tsx';
import { Readout } from './Readout.tsx';
import { Segmented } from './Segmented.tsx';
import { Tooltip } from './Tooltip.tsx';
import { ToolGroup } from './ToolGroup.tsx';

const html = (n: React.ReactElement): string => renderToStaticMarkup(n);
const noop = (): void => {};

describe('icons', () => {
  it('inlines exactly the 30 icons of the design kit, by file name', () => {
    const dir = join(process.cwd(), 'design/adlucem-design-system-0.1-source/icons');
    const files = readdirSync(dir).filter((f) => f.endsWith('.svg') && !f.startsWith('_')).map((f) => f.slice(0, -4)).sort();
    expect(files).toHaveLength(30);
    expect([...ICON_NAMES].sort()).toEqual(files);
  });
  it('every icon carries the same geometry as its file (same path data and shapes)', () => {
    const dir = join(process.cwd(), 'design/adlucem-design-system-0.1-source/icons');
    for (const n of ICON_NAMES) {
      const src = readFileSync(join(dir, `${n}.svg`), 'utf8');
      const out = html(<Icon name={n} />);
      for (const d of src.matchAll(/ d="([^"]+)"/g)) expect(out, `${n} path`).toContain(` d="${d[1]!}"`);
      for (const tag of ['circle', 'rect']) expect((out.match(new RegExp(`<${tag}`, 'g')) ?? []).length, `${n} ${tag}`).toBe((src.match(new RegExp(`<${tag}`, 'g')) ?? []).length);
    }
  });
  it('is decorative unless titled, and uses currentColor through the gn-ic class', () => {
    expect(html(<Icon name="check" />)).toContain('aria-hidden="true"');
    expect(html(<Icon name="check" title="Done" />)).toContain('role="img"');
    expect(html(<Icon name="check" size={20} />)).toContain('width:20px');
    expect(html(<Icon name="check" />)).toContain('class="gn-ic"');
  });
  it('the logo reads tokens only', () => {
    const out = html(<Logo />);
    expect(out).not.toMatch(/#[0-9a-fA-F]{3,6}/);
    expect(out).toContain('gn-logo-shadow');
  });
});

describe('buttons and selectors', () => {
  it('Button variants map to the kit classes and default to type=button', () => {
    expect(html(<Button variant="primary">Go</Button>)).toContain('class="gn-btn gn-btn--primary"');
    expect(html(<Button variant="secondary">Go</Button>)).toContain('gn-btn--secondary');
    expect(html(<Button variant="danger">Go</Button>)).toContain('gn-btn--danger');
    expect(html(<Button>Go</Button>)).toContain('class="gn-btn"');
    expect(html(<Button>Go</Button>)).toContain('type="button"');
    const icon = html(<Button iconOnly sm icon="undo" aria-label="Undo" />);
    expect(icon).toContain('gn-btn--icon gn-btn--sm');
    expect(icon).toContain('aria-label="Undo"');
    expect(icon).not.toContain('>Undo<');
  });
  it('Button loading sets aria-busy and keeps the label', () => {
    const out = html(<Button loading>Save</Button>);
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain('gn-spinner');
    expect(out).toContain('Save');
  });
  it('Segmented exposes aria-pressed on exactly the active option', () => {
    const out = html(<Segmented label="Mode" value="b" onChange={noop} options={[{ value: 'a', label: 'A', testId: 'mode-a' }, { value: 'b', label: 'B' }]} />);
    expect(out).toContain('role="group" aria-label="Mode"');
    expect(out.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(out.match(/aria-pressed="false"/g)).toHaveLength(1);
    expect(out).toContain('data-testid="mode-a"');
  });
  it('ToolGroup, LayerToggle, ChoiceCard', () => {
    expect(html(<ToolGroup label="Zoom">x</ToolGroup>)).toContain('class="gn-group" role="group" aria-label="Zoom"');
    const lt = html(<LayerToggle pressed={false} onPressedChange={noop} colour="var(--d-hour)">Hours</LayerToggle>);
    expect(lt).toContain('aria-pressed="false"');
    expect(lt).toContain('color:var(--d-hour)');
    const cc = html(<ChoiceGrid label="Surface"><ChoiceCard pressed icon="wall">Wall</ChoiceCard></ChoiceGrid>);
    expect(cc).toContain('aria-pressed="true"');
    expect(cc).toContain('gn-choice');
  });
});

describe('fields', () => {
  it('Field wires label, hint and error; the invalid control carries aria-invalid and the error has role=alert', () => {
    const out = html(
      <Field id="lat" label="Latitude" hint="North positive" error="Not a number">
        <NumberInput id="lat" unit="°" unitId="lat-unit" invalid aria-describedby={describedBy('lat', { hint: true, error: true, unit: true })} defaultValue="1" />
      </Field>,
    );
    expect(out).toContain('<label for="lat" class="gn-label">Latitude</label>');
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain('aria-describedby="lat-help lat-err lat-unit"');
    expect(out).toContain('id="lat-err" role="alert"');
    expect(out).toContain('class="gn-unit"');
    expect(out).toContain('gn-input gn-mono gn-has-unit');
  });
  it('a valid control has no aria-invalid', () => {
    expect(html(<NumberInput id="x" defaultValue="1" />)).not.toContain('aria-invalid');
  });
  it('SelectInput draws the chevron, Switch keeps type=checkbox with role=switch, Checkbox keeps the hint outside the label', () => {
    expect(html(<SelectInput id="s"><option>A</option></SelectInput>)).toMatch(/gn-select[\s\S]*gn-ic/);
    const sw = html(<Switch id="sw" label="Apply now" hint="Immediate" />);
    expect(sw).toContain('type="checkbox"');
    expect(sw).toContain('role="switch"');
    expect(sw).toContain('class="gn-switch"');
    const cb = html(<Checkbox id="cb" label="Show" hint="Help" />);
    // the explanation stays in the page outside the label (it is the field's description), hidden until the (?) is pressed
    expect(cb).toMatch(/<\/label>[\s\S]*<p class="gn-hint gn-hint--tip" id="cb-help" hidden="">Help<\/p>/);
    expect(cb).toContain('aria-describedby="cb-help"');
    expect(cb).toContain('aria-controls="cb-help"');
    expect(cb).toContain('aria-expanded="false"');
  });
});

describe('feedback', () => {
  it('Readout, Chip, Callout', () => {
    expect(html(<Readout live label="True solar" value="09:47:32" />)).toContain('gn-readout is-live');
    expect(html(<Chip sun>Now</Chip>)).toContain('gn-chip gn-chip--sun');
    expect(html(<Callout kind="error">Oops</Callout>)).toContain('role="alert"');
    expect(html(<Callout>Info</Callout>)).not.toContain('role=');
  });
  it('Tooltip describes the child, role=tooltip, closed by default', () => {
    const out = html(<Tooltip label="Share"><button type="button" aria-label="Share">i</button></Tooltip>);
    expect(out).toContain('role="tooltip"');
    expect(out).toContain('data-open="false"');
    const id = /id="([^"]+)" role="tooltip"/.exec(out)?.[1];
    expect(out).toContain(`aria-describedby="${id}"`);
  });
});
