import { Component, computed, inject, input, linkedSignal, signal } from '@angular/core';
import { Field, getAt, groups, HIDDEN, parse, show } from '../core/fields';
import { nice } from '../core/labels';
import { Kind } from '../core/models';
import { KEY, Records } from '../core/records';
import { Branch, isBranch, Tree } from './tree';

/** What people change most, in this order. Everything else is one click or a few letters away. */
export const FIRST: Record<Kind, string[]> = {
  biller: ['name', 'code', 'categoryCode', 'routeId', 'channels', 'paymentModes', 'defaultCurrency', 'supportedCurrency', 'acceptsAdhoc', 'retryAllowed', 'reversalAllowed'],
  route: ['routeId', 'uri', 'metadata.connect-timeout', 'metadata.response-timeout', 'metadata.retries'],
  passthrough: ['name', 'routeId', 'method', 'domain', 'apiUrl', 'requestUrl', 'skipReqBodyTransformation', 'skipResBodyTransformation'],
  template: [],
};

/** The values of one record. They are changed right where they stand; saving comes once, for the whole page. */
@Component({
  selector: 'app-sheet',
  imports: [Tree],
  template: `
    @if (total() > 14) { <input class="find" type="text" placeholder="Find any of its {{ total() }} settings" aria-label="Find a setting" [value]="query()" (input)="query.set($any($event.target).value)" /> }
    @for (g of shown(); track g.name + $index) {
      <section>
        @if (g.name) { <h3>{{ nice(g.name) }}</h3> }
        @for (f of g.fields; track f.key) {
          <div class="field" [class.edited]="edited(f)">
            <label [attr.for]="id(f)" [title]="f.path.join('.')">{{ nice(label(f)) }}</label>
            @if (locked(f)) { <output [id]="id(f)" class="mono">{{ display(f) || 'not set' }}</output> }
            @else if (isBoolean(f.value)) { <button type="button" role="switch" [id]="id(f)" [attr.aria-checked]="f.value" (click)="records.set(at(), f.path, !f.value)"><i></i>{{ f.value ? 'Yes' : 'No' }}</button> }
            @else if (options(f).length) { <select [id]="id(f)" (change)="type(f, $any($event.target).value)">@for (o of options(f); track o) { <option [selected]="o === f.value">{{ o }}</option> }</select> }
            @else if (f.value === hidden) { <input [id]="id(f)" type="password" autocomplete="off" placeholder="Hidden. Type to replace it" (change)="type(f, $any($event.target).value)" /> }
            @else if (isLong(f.value)) { <textarea [id]="id(f)" class="mono" rows="4" spellcheck="false" [value]="display(f)" (change)="type(f, $any($event.target).value)"></textarea> }
            @else { <input [id]="id(f)" [attr.list]="offered(f).length ? id(f) + '-offers' : null" (focus)="offer(f)" [value]="display(f)" [placeholder]="needed(f) ? 'needed' : f.value === null || f.value === '' ? 'not set' : ''" autocomplete="off" spellcheck="false" (change)="type(f, $any($event.target).value)" />@if (offered(f).length) { <datalist [id]="id(f) + '-offers'">@for (o of offered(f); track o) { <option [value]="o"></option> }</datalist> } }
            @if (edited(f)) { <button type="button" class="link was" (click)="records.set(at(), f.path, before(f))">was {{ brief(before(f)) }}</button> }
            @if (problems()[f.key]) { <p role="alert">{{ problems()[f.key] }}</p> }
          </div>
        }
      </section>
    } @empty { @if (query()) { <p class="muted">No setting matches “{{ query() }}”.</p> } }
    @if (all() && !query()) {
      @for (b of branches(); track b.key) { <section class="branch"><h3 [title]="b.key">{{ nice(b.key) }}</h3><app-tree [value]="b.value" [before]="fresh() ? undefined : b.before ?? {}" [name]="nice(b.key)" (changed)="records.set(at(), [b.key], $event)" /></section> }
    }
    @if (!query() && rest() && !whole()) { <button type="button" class="btn plain all" (click)="all.set(!all())">{{ all() ? 'Show less' : rest() + ' more settings' }}</button> }
  `,
  styles: `
    :host { display: block; } .find { width: min(100%, 24rem); margin-bottom: .75rem; }
    h3 { padding: .875rem 0 .25rem; } .branch app-tree { max-width: 46rem; } .field { display: grid; grid-template-columns: minmax(8rem, 13rem) minmax(0, 26rem) minmax(0, auto); gap: .125rem 1rem; align-items: center; min-height: 2.625rem; }
    label { color: var(--soft); overflow-wrap: anywhere; } input:not(.find), textarea { width: 100%; } .field input, .field textarea, .field select { background-color: transparent; border-color: var(--line); padding: .3125rem .625rem; } .field:hover :is(input, textarea, select) { border-color: var(--line-strong); } .field :is(input, textarea, select):focus { border-color: var(--ours); background-color: var(--card); } textarea { resize: vertical; }
    .edited label { color: var(--ink); font-weight: 600; } .edited :is(input, textarea, select) { background-color: var(--ours-soft) !important; } .was { font-size: .8125rem; color: var(--muted); max-width: 16rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    output { color: var(--muted); overflow-wrap: anywhere; padding: .25rem 0 .25rem .625rem; } .field p { grid-column: 2; color: var(--bad); font-size: .875rem; }
    [role='switch'] { display: inline-flex; align-items: center; gap: .625rem; justify-self: start; } [role='switch'] i { position: relative; width: 2.25rem; height: 1.3125rem; border-radius: 1rem; background: var(--line-strong); transition: background var(--quick); } [role='switch'] i::after { content: ''; position: absolute; top: .1875rem; left: .1875rem; width: .9375rem; height: .9375rem; border-radius: 50%; background-color: var(--card); transition: translate var(--quick); } [role='switch'][aria-checked='true'] i { background: var(--ours); } [role='switch'][aria-checked='true'] i::after { translate: .9375rem; }
    .all { margin: .375rem 0 0 -.875rem; }
    @media (max-width: 720px) { .field { grid-template-columns: 1fr; gap: 0; padding: .25rem 0; } .field p { grid-column: 1; } .field label { font-size: .875rem; } .field :is(input, textarea, select) { border-color: var(--line-strong); } }
  `,
})
export class SheetFields {
  protected readonly records = inject(Records);
  readonly at = input.required<number>();
  protected readonly hidden = HIDDEN;
  protected readonly nice = nice;
  /** Everything at once, for a new record. */
  readonly whole = input(false);
  protected readonly all = linkedSignal(() => this.whole());
  protected readonly sheet = computed(() => this.records.opened()!.sheets[this.at()]);
  private readonly identity = computed(() => this.sheet().kind + this.sheet().params.id);
  protected readonly query = linkedSignal({ source: this.identity, computation: () => '' });
  protected readonly problems = linkedSignal<string, Record<string, string>>({ source: this.identity, computation: () => ({}) });
  private readonly fresh = computed(() => !!this.records.opened()?.fresh);
  /** APIs have their own place on the page. */
  private readonly every = computed(() => groups(this.sheet().body).map((g) => ({ name: g.name === 'Main' ? '' : g.name, fields: g.fields.filter((f) => f.path[0] !== 'apiMappings' || this.sheet().kind !== 'biller') })).filter((g) => g.fields.length));
  protected readonly total = computed(() => this.every().reduce((sum, g) => sum + g.fields.length, 0));
  private readonly first = computed(() => {
    const flat = this.every().flatMap((g) => g.fields);
    const wanted = FIRST[this.sheet().kind];
    return wanted.map((name) => flat.find((f) => f.path.join('.') === name)).filter((f): f is Field => !!f);
  });
  protected readonly rest = computed(() => this.total() - this.first().length);
  protected readonly shown = computed(() => {
    const words = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (words.length) return this.every().map((g) => ({ ...g, fields: g.fields.filter((f) => words.every((w) => `${g.name} ${nice(g.name)} ${f.label} ${nice(f.label)} ${show(f.value)}`.toLowerCase().includes(w))) })).filter((g) => g.fields.length);
    const first = this.first();
    const known = new Set(first.map((f) => f.key));
    // A value that was changed stays in sight.
    const touched = this.all() ? [] : this.every().flatMap((g) => g.fields.filter((f) => !known.has(f.key) && this.edited(f)));
    // Everything that has more in it stands below, as it is built: there things can be added and taken away.
    const deep = new Set(this.branches().map((b) => b.key));
    return [{ name: '', fields: [...first, ...touched] }, ...(this.all() ? this.every().map((g) => ({ ...g, fields: g.fields.filter((f) => !known.has(f.key) && !deep.has(String(f.path[0]))) })).filter((g) => g.fields.length) : [])].filter((g) => g.fields.length);
  });
  /** Objects, and lists of them. A list of words is one field, and so is a value. */
  protected readonly branches = computed(() => {
    const { body, record, kind } = this.sheet();
    return Object.entries(body).filter(([key, value]) => isBranch(value) && !(kind === 'biller' && key === 'apiMappings') && !(Array.isArray(value) && value.length && value.every((v) => !isBranch(v))))
      .map(([key, value]) => ({ key, value: value as Branch, before: record[key] }));
  });

  protected id(f: Field) {
    return `f${this.at()}-${f.key}`;
  }
  /** In the first list, a value of an object also says which object, unless that is only its settings. */
  protected label(f: Field) {
    return f.path[0] === 'metadata' || f.path.length === 1 ? f.label : this.query() || this.all() ? f.label : f.path.join('.');
  }
  protected isBoolean(value: unknown): value is boolean {
    return typeof value === 'boolean';
  }
  protected isLong(value: unknown) {
    const text = show(value);
    return text.includes('\n') || text.length > 70;
  }
  protected display(f: Field) {
    return Array.isArray(f.value) && f.value.every((v) => typeof v === 'string' && !v.includes(',')) ? f.value.join(', ') : show(f.value);
  }
  protected options(f: Field): string[] {
    const last = String(f.path.at(-1));
    if (last === 'status' && /^(?:ENABLED|DISABLED)$/.test(show(f.value))) return ['ENABLED', 'DISABLED'];
    if (/^(?:method|httpMethod)$/.test(last) && /^[A-Z]+$/.test(show(f.value))) return [...new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', show(f.value)])];
    return [];
  }
  /** Categories and routes that exist in this country, so that nobody has to know them. They are looked up when someone goes into the field. */
  protected offered(f: Field): string[] {
    const known = this.records.offers()[this.records.opened()!.opco];
    return !known || this.sheet().kind !== 'biller' || f.path.length > 1 ? [] : f.label === 'categoryCode' ? known.categories : f.label === 'routeId' ? known.routes : [];
  }
  protected offer(f: Field) {
    if (this.sheet().kind === 'biller' && f.path.length === 1 && ['categoryCode', 'routeId'].includes(f.label)) void this.records.offer(this.records.opened()!.opco);
  }
  /** Names that identify a saved record, and values the organisation's systems manage. */
  protected locked(f: Field) {
    return !this.fresh() && f.path.length === 1 && (f.label === KEY[this.sheet().kind] || /^(id|opt[lL]ock|created|updated|lastModified|tenantId)/.test(f.label));
  }
  protected needed(f: Field) {
    return this.fresh() && f.path.length === 1 && !show(f.value) && { biller: ['code', 'name'], route: ['routeId', 'uri'], passthrough: ['name', 'routeId', 'domain', 'apiUrl'], template: [] as string[] }[this.sheet().kind].includes(f.label);
  }
  protected before(f: Field) {
    return getAt(this.sheet().record, f.path);
  }
  protected edited(f: Field) {
    return !this.fresh() && JSON.stringify(this.before(f)) !== JSON.stringify(f.value);
  }
  protected brief(value: unknown) {
    return value === HIDDEN ? 'hidden' : show(value) || 'not set';
  }
  protected type(f: Field, text: string) {
    if (f.value === HIDDEN && !text) return;
    try {
      const original = this.before(f);
      this.records.set(this.at(), f.path, parse(text, original === undefined || original === HIDDEN ? f.value : original));
      this.problems.update((p) => ({ ...p, [f.key]: '' }));
    } catch (error) {
      this.problems.update((p) => ({ ...p, [f.key]: (error as Error).message }));
    }
  }
}
