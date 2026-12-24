import { Component, computed, input, output } from '@angular/core';
import { Check, Expected } from '../core/cases';
import { Row } from '../core/models';
import { spoken } from '../core/text';
import { OPERATORS } from './asked';
import { Icon } from './icon';

const SOME = OPERATORS.filter(([key]) => !/^(?:in|not_in)$/.test(key));

/** What should come out of a test case, as sentences: status is FAILED, message is there. */
@Component({
  selector: 'app-expect',
  imports: [Icon],
  template: `
    <div class="head"><h3>What should happen</h3><div class="tabs"><button type="button" [attr.aria-pressed]="!expect().stops" (click)="set({ stops: false })">It works</button><button type="button" [attr.aria-pressed]="!!expect().stops" (click)="set({ stops: true })">It stops</button></div></div>
    @if (expect().stops) {
      <label class="line">with a message that has<input class="mono" aria-label="The message it stops with" placeholder="any message" [value]="expect().text ?? ''" (change)="set({ text: $any($event.target).value.trim() })" /></label>
    } @else {
      @for (c of expect().checks; track $index; let i = $index) {
        <div class="line">
          <select class="mono" [attr.aria-label]="'Output field ' + (i + 1)" (change)="change(i, { field: $any($event.target).value })">@if (!names().includes(c.field)) { <option [value]="c.field" selected>{{ c.field ? spoken(c.field) : 'Choose a field' }}</option> }@for (n of names(); track n) { <option [value]="n" [selected]="n === c.field">{{ spoken(n) }}</option> }</select>
          <select [attr.aria-label]="'Comparison ' + (i + 1)" (change)="change(i, { operator: $any($event.target).value })">@for (o of operators; track o[0]) { <option [value]="o[0]" [selected]="o[0] === c.operator">{{ o[1] }}</option> }</select>
          @if (!c.operator.includes('exists')) { <input class="mono" [attr.aria-label]="'Value ' + (i + 1)" placeholder="empty" [value]="c.value" (change)="change(i, { value: $any($event.target).value })" /> }
          <button type="button" class="ico s" [attr.aria-label]="'Remove the check of ' + (spoken(c.field) || 'nothing')" (click)="drop(i)"><app-icon name="close" /></button>
        </div>
      } @empty { <p class="muted">Any output is fine, as long as it works.</p> }
      <div class="line"><button type="button" class="btn plain" (click)="more()"><app-icon name="plus" />Check a value</button>@if (came()) { <button type="button" class="btn plain" title="Every value of this output becomes one that is expected" (click)="taken.emit()"><app-icon name="check" />Expect what came out</button> }</div>
    }
  `,
  styles: `
    :host { flex: none; display: grid; gap: .375rem; padding: .5rem .75rem .625rem 1rem; border-top: 1px solid var(--line); max-height: 60%; overflow: auto; } .head { display: flex; align-items: center; gap: .75rem; } h3 { flex: 1; font-size: .9375rem; } .tabs { font-size: .875rem; }
    .line { display: flex; align-items: center; gap: .375rem; min-width: 0; } .line > :is(select, input) { flex: 1 1 5rem; min-width: 0; padding: .25rem .5rem !important; } .line > select:not(.mono) { flex: 0 1 7rem; } .line .btn { min-height: 1.875rem; margin-left: -.625rem; } .line .btn + .btn { margin-left: 0; } p { font-size: .875rem; }
  `,
})
export class Expect {
  readonly expect = input.required<Expected>();
  readonly rows = input.required<Row[]>();
  /** Something came out, and it can be taken as what is expected. */
  readonly came = input(false);
  readonly changed = output<Expected>();
  readonly taken = output<void>();
  protected readonly spoken = spoken;
  protected readonly operators = SOME;
  protected readonly names = computed(() => this.rows().filter((r) => r.kind !== 'empty').map((r) => r.target_field));

  protected set(values: Partial<Expected>) {
    this.changed.emit({ ...this.expect(), ...values });
  }
  protected change(at: number, values: Partial<Check>) {
    this.set({ checks: this.expect().checks.map((c, i) => (i === at ? { ...c, ...values } : c)) });
  }
  protected more() {
    const free = this.names().find((n) => !this.expect().checks.some((c) => c.field === n)) ?? '';
    this.set({ checks: [...this.expect().checks, { field: free, operator: 'eq', value: this.rows().find((r) => r.target_field === free)?.value ?? '' }] });
  }
  protected drop(at: number) {
    this.set({ checks: this.expect().checks.filter((_, i) => i !== at) });
  }
}
