import { Component, computed, effect, HostListener, inject, input, linkedSignal, output, signal, viewChild } from '@angular/core';
import { Api, partOf } from '../core/api';
import { Desk } from '../core/desk';
import { compare } from '../core/diff';
import { Part, Side, TestRun, View } from '../core/models';
import { bare, firstLine, isPaste, pretty, prettyXml, unwrap, wrap } from '../core/text';
import { shownUrl, Work, Works } from '../core/works';
import { Bench } from './bench';
import { Code } from './code';
import { Icon } from './icon';
import { Popup } from './popup';
import { Sample } from './sample';
import { FieldTable } from './table';
import { Wires } from './wires';

/** The four templates of a flow template. */
export type Transforms = Side | 'url' | 'header';
export const NAMES: Record<Transforms, string> = { request: 'Request Transformation', response: 'Response Transformation', url: 'URL Transformation', header: 'Header Transformation' };
export type Shown = 'editor' | 'fields' | 'test';
/** What someone typed and did not test or submit yet. */
interface Typed { template?: string; payload?: string; ideal?: string; failure?: string }

/** What is typed most in a template: its name on the button, what it is for, and what it puts around the selection. */
const SNIPPETS: [string, string, string, string, string][] = [
  ['if / else', 'One value when a condition is met, another one when it is not', '<#if ', '>\n\n<#else>\n\n</#if>', 'body.code?? && body.code?string == "00"'],
  ['??', 'Is it there, and not null?', '(', ')??', 'body.field'],
  ['?has_content', 'Is it there, and not empty?', '(', ')?has_content', 'body.field'],
  ['fallback', 'Another value when it is missing or null', '${(', "?json_string)!'fallback'}", 'body.field'],
];
const NOTHING: Part = { direction: 'REQUEST', source_format: 'JSON', target_format: 'JSON', template: '', source: '', headers: {}, properties: {}, target: '', url: '', names: [], notes: {} };
const tidy = (text: string) => (text.trimStart().startsWith('<') ? prettyXml(text) : pretty(text));
const coded = (url = '') => /<#|\$\{/.test(url);

/** The line of the template that an error is about, 0 when nobody can say. The lines of what it writes are others: they are found by the names in them. */
export function lineOf(template: string, output: string, error: string): number {
  const said = Number(/\bline (\d+)/.exec(error)?.[1] ?? 0);
  if (!said || !/^The output is not valid/.test(error)) return said;
  const name = (line = '') => /"((?:\\.|[^"\\])+)"\s*:|<([A-Za-z_][\w:.-]*)/.exec(line)?.slice(1).find(Boolean);
  const lines = output.split('\n');
  // A comma that is missing is noticed in the line below it.
  let at = said - 1;
  if (/',' delimiter/.test(error) && name(lines[at]) && lines[at].search(/\S/) === Number(/column (\d+)/.exec(error)?.[1] ?? 0) - 1) at--;
  const wanted = name(lines[at]);
  if (!wanted) return 0;
  // The same name can stand in several groups.
  let left = lines.slice(0, at + 1).filter((line) => name(line) === wanted).length;
  const found = template.split('\n').findIndex((line) => name(line.replace(/<\/?[#@][^>]*>/g, '')) === wanted && --left === 0);
  return found + 1;
}

/**
 * Everything about one template, in a window over the flow template: its code, the payload it is tried with, what comes out and how that differs
 * from what is wanted, its fields as a list, and its test cases. Submit keeps what was changed here, Cancel takes all of it back.
 */
@Component({
  selector: 'app-transformation',
  imports: [Bench, Code, FieldTable, Icon, Popup, Sample, Wires],
  template: `
    <app-popup [heading]="names[kind()]" (escaped)="changed() || cancel()">
      @if (isSide() && there()) {
        <div views class="tabs" role="tablist" aria-label="View">@for (v of views; track v[0]) { <button role="tab" [attr.aria-selected]="shown() === v[0]" [title]="v[2]" (click)="look(v[0])">{{ v[1] }}</button> }</div>
      }
      <ng-container ngProjectAs="[tools]">@if (desked() && kind() !== 'header') {
        <button class="ico" aria-label="Undo" title="Undo (Ctrl Z)" [disabled]="!desked()?.past?.length || !!typing()" (click)="works.undo(work().id, side())"><app-icon name="undo" /></button>
        <button class="ico" aria-label="Redo" title="Redo (Ctrl Y)" [disabled]="!desked()?.future?.length || !!typing()" (click)="works.redo(work().id, side())"><app-icon name="redo" /></button>
      }</ng-container>
      <ng-container ngProjectAs="[acts]">
      @if (there()) {
        <button class="btn main submit" [disabled]="busy()" title="Keep it in the flow template. Update saves it to Sculpt" (click)="submit()">Submit</button>
      }
      <button class="btn cancel" [disabled]="busy()" title="Close it without the changes that were made here" (click)="cancel()">Cancel</button>
      @if (there()) {
        <button class="btn reset" [disabled]="busy() || !changed()" title="Back to how it was when it was opened" (click)="reset()">Reset</button>
        @if (shown() !== 'test') { <button class="btn test" [disabled]="busy()" title="Run it with the payload (Ctrl Enter)" (click)="test()">@if (busy()) { <span class="spin"></span>Testing } @else { <app-icon name="play" />Test }</button> }
        @if (fault()) { <p class="fault" role="alert">{{ fault() }}</p> }
        @else if (typing()) { <p class="muted">Changed. Press Test to see what comes out.</p> }
        @if (shown() === 'fields' && !view().unreadable) { <span class="grow"></span><div class="tabs how" role="group" aria-label="How it is shown"><button [attr.aria-pressed]="!lines()" (click)="lines.set(false)">List</button><button [attr.aria-pressed]="lines()" (click)="lines.set(true)">Lines</button></div> }
      }
      </ng-container>

      @if (!there()) {
        <form class="card empty" (submit)="$event.preventDefault(); add()">
          <h2>{{ side() === 'request' ? 'What does the partner need to receive?' : 'What does the partner answer?' }}</h2>
          <div class="pair" [class.turn]="side() === 'request'">
            <app-sample class="theirs" name="side-theirs" [label]="side() === 'request' ? 'Partner’s request' : 'Partner’s response'" [rows]="13" hint="Paste a sample: JSON, XML or ISO lines" [text]="theirs()" (typed)="theirs.set($event)" />
            <app-icon name="to" />
            <app-sample class="ours" name="side-ours" [label]="side() === 'request' ? 'Our request' : 'Our response'" [rows]="13" [hint]="'Left empty, it is taken from ' + (work().preset?.name ?? 'the one of our APIs that fits') + '. Or paste your own: JSON or XML'" [text]="ours()" (typed)="ours.set($event)" />
          </div>
          <button class="btn main" [disabled]="!sample(theirs()) || !!desk.busy()">Generate the template</button>
        </form>
      } @else if (shown() === 'fields') {
        @if (hint()) { <p class="hint">{{ hint() }}</p> }
        @for (r of works.remarks(work(), side()); track r.kind + r.field) {
          <div class="say warn remark"><app-icon name="alert" /><p>{{ r.text }}</p>@if (r.fix) { <button class="btn" (click)="works.fix(work(), r)">{{ r.fix.label }}</button> }<button class="ico s" aria-label="Leave it as it is" title="Leave it as it is" (click)="works.leave(work(), r)"><app-icon name="close" /></button></div>
        }
        @if (view().unreadable) { <div class="say remark"><app-icon name="info" /><p>{{ view().unreadable }}{{ view().rows.length ? ' This is what it writes.' : '' }}</p></div> }
        @if (!view().unreadable || view().rows.length) { <section class="card" [attr.aria-label]="side() === 'request' ? 'What the partner gets' : 'What we get back'">@if (lines() && !view().unreadable) { <app-wires [work]="work()" [side]="side()" (more)="choose($event)" /> } @else { <app-table [work]="work()" [side]="side()" /> }</section> }
      } @else if (shown() === 'test') {
        <section class="card" aria-label="Test cases"><app-bench [work]="work()" [side]="side()" /></section>
      } @else {
        <div class="panes">
          <section class="pane code" aria-label="FreeMarker Editor">
            <header><h3>FreeMarker Editor</h3><span class="grow"></span><div class="put" role="group" aria-label="Insert">@for (s of snippets; track s[0]) { <button type="button" class="chip mono" [title]="s[1]" (click)="editor()?.insert(s[2], s[3], s[4])">{{ s[0] }}</button> }</div>
              <button class="ico s" aria-label="Copy the template" title="Copy" (click)="copy(template())"><app-icon name="copy" /></button></header>
            <app-code #code [text]="template()" [direction]="view().direction" [editable]="true" [numbered]="true" [wrap]="true" [marked]="line()" [label]="names[kind()]" (typed)="type({ template: $event })" />
            @if (kind() === 'request' && !template().trim()) { <p class="note">There is no request template, because no message is sent with this call.</p> }
          </section>
          <section class="pane payload" aria-label="Payload">
            <header><h3>Payload</h3>
              @if (kind() === 'response') { <div class="tabs which" role="group" aria-label="Which reply"><button [attr.aria-pressed]="!failed()" (click)="failed.set(false)">Successful reply</button><button [attr.aria-pressed]="failed()" (click)="fail()">Failed reply</button></div> }
              <span class="grow"></span><button class="link" (click)="format('payload')">Format</button><button class="ico s" aria-label="Copy the payload" title="Copy" (click)="copy(payload())"><app-icon name="copy" /></button></header>
            <app-code [text]="payload()" [editable]="true" [direction]="side() === 'request' ? 'RESPONSE' : 'REQUEST'" [label]="failed() ? 'A failed reply of the partner' : side() === 'request' ? 'Our request' : 'Partner’s response'" (typed)="type(failed() ? { failure: $event } : { payload: $event })" />
            @if (failed() && !payload().trim()) { <p class="note">Paste what the partner answers when it refuses.</p> }
            @else if (!failed() && view().test?.made) { <p class="note">There was no sample, so it was made up from the fields that the template reads. Paste a real one.</p> }
            @if (stale()) { <div class="note again"><p>The partner’s sample changed. Fields that are new in it are not in the template yet.</p><button class="btn" (click)="again()">Generate it again</button></div> }
          </section>
          <section class="pane response" aria-label="Response">
            <header><h3>Response</h3>@if (result(); as r) { <span class="state" [class]="r.ok === false ? 'bad' : r.ok === null ? 'warn' : 'good'" role="status">{{ r.ok === false ? 'Failed' : r.ok === null ? 'Have a look' : 'Works' }}</span> }<span class="grow"></span>@if (result()?.output) { <button class="ico s" aria-label="Copy the response" title="Copy" (click)="copy(result()!.output)"><app-icon name="copy" /></button> }</header>
            @if (result(); as r) {
              @if (r.said) { <div class="told" [class.bad]="r.ok === false"><p>{{ r.said }}</p>@if (r.ok === false) { @for (f of view().wrong?.fixes; track f.text) { <button class="btn" (click)="works.change(work(), side(), [{ code: f.edits }])">{{ f.text }}</button> } }@if (r.error && r.error !== r.said) { <details><summary>What FreeMarker said</summary><pre>{{ r.error }}</pre></details> }</div> }
              @if (r.url) { <p class="call"><b>{{ method() }}</b><span class="mono">{{ r.url }}</span></p> }
              @if (r.output) { <app-code [text]="r.output" [direction]="view().direction" label="Response" /> } @else if (r.url && r.ok !== false && kind() === 'request') { <p class="note">No message is sent with it.</p> } @else { <div class="blank"></div> }
            } @else { <div class="blank"><p>Press Test to see what comes out.</p></div> }
          </section>
          <section class="pane ideal" aria-label="Ideal Response">
            <header><h3>Ideal Response</h3><span class="grow"></span>@if (output() && output() !== ideal()) { <button class="link" title="What comes out now is what is wanted" (click)="type({ ideal: output() })">Use the response</button> }<button class="link" (click)="format('ideal')">Format</button></header>
            <app-code [text]="ideal()" [editable]="true" [direction]="view().direction" [label]="isSide() ? (side() === 'request' ? 'Partner’s request' : 'Our response') : 'What should come out'" (typed)="type({ ideal: $event })" />
            @if (!isSide()) { <p class="note">Sculpt has no field for it, so it is only compared here and not saved.</p> } @else if (!ideal().trim()) { <p class="note">Paste what should come out.</p> }
          </section>
          <section class="pane diff" aria-label="Response Diff">
            <header><h3>Response Diff</h3>@if (diff(); as d) { <span class="state" [class]="d.missing || d.extra ? 'warn' : 'good'" role="status">{{ told(d) }}</span> }</header>
            @if (diff(); as d) {
              <pre tabindex="0">@for (l of d.lines; track $index) {<span [class]="l.kind"><i>{{ signs[l.kind] }}</i>{{ l.text }}@if (l.ideal !== undefined) {<em>ideal: {{ l.ideal }}</em>}</span>}</pre>
              @if (d.values && !d.missing && !d.extra) { <p class="note">Other values are fine: the ideal response is an example.</p> }
            } @else { <div class="blank"><p>{{ !ideal().trim() ? 'There is no ideal response to compare with.' : 'Nothing came out yet.' }}</p></div> }
          </section>
        </div>
      }
    </app-popup>
  `,
  styles: `
    .panes { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); grid-template-rows: minmax(15rem, 1.25fr) minmax(12rem, 1fr); gap: .75rem; height: 100%; min-height: 32rem; } .code { grid-column: 1 / 5; } .payload { grid-column: 5 / -1; } .response { grid-column: 1 / 3; } .ideal { grid-column: 3 / 5; } .diff { grid-column: 5 / -1; }
    .pane { display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; border-radius: var(--round); background: var(--card); box-shadow: var(--lift); } .pane > header { flex: none; display: flex; align-items: center; gap: .625rem; min-height: 2.5rem; padding: .125rem .5rem .125rem .75rem; overflow-x: auto; scrollbar-width: none; } h3 { font: 400 .9375rem/1.4 var(--head); white-space: nowrap; } .link { font-size: .8125rem; white-space: nowrap; } .which button { min-height: 2rem; padding: .125rem .5rem; font-size: .8125rem; } .state { font-size: .8125rem; white-space: nowrap; }
    app-code { flex: 1; min-height: 5rem; } .put { display: flex; gap: .25rem; } .chip { min-height: 1.625rem; padding: .0625rem .5rem; border: 1px solid var(--line); border-radius: var(--round); color: var(--soft); white-space: nowrap; font-size: .75rem; } .chip:hover { border-color: var(--line-strong); color: var(--ink); }
    .note { flex: none; padding: .4375rem .75rem; color: var(--muted); font-size: .8125rem; border-top: 1px solid var(--line); } .again { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; } .again p { flex: 1; min-width: 12rem; } .told { flex: none; max-height: 50%; overflow: auto; padding: .4375rem .75rem; font-size: .8125rem; border-top: 1px solid var(--line); overflow-wrap: anywhere; } .told.bad { background: var(--bad-soft); } .told .btn { min-height: 1.875rem; margin: .375rem .5rem 0 0; } .told pre { margin: .25rem 0 0; font: var(--code); font-size: .75rem; white-space: pre-wrap; } summary { cursor: pointer; color: var(--soft); }
    .call { flex: none; display: flex; align-items: baseline; gap: .625rem; padding: .4375rem .75rem; border-top: 1px solid var(--line); } .call span { min-width: 0; overflow-wrap: anywhere; }
    .diff pre, .blank { flex: 1; min-height: 0; margin: 0; overflow: auto; background: #1e1e1e; color: #d4d4d4; color-scheme: dark; } .blank { display: grid; place-items: center; padding: 1rem; color: #a0a0a0; text-align: center; } .diff pre { padding: .75rem 0; font: var(--code); } .diff pre span { display: block; width: max-content; min-width: 100%; padding-right: 1rem; } .diff i { display: inline-block; width: 1.75rem; text-align: center; font-style: normal; color: #8b8b8b; user-select: none; } .diff em { margin-left: 1.25rem; font-style: normal; color: #8b8b8b; } .missing { background: #4b1f1f; } .extra { background: #1f3d26; } .value { background: #35301c; }
    .fault { color: var(--bad); font-size: .875rem; } .hint { margin-bottom: .625rem; color: var(--muted); } .remark { align-items: center; flex-wrap: wrap; margin-bottom: .625rem; padding-block: .4375rem; } .remark p { flex: 1 1 14rem; } .remark .btn { min-height: 2rem; }
    .empty { display: grid; gap: 1rem; padding: 1.25rem; } .empty .btn { justify-self: end; } .pair { display: grid; grid-template-columns: minmax(0, 1fr) 1.25rem minmax(0, 1fr); gap: .875rem; } .pair > app-icon { align-self: center; color: var(--muted); } .turn .ours { order: -1; } .theirs { --voice: var(--theirs); } .ours { --voice: var(--ours); }
    @media (max-width: 1080px) { .panes { display: flex; flex-direction: column; height: auto; } .pane { flex: none; height: 20rem; } .pane.code { height: 26rem; } }
    @media (max-width: 720px) { .pair { grid-template-columns: minmax(0, 1fr); } .pair > app-icon { rotate: 90deg; justify-self: center; } .put { display: none; } }
  `,
})
export class Transformation {
  private readonly api = inject(Api);
  protected readonly desk = inject(Desk);
  protected readonly works = inject(Works);
  /** Read from where it is kept, so that a step that was just made counts at once. */
  readonly given = input.required<Work>({ alias: 'work' });
  protected readonly work = computed(() => this.works.all().find((w) => w.id === this.given().id) ?? this.given());
  readonly kind = input.required<Transforms>();
  readonly first = input<Shown>('editor');
  readonly closed = output<void>();
  protected readonly names = NAMES;
  protected readonly snippets = SNIPPETS;
  protected readonly signs = { same: '', value: '~', extra: '+', missing: '−' };
  protected readonly views: [Shown, string, string][] = [['editor', 'FreeMarker Editor', 'The template itself, tried with a payload'], ['fields', 'Field mapping', 'Every field, and what fills it'], ['test', 'Test cases', 'Your own cases, and inputs that are worth trying']];
  protected readonly editor = viewChild<Code>('code');
  private readonly table = viewChild(FieldTable);

  protected readonly shown = linkedSignal<Shown>(() => (this.isSide() ? this.first() : 'editor'));
  protected readonly lines = signal(false);
  protected readonly side = computed<Side>(() => (this.kind() === 'response' ? 'response' : 'request'));
  protected readonly isSide = computed(() => this.kind() === 'request' || this.kind() === 'response');
  protected readonly desked = computed(() => this.work().sides[this.side()]);
  /** An address and headers can be written before there is a request. */
  protected readonly there = computed(() => !this.isSide() || !!this.desked());
  protected readonly view = computed<View>(() => this.desked()?.view ?? ({ ...NOTHING, url: shownUrl(this.work()), rows: [], sources: [], checks: [], not_sent: [], unreadable: '', test: { status: 'untested', error: '', output: '', note: '', made: false } } as unknown as View));
  protected readonly method = computed(() => String(this.work().settings?.['httpMethod'] ?? this.work().record?.['httpMethod'] ?? this.work().method));

  /** How it was when the window was opened. */
  private before?: Work;
  protected readonly typed = signal<Typed>({});
  protected readonly typing = computed(() => Object.keys(this.typed()).filter((key) => key !== 'ideal' || this.isSide()).length > 0);
  protected readonly fault = signal('');
  protected readonly failed = signal(false);
  protected readonly testing = signal(false);
  protected readonly busy = computed(() => this.testing() || !!this.desk.busy());
  protected readonly changed = computed(() => {
    const now = this.work();
    return this.typing() || (!!this.before && (now.sides !== this.before.sides || now.settings !== this.before.settings || now.url !== this.before.url));
  });
  /** The partner's sample is another one than the template was made from. */
  protected readonly stale = signal(false);

  // ---------------------------------------------------------------- the texts

  private readonly header = computed(() => String(this.work().settings?.['headerTemplate'] ?? this.work().record?.['headerTemplate'] ?? ''));
  protected readonly template = computed(() => this.typed().template ?? (this.kind() === 'header' ? this.header() : this.kind() === 'url' ? this.view().url || shownUrl(this.work()) : this.view().template));
  /** Our request stands there with its headers and additional properties, the way Sculpt keeps it. */
  private readonly source = computed(() => {
    const { source, headers, properties } = this.view();
    const more = Object.keys({ ...headers, ...properties }).length;
    return this.side() === 'response' || /"inputRequest"/.test(source) || (!more && source.trim() && !/^\s*[{[]/.test(source)) ? tidy(source) : wrap(source, headers ?? {}, properties ?? {});
  });
  protected readonly payload = computed(() => (this.failed() ? (this.typed().failure ?? tidy(this.view().failure ?? '')) : (this.typed().payload ?? this.source())));
  protected readonly ideal = computed(() => this.typed().ideal ?? (this.isSide() ? tidy(this.view().target) : ''));

  // ---------------------------------------------------------------- what comes out

  private readonly key = computed(() => JSON.stringify([this.view().template, this.view().url, this.view().source, this.view().headers, this.view().properties, this.header(), this.failed() && this.view().failure, this.failed()]));
  private readonly run = signal<{ key: string; run: TestRun } | null>(null);
  protected readonly result = computed<{ ok: boolean | null; said: string; output: string; url: string; error: string } | null>(() => {
    const [run, kind, { test, wrong }] = [this.run(), this.kind(), this.view()];
    // An address without a template in it is called as it stands.
    const address = (url = '') => (kind === 'url' ? url || (coded(this.template()) ? '' : this.template()) : kind === 'request' && coded(this.view().url) ? url : '');
    if (run?.key === this.key()) return { ok: run.run.ok, said: run.run.said === 'Works' ? '' : run.run.said, output: kind === 'url' ? '' : tidy(run.run.output), url: address(run.run.url), error: run.run.error };
    // What came of it when it was read stands there until it is tested.
    if (kind === 'header' || this.failed() || !this.desked()) return null;
    const failed = test.status === 'failed';
    return { ok: failed ? false : test.status === 'passed' ? true : null, said: failed ? wrong?.text || firstLine(test.error) : test.status === 'untested' ? test.note || test.error || 'The template could not be run here.' : '', output: kind === 'url' ? '' : tidy(test.output), url: address(test.url), error: failed ? test.error : '' };
  });
  protected readonly output = computed(() => (this.kind() === 'url' ? (this.result()?.url ?? '') : (this.result()?.output ?? '')));
  protected readonly line = computed(() => {
    const result = this.result();
    return result?.ok !== false || this.typed().template !== undefined ? 0 : Number((this.kind() !== 'header' && !this.failed() && this.view().wrong?.line) || lineOf(this.template(), result.output, result.error));
  });
  protected readonly diff = computed(() => (this.output() && this.ideal().trim() ? compare(this.output(), this.ideal()) : null));
  protected told({ missing, extra, values }: { missing: number; extra: number; values: number }) {
    const said = [missing && `${missing} missing`, extra && `${extra} not in the ideal`].filter(Boolean).join(', ');
    return said || (values ? `Same fields, ${values} other ${values === 1 ? 'value' : 'values'}` : 'The same');
  }

  /** What is worth knowing about how it was filled, in one line. */
  protected readonly hint = computed(() => {
    const view = this.view();
    if (view.unreadable) return '';
    if (view.added?.length) return `${view.added.map(bare).join(' and ')} ${view.added.length === 1 ? 'was' : 'were'} added to our request, because this partner needs ${view.added.length === 1 ? 'it' : 'them'}.`;
    const learned = view.rows.filter((r) => /^(?:Learned from|As in |You approved)/.test(r.reason ?? '')).length;
    if (view.live_template) return `Filled like the live template ${view.live_template.flow}, ${this.desk.country(view.live_template.country)}.`;
    return learned ? `${learned} of ${view.rows.length} fields are filled from what was learned.` : '';
  });

  constructor() {
    const opened = effect(() => {
      this.before = this.work();
      opened.destroy();
    });
  }

  // ---------------------------------------------------------------- what someone does

  protected type(values: Typed) {
    this.typed.update((now) => ({ ...now, ...values }));
    this.fault.set('');
  }
  protected format(what: 'payload' | 'ideal') {
    const text = what === 'payload' ? this.payload() : this.ideal();
    if (text.trim() && tidy(text) !== text) this.type({ [what === 'payload' && this.failed() ? 'failure' : what]: tidy(text) });
  }
  protected async look(shown: Shown) {
    // The list and the test cases show the template as it was typed.
    if (await this.read()) this.shown.set(shown);
  }
  /** Back to the list, with everything that can be chosen for this field. */
  protected choose(target: string) {
    this.lines.set(false);
    setTimeout(() => this.table()?.show(target));
  }

  /** What was typed becomes a part of the template, as one step that can be undone. false: there is a mistake in it. */
  private reading?: Promise<boolean>;
  private read(): Promise<boolean> {
    return (this.reading ??= this.take().finally(() => (this.reading = undefined)));
  }
  private async take(): Promise<boolean> {
    const [typed, kind, side, id] = [this.typed(), this.kind(), this.side(), this.work().id];
    if (!this.typing()) return true;
    for (const [name, text] of [['payload', typed.payload], ['failed reply', typed.failure]]) {
      if (!text || !/^\s*[{[]/.test(text)) continue;
      try {
        JSON.parse(text);
      } catch (error) {
        this.fault.set(`The ${name} is not valid JSON: ${(error as Error).message}`);
        return false;
      }
    }
    const part: Partial<Part> = {};
    if (typed.template !== undefined) {
      if (kind === 'header') void this.works.set(this.work(), 'headerTemplate', typed.template);
      else if (kind !== 'url') part.template = typed.template;
      else if (this.desked() && (this.view().url || coded(typed.template))) part.url = typed.template.trim();
      else void this.works.set(this.work(), 'url', typed.template.trim());
    }
    if (typed.payload !== undefined) {
      const { source, headers, properties } = side === 'request' ? unwrap(typed.payload) : { source: typed.payload, headers: {}, properties: {} };
      Object.assign(part, { source }, side === 'request' && /"inputRequest"/.test(typed.payload) ? { headers, properties } : {});
    }
    if (typed.ideal !== undefined && this.isSide()) part.target = typed.ideal;
    if (Object.keys(part).length && this.desked() && !(await this.works.edit(this.work(), side, part))) return false;
    if (typed.failure !== undefined) this.works.patchView(id, side, { failure: typed.failure });
    if ((side === 'request' ? part.target : part.source) !== undefined) this.stale.set(true);
    // What was typed meanwhile stays.
    this.typed.update((now) => Object.fromEntries(Object.entries(now).filter(([key, text]) => text !== typed[key as keyof Typed] || (key === 'ideal' && !this.isSide()))));
    return true;
  }
  protected async test() {
    if (this.busy() || !(await this.read())) return;
    if (this.shown() !== 'editor') this.shown.set('editor');
    const [view, key] = [this.view(), this.key()];
    const part = this.kind() === 'header' ? { ...partOf(view), template: this.template(), target_format: 'JSON' as const, target: '', url: '', names: [], notes: {} } : partOf(view);
    const source = this.failed() ? (view.failure ?? '') : view.source;
    this.testing.set(true);
    try {
      const { runs } = await this.api.test(part, [{ id: 'editor', name: 'The payload', source, headers: view.headers ?? {}, properties: view.properties ?? {}, expect: {} }], this.work().opco);
      if (runs[0]) this.run.set({ key, run: runs[0] });
    } catch (error) {
      this.desk.say((error as Error).message, 'bad');
    } finally {
      this.testing.set(false);
    }
  }
  /** The reply of a partner that refuses goes through the same template. */
  protected fail() {
    this.failed.set(true);
    if (this.payload().trim()) void this.test();
  }
  protected async again() {
    if (await this.works.rebuild(this.work())) this.stale.set(false);
  }
  protected reset() {
    if (this.before) this.works.restore(this.before);
    this.typed.set({});
    this.fault.set('');
    this.stale.set(false);
  }
  protected async submit() {
    const [changed, name] = [this.changed(), NAMES[this.kind()]];
    if (!(await this.read())) return;
    if (changed) this.desk.say(`${name} is submitted. ${this.work().live ? 'Update' : 'Create'} saves it to Sculpt.`, 'good');
    this.closed.emit();
  }
  protected cancel() {
    const now = this.work();
    if (this.changed()) {
      this.reset();
      // What was only typed is gone, and what was tested can be had back.
      if (this.before?.sides !== now.sides || this.before?.settings !== now.settings) this.desk.say('Your changes to it are taken back.', 'info', { name: 'Undo', run: () => this.works.restore(now) });
    }
    this.closed.emit();
  }

  /** The partner's sample for a side that is not there yet, and our own one when it is none of our APIs. */
  protected readonly theirs = signal('');
  protected readonly ours = signal('');
  protected sample(text: string) {
    return isPaste(text) || text.includes('=');
  }
  protected add() {
    if (this.sample(this.theirs())) void this.works.addSide(this.work(), this.side(), this.theirs(), this.ours());
  }

  protected async copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      this.desk.say('Copied.', 'info');
    } catch {
      this.desk.say('The browser did not allow copying. Select the text and copy it yourself.', 'bad');
    }
  }
  @HostListener('keydown', ['$event']) protected keys(event: KeyboardEvent) {
    if (!(event.ctrlKey || event.metaKey) || !this.there()) return;
    const [key, inText] = [event.key.toLowerCase(), /^(?:INPUT|TEXTAREA)$/.test((event.target as HTMLElement).tagName)];
    if (key === 's') {
      event.preventDefault();
      void this.submit();
    } else if (key === 'enter' && this.shown() !== 'test') {
      event.preventDefault();
      void this.test();
    } else if ((key === 'z' || key === 'y') && !inText) {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) this.works.redo(this.work().id, this.side());
      else this.works.undo(this.work().id, this.side());
    }
  }
}
