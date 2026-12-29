import { Component, computed, input, linkedSignal, output } from '@angular/core';
import { Branch, Idea, Rule, Scalar, View } from '../core/models';
import { branchOf, written } from '../core/rules';
import { spoken } from '../core/text';
import { alone, AskedLines, complete, condition, EMPTY, httpOf, MOST_TESTS, Several, typed } from './asked';
import { Icon } from './icon';
import { ValueBox, Written } from './value';

const show = (value: Scalar | undefined) => (value === null || value === undefined ? '' : String(value));
interface Case extends Several { gives: Written; format?: string }
const NOTHING: Written = { text: '', from: '' };

/** A value that depends on something: “phone when it is there, otherwise alternatePhone”. What it gives for the sample stands beside it while it is written. */
@Component({
  selector: 'app-rule',
  imports: [AskedLines, Icon, ValueBox],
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
            <app-asked [view]="view()" [asked]="c" [word]="i ? 'or if' : 'If'" [number]="cases().length > 1 ? '' + (i + 1) : ''" [ends]="cases().length > 1 ? 'Remove case ' + (i + 1) : ''" (changed)="set(i, $event)" (gone)="drop(i)" />
            <div class="line"><span class="word">send</span><app-value [view]="view()" [value]="c.gives" [label]="'What is sent then' + place(i)" hint="a text or a field, or leave it empty" (changed)="set(i, { gives: $event, format: undefined })" />@if (c.tests.length < most) { <button type="button" class="btn plain and-more" (click)="also(i)"><app-icon name="plus" />And</button> }</div>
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
    .start { display: grid; gap: .375rem; } h3 { padding: .375rem .25rem 0; font-size: .875rem; color: var(--soft); } .idea, .way { padding: .625rem .75rem; border: 1px solid var(--line); border-radius: var(--round); text-align: left; } .idea:hover, .way:hover { border-color: var(--line-strong); background: var(--hover); } b { font-weight: 500; } small { display: block; color: var(--muted); font-size: .8125rem; overflow-wrap: anywhere; } .idea { display: flex; align-items: center; gap: .75rem; background: var(--ours-soft); } .idea > span:not(.btn) { flex: 1; min-width: 0; } .idea app-icon { color: var(--ours); }
    form { display: grid; gap: .5rem; } fieldset { display: grid; gap: .4375rem; min-width: 0; margin: 0; padding: .625rem .75rem .625rem .625rem; border: 1px solid var(--line); border-left: 3px solid var(--line-strong); border-radius: var(--round); } fieldset.now { border-left-color: var(--good); }
    .line { display: flex; align-items: center; gap: .4375rem; min-width: 0; } .word { flex: none; width: 4.75rem; color: var(--soft); font-weight: 500; text-align: left; } .and-more { flex: none; min-height: 2rem; }
    .end { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; } .end p { flex: 1; text-align: right; color: var(--soft); overflow-wrap: anywhere; } .off { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
    @media (max-width: 720px) { .line { flex-wrap: wrap; } .word { width: 100%; } .end p { flex-basis: 100%; order: -1; text-align: left; } }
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
  protected readonly most = MOST_TESTS;
  protected readonly http = computed(() => httpOf(this.view()));
  protected readonly ideas = computed(() => (this.view().ideas ?? []).filter((i) => !i.check && i.targets.includes(this.target())));
  protected readonly cases = linkedSignal<Case[]>(() => (this.rule()?.branches ?? []).map((b) => ({ ...typed(b, this.http()), gives: { text: show(b.then), from: b.from ?? '' }, format: b.format })));
  protected readonly other = linkedSignal<Written>(() => ({ text: show(this.rule()?.else), from: this.rule()?.else_from ?? '' }));
  protected readonly otherFormat = linkedSignal<string | undefined>(() => this.rule()?.else_format);
  protected readonly begun = computed(() => this.cases().length > 0);
  protected readonly ready = computed(() => this.cases().length > 0 && this.cases().every((c) => complete(c.tests)));
  private readonly whole = computed<Rule>(() => ({
    branches: this.cases().map((c): Branch => ({ ...condition(c), then: c.gives.text, ...(c.gives.from ? { from: c.gives.from } : {}), ...(c.gives.from && c.format ? { format: c.format } : {}) })),
    else: this.other().text,
    ...(this.other().from ? { else_from: this.other().from } : {}),
    ...(this.other().from && this.otherFormat() ? { else_format: this.otherFormat() } : {}),
  }));
  protected readonly at = computed(() => branchOf(this.whole(), this.view()));
  protected readonly gives = computed(() => written(this.whole(), this.view()));

  protected place(i: number) {
    return this.cases().length > 1 || this.cases()[i]?.tests.length > 1 ? ` ${i + 1}` : '';
  }

  // ---------------------------------------------------------------- how it begins
  protected there() {
    const field = this.now();
    this.cases.set([{ tests: [{ field, operator: 'exists', value: '' }], any: false, gives: { text: '', from: field } }]);
  }
  protected byValue() {
    this.cases.set([{ tests: [EMPTY], any: false, gives: NOTHING }]);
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
  protected also(at: number) {
    this.cases.update((all) => all.map((c, i) => (i === at ? { ...c, tests: [...c.tests, EMPTY] } : c)));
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
