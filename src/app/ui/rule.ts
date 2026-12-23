import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { Branch, Rule, Scalar, View } from '../core/models';
import { spoken } from '../core/text';
import { Icon } from './icon';

export const OPERATORS: [string, string][] = [
  ['eq', 'is'], ['ne', 'is not'], ['in', 'is one of'], ['not_in', 'is none of'], ['exists', 'is there'], ['not_exists', 'is missing'],
  ['gt', 'is more than'], ['gte', 'is at least'], ['lt', 'is less than'], ['lte', 'is at most'],
];
const show = (value: Scalar | Scalar[] | undefined) => (Array.isArray(value) ? value.join(', ') : value === null || value === undefined ? '' : String(value));

/** The text someone typed, as the comparison needs it. */
export function valueOf(operator: string, text: string): Scalar | Scalar[] | undefined {
  if (operator === 'exists' || operator === 'not_exists') return undefined;
  if (operator === 'in' || operator === 'not_in') return text.split(',').map((t) => t.trim()).filter(Boolean);
  return /^(?:gte?|lte?)$/.test(operator) ? Number(text) : text;
}

/** A value that depends on another one: “SUCCESS when responseCode is 00, otherwise FAILED”, as a sentence with blanks. */
@Component({
  selector: 'app-rule',
  imports: [Icon],
  template: `
    <form (submit)="$event.preventDefault(); apply()">
      @for (b of branches(); track $index; let i = $index) {
        <fieldset>
          <span>{{ i ? 'or when' : 'When' }}</span>
          <div>
            <select class="mono" aria-label="Field" (change)="set(i, { field: $any($event.target).value })">
              @if (!names().includes(b.field)) { <option [value]="b.field" selected>{{ b.field ? spoken(b.field) : 'Choose a field' }}</option> }
              @for (s of view().sources; track s.name) { <option [value]="s.name" [selected]="s.name === b.field">{{ spoken(s.name) }}{{ s.value ? '  =  ' + s.value.slice(0, 24) : '' }}</option> }
            </select>
            <select aria-label="Comparison" (change)="set(i, { operator: $any($event.target).value })">@for (o of operators; track o[0]) { <option [value]="o[0]" [selected]="o[0] === b.operator">{{ o[1] }}</option> }</select>
            @if (!b.operator.includes('exists')) { <input class="mono" aria-label="Value" [placeholder]="b.operator.includes('in') ? '00, 000' : 'value'" [value]="b.value" (input)="set(i, { value: $any($event.target).value })" /> }
            @if (branches().length > 1) { <button type="button" class="ico s" aria-label="Remove this condition" (click)="drop(i)"><app-icon name="close" /></button> }
          </div>
          <span>send</span>
          <div><input class="mono" aria-label="What is sent then" placeholder="empty" [value]="b.then" (input)="set(i, { then: $any($event.target).value })" /></div>
        </fieldset>
      }
      <fieldset><span>Otherwise</span><div><input class="mono" aria-label="What is sent otherwise" placeholder="empty" [value]="other()" (input)="other.set($any($event.target).value)" /></div></fieldset>
      <div class="end"><button type="button" class="btn plain" (click)="more()"><app-icon name="plus" />Another condition</button><span class="grow"></span><button class="btn main" [disabled]="!ready()">Use this rule</button></div>
    </form>
  `,
  styles: `
    form { display: grid; gap: .75rem; padding: .25rem; } fieldset { display: grid; grid-template-columns: 5rem minmax(0, 1fr); align-items: center; gap: .4375rem .5rem; border: 0; margin: 0; padding: 0; min-width: 0; } fieldset > span { color: var(--soft); } fieldset > div { display: flex; flex-wrap: wrap; align-items: center; gap: .4375rem; }
    select, input { padding: .3125rem .5rem !important; } select.mono { max-width: 17rem; } input { width: 8.5rem; } fieldset > span + div > input:only-child { width: 17rem; max-width: 100%; } .end { display: flex; align-items: center; margin-top: .25rem; }
  `,
})
export class RuleForm {
  readonly view = input.required<View>();
  readonly rule = input<Rule>();
  readonly made = output<Rule>();
  protected readonly spoken = spoken;
  protected readonly operators = OPERATORS;
  protected readonly names = computed(() => this.view().sources.map((s) => s.name));
  protected readonly branches = linkedSignal(() => (this.rule()?.branches ?? [{ field: '', operator: 'eq', value: '', then: '' } as Branch]).map((b) => ({ field: b.field, operator: b.operator, value: show(b.value), then: show(b.then) })));
  protected readonly other = linkedSignal(() => show(this.rule()?.else));
  protected readonly ready = computed(() => this.branches().every((b) => b.field && (b.operator.includes('exists') || b.value.trim()) && !(/^(?:gte?|lte?)$/.test(b.operator) && Number.isNaN(Number(b.value)))));

  protected set(at: number, values: Partial<{ field: string; operator: string; value: string; then: string }>) {
    this.branches.update((all) =>
      all.map((b, i) => {
        if (i !== at) return b;
        const now = { ...b, ...values };
        // The sample shows what the value looks like, so it is a good start.
        if (values.field && !b.value) now.value = this.view().sources.find((s) => s.name === values.field)?.value ?? '';
        return now;
      }),
    );
  }
  protected more() {
    this.branches.update((all) => [...all, { field: all.at(-1)!.field, operator: 'eq', value: '', then: '' }]);
  }
  protected drop(at: number) {
    this.branches.update((all) => all.filter((_, i) => i !== at));
  }
  protected apply() {
    if (!this.ready()) return;
    this.made.emit({ branches: this.branches().map((b) => ({ field: b.field, operator: b.operator, ...(b.operator.includes('exists') ? {} : { value: valueOf(b.operator, b.value) as Scalar }), then: b.then })), else: this.other() });
  }
}
