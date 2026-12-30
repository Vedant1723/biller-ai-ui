import { Component, computed, effect, inject, input, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Json, Side } from '../core/models';
import { firstLine, pretty } from '../core/text';
import { tidied } from '../core/tidy';
import { Work, Works } from '../core/works';
import { Code } from './code';
import { Icon } from './icon';

export type Shown = 'output' | 'template' | 'input' | 'sample';
type Texts = 'template' | 'source' | 'target' | 'headers' | 'properties' | 'url';

/** What is typed most in a template: its name on the button, what it is for, and what it puts around the selection. */
const SNIPPETS: [string, string, string, string, string][] = [
  ['if / else', 'One value when a condition is met, another one when it is not', '<#if ', '>\n\n<#else>\n\n</#if>', 'body.code?? && body.code?string == "00"'],
  ['??', 'Is it there, and not null?', '(', ')??', 'body.field'],
  ['?has_content', 'Is it there, and not empty?', '(', ')?has_content', 'body.field'],
  ['fallback', 'Another value when it is missing or null', '${(', "?json_string)!'fallback'}", 'body.field'],
];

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

/** What goes out, and the texts behind it. Every text can be edited; everything else follows by itself. */
@Component({
  selector: 'app-pane',
  imports: [Code, Icon],
  template: `
    <div class="head">
      @if (alone()) { <h2>FreeMarker template</h2><span class="state" role="status" [class]="check().tone">{{ check().text }}</span><span class="grow"></span><button type="button" class="link" title="Every line in its place. What the template writes stays the same" (click)="tidy()">Format</button><div class="put" role="group" aria-label="Insert">@for (s of snippets; track s[0]) { <button type="button" class="chip mono" [title]="s[1]" (click)="put(s[2], s[3], s[4])">{{ s[0] }}</button> }</div> }
      @else { <div class="tabs" role="tablist" aria-label="Texts">@for (t of tabs(); track t[0]) { @if (!beside() || t[0] !== 'template') { <button role="tab" [attr.aria-selected]="shown() === t[0]" (click)="shown.set(t[0])">{{ t[1] }}</button> } }</div><span class="grow"></span> }
      <button class="ico s" [attr.aria-label]="'Copy ' + (shown() === 'output' ? 'the output' : 'this text')" title="Copy" (click)="copy()"><app-icon [name]="copied() ? 'check' : 'copy'" /></button>
    </div>
    @switch (shown()) {
      @case ('output') {
        @if (side() === 'response') {
          <div class="which" role="group" aria-label="Which reply"><button [attr.aria-pressed]="!failed()" (click)="failed.set(false)">Successful reply</button><button [attr.aria-pressed]="failed()" (click)="failed.set(true)">Failed reply</button></div>
        }
        @if (failed() && side() === 'response') {
          @if (view().failure) {
            @if (failure(); as f) { @if (f.error) { <div class="say bad"><app-icon name="alert" /><p>{{ firstLine(f.error) }}</p></div> } @else { <app-code [text]="pretty(f.output)" direction="RESPONSE" /> } }
            <details><summary>The partner's failed reply</summary><app-code class="short" [text]="view().failure!" [editable]="true" label="The partner's failed reply" direction="RESPONSE" (typed)="works.patchView(work().id, side(), { failure: $event })" /></details>
          } @else {
            <div class="fill"><p>What do we answer when the partner refuses?</p><textarea aria-label="A failed reply of the partner" placeholder="Paste a failed reply of the partner" (input)="works.patchView(work().id, side(), { failure: $any($event.target).value })"></textarea></div>
          }
        } @else {
          @if (view().test.status === 'failed') {
            <div class="say bad" role="alert"><app-icon name="alert" /><div><p class="what"><b>{{ view().wrong?.text || firstLine(view().test.error) }}</b></p>@for (f of view().wrong?.fixes; track f.text) { <button class="btn" (click)="works.change(work(), side(), [{ code: f.edits }])">{{ f.text }}</button> } @if (line(); as l) { <button class="link" (click)="shown.set('template')">Show line {{ l }}</button> } @if (view().wrong || view().test.error.length > firstLine(view().test.error).length + 20) { <details class="why"><summary>Details</summary><pre>{{ view().test.error }}</pre></details> }</div></div>
          } @else if (view().test.status === 'untested') { <div class="say warn"><app-icon name="info" /><p>{{ view().test.note || view().test.error || 'The template could not be run here.' }}</p></div> }
          @if (called(); as url) { <p class="call"><b>{{ method() }}</b><span class="mono">{{ url }}</span></p> }
          @if (view().test.output) { <app-code [text]="pretty(view().test.output)" [direction]="view().direction" /> } @else if (called() && view().test.status === 'passed') { <p class="note plain">No message is sent with it.</p> }
          @if (view().test.made) { <p class="note">There was no sample, so the input was made up from the fields the template reads. Paste a real one under {{ tabs()[2][1] }}.</p> }
        }
      }
      @case ('template') {
        @if (coded()) { <section class="first"><h3>URL</h3><app-code class="short" [text]="text('url')" [direction]="view().direction" [editable]="true" [wrap]="true" label="URL as a template" (typed)="edit('url', $event)" /></section> }
        @if (coded() && !text('template').trim()) { <p class="note plain">There is no request template, because no message is sent with this call.</p> }
        @else { <app-code #editor [text]="text('template')" [direction]="view().direction" [editable]="true" [numbered]="true" [wrap]="alone()" [marked]="line()" label="Template" (typed)="edit('template', $event)" /> }
        @if (view().test.status === 'failed') { <p class="note bad">{{ view().wrong?.text || firstLine(view().test.error) }}</p> }
        @if (kept()) { <p class="note" role="status">{{ kept() }}</p> }

      }
      @case ('input') {
        <app-code [text]="text('source')" [direction]="view().direction === 'REQUEST' ? 'RESPONSE' : 'REQUEST'" [editable]="true" [label]="tabs()[2][1]" (typed)="edit('source', $event)" />
        @if (side() === 'request') {
          @for (e of extras; track e[0]) {
            <details [open]="has(e[0])"><summary>{{ e[1] }}</summary><app-code class="short" [text]="text(e[0])" [editable]="true" direction="RESPONSE" [label]="e[1]" (typed)="edit(e[0], $event)" /></details>
          }
        }
        @if (fault()) { <p class="note bad">{{ fault() }}</p> }
        @if (stale()) { <div class="again"><p>{{ side() === 'request' ? 'Our request has other fields now. The template still reads those it read before.' : 'The sample changed. The table shows the template with it. Fields that are new are not in the template yet.' }}</p><button class="btn" (click)="again()">Build again from this sample</button></div> }
      }
      @case ('sample') {
        <app-code [text]="text('target')" [direction]="view().direction" [editable]="true" [label]="tabs()[3][1]" (typed)="edit('target', $event)" />
        @if (!text('target')) { <p class="note">Paste a sample here, and every value is compared with it.</p> }
        @if (stale()) { <div class="again"><p>{{ side() === 'request' ? 'The sample changed. Values are compared with it. Fields that are new are not in the template yet.' : 'Our response has other fields now. The template still writes those it wrote before.' }}</p><button class="btn" (click)="again()">Build again from this sample</button></div> }
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-width: 0; min-height: 0; overflow: hidden; }
    .head { display: flex; align-items: center; gap: .5rem; padding: .5rem .625rem; border-bottom: 1px solid var(--line); min-height: 3.125rem; overflow-x: auto; }
    .head .state { white-space: nowrap; font-size: .875rem; } h2 { white-space: nowrap; padding-left: .375rem; } .put { display: flex; gap: .25rem; } .put .chip { min-height: 1.75rem; padding: .125rem .5rem; border: 1px solid var(--line); border-radius: .375rem; color: var(--soft); white-space: nowrap; } .put .chip:hover { border-color: var(--line-strong); color: var(--ink); }
    app-code { flex: 1 1 auto; min-height: 12rem; } app-code.short { flex: none; min-height: 0; max-height: 14rem; }
    .which { display: flex; gap: 1rem; padding: .5rem 1rem 0; } .which button { color: var(--muted); font-weight: 560; padding: .125rem 0; border-bottom: 2px solid transparent; } .which [aria-pressed='true'] { color: var(--ink); border-color: var(--ink); }
    .say { margin: .75rem; } .what { margin-bottom: .25rem; } .say .btn { min-height: 1.875rem; margin-right: .75rem; } .note { padding: .625rem 1rem; color: var(--muted); font-size: .875rem; border-top: 1px solid var(--line); } .note.bad { color: var(--bad); } .note.plain { border: 0; } .first { border-bottom: 1px solid var(--line); } .first h3 { padding: .625rem 1rem 0; font-size: .875rem; color: var(--soft); } .call { display: flex; align-items: baseline; gap: .625rem; padding: .75rem 1rem; border-bottom: 1px solid var(--line); } .call b { font-size: .8125rem; color: var(--soft); } .call span { min-width: 0; overflow-wrap: anywhere; color: var(--theirs); } .why { border: 0; margin-top: .375rem; } .why pre { max-height: 14rem; overflow: auto; font: var(--code); font-size: .75rem; white-space: pre-wrap; margin: .375rem 0 0; }
    details { border-top: 1px solid var(--line); } summary { padding: .5rem 1rem; color: var(--soft); font-weight: 560; cursor: pointer; } .why summary { padding: 0; }
    .fill { flex: 1; display: flex; flex-direction: column; gap: .75rem; padding: 1rem; } .fill textarea { flex: 1; min-height: 12rem; font: var(--code); resize: none; } .again { display: flex; align-items: center; flex-wrap: wrap; gap: .75rem; padding: .625rem 1rem; border-top: 1px solid var(--line); background: var(--ours-soft); } .again p { flex: 1; min-width: 14rem; font-size: .875rem; }
  `,
})
export class Pane {
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  protected readonly works = inject(Works);
  readonly work = input.required<Work>();
  readonly side = input.required<Side>();
  readonly first = input<Shown>('output');
  /** Only the code, as in an editor. What comes out stands beside it. */
  readonly alone = input(false);
  /** The editor of the template stands beside it. */
  readonly beside = input(false);
  protected readonly snippets = SNIPPETS;
  private readonly editor = viewChild<Code>('editor');
  protected put(before: string, after: string, hold: string) {
    this.editor()?.insert(before, after, hold);
  }
  /** Is the template right, as it stands there? */
  protected readonly check = computed(() => {
    if (this.typing()?.key === 'template' + this.side()) return { tone: 'off', text: 'Checking' };
    const { status, error } = this.view().test;
    return status === 'failed' ? { tone: 'bad', text: this.line() ? `Line ${this.line()} is wrong` : firstLine(error).slice(0, 60) } : status === 'untested' ? { tone: 'warn', text: 'Not checked' } : { tone: 'good', text: 'Valid' };
  });
  /** Why the template was left as it is. */
  protected readonly kept = signal('');
  protected tidy() {
    const [now, made] = [this.text('template'), tidied(this.text('template'), this.view().target_format)];
    this.kept.set(made === null ? 'It was not formatted, because that could change what it writes.' : made === now ? 'Every line is in its place already.' : '');
    if (made && made !== now) this.edit('template', made);
  }
  protected readonly pretty = pretty;
  protected readonly firstLine = firstLine;
  protected readonly extras = [['headers', 'Headers'], ['properties', 'Extra properties']] as const;
  protected readonly shown = linkedSignal<Shown>(() => this.first());
  protected readonly failed = signal(false);
  protected readonly copied = signal(false);
  protected readonly fault = signal('');
  protected readonly view = computed(() => this.work().sides[this.side()]!.view);
  protected readonly tabs = computed<[Shown, string][]>(() =>
    this.side() === 'request' ? [['output', 'Output'], ['template', 'Template'], ['input', 'Our request'], ['sample', 'Partner’s request']] : [['output', 'Output'], ['template', 'Template'], ['input', 'Partner’s response'], ['sample', 'Our response']],
  );
  /** What is being typed, until the backend has read it. */
  private readonly typing = signal<{ key: string; text: string } | null>(null);
  private clock?: ReturnType<typeof setTimeout>;
  /** The partner's sample was changed after the template was built from it. */
  private readonly identity = computed(() => this.work().id + this.side());
  protected readonly stale = linkedSignal<string, boolean>({ source: this.identity, computation: () => false });
  protected readonly line = computed(() => (this.view().test.status === 'failed' ? Number(this.view().wrong?.line ?? lineOf(this.view().template, this.view().test.output, this.view().test.error)) : 0));
  protected readonly failure = signal<{ output: string; error: string } | null>(null);
  /** The address that is called, when the input decides what it is or nothing else is sent. */
  protected readonly called = computed(() => (this.side() === 'request' && this.view().url && (this.coded() || this.view().rows.some((r) => r.where) || !this.view().test.output) ? (this.view().test.url ?? '') : ''));
  protected readonly coded = computed(() => this.side() === 'request' && /<#|\$\{/.test(this.view().url ?? ''));
  protected readonly method = computed(() => String(this.work().settings?.['httpMethod'] ?? this.work().method));

  constructor() {
    // The failed reply goes through the template as it is now, whenever it is looked at.
    effect((undo) => {
      const [view, shown] = [this.view(), this.failed() && this.shown() === 'output'];
      if (!shown || !view.failure?.trim()) return;
      let gone = false;
      const clock = setTimeout(async () => {
        const run = await this.api.open({ ...view, source: view.failure!, target: '', notes: {} }).catch((e: Error) => ({ test: { output: '', error: e.message } }));
        if (!gone) this.failure.set({ output: run.test.output, error: run.test.output ? '' : run.test.error });
      }, untracked(this.failure) ? 400 : 0);
      undo(() => ((gone = true), clearTimeout(clock)));
    });
  }

  protected text(key: Texts): string {
    const typing = this.typing();
    if (typing?.key === key + this.side()) return typing.text;
    const value = this.view()[key] ?? '';
    return typeof value === 'string' ? value : Object.keys(value).length ? JSON.stringify(value, null, 2) : '';
  }
  protected has(key: 'headers' | 'properties') {
    return !!Object.keys(this.view()[key] ?? {}).length;
  }
  protected edit(key: Texts, text: string) {
    const side = this.side();
    this.typing.set({ key: key + side, text });
    this.fault.set('');
    if (key === 'template') this.kept.set('');
    clearTimeout(this.clock);
    this.clock = setTimeout(() => void this.read(key, side, text), 550);
  }
  private async read(key: Texts, side: Side, text: string) {
    let value: string | Json = text;
    if (key === 'headers' || key === 'properties') {
      try {
        value = text.trim() ? JSON.parse(text) : {};
      } catch {
        return this.fault.set('This is not valid JSON yet.');
      }
      if (!value || typeof value !== 'object' || Array.isArray(value)) return this.fault.set('Write them as {"name": "value"}.');
    } else if (key === 'source' && /^\s*[{[]/.test(text)) {
      try {
        JSON.parse(text);
      } catch {
        return this.fault.set('This is not valid JSON yet.');
      }
    }
    const before = this.fields();
    const kept = await this.works.edit(this.work(), side, { [key]: value });
    // Of our own side only other fields matter, and only for a template that is being made.
    const theirs = (key === 'target') === (side === 'request');
    if (kept && (key === 'target' || key === 'source') && (theirs || (!this.work().live && !!text.trim() && this.fields() !== before && this.hasPartner()))) this.stale.set(true);
    if (kept && this.typing()?.text === text) this.typing.set(null);
  }
  /** The names in both samples, to see whether one of them has other fields than before. */
  private fields() {
    const view = this.view();
    return JSON.stringify([view.sources.map((s) => s.name), view.rows.map((r) => r.sample !== null && r.sample !== undefined), view.not_sent]);
  }
  /** Without a sample of the partner, there is nothing to build from. */
  private hasPartner() {
    const { request, response } = this.work().sides;
    return !!(request?.view.target.trim() || response?.view.source.trim());
  }
  protected async again() {
    if (await this.works.rebuild(this.work())) this.stale.set(false);
  }

  protected async copy() {
    const text = { output: this.failed() && this.failure() ? this.failure()!.output : this.view().test.output, template: this.text('template'), input: this.text('source'), sample: this.text('target') }[this.shown()];
    try {
      await navigator.clipboard.writeText(text);
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    } catch {
      this.desk.say('The browser did not allow copying. Select the text and copy it yourself.', 'bad');
    }
  }
}
