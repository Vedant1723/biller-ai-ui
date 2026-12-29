import { Component, computed, input, output, signal } from '@angular/core';
import { HIDDEN, show } from '../core/fields';
import { nice } from '../core/labels';
import { Json, Side } from '../core/models';
import { MANAGED } from '../core/works';
import { Branch, isBranch, Tree } from './tree';

/** The texts of a template record, and where on the page each of them is changed. */
export const TEXTS: Record<string, [Side, 'template' | 'input' | 'sample']> = {
  requestTemplate: ['request', 'template'], requestInput: ['request', 'input'], idealRequestOutput: ['request', 'sample'],
  responseTemplate: ['response', 'template'], responsePayload: ['response', 'input'], responseIdealResponse: ['response', 'sample'],
};
const TYPES = ['requestTransformationType', 'responseTransformationType'];
/** Every field of a flow template, in the order people think of them. What a record has besides these comes after them. */
const PARTS: [string, string[]][] = [
  ['The partner', ['url', 'httpMethod', 'connectionType', 'headers', 'connectionDetails']],
  ['The flow', ['flowName', 'tenantId', 'status', 'namespace', 'downstreamName', 'serviceNames', 'application', 'requireValidation', 'version', 'reason']],
  ['Templates and samples', ['requestTransformationType', 'requestTemplate', 'requestInput', 'idealRequestOutput', 'responseTransformationType', 'responseTemplate', 'responsePayload', 'responseIdealResponse']],
];
const OBJECTS = ['headers', 'connectionDetails'];
const LISTS = ['serviceNames', 'application'];
const CHOICES: Record<string, string[]> = { status: ['ENABLED', 'DISABLED'], httpMethod: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] };
const other = (a: unknown, b: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);
const words = (type: unknown) => /^(JSON|XML|ISO)TO(JSON|XML|ISO)$/.exec(String(type ?? ''))?.slice(1).join(' to ') ?? '';

/** Control Room asks for them. */
export const MUST = ['namespace', 'connectionType', 'downstreamName', 'httpMethod', 'status', 'serviceNames'];

const FORMAL: Record<string, string> = { application: 'Application Tags', namespace: 'Name Space', serviceNames: 'Service Name' };

interface Setting { key: string; value: unknown; before: unknown; kind: 'text' | 'yes' | 'pick' | 'tree' | 'words' | 'fixed' | 'link'; edited: boolean; about: string }

/** Every field of a flow template as Sculpt keeps it, whatever it is called. Nothing is left out: what the page does not know is shown as it is. */
@Component({
  selector: 'app-settings',
  imports: [Tree],
  host: { '[class.form]': '!!only().length' },
  template: `
    @if (!only().length) { <input #find class="find" type="text" placeholder="Find any of its {{ total() }} fields" aria-label="Find a field of the flow template" [value]="query()" (input)="query.set(find.value)" /> }
    @for (g of shown(); track g.name) {
      <section>
        @if (!only().length) { <h2>{{ g.name }}</h2> }
        @for (f of g.fields; track f.key) {
          <div class="field" [class.edited]="f.edited" [class.tall]="f.kind === 'tree'">
            <label [attr.for]="f.kind === 'tree' ? null : 'set-' + f.key"><span>{{ called(f.key) }}{{ must.includes(f.key) && only().length ? ' *' : '' }}</span><small class="mono">{{ f.key }}</small></label>
            <div>
              @switch (f.kind) {
                @case ('yes') { <button type="button" class="yes" role="switch" [id]="'set-' + f.key" [attr.aria-checked]="!!f.value" (click)="changed.emit({ key: f.key, value: !f.value })"><i></i>{{ f.value ? 'Yes' : 'No' }}</button> }
                @case ('pick') { <select #pick [id]="'set-' + f.key" (change)="changed.emit({ key: f.key, value: pick.value })">@for (o of options(f); track o) { <option [selected]="o === f.value">{{ o }}</option> }</select> }
                @case ('tree') { <app-tree [value]="branch(f)" [before]="fresh() ? undefined : f.before ?? {}" [name]="nice(f.key)" (changed)="changed.emit({ key: f.key, value: $event })" /> }
                @case ('words') { <input #list class="mono" autocomplete="off" spellcheck="false" placeholder="none, or several with commas" [id]="'set-' + f.key" [value]="$any(f.value ?? []).join(', ')" (change)="changed.emit({ key: f.key, value: split(list.value) })" /> }
                @case ('fixed') { <output class="mono" [id]="'set-' + f.key">{{ f.about || text(f.value) || 'not set' }}</output> }
                @case ('link') { <p class="link-line"><span class="muted">{{ f.about }}</span><button type="button" class="link" [id]="'set-' + f.key" (click)="open.emit(f.key)">{{ f.value ? 'Open' : 'Add it' }}</button></p> }
                @default {
                  @if (f.value === hidden) { <input #secret type="password" autocomplete="off" placeholder="Hidden. Type to replace it" [id]="'set-' + f.key" (change)="secret.value && changed.emit({ key: f.key, value: secret.value })" /> }
                  @else { <input #box class="mono" autocomplete="off" spellcheck="false" [placeholder]="hint(f.key)" [id]="'set-' + f.key" [value]="text(f.value)" (change)="changed.emit({ key: f.key, value: typed(f, box.value) })" /> }
                }
              }
              @if (f.edited) { <button type="button" class="link was" (click)="changed.emit({ key: f.key, value: f.before })">{{ f.kind === 'tree' ? 'Undo' : 'was ' + (brief(f.before) || 'not set') }}</button> }
            </div>
          </div>
        }
      </section>
    } @empty { <p class="muted">No field matches “{{ query() }}”.</p> }
  `,
  styles: `
    :host { display: grid; gap: 1.5rem; } .find { width: min(100%, 26rem); } h2 { margin-bottom: .25rem; } .field { display: grid; grid-template-columns: minmax(11rem, 15rem) minmax(0, 42rem); gap: .125rem 1.25rem; padding: .4375rem 0; border-top: 1px solid var(--line); } label { display: grid; align-content: start; padding-top: .25rem; font-weight: 500; } small { color: var(--muted); font-size: .75rem; font-weight: 400; overflow-wrap: anywhere; }
    .field > div { min-width: 0; } .field > div > :is(input, select) { width: 100%; background-color: transparent; border-color: var(--line); } .field:hover > div > :is(input, select) { border-color: var(--line-strong); } .field > div > select { width: auto; min-width: 9rem; } .field > div > :is(input, select):focus { border-color: var(--ours); background-color: var(--card); }
    .edited > div > :is(input, select) { background-color: var(--ours-soft) !important; } .was { font-size: .8125rem; color: var(--muted); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } output { display: block; padding: .4375rem 0; color: var(--muted); overflow-wrap: anywhere; } .link-line { display: flex; gap: .875rem; padding: .3125rem 0; }
    .yes { display: inline-flex; align-items: center; gap: .625rem; min-height: 2.25rem; } .yes i { position: relative; width: 2.25rem; height: 1.3125rem; border-radius: 1rem; background: var(--line-strong); transition: background var(--quick); } .yes i::after { content: ''; position: absolute; top: .1875rem; left: .1875rem; width: .9375rem; height: .9375rem; border-radius: 50%; background-color: var(--card); transition: translate var(--quick); } .yes[aria-checked='true'] i { background: var(--ours); } .yes[aria-checked='true'] i::after { translate: .9375rem; }
    /* A few fields of a form: the name above the value, as in Control Room. */
    :host(.form) { display: block; min-width: 0; } :host(.form) .field { display: block; padding: 0; border: 0; } :host(.form) label { display: block; padding: 0; color: var(--muted); font-size: .75rem; font-weight: 400; text-transform: capitalize; } :host(.form) small, :host(.form) .tall > label { display: none; } :host(.form) .mono { font: inherit; } :host(.form) .field > div > :is(input, select) { width: 100%; border-color: var(--line-strong); }
    @media (max-width: 720px) { .field { grid-template-columns: minmax(0, 1fr); } label { padding: 0; } }
  `,
})
export class Settings {
  /** The record as it is live. For a new one: how it begins. */
  readonly record = input.required<Json>();
  /** What someone changed or filled in. */
  readonly values = input.required<Json>();
  readonly fresh = input(false);
  /** Fields that the page shows somewhere else. */
  readonly skip = input<string[]>([]);
  /** Only these, without their names in Sculpt and without a search. */
  readonly only = input<string[]>([]);
  protected readonly must = MUST;
  /** The templates and samples as they are on the page now. null: they have no place there yet. */
  readonly texts = input<Json | null>(null);
  readonly changed = output<{ key: string; value: unknown }>();
  /** A template or a sample is changed where it is shown. */
  readonly open = output<string>();
  protected readonly nice = nice;
  protected readonly hidden = HIDDEN;
  protected readonly query = signal('');

  private readonly every = computed(() => {
    const [record, values, texts, fresh, skip] = [this.record(), this.values(), this.texts(), this.fresh(), this.skip()];
    const known = PARTS.flatMap(([, keys]) => keys);
    const rest = [...new Set([...Object.keys(record), ...Object.keys(values)])].filter((key) => !known.includes(key) && !skip.includes(key));
    const field = (key: string): Setting => {
      const before = record[key];
      const value = key in values ? values[key] : before;
      const locked = MANAGED.test(key) || (!fresh && (key === 'flowName' || key === 'tenantId'));
      const kind = key in TEXTS ? 'link' : locked || TYPES.includes(key) ? 'fixed' : key in CHOICES ? 'pick' : typeof value === 'boolean' || key === 'requireValidation' ? 'yes'
        : LISTS.includes(key) && (value ?? null) === null ? 'words' : Array.isArray(value) && value.every((v) => typeof v === 'string' && !v.includes(',')) && (value.length > 0 || LISTS.includes(key)) ? 'words'
        : isBranch(value) || OBJECTS.includes(key) ? 'tree' : 'text';
      const text = String(texts?.[key] ?? '');
      const lines = text.trim() ? text.trim().split('\n').length : 0;
      return { key, value: kind === 'link' ? text : value, before, kind, edited: !fresh && kind !== 'link' && kind !== 'fixed' && key in values && other(value, before), about: kind === 'link' ? (lines ? `${lines} ${lines === 1 ? 'line' : 'lines'}` : 'not set') : TYPES.includes(key) ? words(texts?.[key] ?? value) : '' };
    };
    return [
      ...PARTS.filter(([, keys]) => texts || !keys.includes('requestTemplate')).map(([name, keys]) => ({ name, fields: keys.filter((key) => !skip.includes(key)).map(field) })),
      { name: 'More', fields: rest.filter((key) => !MANAGED.test(key)).map(field) },
      { name: 'Set by Sculpt', fields: fresh ? [] : rest.filter((key) => MANAGED.test(key)).map(field) },
    ].map((g) => (this.only().length ? { ...g, fields: g.fields.filter((f) => this.only().includes(f.key)) } : g)).filter((g) => g.fields.length);
  });
  protected readonly total = computed(() => this.every().reduce((sum, g) => sum + g.fields.length, 0));
  protected readonly shown = computed(() => {
    const said = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!said.length) return this.every();
    return this.every().map((g) => ({ ...g, fields: g.fields.filter((f) => said.every((w) => `${f.key} ${nice(f.key)} ${f.kind === 'link' ? '' : show(f.value)}`.toLowerCase().includes(w))) })).filter((g) => g.fields.length);
  });

  /** In the form a field has the name that it has in Control Room. */
  protected called(key: string) {
    return (this.only().length && FORMAL[key]) || nice(key);
  }
  protected text(value: unknown) {
    return show(value);
  }
  protected brief(value: unknown) {
    const text = value === HIDDEN ? 'hidden' : show(value);
    return text.length > 60 ? text.slice(0, 57) + '…' : text;
  }
  protected branch(f: Setting): Branch {
    return isBranch(f.value) ? f.value : {};
  }
  protected options(f: Setting) {
    const now = show(f.value);
    return [...(now && !CHOICES[f.key].includes(now) ? [now] : []), ...(now ? [] : ['']), ...CHOICES[f.key]];
  }
  protected hint(key: string) {
    return key === 'url' ? 'https://partner.example/pay' : key === 'flowName' ? 'made from the partner when you save' : key === 'tenantId' ? 'the country, unless it is another one' : 'not set';
  }
  protected split(text: string) {
    return text.split(',').map((word) => word.trim()).filter(Boolean);
  }
  protected typed(f: Setting, text: string) {
    return typeof f.before === 'number' && text.trim() && !Number.isNaN(Number(text)) ? Number(text) : !text && f.before === null ? null : text;
  }
}
