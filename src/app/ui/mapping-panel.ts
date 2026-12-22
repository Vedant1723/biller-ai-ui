import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { fieldLabel, sampleValue, shortLabels, sideNames } from '../core/payload';
import { showValue, Store } from '../core/store';
import { isoName, rank, sourceSample, statusRule, STRONG } from '../core/suggest';
import { Condition } from '../core/models';
import { Icon } from './icon';
import { Wires } from './wires';

const SURE = 0.95;
interface Row {
  target: string;
  source: string;
  state: 'choose' | 'check' | 'matched';
  fixed: string | null;
  rule: Condition | null;
  why: string;
  offers: string[];
  offerRule: Condition | null;
}

/** Every target field with its match. Nothing is typed: accept a suggestion or pick another field. */
@Component({
  selector: 'app-mapping-panel',
  imports: [Icon, Wires],
  template: `
    <div class="head">
      <p role="status">{{ summary() }}</p>
      <div class="seg" role="radiogroup" aria-label="View">
        <button role="radio" [attr.aria-checked]="!map()" (click)="map.set(false)">List</button>
        <button role="radio" [attr.aria-checked]="map()" (click)="map.set(true)">Lines</button>
      </div>
    </div>

    @if (map()) {
      <app-wires />
    } @else {
      @if (ready().length > 1) {
        <button class="primary all" [disabled]="!!store.busy()" (click)="acceptAll()"><app-icon name="check" />Accept all {{ ready().length }} suggestions</button>
      }
      @for (group of groups(); track group.state) {
        <section>
          <h3>{{ group.name }} <span>{{ group.rows.length }}</span></h3>
          <div class="columns" aria-hidden="true"><span class="t">{{ names().target }}</span><span class="s">Filled from {{ names().source.toLowerCase() }}</span></div>
          @for (r of group.rows; track r.target) {
            <div class="row" [class]="r.state">
              <div class="target" [title]="path(r.target)"><b>{{ label(r.target, 'target') }}</b>@if (iso(r.target, 'target'); as n) { <small>{{ n }}</small> }</div>
              <div class="value">
                @if (r.state === 'choose') {
                  <div class="offers">
                    @if (r.offerRule; as c) { <button class="offer" (click)="useRule(c)"><b>{{ ruleText(c) }}</b><small>Suggested rule</small></button> }
                    @for (f of r.offers; track f) { <button class="offer" [title]="path(f)" (click)="pick(r.target, f)"><b>{{ label(f) }}</b><small>{{ hint(f) }}</small></button> }
                    <button class="quiet" [attr.aria-expanded]="open() === r.target" [attr.aria-label]="'Choose another field for ' + label(r.target, 'target')" (click)="toggle(r.target)">{{ r.offers.length || r.offerRule ? 'Something else' : 'Choose a field' }}</button>
                  </div>
                } @else {
                  <div class="now">
                    <button class="current" [attr.aria-expanded]="open() === r.target" [attr.aria-label]="'Change ' + label(r.target, 'target')" (click)="r.rule ? store.tab.set('rules') : toggle(r.target)">
                      <span><b>{{ r.rule ? ruleText(r.rule) : r.fixed === null ? label(r.source) : r.fixed ? 'Always “' + r.fixed + '”' : 'Left blank' }}</b>
                      <small>{{ r.rule ? 'Set by a rule' : r.fixed === null ? hint(r.source) : 'Same value every time' }}</small></span>
                      <app-icon [name]="r.rule ? 'edit' : 'chevron'" />
                    </button>
                    @if (r.state === 'check') { <button class="chip strong" [attr.aria-label]="label(r.target, 'target') + ' is correct'" (click)="store.confirmRows([r.target])"><app-icon name="check" />Correct</button> }
                  </div>
                  @if (r.state === 'check') { <p class="why">{{ r.why }}</p> }
                }
              </div>

              @if (open() === r.target) {
                <div class="picker">
                  @if (version().sourceFields.length > 8) { <input type="search" placeholder="Find a field" aria-label="Find a field" [value]="query()" (input)="query.set($any($event.target).value)" /> }
                  <div class="options">
                    @for (o of options(); track o.field) {
                      <button [title]="path(o.field)" [class.on]="o.field === r.source" (click)="pick(r.target, o.field)">
                        <span>{{ label(o.field) }}@if (iso(o.field, 'source'); as n) { <i>{{ n }}</i> }</span>
                        <small>{{ sample(o.field) }}</small>
                        @if (o.best) { <em>Suggested</em> }
                      </button>
                    } @empty { <p>No field matches “{{ query() }}”.</p> }
                  </div>
                  <form (submit)="$event.preventDefault(); pick(r.target, '=' + always.value)">
                    <label>Always send <input #always [value]="r.fixed ?? expected(r.target)" /></label>
                    <button class="chip">Use this value</button>
                    <button type="button" class="chip" (click)="pick(r.target, '=')">Leave blank</button>
                  </form>
                </div>
              }
            </div>
          }
        </section>
      }
      @for (w of version().warnings; track w) { <p class="warn"><app-icon name="alert" />{{ w }}</p> }
    }
  `,
  styles: `
    :host { display: block; padding: 1rem 1.25rem 2rem; } app-wires { padding: 0; }
    .head { display: flex; align-items: center; gap: .75rem; margin-bottom: 1rem; } .head p { flex: 1; margin: 0; color: var(--soft); }
    .all { display: flex; align-items: center; justify-content: center; gap: .5rem; width: 100%; padding: .625rem 1rem; margin-bottom: 1.25rem; }
    section + section { margin-top: 1.75rem; }
    h3 { margin: 0 0 .5rem; font-size: 1rem; font-weight: 650; } h3 span { color: var(--muted); font-weight: 400; }
    .columns, .row { display: grid; grid-template-columns: minmax(7rem, 2fr) 3fr; gap: 0 .875rem; } .columns { font-size: .8125rem; padding-bottom: .375rem; } .s { color: var(--source); } .t { color: var(--target); }
    .row { padding: .5rem 0; border-top: 1px solid var(--line); align-items: start; }
    .target { padding: .5rem 0; min-width: 0; overflow-wrap: anywhere; line-height: 1.3; } b { font-weight: 600; } small { display: block; color: var(--muted); font-size: .8125rem; }
    .value { min-width: 0; } .offers { display: flex; flex-wrap: wrap; gap: .375rem; align-items: center; }
    .offer, .current { text-align: left; border-radius: .75rem; padding: .375rem .75rem; line-height: 1.35; min-width: 0; max-width: 100%; overflow-wrap: anywhere; }
    .offer { border: 1px dashed var(--source); } .offer b { color: var(--source); } .offer:hover { background: var(--hover); border-style: solid; }
    .now { display: flex; align-items: center; gap: .5rem; } .current { display: flex; align-items: center; gap: .5rem; flex: 1; background: var(--side); } .current > span { flex: 1; min-width: 0; } .current:hover { background: var(--hover); } .current app-icon { color: var(--muted); }
    .why { margin: .25rem 0 0 .75rem; color: var(--warn); font-size: .8125rem; }
    .picker { grid-column: 1 / -1; margin: .5rem 0 .25rem; padding: .625rem; border: 1px solid var(--line); border-radius: .875rem; box-shadow: var(--lift); } .picker input[type='search'] { width: 100%; margin-bottom: .5rem; }
    .options { max-height: 17rem; overflow-y: auto; } .options button { display: flex; align-items: baseline; gap: .75rem; width: 100%; text-align: left; padding: .4375rem .625rem; border-radius: .5rem; } .options button:hover { background: var(--hover); } .options .on { background: var(--active); }
    .options span { font-weight: 500; overflow-wrap: anywhere; } .options i { font-style: normal; color: var(--soft); font-weight: 400; margin-left: .5rem; } .options small { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 2rem; } .options em { font-style: normal; font-size: .8125rem; color: var(--source); } .options p { margin: .5rem; color: var(--muted); }
    form { display: flex; align-items: center; gap: .5rem; flex-wrap: wrap; margin-top: .5rem; padding-top: .625rem; border-top: 1px solid var(--line); } form label { display: flex; align-items: center; gap: .5rem; flex: 1; min-width: 12rem; white-space: nowrap; color: var(--soft); } form input { flex: 1; }
    .warn { display: flex; gap: .5rem; color: var(--soft); font-size: .875rem; margin: .75rem 0 0; } .warn app-icon { color: var(--warn); }
    @media (max-width: 480px) { .columns { display: none; } .row { grid-template-columns: minmax(0, 1fr); } .target { padding-bottom: .25rem; } }
  `,
})
export class MappingPanel {
  protected readonly store = inject(Store);
  protected readonly version = computed(() => this.store.version()!);
  private readonly key = computed(() => this.store.activeId() + ':' + this.version().number);
  protected readonly map = signal(false);
  protected readonly open = linkedSignal({ source: this.key, computation: () => '' });
  protected readonly query = signal('');
  protected readonly names = computed(() => sideNames(this.version().payloads.direction));

  private readonly sources = computed(() => this.version().sourceFields);
  private readonly labels = computed(() => {
    const { sourceFields, targetFields, payloads } = this.version();
    // The last part is enough when no other field ends the same way; the full path stays in the tooltip.
    const entries = (fields: string[], names: string[]) => {
      const leaf = (name: string) => name.split(' + ').map((part) => part.split('.').pop()).join(' + ');
      const all = names.map(leaf);
      return fields.map((f, i): [string, string] => [f, all.filter((n) => n === all[i]).length > 1 ? names[i] : all[i]]);
    };
    return { source: new Map(entries(sourceFields, shortLabels(sourceFields, payloads.sourceFormat))), target: new Map(entries(targetFields, shortLabels(targetFields, payloads.targetFormat))) };
  });

  protected readonly rows = computed<Row[]>(() => {
    const version = this.version();
    const rules = this.store.rules();
    const used = new Set(Object.values(rules.mappings).filter(Boolean));
    return version.targetFields.map((target) => {
      const source = rules.mappings[target] ?? '';
      const rule = rules.conditions.find((c) => c.target === target) ?? null;
      const row = version.rows.find((r) => r.target_field === target && r.source_field === source);
      const state = rule ? 'matched' : !source ? 'choose' : (row?.confidence ?? 1) < SURE ? 'check' : 'matched';
      const offerRule = state === 'choose' ? statusRule(target, this.sources(), version.payloads) : null;
      const offers = state === 'choose' ? rank(target, this.sources(), version.payloads, used).filter((s) => s.score >= 0.35).slice(0, offerRule ? 1 : 2).map((s) => s.field) : [];
      return { target, source, state, rule, fixed: source.startsWith('=') ? source.slice(1) : null, why: row ? reason(row.reason) : '', offers, offerRule };
    });
  });
  protected readonly groups = computed(() =>
    [
      { state: 'choose', name: 'Pick a match' },
      { state: 'check', name: 'Check these' },
      { state: 'matched', name: 'Matched' },
    ].map((g) => ({ ...g, rows: this.rows().filter((r) => r.state === g.state) })).filter((g) => g.rows.length),
  );
  /** Fields one click can settle: confident suggestions, plus matches waiting for a yes. */
  protected readonly ready = computed(() => {
    const version = this.version();
    return this.rows().filter((r) => r.state === 'check' || r.offerRule || (r.offers[0] && rank(r.target, [r.offers[0]], version.payloads)[0].score >= STRONG));
  });
  protected readonly summary = computed(() => {
    const count = (state: Row['state']) => this.rows().filter((r) => r.state === state).length;
    const total = this.rows().length;
    const [choose, check] = [count('choose'), count('check')];
    if (!choose && !check) return `All ${total} fields are matched.`;
    return [`${total - choose} of ${total} fields matched for you`, check && `${check} to check`, choose && `${choose} to pick`].filter(Boolean).join(', ') + '.';
  });
  protected readonly options = computed(() => {
    const target = this.open();
    if (!target) return [];
    const find = this.query().trim().toLowerCase();
    const { payloads } = this.version();
    return rank(target, this.sources(), payloads)
      .map((s, i) => ({ ...s, best: i < 3 && s.score >= 0.35 }))
      .filter((s) => !find || `${fieldLabel(s.field)} ${isoName(s.field, payloads.sourceFormat)} ${this.sample(s.field)}`.toLowerCase().includes(find));
  });

  protected readonly path = fieldLabel;
  protected label(field: string, side: 'source' | 'target' = 'source') {
    return this.labels()[side].get(field) ?? fieldLabel(field);
  }
  protected iso(field: string, side: 'source' | 'target') {
    const { sourceFormat, targetFormat } = this.version().payloads;
    return isoName(field, side === 'source' ? sourceFormat : targetFormat);
  }
  protected sample(field: string) {
    return sourceSample(this.version().payloads, field);
  }
  protected hint(field: string) {
    const sample = this.sample(field);
    return [this.iso(field, 'source'), sample && `for example ${sample}`].filter(Boolean).join(', ') || 'No sample value';
  }
  protected expected(target: string) {
    return sampleValue(this.version().payloads, target);
  }
  protected ruleText(c: Condition) {
    const cases = c.branches.map((b) => `“${showValue(b.then)}” when ${this.iso(b.field, 'source').toLowerCase() || this.label(b.field)} ${b.operator === 'eq' ? 'is ' + showValue(b.value) : 'matches'}`);
    return cases.length > 1 ? `${cases.length} cases, otherwise “${showValue(c.else)}”` : `${cases[0]}, otherwise “${showValue(c.else)}”`;
  }

  protected toggle(target: string) {
    this.query.set('');
    this.open.set(this.open() === target ? '' : target);
  }
  protected pick(target: string, source: string) {
    this.store.edit((rules) => (rules.mappings[target] = source));
    this.open.set('');
  }
  protected useRule(rule: Condition) {
    this.store.edit((rules) => rules.conditions.push(structuredClone(rule)));
    this.open.set('');
  }
  protected async acceptAll() {
    const rows = this.ready();
    this.store.confirmRows(rows.filter((r) => r.state === 'check').map((r) => r.target));
    this.store.edit((rules) => {
      for (const r of rows.filter((r) => r.state === 'choose'))
        if (r.offerRule) rules.conditions.push(structuredClone(r.offerRule));
        else rules.mappings[r.target] = r.offers[0];
    });
    if (this.store.changes()) await this.store.apply();
  }
}

function reason(text: string): string {
  if (text.startsWith('Mapping from a similar')) return 'Used in a similar payload you approved.';
  if (text.startsWith('Used in a live template')) return 'A live template with the same output uses this.';
  if (text.startsWith('Matched by the model')) return 'Learned from other templates.';
  if (text.startsWith('Common billing term')) return 'Billers often use these names for the same thing.';
  return text.startsWith('Suggested') ? text + '.' : 'The names are similar.';
}
