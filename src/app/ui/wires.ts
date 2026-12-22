import { Component, computed, inject, signal } from '@angular/core';
import { fieldLabel, sampleValue, shortLabels, sideNames } from '../core/payload';
import { Store } from '../core/store';
import { Icon } from './icon';

const ROW = 40;
const GOOD = 0.95;

/** The mapping as a patch bay: pick a field on each side to connect them. */
@Component({
  selector: 'app-wires',
  imports: [Icon],
  template: `
    <p class="lead" aria-live="polite">
      @if (from(); as f) { Now pick the target field for <b>{{ label(f) }}</b>. }
      @else if (to(); as t) { Pick a source field for <b>{{ label(t) }}</b>, or choose below. }
      @else if (store.unmapped().length) { {{ store.unmapped().length }} {{ store.unmapped().length === 1 ? 'field needs' : 'fields need' }} a source. Click one, then click its source. }
      @else { Click a field on each side to connect them. }
    </p>

    <div class="board" [style.--rows]="rows()">
      <div class="heads"><span class="s">{{ heads().source }}</span><span class="t">{{ heads().target }}</span></div>
      <div class="side">
        @for (f of version().sourceFields; track f) {
          <button class="field src" [class.on]="from() === f" [class.used]="used().has(f)" [class.lit]="hover() && lit().has(f)" [title]="f" [attr.aria-pressed]="from() === f"
            (click)="pickSource(f)" (mouseenter)="hover.set(f)" (mouseleave)="hover.set('')">
            <span><i>{{ parent(f) }}</i>{{ leaf(f) }}</span>
          </button>
        }
      </div>
      <svg class="net" [attr.viewBox]="'0 0 100 ' + rows() * 40" preserveAspectRatio="none" aria-hidden="true">
        @for (w of wires(); track w.key) {
          <path [attr.d]="w.d" [class.check]="w.check" [class.lit]="hover() === w.from || hover() === w.to || to() === w.to" [class.dim]="hover() && hover() !== w.from && hover() !== w.to" [class.rule]="w.rule" />
        }
      </svg>
      <div class="side">
        @for (t of version().targetFields; track t) {
          <button class="field tgt" [class.on]="to() === t" [class.missing]="missing().has(t)" [class.lit]="hover() && lit().has(t)" [title]="t" [attr.aria-pressed]="to() === t"
            [attr.aria-label]="label(t) + (controlled().has(t) ? ', set by a rule' : store.rules().mappings[t] ? ', from ' + label(store.rules().mappings[t]) : ', needs a source')"
            (click)="pickTarget(t)" (mouseenter)="hover.set(t)" (mouseleave)="hover.set('')">
            <span><i>{{ parent(t) }}</i>{{ leaf(t) }}</span>
            @if (controlled().has(t)) { <app-icon name="rule" /> } @else if (fixed(t) !== null) { <em>{{ fixed(t) ? '“' + fixed(t) + '”' : 'blank' }}</em> }
          </button>
        }
      </div>
    </div>

    @if (to(); as t) {
      <div class="pick">
        <div class="line">
          <label for="source-for"><b>{{ label(t) }}</b> comes from</label>
          <button class="icon small" aria-label="Close" (click)="to.set('')"><app-icon name="close" /></button>
        </div>
        @if (controlled().has(t)) {
          <p>A condition sets this field. <button class="link" (click)="store.tab.set('rules')">Open rules</button></p>
        } @else {
          <select id="source-for" (change)="connect($any($event.target).value, t)">
            <option value="" [selected]="!store.rules().mappings[t]">Not decided</option>
            @if (fixed(t) !== null) { <option [value]="store.rules().mappings[t]" selected>{{ fixed(t) ? 'Always “' + fixed(t) + '”' : 'Always blank' }}</option> }
            @for (f of version().sourceFields; track f) { <option [value]="f" [selected]="store.rules().mappings[t] === f">{{ label(f) }}</option> }
          </select>
          <form class="always" (submit)="$event.preventDefault(); connect('=' + always.value, t)">
            <label for="always">or always send</label>
            <input #always id="always" [value]="fixed(t) ?? sample(t)" placeholder="blank" />
            <button class="chip">Use</button>
          </form>
          @if (why(t); as w) { <p>{{ w }}</p> } @else if (!store.rules().mappings[t]) { <p>Until you decide, the template sends the sample value{{ sample(t) ? ' “' + sample(t) + '”' : '' }} every time.</p> }
        }
      </div>
    }

    <div class="key">
      <span><i class="sure"></i>Connected</span>
      @if (hasCheck()) { <span><i class="unsure"></i>Connected, worth checking</span> }
      @if (store.unmapped().length) { <span><i class="none"></i>Needs a source</span> }
    </div>
    @for (w of version().warnings; track w) { <p class="warn"><app-icon name="alert" />{{ w }}</p> }
  `,
  styles: `
    :host { display: block; padding: 1rem 1.25rem 2rem; }
    .lead { margin: 0 0 1rem; color: var(--soft); min-height: 1.5rem; overflow-wrap: anywhere; }
    .board { display: grid; grid-template-columns: minmax(0, 1fr) minmax(3rem, 26%) minmax(0, 1fr); }
    .heads { grid-column: 1 / -1; display: flex; justify-content: space-between; font-weight: 650; padding: 0 .25rem .375rem; } .s { color: var(--source); } .t { color: var(--target); }
    .side { min-width: 0; } svg.net { width: 100%; height: calc(var(--rows) * 40px); overflow: visible; animation: draw .6s cubic-bezier(.3, .7, .2, 1); }
    path { fill: none; stroke: var(--source); stroke-width: 2; vector-effect: non-scaling-stroke; stroke-linecap: round; opacity: .8; transition: opacity .15s; }
    path.check { stroke: var(--warn); } path.rule { stroke: var(--target); }
    path.dim { opacity: .12; } path.lit { opacity: 1; stroke-width: 3; }
    @keyframes draw { from { clip-path: inset(-1rem 100% -1rem 0); } to { clip-path: inset(-1rem 0); } }
    @media (prefers-reduced-motion: reduce) { svg { animation: none; } }
    .field { display: flex; align-items: center; gap: .25rem; width: 100%; height: 32px; margin: 0 0 8px; top: 4px; padding: 0 .75rem; border-radius: .5rem; background: var(--side); border: 1px solid transparent; font-size: .875rem; text-align: left; position: relative; }
    .field span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; flex: 1; } .field i { color: var(--muted); font-style: normal; }
    .field::after { content: ''; position: absolute; width: .5625rem; height: .5625rem; border-radius: 50%; background: var(--paper); border: 2px solid var(--line); top: 50%; translate: 0 -50%; }
    .src::after { right: -.3125rem; } .tgt::after { left: -.3125rem; }
    .src.used::after { background: var(--source); border-color: var(--source); } .tgt:not(.missing)::after { background: var(--target); border-color: var(--target); }
    .field:hover, .field.lit { background: var(--active); } .src.on { border-color: var(--source); } .tgt.on { border-color: var(--target); }
    .missing { border: 1px dashed var(--warn); } .missing::after { border-color: var(--warn); }
    .field app-icon { width: 1rem; height: 1rem; color: var(--target); }
    .pick { margin-top: 1rem; padding: .75rem .875rem; border-radius: .875rem; background: var(--side); } .pick .line { display: flex; justify-content: space-between; align-items: center; } .pick select { width: 100%; margin-top: .25rem; } .pick p { margin: .5rem 0 0; color: var(--soft); font-size: .875rem; }
    .field em { font-style: normal; color: var(--target); font-size: .8125rem; max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .always { display: flex; align-items: center; gap: .5rem; margin-top: .5rem; } .always input { flex: 1; } .always label { color: var(--soft); }
    .key { display: flex; flex-wrap: wrap; gap: .25rem 1.25rem; margin-top: 1rem; color: var(--muted); font-size: .8125rem; } .key span { display: flex; align-items: center; gap: .5rem; }
    .key i { width: 1.25rem; height: 0; border-top: 2px solid var(--source); } .key .unsure { border-color: var(--warn); } .key .none { border: 1px dashed var(--warn); height: .625rem; width: .875rem; border-radius: .1875rem; }
    .warn { display: flex; gap: .5rem; color: var(--soft); font-size: .875rem; margin: .75rem 0 0; overflow-wrap: anywhere; } .warn app-icon { color: var(--warn); }
  `,
})
export class Wires {
  protected readonly store = inject(Store);
  protected readonly from = signal('');
  protected readonly to = signal('');
  protected readonly hover = signal('');

  protected readonly version = computed(() => this.store.version()!);
  protected readonly heads = computed(() => sideNames(this.version().payloads.direction));
  protected readonly rows = computed(() => Math.max(this.version().sourceFields.length, this.version().targetFields.length));
  protected readonly controlled = computed(() => new Set(this.store.rules().conditions.map((c) => c.target)));
  protected readonly missing = computed(() => new Set(this.store.unmapped()));

  protected readonly wires = computed(() => {
    const { sourceFields, targetFields } = this.version();
    const { mappings, conditions } = this.store.rules();
    const wire = (from: string, to: string, check: boolean, rule: boolean) => {
      const a = sourceFields.indexOf(from) * ROW + ROW / 2;
      const b = targetFields.indexOf(to) * ROW + ROW / 2;
      return { key: from + '>' + to, from, to, check, rule, d: `M0 ${a} C50 ${a} 50 ${b} 100 ${b}` };
    };
    const plain = targetFields
      .filter((t) => mappings[t] && !this.controlled().has(t) && sourceFields.includes(mappings[t]))
      .map((t) => wire(mappings[t], t, this.unsure(t), false));
    const ruled = conditions.flatMap((c) => [...new Set(c.branches.map((b) => b.field))].filter((f) => sourceFields.includes(f)).map((f) => wire(f, c.target, false, true)));
    return [...plain, ...ruled];
  });
  protected readonly used = computed(() => new Set(this.wires().map((w) => w.from)));
  protected readonly hasCheck = computed(() => this.wires().some((w) => w.check));
  protected readonly lit = computed(() => new Set(this.wires().filter((w) => w.from === this.hover() || w.to === this.hover()).flatMap((w) => [w.from, w.to])));

  /** Names without the document element when every field shares it. */
  private readonly names = computed(() => shortLabels([...this.version().sourceFields], this.version().payloads.sourceFormat).concat(shortLabels(this.version().targetFields, this.version().payloads.targetFormat)));
  private readonly labels = computed(() => new Map([...this.version().sourceFields, ...this.version().targetFields].map((f, i) => [f, this.names()[i]])));
  protected label(field: string) {
    return this.labels().get(field) ?? fieldLabel(field);
  }

  private row(target: string) {
    const row = this.version().rows.find((r) => r.target_field === target);
    return row && row.source_field === this.store.rules().mappings[target] ? row : undefined;
  }
  private unsure(target: string) {
    return (this.row(target)?.confidence ?? 1) < GOOD;
  }
  /** The constant this field always sends, or null when it has a source or is undecided. */
  protected fixed(target: string) {
    const source = this.store.rules().mappings[target];
    return source?.startsWith('=') ? source.slice(1) : null;
  }
  protected sample(target: string) {
    return sampleValue(this.version().payloads, target);
  }
  protected why(target: string) {
    if (!this.store.rules().mappings[target]) return '';
    const row = this.row(target);
    if (!row) return 'You connected this. Update the template to apply it.';
    if (row.reason.startsWith('Confirmed')) return 'Reused from a payload you approved.';
    if (row.reason.startsWith('Mapping from a similar')) return 'Reused from a similar approved payload. Check that it means the same thing here.';
    if (row.reason === 'Fixed value') return 'This value is sent every time.';
    if (row.reason.startsWith('Used in a live template')) return 'A live template with the same output fields uses this.';
    if (row.reason.startsWith('Matched by the model')) return 'The model matched this from live templates and approved mappings. Check it.';
    if (row.reason.startsWith('Common billing term')) return 'Billers often use these names for the same thing. Check that it is true here.';
    if (row.reason === 'Explicit mapping') return 'You connected this.';
    if (row.reason.startsWith('Suggested')) return `${row.reason}. Check that this is the rule you want.`;
    return row.confidence >= 1 ? 'The names match.' : 'The names are similar. Check that they mean the same thing.';
  }
  protected parent(field: string) {
    if (field.startsWith('@')) return '';
    const label = this.label(field);
    return label.slice(0, label.lastIndexOf('.') + 1);
  }
  protected leaf(field: string) {
    return field.startsWith('@') ? this.label(field) : this.label(field).split('.').pop();
  }
  protected pickSource(field: string) {
    if (this.to() && !this.controlled().has(this.to())) return this.connect(field, this.to());
    this.from.set(this.from() === field ? '' : field);
  }
  protected pickTarget(field: string) {
    if (this.from() && !this.controlled().has(field)) return this.connect(this.from(), field);
    this.from.set('');
    this.to.set(this.to() === field ? '' : field);
  }
  protected connect(source: string, target: string) {
    this.store.edit((rules) => (rules.mappings[target] = source));
    this.from.set('');
    this.to.set('');
  }
}
