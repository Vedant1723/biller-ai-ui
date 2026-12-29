import { Component, computed, input, linkedSignal, output, signal } from '@angular/core';
import { Change, Guard, Json, View } from '../core/models';
import { holds, testsOf } from '../core/rules';
import { spoken } from '../core/text';
import { AskedLines, complete, condition, EMPTY, MOST_TESTS, Several, typed } from './asked';
import { Icon } from './icon';
import { ValueBox } from './value';

const CHECKS: [string, string, string][] = [
  ['required', 'is required', ''], ['min', 'is at least', '1'], ['max', 'is at most', '1000000'], ['length', 'has exactly … characters', '10'], ['min_length', 'has at least … characters', '3'], ['max_length', 'has at most … characters', '20'],
  ['enum', 'is one of', 'A, B'], ['regex', 'looks like', '[0-9]{6,15}'], ['type:number', 'is a number', ''], ['type:boolean', 'is true or false', ''], ['email', 'is an email address', ''],
];

/** Does a value pass this check? Undefined when that is only known by running it. */
export function passes(check: string, limit: string, value: string | null | undefined): boolean | undefined {
  if (value === null || value === undefined || !value.trim()) return false;
  const [number, most, size] = [Number(value), Number(limit), [...value].length];
  switch (check) {
    case 'required': return true;
    case 'min': return !Number.isNaN(number) && number >= most;
    case 'max': return !Number.isNaN(number) && number <= most;
    case 'length': return size === most;
    case 'min_length': return size >= most;
    case 'max_length': return size <= most;
    case 'enum': return limit.split(',').map((one) => one.trim()).includes(value);
    case 'type:number': return !Number.isNaN(number);
    case 'type:boolean': return value === 'true' || value === 'false';
    case 'email': return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  }
  try {
    return new RegExp(`^(?:${limit})$`).test(value);
  } catch {
    return undefined;
  }
}

/** A check that stops a wrong input: of one field, always or only under a condition, or nothing but a condition. Says at once whether the sample would be stopped. */
@Component({
  selector: 'app-guard',
  imports: [AskedLines, Icon, ValueBox],
  template: `
    <form (submit)="$event.preventDefault(); save()" (keydown.escape)="$event.stopPropagation(); done.emit(null)">
      @if (!guard()) { <div class="tabs" role="tablist" aria-label="What is checked"><button type="button" role="tab" [attr.aria-selected]="!free()" (click)="mode(false)">One field</button><button type="button" role="tab" [attr.aria-selected]="free()" (click)="mode(true)"><app-icon name="rule" />A condition</button></div> }
      @if (!free() && !guard()) {
        <div class="line">
          <app-value [view]="view()" [value]="{ text: '', from: field() }" [only]="true" label="Field to check" hint="Find a field" (changed)="field.set($event.from)" />
          <select aria-label="Check" (change)="kind.set($any($event.target).value); limit.set(limitOf())">@for (c of checks; track c[0]) { <option [value]="c[0]" [selected]="c[0] === kind()">{{ c[1] }}</option> }</select>
          @if (limitOf()) { <input class="mono" aria-label="Limit" autocomplete="off" spellcheck="false" [value]="limit()" (input)="limit.set($any($event.target).value)" /> }
        </div>
      }
      @if (when(); as w) { <app-asked [view]="view()" [asked]="w" [word]="free() ? 'Stop if' : 'Only if'" [ends]="free() ? '' : 'Check it always'" (changed)="when.set($event)" (gone)="when.set(null)" /> }
      <div class="more">
        @if (!when()) { <button type="button" class="btn plain" (click)="when.set({ tests: [blank], any: false })"><app-icon name="rule" />Only under a condition</button> }
        @else if (when()!.tests.length < most) { <button type="button" class="btn plain" (click)="when.set({ tests: [...when()!.tests, blank], any: when()!.any })"><app-icon name="plus" />And</button> }
      </div>
      <input class="told" aria-label="What it says when it stops" maxlength="300" [placeholder]="guard() ? '' : 'What it says when it stops, if you like'" [value]="told()" (input)="told.set($any($event.target).value)" />
      <div class="end">
        <p role="status">@if (stops() === true) { <span class="state warn">It would stop the sample</span> } @else if (stops() === false) { <span class="state good">The sample passes</span> }</p>
        <button type="button" class="btn plain" (click)="done.emit(null)">Cancel</button><button class="btn main" [disabled]="!ready()">{{ guard() ? 'Change the check' : 'Add the check' }}</button>
      </div>
    </form>
  `,
  styles: `
    form { display: grid; gap: .5rem; margin: .375rem 0; padding: .75rem; border: 1px solid var(--line); border-radius: var(--round); background: var(--paper); } .tabs { width: max-content; } .tabs app-icon { width: 1rem; height: 1rem; } .line { display: flex; align-items: center; gap: .4375rem; } .line > select { flex: 0 1 auto; max-width: 14rem; padding: .375rem .5rem !important; background: var(--card); } .line > input { flex: 1 1 6rem; width: 6rem; min-width: 0; padding: .375rem .625rem !important; }
    .more .btn { min-height: 2rem; margin-left: -.5rem; } .told { width: 100%; } .end { display: flex; align-items: center; flex-wrap: wrap; gap: .375rem; } .end p { flex: 1; }
    @media (max-width: 720px) { .line { flex-wrap: wrap; } .line > :is(select, input) { flex: 1 1 8rem; max-width: none; min-height: 2.75rem; } .end p { flex-basis: 100%; } }
  `,
})
export class GuardForm {
  readonly view = input.required<View>();
  /** A check that is there already: its condition and its message can be changed. */
  readonly guard = input<Guard>();
  /** Its place among the checks. */
  readonly at = input(0);
  /** What to change, or null when nothing should happen. */
  readonly done = output<Change | null>();
  protected readonly spoken = spoken;
  protected readonly checks = CHECKS;
  protected readonly most = MOST_TESTS;
  protected readonly blank = EMPTY;
  protected readonly field = signal('');
  protected readonly kind = signal('required');
  protected readonly limit = signal('');
  protected readonly limitOf = computed(() => CHECKS.find((c) => c[0] === this.kind())?.[2] ?? '');
  /** Is there nothing but the condition? */
  protected readonly free = linkedSignal(() => !!this.guard()?.whole);
  protected readonly when = linkedSignal<Several | null>(() => {
    const guard = this.guard();
    return guard?.when ? typed(guard.when, this.view().sources.find((s) => s.http)?.name) : null;
  });
  protected readonly told = linkedSignal(() => this.guard()?.message ?? '');
  protected readonly ready = computed(() => {
    const [when, limit] = [this.when(), this.limitOf()];
    if (when ? !complete(when.tests) : this.free()) return false;
    return !!this.guard() || this.free() || (!!this.field() && (!limit || !!this.limit().trim()));
  });
  /** Whether the sample would be stopped. Undefined as long as that is not known. */
  protected readonly stops = computed(() => {
    if (!this.ready() || (this.guard() && !this.free())) return undefined;
    const value = (name: string) => this.view().sources.find((s) => s.name === name)?.value;
    const when = this.when() && condition(this.when()!);
    const met = !when || testsOf(when)[when.any ? 'some' : 'every']((t) => holds(t, value(t.field)));
    if (!met || this.free()) return met;
    const passed = passes(this.kind(), this.limit(), value(this.field()));
    return passed === undefined ? undefined : !passed;
  });

  protected mode(free: boolean) {
    this.free.set(free);
    this.when.set(free ? (this.when() ?? { tests: [EMPTY], any: false }) : this.when()?.tests[0].field ? this.when() : null);
  }
  protected save() {
    if (!this.ready()) return;
    const [when, message, guard] = [this.when() && condition(this.when()!), this.told().trim(), this.guard()];
    if (guard) return this.done.emit({ recheck: this.at(), when, ...(message && message !== guard.message ? { message } : {}) });
    const [type, fixed] = this.kind().split(':');
    const own: Json = this.free() ? {} : { field: this.field(), type, ...(fixed ? { value: fixed } : this.limitOf() ? { value: this.limit().trim() } : {}) };
    this.done.emit({ check: { ...own, ...(when ? { when } : {}), ...(message ? { message } : {}) } });
  }
}
