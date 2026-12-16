import { Component, computed, inject, signal } from '@angular/core';
import { typed } from '../core/instructions';
import { Branch, Condition, Filter, Validation } from '../core/models';
import { fieldLabel } from '../core/payload';
import { showValue, Store, targetTypes } from '../core/store';
import { Icon } from './icon';

const CHECKS = [
  { type: 'required', name: 'must be present', value: '' },
  { type: 'min', name: 'must be at least', value: 'number' },
  { type: 'max', name: 'must be at most', value: 'number' },
  { type: 'length', name: 'must have exactly this many characters', value: 'number' },
  { type: 'min_length', name: 'must have at least this many characters', value: 'number' },
  { type: 'max_length', name: 'must have at most this many characters', value: 'number' },
  { type: 'enum', name: 'must be one of', value: 'A, B, C' },
  { type: 'type', name: 'must be a', value: 'number, string or boolean' },
  { type: 'email', name: 'must be an email address', value: '' },
  { type: 'regex', name: 'must match the pattern', value: '[A-Z]{3}' },
];
const OPERATORS = [
  { value: 'eq', name: 'is' },
  { value: 'ne', name: 'is not' },
  { value: 'in', name: 'is one of' },
  { value: 'not_in', name: 'is none of' },
  { value: 'gt', name: 'is more than' },
  { value: 'gte', name: 'is at least' },
  { value: 'lt', name: 'is less than' },
  { value: 'lte', name: 'is at most' },
  { value: 'exists', name: 'is present' },
  { value: 'not_exists', name: 'is missing' },
];
const NUMERIC = ['gt', 'gte', 'lt', 'lte'];
const bare = (operator: string) => operator === 'exists' || operator === 'not_exists';
interface BranchForm { field: string; operator: string; value: string; then: string }

@Component({
  selector: 'app-rules-panel',
  imports: [Icon],
  template: `
    <section>
      <header><h3>Checks on the source</h3><button class="quiet" (click)="adding.set(adding() === 'check' ? '' : 'check')"><app-icon name="plus" />Add check</button></header>
      @for (r of store.rules().validations; track $index) {
        <div class="item">
          <p><b>{{ label(r.field) }}</b> {{ check(r.type)?.name ?? r.type }} {{ value(r.value) }}
            <small>{{ r.on_failure === 'fallback' ? 'Otherwise use “' + value(r.fallback_value) + '”' : 'Otherwise reject the payload' }}</small></p>
          <button class="icon small" [attr.aria-label]="'Remove check on ' + r.field" (click)="drop('validations', $index)"><app-icon name="close" /></button>
        </div>
      } @empty { @if (adding() !== 'check') { <p class="none">No checks. Every payload is accepted.</p> } }
      @if (adding() === 'check') {
        <form (submit)="$event.preventDefault(); addCheck(f.value, t.value, v.value, a.value, o.value)">
          <select #f aria-label="Source field">@for (s of sources(); track s) { <option [value]="s">{{ label(s) }}</option> }</select>
          <select #t aria-label="Check" (change)="kind.set(t.value)">@for (c of checks; track c.type) { <option [value]="c.type">{{ c.name }}</option> }</select>
          <input #v [hidden]="!check(kind())?.value" [placeholder]="check(kind())?.value ?? ''" aria-label="Value" />
          <select #a aria-label="When the check fails" (change)="failure.set(a.value)"><option value="stop">otherwise reject the payload</option><option value="fallback">otherwise use a fallback</option></select>
          <input #o [placeholder]="failure() === 'stop' ? 'Error message (optional)' : 'Fallback value'" [attr.aria-label]="failure() === 'stop' ? 'Error message' : 'Fallback value'" />
          <div class="end"><button type="button" class="quiet" (click)="adding.set('')">Cancel</button><button class="chip strong">Add check</button></div>
        </form>
      }
    </section>

    <section>
      <header><h3>Conditional values</h3><button class="quiet" (click)="openCondition()"><app-icon name="plus" />Add condition</button></header>
      @for (c of store.rules().conditions; track c.target) {
        <div class="item">
          <div>
            <p><b class="t">{{ label(c.target) }}</b> is set to</p>
            @for (b of c.branches; track $index) { <p class="branch">“{{ value(b.then) }}” when <b>{{ label(b.field) }}</b> {{ operator(b.operator) }} {{ value(b.value) }}</p> }
            <p class="branch">“{{ value(c.else) }}” otherwise</p>
          </div>
          <div><button class="icon small" [attr.aria-label]="'Edit condition on ' + c.target" (click)="openCondition(c)"><app-icon name="edit" /></button>
          <button class="icon small" [attr.aria-label]="'Remove condition on ' + c.target" (click)="drop('conditions', $index)"><app-icon name="close" /></button></div>
        </div>
      } @empty { @if (adding() !== 'condition') { <p class="none">Use these to choose a target value, such as a message for each status code.</p> } }
      @if (adding() === 'condition') {
        <form (submit)="$event.preventDefault(); saveCondition()">
          <label>Set <select aria-label="Target field" (change)="target.set($any($event.target).value)">@for (t of store.version()!.targetFields; track t) { <option [value]="t" [selected]="t === target()">{{ label(t) }}</option> }</select></label>
          @for (b of branches(); track $index; let i = $index) {
            <fieldset>
              <div class="pairline"><span>to</span><input [value]="b.then" aria-label="Value to set" (input)="branch(i, { then: $any($event.target).value })" />
                @if (branches().length > 1) { <button type="button" class="icon small" aria-label="Remove this case" (click)="removeBranch(i)"><app-icon name="close" /></button> }</div>
              <div class="pairline"><span>when</span>
                <select aria-label="Source field" (change)="branch(i, { field: $any($event.target).value })">@for (s of sources(); track s) { <option [value]="s" [selected]="s === b.field">{{ label(s) }}</option> }</select>
                <select aria-label="Comparison" (change)="branch(i, { operator: $any($event.target).value })">@for (o of operators; track o.value) { <option [value]="o.value" [selected]="o.value === b.operator">{{ o.name }}</option> }</select>
                @if (!isBare(b.operator)) { <input [value]="b.value" [placeholder]="b.operator.endsWith('in') ? 'A, B, C' : ''" aria-label="Compare with" (input)="branch(i, { value: $any($event.target).value })" /> }
              </div>
            </fieldset>
          }
          <button type="button" class="quiet" [hidden]="branches().length > 9" (click)="branches.set([...branches(), blank()])"><app-icon name="plus" />Another case</button>
          <label>Otherwise <input [value]="other()" aria-label="Value when no case matches" (input)="other.set($any($event.target).value)" /></label>
          <p class="bad" aria-live="polite">{{ problem() }}</p>
          <div class="end"><button type="button" class="quiet" (click)="adding.set('')">Cancel</button><button class="chip strong">Save condition</button></div>
        </form>
      }
    </section>

    @if (listFields().length || store.rules().filters.length) {
      <section>
        <header><h3>List items to keep</h3><button class="quiet" (click)="adding.set(adding() === 'filter' ? '' : 'filter')"><app-icon name="plus" />Add filter</button></header>
        @for (f of store.rules().filters; track $index) {
          <div class="item"><p>{{ f.mode === 'include' ? 'Keep only items where' : 'Leave out items where' }} <b>{{ label(f.field) }}</b> {{ operator(f.operator ?? 'in') }} {{ f.values.join(', ') }}</p>
            <button class="icon small" [attr.aria-label]="'Remove filter on ' + f.field" (click)="drop('filters', $index)"><app-icon name="close" /></button></div>
        } @empty { @if (adding() !== 'filter') { <p class="none">Every list item is included.</p> } }
        @if (adding() === 'filter') {
          <form (submit)="$event.preventDefault(); addFilter(m.value, lf.value, op.value, fv.value)">
            <select #m aria-label="Mode"><option value="include">Keep only items where</option><option value="exclude">Leave out items where</option></select>
            <select #lf aria-label="List field">@for (s of listFields(); track s) { <option [value]="s">{{ label(s) }}</option> }</select>
            <select #op aria-label="Comparison"><option value="in">is one of</option>@for (n of numeric; track n) { <option [value]="n">{{ operator(n) }}</option> }</select>
            <input #fv placeholder="A, B, C or a number" aria-label="Values" />
            <p class="bad" aria-live="polite">{{ problem() }}</p>
            <div class="end"><button type="button" class="quiet" (click)="adding.set('')">Cancel</button><button class="chip strong">Add filter</button></div>
          </form>
        }
      </section>
    }
  `,
  styles: `
    :host { display: block; padding: 1rem 1.25rem 2rem; }
    section + section { margin-top: 1.75rem; padding-top: 1.25rem; border-top: 1px solid var(--line); }
    header { display: flex; align-items: center; justify-content: space-between; } h3 { margin: 0; font-size: 1rem; font-weight: 650; }
    .none { color: var(--muted); margin: .375rem 0 0; }
    .item { display: flex; justify-content: space-between; align-items: flex-start; gap: .5rem; padding: .5rem 0; } .item > div:last-child { display: flex; }
    .item p { margin: 0; overflow-wrap: anywhere; } .item b { color: var(--source); font-weight: 600; } .item .t { color: var(--target); } .branch { padding-left: .75rem; }
    small { display: block; color: var(--muted); font-size: .8125rem; }
    form { display: grid; gap: .5rem; margin-top: .625rem; padding: .875rem; border-radius: .875rem; background: var(--side); }
    fieldset { border: 0; border-left: 2px solid var(--target); margin: 0; padding: 0 0 0 .75rem; display: grid; gap: .375rem; min-width: 0; }
    .pairline { display: flex; gap: .375rem; align-items: center; flex-wrap: wrap; } .pairline span { width: 2.75rem; color: var(--soft); } .pairline input, .pairline select { flex: 1; min-width: 6rem; }
    label { display: flex; align-items: center; gap: .5rem; } label select, label input { flex: 1; min-width: 0; }
    .end { display: flex; justify-content: flex-end; gap: .5rem; } .bad { margin: 0; color: var(--bad); font-size: .875rem; } .bad:empty { display: none; } form > .quiet { justify-self: start; }
  `,
})
export class RulesPanel {
  protected readonly store = inject(Store);
  protected readonly checks = CHECKS;
  protected readonly operators = OPERATORS;
  protected readonly numeric = [...NUMERIC, 'eq', 'ne'];
  protected readonly label = fieldLabel;
  protected readonly value = showValue;
  protected readonly isBare = bare;

  protected readonly adding = signal<'' | 'check' | 'condition' | 'filter'>('');
  protected readonly kind = signal('required');
  protected readonly failure = signal('stop');
  protected readonly problem = signal('');
  protected readonly target = signal('');
  protected readonly other = signal('');
  protected readonly branches = signal<BranchForm[]>([]);

  protected readonly sources = computed(() => this.store.version()!.sourceFields.filter((f) => !f.startsWith('@')));
  protected readonly listFields = computed(() => this.sources().filter((f) => /\.0(\.|$)/.test(f)));

  protected check(type: string) {
    return CHECKS.find((c) => c.type === type);
  }
  protected operator(value: string) {
    return OPERATORS.find((o) => o.value === value)?.name ?? value;
  }
  protected drop(part: 'validations' | 'conditions' | 'filters', index: number) {
    this.store.edit((rules) => {
      rules[part].splice(index, 1);
    });
  }
  protected addCheck(field: string, type: string, text: string, action: string, extra: string) {
    const needs = this.check(type)?.value;
    if (needs && !text.trim()) return;
    const numeric = needs === 'number';
    if (numeric && !Number.isFinite(Number(text))) return;
    const rule: Validation = { field, type, ...(needs ? { value: numeric ? Number(text) : text.trim() } : {}), on_failure: action as 'stop' | 'fallback' };
    if (action === 'fallback') rule.fallback_value = extra;
    else if (extra.trim()) rule.message = extra.trim();
    this.store.edit((rules) => (rules.validations = [...rules.validations.filter((r) => r.field !== field || r.type !== type), rule]));
    this.adding.set('');
    this.kind.set('required');
    this.failure.set('stop');
  }

  protected blank(): BranchForm {
    return { field: this.sources()[0] ?? '', operator: 'eq', value: '', then: '' };
  }
  protected openCondition(condition?: Condition) {
    this.problem.set('');
    this.target.set(condition?.target ?? this.store.unmapped()[0] ?? this.store.version()!.targetFields[0]);
    this.other.set(condition ? showValue(condition.else) : '');
    this.branches.set(condition ? condition.branches.map((b) => ({ field: b.field, operator: b.operator, value: showValue(b.value), then: showValue(b.then) })) : [this.blank()]);
    this.adding.set('condition');
  }
  protected branch(index: number, change: Partial<BranchForm>) {
    this.branches.update((all) => all.map((b, i) => (i === index ? { ...b, ...change } : b)));
  }
  protected removeBranch(index: number) {
    this.branches.update((all) => all.filter((_, i) => i !== index));
  }
  protected saveCondition() {
    const target = this.target();
    const kind = targetTypes(this.store.version()!.payloads)[target] ?? 'string';
    try {
      const branches = this.branches().map((b): Branch => {
        const then = typed(b.then, kind, fieldLabel(target));
        if (bare(b.operator)) return { field: b.field, operator: b.operator, then };
        if (!b.value.trim()) throw new Error(`Add a value to compare ${fieldLabel(b.field)} with.`);
        if (b.operator.endsWith('in')) return { field: b.field, operator: b.operator, value: b.value.split(',').map((v) => v.trim()).filter(Boolean), then };
        if (NUMERIC.includes(b.operator) && !Number.isFinite(Number(b.value))) throw new Error(`Compare ${fieldLabel(b.field)} with a number.`);
        return { field: b.field, operator: b.operator, value: NUMERIC.includes(b.operator) ? Number(b.value) : b.value, then };
      });
      const condition: Condition = { target, branches, else: typed(this.other(), kind, fieldLabel(target)) };
      this.store.edit((rules) => (rules.conditions = [...rules.conditions.filter((c) => c.target !== target), condition]));
      this.adding.set('');
    } catch (error) {
      this.problem.set((error as Error).message);
    }
  }
  protected addFilter(mode: string, field: string, operator: string, text: string) {
    const list = operator === 'in';
    const values = list ? text.split(',').map((v) => v.trim()).filter(Boolean) : [Number(text)];
    if (!values.length || (!list && (!text.trim() || !Number.isFinite(values[0] as number)))) {
      this.problem.set(list ? 'Add at least one value.' : 'Use a number for this comparison.');
      return;
    }
    const filter: Filter = { mode: mode as Filter['mode'], field, values, ...(list ? {} : { operator }) };
    this.store.edit((rules) => (rules.filters = [...rules.filters.filter((f) => f.field !== field || (f.operator ?? 'in') !== operator), filter]));
    this.problem.set('');
    this.adding.set('');
  }
}
