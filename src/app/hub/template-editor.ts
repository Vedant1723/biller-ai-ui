import { Component, computed, effect, ElementRef, inject, linkedSignal, OnDestroy, signal, untracked, viewChild } from '@angular/core';
import { Icon } from '../ui/icon';
import { show } from './fields';
import { Json, TemplateTest } from './hub-models';
import { HubStore } from './hub-store';

type Side = 'request' | 'response';
const FIELDS: Record<Side, { template: string; input: string; expected: string; type: string }> = {
  request: { template: 'requestTemplate', input: 'requestInput', expected: 'idealRequestOutput', type: 'requestTransformationType' },
  response: { template: 'responseTemplate', input: 'responsePayload', expected: 'responseIdealResponse', type: 'responseTransformationType' },
};
const FORMATS = ['JSON', 'XML', 'ISO'];
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];
/** Fields this editor shows itself; everything else is under “More settings”. */
export const TEMPLATE_FIELDS = new Set(['httpMethod', 'url', 'tenantId', 'status', ...Object.values(FIELDS).flatMap((f) => Object.values(f))]);
const SAID: Record<TemplateTest['status'], string> = { passed: 'Works', different: 'Fields differ', failed: 'Fails', untested: 'Not tested' };

/** A Sculpt template as something to edit: the template, its sample, and what it produces, side by side. */
@Component({
  selector: 'app-template-editor',
  imports: [Icon],
  template: `
    <div class="call">
      <select aria-label="Method" [value]="text('httpMethod') || 'POST'" (change)="set('httpMethod', $any($event.target).value)">
        @for (m of methods; track m) { <option [selected]="m === (text('httpMethod') || 'POST')">{{ m }}</option> }
      </select>
      <input class="url" aria-label="Address to call" spellcheck="false" placeholder="https://partner.example/api" [value]="text('url')" (input)="set('url', $any($event.target).value)" />
      <label class="tenant">Tenant<input spellcheck="false" maxlength="20" [value]="text('tenantId')" (input)="set('tenantId', $any($event.target).value.toUpperCase())" /></label>
      <button type="button" role="switch" class="status" [attr.aria-checked]="body()['status'] !== 'DISABLED'" (click)="set('status', body()['status'] === 'DISABLED' ? 'ENABLED' : 'DISABLED')"><i></i>{{ body()['status'] === 'DISABLED' ? 'Disabled' : 'Enabled' }}</button>
    </div>

    <div class="sides" role="tablist" aria-label="Request or response">
      @for (s of sides; track s) {
        <button role="tab" [attr.aria-selected]="side() === s" (click)="side.set(s)">
          {{ s === 'request' ? 'Request' : 'Response' }}
          @if (testOf(s); as t) { <i [class]="t.status" [title]="said[t.status]"></i> } @else if (!text(fields(s).template)) { <span>empty</span> }
        </button>
      }
      <span class="grow"></span>
      <label class="type">From
        <select [value]="format().from" (change)="setType($any($event.target).value, format().to)">@for (f of formats; track f) { <option [selected]="f === format().from">{{ f }}</option> }</select>
        to
        <select [value]="format().to" (change)="setType(format().from, $any($event.target).value)">@for (f of formats; track f) { <option [selected]="f === format().to">{{ f }}</option> }</select>
      </label>
    </div>

    <div class="work">
      <div class="editor">
        <pre class="gutter" aria-hidden="true" #gutter>{{ lines() }}</pre>
        <textarea #code aria-label="Template" spellcheck="false" wrap="off" placeholder="Write the FreeMarker template here" [value]="template()" (input)="set(fields(side()).template, $any($event.target).value)" (scroll)="sync()" (keydown)="key($event)"></textarea>
      </div>
      <div class="check">
        <label>Sample input<textarea spellcheck="false" rows="6" [value]="text(fields(side()).input)" (input)="set(fields(side()).input, $any($event.target).value)" placeholder="Left empty, a sample is made from the fields the template reads"></textarea></label>
        <div class="result" aria-live="polite">
          <div class="head">
            <b>Output</b>
            @if (store.busy() === 'Testing') { <span class="wait">Testing</span> }
            @else if (testOf(side()); as t) { <span [class]="t.status">{{ said[t.status] }}</span> }
            <button class="quiet" [disabled]="!!store.busy()" (click)="test()" title="Ctrl+Enter"><app-icon name="play" />Test</button>
          </div>
          @if (testOf(side()); as t) {
            @if (t.error) { <p class="error">{{ t.error }}</p> }
            @if (t.output) { <pre>{{ t.output }}</pre> } @else if (!t.error) { <p class="note">{{ t.note }}</p> }
            @if (t.differences.length) { <ul class="diff">@for (d of t.differences; track d) { <li>{{ d }}</li> }</ul> }
          } @else { <p class="note">Test it to see what it produces.</p> }
        </div>
        <label>Expected output<textarea spellcheck="false" rows="5" [value]="text(fields(side()).expected)" (input)="set(fields(side()).expected, $any($event.target).value)" placeholder="Optional. Only its field names are compared with the output"></textarea></label>
      </div>
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: .75rem; min-height: 0; flex: 1; }
    .call { display: flex; gap: .5rem; align-items: center; flex-wrap: wrap; } .call select { font-weight: 600; } .url { flex: 1; min-width: 14rem; font: var(--code); }
    .tenant { display: flex; align-items: center; gap: .375rem; color: var(--muted); font-size: .875rem; } .tenant input { width: 4.5rem; text-transform: uppercase; }
    .status { display: inline-flex; align-items: center; gap: .5rem; padding: .3125rem .25rem; color: var(--soft); font-size: .875rem; } .status i { width: 2rem; height: 1.125rem; border-radius: 1rem; background: var(--active); position: relative; } .status i::after { content: ''; position: absolute; width: .75rem; height: .75rem; border-radius: 50%; top: .1875rem; left: .1875rem; background: var(--soft); transition: translate .15s; } .status[aria-checked='true'] i { background: var(--template); } .status[aria-checked='true'] i::after { translate: .875rem; background: var(--on-bright); }
    .sides { display: flex; align-items: center; gap: .25rem; flex-wrap: wrap; border-bottom: 1px solid var(--line); }
    .sides [role='tab'] { display: inline-flex; align-items: center; gap: .5rem; padding: .5rem .75rem; margin-bottom: -1px; border-bottom: 2px solid transparent; color: var(--muted); font-weight: 550; } .sides [aria-selected='true'] { color: var(--ink); border-color: var(--template); }
    .sides span { font-size: .75rem; font-weight: 400; color: var(--muted); } .sides i { width: .5rem; height: .5rem; border-radius: 50%; background: var(--muted); } .sides i.passed { background: var(--good); } .sides i.different { background: var(--warn); } .sides i.failed { background: var(--bad); }
    .type { display: flex; align-items: center; gap: .375rem; color: var(--muted); font-size: .8125rem; } .type select { padding: .1875rem .375rem; font-size: .8125rem; }
    .work { flex: 1; min-height: 0; display: grid; grid-template-columns: minmax(0, 1.35fr) minmax(16rem, 1fr); gap: 1rem; }
    .editor { position: relative; display: flex; min-height: 18rem; border: 1px solid var(--line); border-radius: .5rem; background: var(--rail); overflow: hidden; } .editor:focus-within { border-color: var(--source); }
    .gutter { margin: 0; padding: .75rem .5rem .75rem .75rem; min-width: 2.75rem; text-align: right; color: var(--muted); opacity: .6; font: var(--code); user-select: none; overflow: hidden; border-right: 1px solid var(--line); }
    .editor textarea { flex: 1; border: 0; border-radius: 0; background: none; padding: .75rem; font: var(--code); resize: none; outline: none; white-space: pre; tab-size: 2; }
    .check { display: flex; flex-direction: column; gap: .75rem; min-height: 0; overflow-y: auto; }
    .check label { display: grid; gap: .3125rem; color: var(--muted); font-size: .8125rem; font-weight: 550; } .check textarea { font: var(--code); resize: vertical; color: var(--ink); }
    .result { border: 1px solid var(--line); border-radius: .5rem; padding: .625rem .75rem; } .head { display: flex; align-items: center; gap: .625rem; } .head b { font-size: .8125rem; color: var(--muted); font-weight: 550; } .head .quiet { margin-left: auto; }
    .head span { font-size: .8125rem; font-weight: 600; } .passed { color: var(--good); } .different, .wait { color: var(--warn); } .failed { color: var(--bad); } .untested { color: var(--muted); }
    .result pre { margin: .5rem 0 0; font: var(--code); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 14rem; overflow: auto; }
    .result p { margin: .5rem 0 0; font-size: .875rem; } .error { color: var(--bad); white-space: pre-wrap; overflow-wrap: anywhere; } .note { color: var(--muted); } .diff { margin: .5rem 0 0; padding-left: 1.125rem; color: var(--warn); font-size: .875rem; }
    @media (max-width: 1000px) { .work { grid-template-columns: minmax(0, 1fr); } .check { overflow: visible; } .editor { min-height: 14rem; } .type { padding: .25rem 0; } }
  `,
})
export class TemplateEditor implements OnDestroy {
  protected readonly store = inject(HubStore);
  protected readonly methods = METHODS;
  protected readonly formats = FORMATS;
  protected readonly said = SAID;
  protected readonly sides: Side[] = ['request', 'response'];
  protected readonly body = computed(() => this.store.panel()!.body);
  private readonly identity = computed(() => `${this.store.panel()!.opco}/${this.store.panel()!.params.id}`);
  /** Starts on the side that has a template. */
  protected readonly side = linkedSignal<string, Side>({ source: this.identity, computation: () => (!show(untracked(this.body)['requestTemplate']).trim() && show(untracked(this.body)['responseTemplate']).trim() ? 'response' : 'request') });
  protected readonly template = computed(() => this.text(FIELDS[this.side()].template));
  protected readonly lines = computed(() => Array.from({ length: Math.max(this.template().split('\n').length, 1) }, (_, i) => i + 1).join('\n'));
  protected readonly format = computed(() => {
    const match = /^(JSON|XML|ISO)TO(JSON|XML|ISO)$/.exec(this.text(FIELDS[this.side()].type).toUpperCase());
    return { from: match?.[1] ?? 'JSON', to: match?.[2] ?? 'JSON' };
  });
  private readonly code = viewChild<ElementRef<HTMLTextAreaElement>>('code');
  private readonly gutter = viewChild<ElementRef<HTMLElement>>('gutter');
  private timer = 0;
  private readonly typed = signal(0);

  constructor() {
    // Test again shortly after typing stops, without blocking anything else.
    effect(() => {
      if (!this.typed()) return;
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => {
        if (!this.store.busy() && !this.store.panel()?.draft) void this.store.retest();
      }, 1100);
    });
  }

  protected fields(side: Side) {
    return FIELDS[side];
  }
  protected text(key: string) {
    return show(this.body()[key]);
  }
  protected testOf(side: Side) {
    return this.store.panel()?.tests?.find((t) => t.side === side) ?? null;
  }
  protected set(key: string, value: string) {
    this.store.change({ ...this.body(), [key]: value } as Json);
    if (key !== 'status' && key !== 'tenantId' && key !== 'httpMethod' && key !== 'url') this.typed.update((n) => n + 1);
  }
  protected setType(from: string, to: string) {
    this.set(FIELDS[this.side()].type, `${from}TO${to}`);
  }
  protected test() {
    clearTimeout(this.timer);
    void this.store.retest();
  }
  protected sync() {
    const code = this.code()?.nativeElement;
    const gutter = this.gutter()?.nativeElement;
    if (code && gutter) gutter.scrollTop = code.scrollTop;
  }
  /** Tab indents instead of leaving the editor; Ctrl+Enter tests. */
  protected key(event: KeyboardEvent) {
    const area = event.target as HTMLTextAreaElement;
    if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
      event.preventDefault();
      return this.test();
    }
    if (event.key === 'Tab' && !event.shiftKey) {
      event.preventDefault();
      const { selectionStart: start, selectionEnd: end, value } = area;
      area.value = value.slice(0, start) + '  ' + value.slice(end);
      area.selectionStart = area.selectionEnd = start + 2;
      this.set(FIELDS[this.side()].template, area.value);
    }
  }
  ngOnDestroy() {
    clearTimeout(this.timer);
  }
}
