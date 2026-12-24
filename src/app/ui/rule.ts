import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { branchOf, testsOf, written } from '../core/rules';
import { Branch, Idea, Rule, Scalar, Test, View } from '../core/models';
import { spoken } from '../core/text';
import { Icon } from './icon';
import { ValueBox, Written } from './value';

export const OPERATORS: [string, string][] = [
  ['eq', 'is'], ['ne', 'is not'], ['in', 'is one of'], ['not_in', 'is none of'], ['exists', 'is there'], ['not_exists', 'is missing'],
  ['gt', 'is more than'], ['gte', 'is at least'], ['lt', 'is less than'], ['lte', 'is at most'],
];
/** For an HTTP status people think in kinds. Each is an ordinary comparison. */
const HTTP: [string, string][] = [['gte:400', 'is an error, 400 or more'], ['lt:400', 'is a success, below 400'], ['gte:500', 'is a server error, 500 or more'], ...OPERATORS.filter(([key]) => /^(?:eq|ne|in|not_in|exists|not_exists)$/.test(key))];
const show = (value: Scalar | Scalar[] | undefined) => (Array.isArray(value) ? value.join(', ') : value === null || value === undefined ? '' : String(value));
const alone = (operator: string) => operator.includes('exists') || operator.includes(':');

/** The text someone typed, as the comparison needs it. */
export function valueOf(operator: string, text: string): Scalar | Scalar[] | undefined {
  if (operator === 'exists' || operator === 'not_exists') return undefined;
  if (operator === 'in' || operator === 'not_in') return text.split(',').map((t) => t.trim()).filter(Boolean);
  return /^(?:gte?|lte?)$/.test(operator) ? Number(text) : text;
}

interface Asked { field: string; operator: string; value: string }
interface Case { tests: Asked[]; any: boolean; gives: Written; format?: string }
const NOTHING: Written = { text: '', from: '' };

/** A value that depends on something: “phone when it is there, otherwise alternatePhone”. What it gives for the sample stands beside it while it is written. */
@Component({
  selector: 'app-rule',
  imports: [Icon, ValueBox],
  template: `
    @if (!begun()) {
      <div class="start">
        @for (i of ideas(); track i.id) { <button type="button" class="idea" (click)="take(i)"><app-icon name="rule" /><span><b>{{ i.title || i.text }}</b><small>{{ i.why }}</small></span><span class="btn">Use it</span></button> }
        <h3>{{ ideas().length ? 'Or start with' : 'Start with' }}</h3>
        <button type="button" class="way" (click)="there()"><b>A field that may be missing</b><small>{{ now() ? spoken(now()) + ' when it is there, otherwise something else' : 'This field when it is there, otherwise something else' }}</small></button>
        <button type="button" class="way" (click)="byValue()"><b>The value of a field</b><small>When type is PREPAID send one thing, when it is POSTPAID another</small></button>
        @if (http(); as h) { <button type="button" class="way" (click)="byHttp(h)"><b>The HTTP status of the partner</b><small>FAILED when the partner answers with 400 or more, otherwise SUCCESS</small></button> }
      </div>
    } @else {
      <form (submit)="$event.preventDefault(); apply()">
        @for (c of cases(); track $index; let i = $index) {
          <fieldset [class.now]="ready() && at() === i">
            <legend class="off">Case {{ i + 1 }}</legend>
            @for (t of c.tests; track $index; let j = $index) {
              <div class="line">
                @if (!j) { <span class="word">{{ i ? 'or if' : 'If' }}</span> } @else { <button type="button" class="word and" [title]="c.any ? 'One of them is enough. Click when all have to be true' : 'All have to be true. Click when one is enough'" (click)="set(i, { any: !c.any })">{{ c.any ? 'or' : 'and' }}</button> }
                <app-value [view]="view()" [value]="{ text: '', from: t.field }" [only]="true" [label]="'Field' + place(i, j)" hint="Find a field" (changed)="ask(i, j, { field: $event.from })" />
                <select [attr.aria-label]="'Comparison' + place(i, j)" (change)="ask(i, j, { operator: $any($event.target).value })">@for (o of operators(t); track o[0]) { <option [value]="o[0]" [selected]="o[0] === t.operator">{{ o[1] }}</option> }</select>
                @if (!alone(t.operator)) { <input class="mono" [attr.aria-label]="'Value' + place(i, j)" autocomplete="off" spellcheck="false" [placeholder]="t.operator.includes('in') ? '00, 000' : 'value'" [value]="t.value" (input)="ask(i, j, { value: $any($event.target).value })" /> }
                @if (c.tests.length > 1) { <button type="button" class="ico s" [attr.aria-label]="'Remove this part' + place(i, j)" (click)="forget(i, j)"><app-icon name="close" /></button> }
                @else if (cases().length > 1) { <button type="button" class="ico s" [attr.aria-label]="'Remove case ' + (i + 1)" (click)="drop(i)"><app-icon name="close" /></button> }
              </div>
            }
            <div class="line"><span class="word">send</span><app-value [view]="view()" [value]="c.gives" [label]="'What is sent then' + place(i, 0)" hint="a text or a field, or leave it empty" (changed)="set(i, { gives: $event, format: undefined })" />@if (c.tests.length < 5) { <button type="button" class="btn plain and-more" (click)="also(i)"><app-icon name="plus" />And</button> }</div>
          </fieldset>
        }
        <fieldset [class.now]="ready() && at() === -1"><legend class="off">Otherwise</legend><div class="line"><span class="word">Otherwise</span><app-value [view]="view()" [value]="other()" label="What is sent otherwise" hint="a text or a field, or leave it empty" (changed)="other.set($event); otherFormat.set(undefined)" /></div></fieldset>
        <div class="end">
          <button type="button" class="btn plain" [disabled]="cases().length > 9" (click)="more()"><app-icon name="plus" />Another case</button>
          <p role="status">@if (ready()) { With the sample: <b class="mono">{{ gives() || 'empty' }}</b> }</p>
          <button class="btn main" [disabled]="!ready()">Use this condition</button>
        </div>
      </form>
    }
  `,
  styles: `
    .start { display: grid; gap: .375rem; } h3 { padding: .375rem .25rem 0; font-size: .875rem; color: var(--soft); } .idea, .way { padding: .625rem .75rem; border: 1px solid var(--line); border-radius: .625rem; text-align: left; } .idea:hover, .way:hover { border-color: var(--line-strong); background: var(--hover); } b { font-weight: 560; } small { display: block; color: var(--muted); font-size: .8125rem; overflow-wrap: anywhere; } .idea { display: flex; align-items: center; gap: .75rem; background: var(--ours-soft); } .idea > span:not(.btn) { flex: 1; min-width: 0; } .idea app-icon { color: var(--ours); }
    form { display: grid; gap: .5rem; } fieldset { display: grid; gap: .4375rem; min-width: 0; margin: 0; padding: .625rem .75rem .625rem .625rem; border: 1px solid var(--line); border-left: 3px solid var(--line-strong); border-radius: .625rem; } fieldset.now { border-left-color: var(--good); }
    .line { display: flex; align-items: center; gap: .4375rem; min-width: 0; } .word { flex: none; width: 4.75rem; color: var(--soft); font-weight: 560; text-align: left; } .and { padding: .125rem 0; color: var(--ours); text-decoration: underline dotted; text-underline-offset: .2rem; } select { flex: 0 1 auto; max-width: 13rem; padding: .375rem .5rem !important; } .line > input { flex: 1 1 6rem; width: 6rem; min-width: 0; padding: .375rem .625rem !important; } .and-more { flex: none; min-height: 2rem; }
    .end { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; } .end p { flex: 1; text-align: right; color: var(--soft); overflow-wrap: anywhere; } .off { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    @media (max-width: 720px) { .line { flex-wrap: wrap; } .word { width: 100%; } .line > input, select { flex: 1 1 8rem; max-width: none; min-height: 2.75rem; } .end p { flex-basis: 100%; order: -1; text-align: left; } }
  `,
})
export class RuleForm {
  readonly view = input.required<View>();
  readonly rule = input<Rule>();
  /** The output field, for what fits it, and the field that fills it now. */
  readonly target = input('');
  readonly now = input('');
  readonly made = output<Rule>();
  /** Something that was found for this field, and changes others with it. */
  readonly idea = output<Idea>();
  protected readonly spoken = spoken;
  protected readonly alone = alone;
  protected readonly http = computed(() => this.view().sources.find((s) => s.http)?.name);
  protected readonly ideas = computed(() => (this.view().ideas ?? []).filter((i) => i.targets.includes(this.target())));
  protected readonly cases = linkedSignal<Case[]>(() => (this.rule()?.branches ?? []).map((b) => ({ tests: testsOf(b).map((t) => this.kind({ field: t.field, operator: t.operator, value: show(t.value) })), any: !!b.any, gives: { text: show(b.then), from: b.from ?? '' }, format: b.format })));
  protected readonly other = linkedSignal<Written>(() => ({ text: show(this.rule()?.else), from: this.rule()?.else_from ?? '' }));
  protected readonly otherFormat = linkedSignal<string | undefined>(() => this.rule()?.else_format);
  protected readonly begun = computed(() => this.cases().length > 0);
  protected readonly ready = computed(() => this.cases().length > 0 && this.cases().every((c) => c.tests.every((t) => t.field && (alone(t.operator) || (t.value.trim() && !(/^(?:gte?|lte?)$/.test(t.operator) && Number.isNaN(Number(t.value))))))));
  private readonly whole = computed<Rule>(() => ({
    branches: this.cases().map((c) => {
      const [first, ...rest] = c.tests.map(test);
      return { ...first, ...(rest.length ? { also: rest } : {}), ...(rest.length && c.any ? { any: true } : {}), then: c.gives.text, ...(c.gives.from ? { from: c.gives.from } : {}), ...(c.gives.from && c.format ? { format: c.format } : {}) } as Branch;
    }),
    else: this.other().text,
    ...(this.other().from ? { else_from: this.other().from } : {}),
    ...(this.other().from && this.otherFormat() ? { else_format: this.otherFormat() } : {}),
  }));
  protected readonly at = computed(() => branchOf(this.whole(), this.view()));
  protected readonly gives = computed(() => written(this.whole(), this.view()));

  protected operators(t: Asked) {
    return t.field && t.field === this.http() ? HTTP : OPERATORS;
  }
  /** 400 or more of an HTTP status is “an error”. */
  private kind(t: Asked): Asked {
    const said = `${t.operator}:${t.value}`;
    return t.field === this.http() && HTTP.some(([key]) => key === said) ? { ...t, operator: said, value: '' } : t;
  }
  protected place(i: number, j: number) {
    return this.cases().length > 1 || this.cases()[i]?.tests.length > 1 ? ` ${i + 1}${j ? '.' + (j + 1) : ''}` : '';
  }

  // ---------------------------------------------------------------- how it begins
  protected there() {
    const field = this.now();
    this.cases.set([{ tests: [{ field, operator: 'exists', value: '' }], any: false, gives: { text: '', from: field } }]);
  }
  protected byValue() {
    this.cases.set([{ tests: [{ field: '', operator: 'eq', value: '' }], any: false, gives: NOTHING }]);
  }
  protected byHttp(field: string) {
    this.cases.set([{ tests: [{ field, operator: 'gte:400', value: '' }], any: false, gives: { text: 'FAILED', from: '' } }]);
    if (!this.other().text && !this.other().from) this.other.set({ text: 'SUCCESS', from: '' });
  }
  protected take(idea: Idea) {
    this.idea.emit(idea);
  }

  // ---------------------------------------------------------------- changing it
  protected set(at: number, values: Partial<Case>) {
    this.cases.update((all) => all.map((c, i) => (i === at ? { ...c, ...values } : c)));
  }
  protected ask(at: number, part: number, values: Partial<Asked>) {
    this.cases.update((all) => all.map((c, i) => (i !== at ? c : { ...c, tests: c.tests.map((t, j) => {
      if (j !== part) return t;
      const now = { ...t, ...values };
      // The sample shows what the value looks like, so it is a good start.
      if (values.field) {
        if (values.field === this.http()) return { ...now, operator: 'gte:400', value: '' };
        if (t.operator.includes(':')) now.operator = 'eq';
        if (!t.value) now.value = this.view().sources.find((s) => s.name === values.field)?.value ?? '';
      }
      return now;
    }) })));
  }
  protected also(at: number) {
    this.cases.update((all) => all.map((c, i) => (i === at ? { ...c, tests: [...c.tests, { field: '', operator: 'eq', value: '' }] } : c)));
  }
  protected forget(at: number, part: number) {
    this.cases.update((all) => all.map((c, i) => (i === at ? { ...c, tests: c.tests.filter((_, j) => j !== part) } : c)));
  }
  /** Most often it is about the same field, with another value. */
  protected more() {
    const last = this.cases().at(-1)!.tests[0];
    this.cases.update((all) => [...all, { tests: [{ field: last.field, operator: alone(last.operator) && last.field !== this.http() ? 'eq' : last.operator === 'gte:400' ? 'eq' : last.operator, value: '' }], any: false, gives: NOTHING }]);
  }
  protected drop(at: number) {
    this.cases.update((all) => all.filter((_, i) => i !== at));
  }
  protected apply() {
    if (this.ready()) this.made.emit(this.whole());
  }
}

function test({ field, operator, value }: Asked): Test {
  const [name, limit] = operator.split(':');
  if (limit) return { field, operator: name, value: Number(limit) };
  return { field, operator, ...(operator.includes('exists') ? {} : { value: valueOf(operator, value.trim()) as Scalar }) };
}
