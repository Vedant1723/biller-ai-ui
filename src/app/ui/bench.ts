import { Component, computed, effect, ElementRef, inject, input, linkedSignal, signal, untracked } from '@angular/core';
import { Api, partOf } from '../core/api';
import { Desk } from '../core/desk';
import { Case, Cases, Expected, MOST_CASES } from '../core/cases';
import { Fix, Json, Side, TestInput, TestRun } from '../core/models';
import { AT_ONCE, Proofs, refusal, Whole } from '../core/proofs';
import { object, pretty, spoken, unwrap, wrap } from '../core/text';
import { SIDES, Work, Works } from '../core/works';
import { Code } from './code';
import { Expect } from './expect';
import { Icon } from './icon';

const OWN = 'own';
const HTTP = ['200', '201', '202', '400', '401', '403', '404', '408', '409', '422', '429', '500', '502', '503', '504'];
type Written = Pick<TestInput, 'source' | 'headers' | 'properties'>;
/** An input as it stands in the editor. Headers and extra properties are texts until it is run. */
interface Typed { source: string; headers: string; properties: string }
const typedOf = (input: Written): Typed => ({ source: input.source, headers: show(input.headers), properties: show(input.properties) });
const show = (value: Json) => (Object.keys(value ?? {}).length ? JSON.stringify(value, null, 2) : '');

/** The first suggestion of each run, without those that are about the same place. */
function firsts(runs: (TestRun | undefined)[]) {
  const found: Fix[] = [];
  for (const run of runs) {
    const fix = run?.ok === true ? undefined : run?.fixes[0];
    if (fix && !found.some((f) => (f.start < fix.end && fix.start < f.end) || (f.start === fix.start && f.end === fix.end))) found.push(fix);
  }
  return found;
}
/** The template with these changes. Python counts characters, and a browser counts pairs of bytes. */
function mended(template: string, fixes: Fix[]) {
  const characters = [...template];
  // From the end to the start, so that the places before stay where they are.
  for (const { start, end, after } of [...fixes].sort((a, b) => b.start - a.start)) characters.splice(start, end - start, after);
  return characters.join('');
}

/** Trying a template: with an input of your own, or with inputs that are worth trying. What comes out stands beside it. Nothing is saved. */
@Component({
  selector: 'app-bench',
  imports: [Code, Expect, Icon],
  template: `
    <header>
      @if (sides().length > 1) { <div class="tabs" role="tablist" aria-label="Which template">@for (s of sides(); track s) { <button role="tab" [attr.aria-selected]="s === side()" (click)="works.patch(work().id, { side: s }, false)">{{ s === 'request' ? 'Request' : 'Response' }}</button> }</div> }
      <p class="grow" role="status">@if (tally(); as t) { <span class="state" [class]="t.tone">{{ t.text }}</span> } @else { <span class="muted">Nothing is saved or sent to the partner by a test.</span> }</p>
      @if (tally() && mend().length) { <button class="btn" title="It changes the template, as one step that can be undone" [disabled]="running()" (click)="mendAll()">@if (running() === 'fix') { <span class="spin"></span>Fixing } @else { <app-icon name="check" />{{ mend().length === 1 ? 'Fix it' : 'Fix all ' + mend().length }} }</button> }
      <button class="btn" [disabled]="running() || !every().length" (click)="all()">@if (running() === 'all') { <span class="spin"></span>Running } @else { <app-icon name="play" />Run all {{ every().length || '' }} }</button>
    </header>
    <div class="bench">
      <nav aria-label="Inputs">
        @if (needed().length) {
          <h3>Has to pass before you save</h3>
          @for (one of needed(); track one.id) {
            <button class="input" [attr.aria-current]="at() === one.id" [title]="runs()[one.id]?.said ?? ''" (click)="choose(one.id)"><i [class]="tone(one.id)"><app-icon [name]="mark(one.id)" /></i><span>{{ one.name }}@if (runs()[one.id]; as r) { @if (r.ok !== true) { <small [class]="tone(one.id)">{{ r.said }}</small> } }</span></button>
          }
        }
        <h3>Your test cases</h3>
        @for (one of mine(); track one.id) {
          <button class="input" [attr.aria-current]="at() === one.id" [title]="runs()[one.id]?.said ?? ''" (click)="choose(one.id)"><i [class]="tone(one.id)"><app-icon [name]="mark(one.id)" /></i><span>{{ one.name || 'No name yet' }}@if (runs()[one.id]; as r) { @if (r.ok !== true) { <small [class]="tone(one.id)">{{ r.said }}</small> } }</span></button>
        }
        <button class="input own" [attr.aria-current]="at() === own" (click)="choose(own)"><i [class]="tone(own)"><app-icon [name]="tone(own) ? mark(own) : 'plus'" /></i><span>New test case</span></button>
        <h3>Worth trying</h3>
        @for (one of worth(); track one.id) {
          <button class="input" [attr.aria-current]="at() === one.id" [title]="runs()[one.id]?.said ?? ''" (click)="choose(one.id)"><i [class]="tone(one.id)"><app-icon [name]="mark(one.id)" /></i><span>{{ one.name }}@if (runs()[one.id]; as r) { @if (r.ok !== true) { <small [class]="tone(one.id)">{{ r.said }}</small> } }</span></button>
        } @empty { <p class="muted">{{ failed() || (inputs().length ? 'Nothing else' : 'Looking for inputs worth trying') }}</p> }
      </nav>
      <section class="in" [attr.aria-label]="'Input: ' + name()">
        @if (case(); as c) { <div class="head called"><input #called class="name" aria-label="Name of this test case" placeholder="What does it try?" maxlength="120" [value]="c.name" (change)="put({ name: called.value.trim() })" (keydown.enter)="called.blur()" /><button class="ico s" aria-label="Make a copy of this test case" title="Make a copy" (click)="copy(c)"><app-icon name="copy" /></button><button class="ico s" aria-label="Remove this test case" title="Remove it" (click)="remove(c)"><app-icon name="trash" /></button></div> }
        <div class="head"><h3>{{ side() === 'request' ? 'Our request' : 'Partner’s response' }}</h3>@if (edited()) { <button class="link" (click)="reset()">Undo my changes</button> }<span class="grow"></span>@if (side() === 'request') { <button class="link" [title]="joined() ? 'The request, its headers and its additional properties one below the other' : 'The request with its headers and additional properties, the way Sculpt keeps it'" (click)="joined.set(!joined())">{{ joined() ? 'Show them apart' : 'As one JSON' }}</button> }<button class="btn main" title="Ctrl Enter" [disabled]="running() || !typed().source.trim()" (click)="run()">@if (running() === at()) { <span class="spin"></span> } @else { <app-icon name="play" /> }Run</button></div>
        @if (side() === 'response') { <label class="http">HTTP status<input #http type="text" inputmode="numeric" list="http-codes" maxlength="3" aria-label="HTTP status of the answer" [value]="status()" (input)="answers(http.value)" /><datalist id="http-codes">@for (h of codes; track h) { <option [value]="h"></option> }</datalist><span class="muted">{{ asks() ? 'The template asks for it.' : 'The template does not ask for it yet.' }}</span></label> }
        <app-code [text]="together() ? whole() : typed().source" [direction]="side() === 'request' ? 'RESPONSE' : 'REQUEST'" [editable]="true" [label]="side() === 'request' ? 'Our request to try' : 'Partner’s response to try'" (typed)="together() ? write($event) : type({ source: $event })" />
        @if (side() === 'request' && !together()) {
          <details [open]="!!typed().headers"><summary>Headers</summary><app-code class="short" [text]="typed().headers" [editable]="true" direction="RESPONSE" label="Headers to try" (typed)="type({ headers: $event })" /></details>
          <details [open]="!!typed().properties"><summary>Additional properties</summary><app-code class="short" [text]="typed().properties" [editable]="true" direction="RESPONSE" label="Additional properties to try" (typed)="type({ properties: $event })" /></details>
        }
        @if (fault()) { <p class="fault" role="alert">{{ fault() }}</p> }
      </section>
      <section class="out" aria-label="Result">
        <div class="head"><h3>{{ side() === 'request' ? 'What the partner gets' : 'What we get back' }}</h3></div>
        @if (result(); as r) {
          <div class="say" [class]="r.ok === false ? 'bad' : r.ok === null ? 'warn' : 'good'" role="status"><app-icon [name]="r.ok === false ? 'alert' : r.ok === null ? 'info' : 'check'" /><p>{{ r.said }}</p></div>
          @for (f of r.fixes; track f.start + f.title) {
            <div class="fix"><p><b>{{ f.title }}</b>@if (f.line > 1 || f.before) { <span class="muted">line {{ f.line }}</span> }</p>@if (f.before) { <code class="minus">{{ f.before }}</code> }<code class="plus">{{ f.after.trim() }}</code><button class="btn" (click)="fix(f)">Apply this fix</button></div>
          }
          @if (r.url && view().rows.length && view().rows[0].where) { <p class="call"><b>{{ method() }}</b><span class="mono">{{ r.url }}</span></p> }
          @if (r.output) { <app-code [text]="pretty(r.output)" [direction]="view().direction" /> }
          @if (r.error && r.error !== r.said) { <details><summary>What FreeMarker said</summary><pre>{{ r.error }}</pre></details> }
          @if (!case()) { <div class="keep"><button class="btn" [disabled]="mine().length >= most" (click)="add(r)"><app-icon name="plus" />Keep it as a test case</button><span class="muted">{{ r.status === 'passed' || r.said.startsWith('Stopped') ? 'What happened now is what is expected then.' : 'It has to work then.' }}</span></div> }
          @if ((r.output || r.url) && r.status === 'passed' && (at() === own || edited())) { <div class="keep"><button class="btn" (click)="keep()">Use it as the sample</button><span class="muted">Then the table and the output follow it.</span></div> }
        } @else { <p class="nothing">{{ running() ? 'Running' : at() === own ? 'Write or paste an input, and press Run. Then you can keep it as a test case.' : 'Not run yet.' }}</p> }
        @if (case(); as c) { <app-expect [expect]="c.expect" [rows]="view().rows" [came]="!!result()?.output" (changed)="put({ expect: $event })" (taken)="put({ expect: came(result()!) })" /> }
      </section>
    </div>
  `,
  styles: `
    :host { display: block; } header { display: flex; align-items: center; gap: 1rem; min-height: 3.5rem; padding: .625rem .75rem .625rem 1rem; border-bottom: 1px solid var(--line); } .grow { flex: 1; min-width: 0; }
    .bench { display: grid; grid-template-columns: minmax(13rem, 17rem) minmax(0, 1fr) minmax(0, 1fr); height: max(30rem, calc(100dvh - var(--bar) - 14.5rem)); } .bench > * { min-width: 0; min-height: 0; overflow: auto; } .bench > * + * { border-left: 1px solid var(--line); }
    nav { padding: .5rem; } nav p { padding: .5rem .625rem; } .input { display: flex; align-items: start; gap: .5rem; width: 100%; padding: .4375rem .625rem; border-radius: .5rem; text-align: left; } .input:hover { background: var(--hover); } .input[aria-current='true'] { background: var(--well); font-weight: 560; } .input span { min-width: 0; overflow-wrap: anywhere; } .input small { display: block; font-weight: 400; } small.bad { color: var(--bad); } small.warn { color: var(--warn); } .own { margin-bottom: .375rem; color: var(--soft); } nav h3 { padding: .375rem .625rem .25rem; font-size: .8125rem; color: var(--muted); } .called { padding-bottom: 0; } .name { flex: 1; min-width: 0; padding: .25rem .5rem !important; font-weight: 560; } .http { flex: none; display: flex; align-items: center; gap: .625rem; padding: 0 1rem .5rem; font-weight: 560; } .http input { width: 5rem; padding: .25rem .5rem !important; } .http span { font-weight: 400; font-size: .875rem; }
    i { flex: none; display: grid; place-items: center; width: 1.25rem; height: 1.375rem; color: var(--muted); } i app-icon { width: 1.0625rem; height: 1.0625rem; } i.good { color: var(--good); } i.warn { color: var(--warn); } i.bad { color: var(--bad); }
    section { display: flex; flex-direction: column; } .head { display: flex; align-items: center; gap: .75rem; min-height: 3.125rem; padding: .4375rem .625rem .4375rem 1rem; } h3 { font-size: .9375rem; } app-code { flex: 1 0 12rem; } app-code.short { flex: none; min-height: 0; max-height: 12rem; } details { flex: none; border-top: 1px solid var(--line); } summary { padding: .5rem 1rem; color: var(--soft); font-weight: 560; cursor: pointer; } pre { max-height: 16rem; overflow: auto; margin: 0; padding: 0 1rem .75rem; font: var(--code); font-size: .75rem; white-space: pre-wrap; }
    .out .say { margin: 0 .75rem .625rem; flex: none; } .fault { padding: .5rem 1rem; color: var(--bad); font-size: .875rem; border-top: 1px solid var(--line); } .nothing { padding: 0 1rem; color: var(--muted); }
    .fix { flex: none; display: grid; justify-items: start; gap: .3125rem; margin: 0 .75rem .625rem; padding: .75rem .875rem; border: 1px solid var(--line); border-radius: .625rem; } .fix p { display: flex; flex-wrap: wrap; gap: .5rem; } .fix code { max-width: 100%; padding: .125rem .5rem; border-radius: .25rem; font: var(--code); overflow-wrap: anywhere; } .minus { background: var(--bad-soft); text-decoration: line-through; } .plus { background: var(--good-soft); } .fix .btn { margin-top: .25rem; min-height: 2rem; }
    .call { flex: none; display: flex; align-items: baseline; gap: .625rem; padding: .25rem 1rem .75rem; } .call b { font-size: .8125rem; color: var(--soft); } .call span { min-width: 0; overflow-wrap: anywhere; color: var(--theirs); }
    .keep { flex: none; display: flex; align-items: center; flex-wrap: wrap; gap: .75rem; padding: .625rem .75rem; border-top: 1px solid var(--line); font-size: .875rem; }
    @media (max-width: 1080px) { .bench { grid-template-columns: minmax(12rem, 15rem) minmax(0, 1fr); height: auto; } .bench > * { overflow: visible; } nav { grid-row: 1 / 3; } .out { border-left: 1px solid var(--line); border-top: 1px solid var(--line); min-height: 16rem; } }
    @media (max-width: 720px) { header { flex-wrap: wrap; gap: .5rem; } header p { order: 1; flex-basis: 100%; } header .btn { flex: 1; } header .tabs { flex-basis: 100%; } header .tabs button { flex: 1; justify-content: center; } .bench { grid-template-columns: minmax(0, 1fr); } .bench > * + * { border-left: 0; border-top: 1px solid var(--line); } .bench > nav { grid-row: auto; max-height: 15rem; overflow: auto; } }
  `,
})
export class Bench {
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly works = inject(Works);
  private readonly cases = inject(Cases);
  private readonly proofs = inject(Proofs);
  protected readonly codes = HTTP;
  protected readonly most = MOST_CASES;
  readonly work = input.required<Work>();
  readonly side = input.required<Side>();
  protected readonly own = OWN;
  protected readonly pretty = pretty;
  protected readonly view = computed(() => this.work().sides[this.side()]!.view);
  protected readonly sides = computed(() => SIDES.filter((s) => this.work().sides[s]));
  protected readonly method = computed(() => String(this.work().settings?.['httpMethod'] ?? this.work().method));
  /** Another side, or another template, is another test. */
  private readonly bench = computed(() => this.work().id + this.side());
  private readonly template = computed(() => this.bench() + '\0' + this.view().template + '\0' + (this.view().url ?? ''));

  protected readonly inputs = linkedSignal<string, TestInput[]>({ source: this.bench, computation: () => [] });
  protected readonly failed = signal('');
  /** What came of each input, with the template as it is now. */
  protected readonly runs = linkedSignal<{ template: string; whole?: Whole }, Record<string, TestRun | undefined>>({
    source: () => ({ template: this.template(), whole: this.proofs.whole()[this.bench()] }),
    // The tests can be run from the top of the page too, and what came of them is shown here.
    computation: ({ template, whole }, before) =>
      whole && whole !== before?.source.whole && whole.key === untracked(() => this.proofs.key(this.work(), this.side())) ? Object.fromEntries(whole.runs.map((r) => [r.id, r])) : before?.source.template === template ? before.value : {},
  });
  protected readonly at = linkedSignal<string, string>({ source: this.bench, computation: () => '' });
  /** What someone changed in an input, or wrote themselves. */
  private readonly changed = linkedSignal<string, Record<string, Typed | undefined>>({ source: this.bench, computation: () => ({}) });
  protected readonly running = signal('');
  /** All inputs were run before a fix, so they are run again after it. */
  private readonly repeat = signal(false);
  protected readonly fault = signal('');

  /** The test cases that someone wrote for this side, and those together with the ones that are worth trying. */
  protected readonly mine = computed(() => this.cases.of(this.work(), this.side()));
  protected readonly every = computed<TestInput[]>(() => [...this.mine().map((c) => ({ ...c, expect: { ...c.expect } })), ...this.inputs()]);
  /** Those that have to pass before the template is saved, and the others, which only show what to look at. */
  protected readonly needed = computed(() => this.inputs().filter((i) => i.required));
  protected readonly worth = computed(() => this.inputs().filter((i) => !i.required));
  protected readonly case = computed(() => this.mine().find((c) => c.id === this.at()));
  private readonly chosen = computed(() => this.every().find((one) => one.id === this.at()));
  protected readonly name = computed(() => this.chosen()?.name ?? 'New test case');
  /** The name of the additional property that has the HTTP status. */
  private readonly http = computed(() => this.view().sources.find((s) => s.http)?.name.replace(/^addProps\./, '') ?? 'httpStatusCode');
  protected readonly asks = computed(() => !!this.view().sources.find((s) => s.http)?.used);
  protected readonly status = computed(() => String(object(this.typed().properties)?.[this.http()] ?? 200));
  protected answers(text: string) {
    const { [this.http()]: _, ...rest } = object(this.typed().properties) ?? {};
    const code = /^[1-5]\d\d$/.test(text.trim()) ? Number(text) : null;
    if (code) this.type({ properties: show(code === 200 ? rest : { ...rest, [this.http()]: code }) });
  }
  protected readonly typed = computed<Typed>(() => this.changed()[this.at()] ?? typedOf(this.chosen() ?? this.view()));
  /** The request with its headers and additional properties in one JSON, as in the record of a flow template. */
  protected readonly joined = signal(false);
  protected readonly together = computed(() => this.joined() && this.side() === 'request');
  /** That JSON. While someone types in it, it stays the way they type it. */
  protected readonly whole = linkedSignal<string, string>({
    source: () => [this.bench(), this.at(), this.together(), this.edited(), this.inputs().length].join('\0'),
    computation: () => {
      const { source, headers, properties } = untracked(this.typed);
      return /"inputRequest"/.test(source) ? source : wrap(source, object(headers) ?? {}, object(properties) ?? {});
    },
  });
  protected write(text: string) {
    this.type(typedOf(unwrap(text)));
    this.whole.set(text);
  }
  protected readonly edited = computed(() => !!this.changed()[this.at()] && !this.case());
  protected readonly result = computed(() => this.runs()[this.at()]);
  protected readonly tally = computed(() => {
    const done = this.every().map((one) => this.runs()[one.id]).filter((r) => !!r);
    if (done.length < 2) return null;
    const [wrong, open] = [done.filter((r) => r.ok === false).length, done.filter((r) => r.ok === null).length];
    return wrong ? { tone: 'bad', text: `${wrong} of ${done.length} ${wrong === 1 ? 'goes' : 'go'} wrong${open ? `, ${open} to look at` : ''}` } : open ? { tone: 'warn', text: `${open} of ${done.length} to look at` } : { tone: 'good', text: `All ${done.length} are fine` };
  });

  constructor() {
    // What is worth trying depends on the template. When that changes, the input that is open is run again.
    effect((undo) => {
      this.template();
      let gone = false;
      const clock = setTimeout(() => !gone && void this.look(() => gone), untracked(this.inputs).length ? 350 : 0);
      undo(() => ((gone = true), clearTimeout(clock)));
    });
    const keys = (event: KeyboardEvent) => {
      if (event.key !== 'Enter' || !(event.ctrlKey || event.metaKey) || this.running()) return;
      event.preventDefault();
      void this.run();
    };
    this.host.nativeElement.addEventListener('keydown', keys);
  }

  private async look(gone: () => boolean) {
    this.failed.set('');
    const found = await this.api.test(partOf(this.view()), [], this.work().opco).catch((error: Error) => (this.failed.set(error.message), null));
    if (!found || gone()) return;
    const no = refusal(this.view());
    this.inputs.set([...found.inputs, ...(no ? [no] : [])]);
    if (!this.at() || (this.at() !== OWN && !this.chosen())) this.at.set(this.mine()[0]?.id ?? found.inputs[0]?.id ?? OWN);
    if (this.repeat()) await this.all();
    else if (this.typed().source.trim()) await this.run();
    this.repeat.set(false);
  }

  /** One click shows what comes of an input. */
  protected choose(id: string) {
    this.at.set(id);
    this.fault.set('');
    if (!this.result() && id !== OWN) void this.run();
    if (id === OWN) setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('.in textarea')?.focus());
  }
  protected type(values: Partial<Typed>) {
    this.changed.update((all) => ({ ...all, [this.at()]: { ...this.typed(), ...values } }));
    this.store();
    this.runs.update((all) => ({ ...all, [this.at()]: undefined }));
    this.fault.set('');
  }
  /** What someone types in a test case of theirs is kept as soon as it can be read. */
  private store() {
    const [one, typed] = [this.case(), this.typed()];
    const [headers, properties] = [object(typed.headers), object(typed.properties)];
    if (one && headers && properties) this.put({ source: typed.source, headers, properties }, false);
  }
  protected put(values: Partial<Case>, again = true) {
    const at = this.at();
    this.record(this.mine().map((c) => (c.id === at ? { ...c, ...values } : c)));
    if (again && values.expect && this.result()) void this.run(at);
  }
  private record(cases: Case[]) {
    if (!this.cases.set(this.work(), this.side(), cases)) this.desk.say('The browser has no room left, so this test case is only here until you reload the page.', 'bad');
  }
  /** What came out, as what should come out. */
  protected came(run: TestRun): Expected {
    // Only a check that stops is meant to. A template that breaks is not what anyone expects.
    if (run.status !== 'passed') return /^Stopped/.test(run.said) ? { kind: 'own', stops: true, text: run.said.replace(/^Stopped[^:]*:? ?/, ''), checks: [] } : { kind: 'own', checks: [] };
    return { kind: 'own', checks: Object.entries(run.values ?? {}).slice(0, 60).map(([field, value]) => ({ field, operator: 'eq', value: value ?? '' })) };
  }
  protected add(run: TestRun) {
    const one = this.ready(this.at());
    if (!one) return;
    const id = 'c' + Date.now().toString(36);
    this.record([...this.mine(), { ...one, id, name: this.chosen()?.name ?? '', expect: this.came(run) }]);
    this.changed.update((all) => ({ ...all, [this.at()]: undefined }));
    this.at.set(id);
    void this.run(id);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('.name')?.select());
  }
  protected copy(one: Case) {
    const id = 'c' + Date.now().toString(36);
    this.record([...this.mine(), { ...one, id, name: `${one.name} copy`.trim() }]);
    this.at.set(id);
    void this.run(id);
  }
  protected remove(one: Case) {
    const before = this.mine();
    this.record(before.filter((c) => c.id !== one.id));
    this.at.set(this.mine()[0]?.id ?? this.inputs()[0]?.id ?? OWN);
    this.desk.say('The test case is removed.', 'info', { name: 'Undo', run: () => this.record(before) });
  }
  protected reset() {
    this.changed.update((all) => ({ ...all, [this.at()]: undefined }));
    this.runs.update((all) => ({ ...all, [this.at()]: undefined }));
    if (this.at() !== OWN) void this.run();
  }

  /** An input as the backend takes it, or null when a part of it cannot be read. */
  private ready(id: string): TestInput | null {
    const one = this.every().find((i) => i.id === id);
    const typed = this.changed()[id];
    if (one && !typed) return one;
    const { source, headers, properties } = typed ?? typedOf(this.view());
    const [heads, extra] = [object(headers), object(properties)];
    if (!heads || !extra) return this.fault.set(`The ${heads ? 'additional properties' : 'headers'} have to be JSON, such as {"name": "value"}.`), null;
    // The whole sample of a flow template can be pasted too. Its headers stand in it.
    const whole = this.side() === 'request' ? unwrap(source) : { source, headers: {}, properties: {} };
    const own = this.mine().find((c) => c.id === id);
    return { id, name: own?.name ?? 'Your own input', expect: own ? { ...own.expect } : {}, source: whole.source, headers: { ...heads, ...whole.headers }, properties: { ...extra, ...whole.properties } };
  }
  protected async run(id = this.at()) {
    const one = this.ready(id);
    if (one) await this.send([one], id);
  }
  protected async all() {
    // Those that someone changed are run as they are now.
    const list = this.every().map((one) => this.ready(one.id)).filter((one) => !!one);
    const own = this.mine();
    await this.send(list, 'all');
    // When all of them ran as they are, this is the test that has to pass before the template is saved.
    const runs = this.every().map((one) => this.runs()[one.id]).filter((r) => !!r);
    if (runs.length === this.every().length && own === this.mine() && !this.inputs().some((one) => this.changed()[one.id])) this.proofs.take(this.work(), this.side(), this.inputs(), runs);
  }
  private async send(list: TestInput[], what: string) {
    const template = this.template();
    this.running.set(what);
    for (let at = 0; at < list.length; at += AT_ONCE) {
      const answer = await this.api.test(partOf(this.view()), list.slice(at, at + AT_ONCE)).catch((error: Error) => (this.desk.say(error.message, 'bad'), null));
      // The template can have changed meanwhile, and then this says nothing about it.
      if (!answer || template !== this.template()) break;
      this.runs.update((all) => ({ ...all, ...Object.fromEntries(answer.runs.map((r) => [r.id, r])) }));
    }
    this.running.set('');
  }

  /** What would put the inputs right that go wrong or are to look at. */
  protected readonly mend = computed(() => firsts(this.inputs().map((one) => this.runs()[one.id])));
  /** The change is made in the template, as one step that can be undone. What was run is run again by itself. */
  protected fix(fix: Fix) {
    return this.change(mended(this.view().template, [fix]), `${fix.title}. The template is changed.`);
  }
  /** Everything at once: the first suggestion of each input, and again for what still goes wrong then, as in a field that needs two changes. */
  protected async mendAll() {
    const list = this.inputs().map((one) => this.ready(one.id)).filter((one) => !!one);
    const template = this.template();
    let [part, fixes, open] = [partOf(this.view()), this.mend(), Infinity];
    this.running.set('fix');
    for (let round = 0; fixes.length && round < 5; round++) {
      const next = { ...part, template: mended(part.template, fixes) };
      const answer = await this.api.test(next, list).catch((error: Error) => (this.desk.say(error.message, 'bad'), null));
      const left = answer?.runs.filter((r) => r.ok !== true).length ?? Infinity;
      if (!answer || (round && left >= open)) break;
      [part, fixes, open] = [next, firsts(answer.runs), left];
    }
    this.running.set('');
    if (open === Infinity || template !== this.template()) return;
    await this.change(part.template, open ? `The template is changed. ${open} of ${list.length} still to look at.` : `The template is changed. All ${list.length} are fine now.`);
  }
  private async change(template: string, said: string) {
    const [id, side] = [this.work().id, this.side()];
    this.repeat.set(!!this.tally());
    if (await this.works.edit(this.work(), side, { template })) this.desk.say(said, 'good', { name: 'Undo', run: () => this.works.undo(id, side) });
    else this.repeat.set(false);
  }
  protected async keep() {
    const one = this.ready(this.at());
    if (one && (await this.works.edit(this.work(), this.side(), { source: one.source, headers: one.headers, properties: one.properties }))) this.desk.say('This is the sample now.', 'good');
  }

  protected tone(id: string) {
    const r = this.runs()[id];
    return !r ? '' : r.ok === false ? 'bad' : r.ok === null ? 'warn' : 'good';
  }
  protected mark(id: string) {
    const r = this.runs()[id];
    return !r ? (id === OWN ? ('edit' as const) : ('play' as const)) : r.ok === false ? ('close' as const) : r.ok === null ? ('info' as const) : ('check' as const);
  }
}
