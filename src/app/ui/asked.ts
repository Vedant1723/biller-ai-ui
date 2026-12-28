import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { Asking, Scalar, Test, View } from '../core/models';
import { testsOf } from '../core/rules';
import { Icon } from './icon';
import { ValueBox } from './value';

export const OPERATORS: [string, string][] = [
  ['eq', 'is'], ['ne', 'is not'], ['in', 'is one of'], ['not_in', 'is none of'], ['exists', 'is there'], ['not_exists', 'is missing'],
  ['gt', 'is more than'], ['gte', 'is at least'], ['lt', 'is less than'], ['lte', 'is at most'], ['starts', 'starts with'],
];
/** For an HTTP status people think in kinds. Each is an ordinary comparison. */
const HTTP: [string, string][] = [['gte:400', 'is an error, 400 or more'], ['lt:400', 'is a success, below 400'], ['gte:500', 'is a server error, 500 or more'], ...OPERATORS.filter(([key]) => /^(?:eq|ne|in|not_in|exists|not_exists)$/.test(key))];
const show = (value: Scalar | Scalar[] | undefined) => (Array.isArray(value) ? value.join(', ') : value === null || value === undefined ? '' : String(value));
export const alone = (operator: string) => operator.includes('exists') || operator.includes(':');
const ordered = (operator: string) => /^(?:gte?|lte?)$/.test(operator);

/** The text someone typed, as the comparison needs it. */
export function valueOf(operator: string, text: string): Scalar | Scalar[] | undefined {
  if (operator === 'exists' || operator === 'not_exists') return undefined;
  if (operator === 'in' || operator === 'not_in') return text.split(',').map((t) => t.trim()).filter(Boolean);
  return ordered(operator) ? Number(text) : text;
}

/** One comparison as it is typed. */
export interface Typed { field: string; operator: string; value: string }
/** Several of them: all have to be true, or with any: one. */
export interface Several { tests: Typed[]; any: boolean }
export const EMPTY: Typed = { field: '', operator: 'eq', value: '' };
/** As many as the backend takes. */
export const MOST_TESTS = 6;
export const httpOf = (view: View) => view.sources.find((s) => s.http)?.name;

export function typed(condition: Asking, http?: string): Several {
  const tests = testsOf(condition).map((t): Typed => {
    const [value, said] = [show(t.value), `${t.operator}:${show(t.value)}`];
    // 400 or more of an HTTP status is “an error”.
    return t.field === http && HTTP.some(([key]) => key === said) ? { field: t.field, operator: said, value: '' } : { field: t.field, operator: t.operator, value };
  });
  return { tests, any: !!condition.any };
}
export function condition({ tests, any }: Several): Asking {
  const [first, ...rest] = tests.map(({ field, operator, value }): Test => {
    const [name, limit] = operator.split(':');
    return limit ? { field, operator: name, value: Number(limit) } : { field, operator, ...(operator.includes('exists') ? {} : { value: valueOf(operator, value.trim()) as Scalar }) };
  });
  return { ...first, ...(rest.length ? { also: rest, ...(any ? { any: true } : {}) } : {}) };
}
export const complete = (tests: Typed[]) => tests.every((t) => t.field && (alone(t.operator) || (!!t.value.trim() && !(ordered(t.operator) && Number.isNaN(Number(t.value))))));

/** What a condition asks for, a line for each: “If type is PREPAID and phone is there”. */
@Component({
  selector: 'app-asked',
  imports: [Icon, ValueBox],
  template: `
    @for (t of asked().tests; track $index; let j = $index) {
      <div class="line">
        @if (!j) { <span class="word">{{ word() }}</span> } @else { <button type="button" class="word and" [title]="asked().any ? 'One of them is enough. Click when all have to be true' : 'All have to be true. Click when one is enough'" (click)="tell({ tests: asked().tests, any: !asked().any })">{{ asked().any ? 'or' : 'and' }}</button> }
        <app-value [view]="view()" [value]="{ text: '', from: t.field }" [only]="true" [label]="'Field' + place(j)" hint="Find a field" (changed)="set(j, { field: $event.from })" />
        <select [attr.aria-label]="'Comparison' + place(j)" (change)="set(j, { operator: $any($event.target).value })">@for (o of operators(t); track o[0]) { <option [value]="o[0]" [selected]="o[0] === t.operator">{{ o[1] }}</option> }</select>
        @if (!alone(t.operator)) { <input class="mono" [attr.aria-label]="'Value' + place(j)" autocomplete="off" spellcheck="false" [placeholder]="t.operator.includes('in') ? '00, 000' : 'value'" [value]="t.value" (input)="set(j, { value: $any($event.target).value })" /> }
        @if (asked().tests.length > 1 || ends()) { <button type="button" class="ico s" [attr.aria-label]="asked().tests.length > 1 ? 'Remove this part' + place(j) : ends()" (click)="drop(j)"><app-icon name="close" /></button> }
      </div>
    }
  `,
  styles: `
    :host { display: grid; gap: .4375rem; min-width: 0; } .line { display: flex; align-items: center; gap: .4375rem; min-width: 0; } .word { flex: none; width: 4.75rem; color: var(--soft); font-weight: 560; text-align: left; } .and { padding: .125rem 0; color: var(--ours); text-decoration: underline dotted; text-underline-offset: .2rem; } select { flex: 0 1 auto; max-width: 13rem; padding: .375rem .5rem !important; } .line > input { flex: 1 1 6rem; width: 6rem; min-width: 0; padding: .375rem .625rem !important; }
    @media (max-width: 720px) { .line { flex-wrap: wrap; } .word { width: 100%; } .line > input, select { flex: 1 1 8rem; max-width: none; min-height: 2.75rem; } }
  `,
})
export class AskedLines {
  readonly view = input.required<View>();
  readonly asked = input.required<Several>();
  /** What stands before the first line. */
  readonly word = input('If');
  /** The number of this condition when there are several, for the names of the boxes. */
  readonly number = input('');
  /** What removing the last line does. Empty: it cannot be removed. */
  readonly ends = input('');
  readonly changed = output<Several>();
  readonly gone = output<void>();
  protected readonly alone = alone;
  /** The latest, also when two changes come before the page is drawn again. */
  private readonly now = linkedSignal(() => this.asked());
  private readonly http = computed(() => httpOf(this.view()));

  protected operators(t: Typed) {
    return t.field && t.field === this.http() ? HTTP : OPERATORS;
  }
  protected place(j: number) {
    return this.number() || this.asked().tests.length > 1 ? ` ${this.number() || 1}${j ? '.' + (j + 1) : ''}` : '';
  }
  protected tell(asked: Several) {
    this.now.set(asked);
    this.changed.emit(asked);
  }
  protected set(at: number, values: Partial<Typed>) {
    const tests = this.now().tests.map((t, j) => {
      if (j !== at) return t;
      const now = { ...t, ...values };
      // The sample shows what the value looks like, so it is a good start.
      if (values.field) {
        if (values.field === this.http()) return { ...now, operator: 'gte:400', value: '' };
        if (t.operator.includes(':')) now.operator = 'eq';
        if (!t.value) now.value = this.view().sources.find((s) => s.name === values.field)?.value ?? '';
      }
      return now;
    });
    this.tell({ tests, any: this.now().any });
  }
  protected drop(at: number) {
    const tests = this.now().tests.filter((_, j) => j !== at);
    if (tests.length) this.tell({ tests, any: this.now().any });
    else this.gone.emit();
  }
}
