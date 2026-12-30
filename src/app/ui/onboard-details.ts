import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, ElementRef, inject, input, output, signal } from '@angular/core';
import { Json, OnboardingRecord, Partner, Point } from '../core/models';
import { asksPartner, keyOf, Onboardings, told } from '../core/onboardings';
import { nice } from '../core/labels';
import { Origin, Source } from './origin';

/** The fields of the biller by what they are about. What is in none of them stands in the last card. */
const CARDS: [string, string[]][] = [
  ['Biller', ['code', 'categoryCode', 'merchantType', 'status', 'channels', 'paymentModes', 'defaultCurrency', 'supportedCurrency', 'senderName', 'icon', 'sortOrder', 'displayOrder']],
  ['Payment flow', ['txnDirection', 'provisioningMode', 'integrationType', 'fetchRequirement', 'flowSeq', 'customFlowSeqFlag', 'customFlowSeq', 'preCustomSeqApiFlag', 'preCustomSeqApiFlow', 'processTxnEnquiryApiMappings', 'acceptsAdhoc', 'paymentConfirmationRequired', 'paymentConfirmationConfigDetails']],
  ['Retries and reversal', ['retryAllowed', 'retryConfigDetails', 'reversalAllowed', 'initiateTransactionReversal', 'enableIsoRetry', 'callbackConfigDetails', 'circuitState']],
  ['Settlement account', ['msisdn', 'nickName']],
  ['Everything else', []],
];
/** The name and the domain are entered with the contract, and the other parts have cards of their own. */
const ELSEWHERE = ['name', 'apis', 'route', 'account', 'schedule', 'metadata', 'tenantId', 'createdDate', 'lastModifiedBy', 'lastModifiedDate'];
interface Setting { key: string; value: unknown; kind: 'yes' | 'pick' | 'words' | 'json' | 'number' | 'text'; from: Source; why: string; mine: boolean; choices: string[]; ideas: string[]; points: Point[] }
type Field = Json & { name: string; label: string };

/** A value as someone reads and types it. */
export function typedAs(kind: Setting['kind'], text: string): unknown {
  const said = text.trim();
  // Some fields are empty until they hold a whole object, such as the steps of a flow.
  if (kind !== 'yes' && /^[[{]/.test(said)) return JSON.parse(said);
  if (kind === 'yes') return said === 'true';
  if (kind === 'words') return said ? said.split(',').map((one) => one.trim()).filter(Boolean) : [];
  if (kind === 'json') return said ? JSON.parse(said) : null;
  if (kind === 'number') return said === '' ? null : Number(said);
  return said || null;
}
export function kindOfValue(value: unknown, choices: string[] = []): Setting['kind'] {
  if (typeof value === 'boolean') return 'yes';
  if (choices.length && !Array.isArray(value)) return 'pick';
  if (typeof value === 'number') return 'number';
  if (Array.isArray(value) && value.every((one) => typeof one === 'string') ) return 'words';
  return value && typeof value === 'object' ? 'json' : 'text';
}

/** Everything that was mapped besides the templates, in one card for each thing it is about. What is missing or has to be confirmed stands where it belongs. */
@Component({
  selector: 'app-onboard-details',
  imports: [NgTemplateOutlet, Origin],
  template: `
    @if (count(); as n) {
      <div class="todo"><p class="hold">{{ things() }}</p><button class="btn" (click)="next()">Show the next one</button>@if (waiting().length > 1) { <button class="btn" title="Every point that has a value and waits for your eye" (click)="onboardings.see(partner().id, waiting(), true)">All {{ waiting().length }} values are right</button> }</div>
    }
    @if (loose().length) {
      <section class="card"><h2>Open questions</h2><ul>@for (p of loose(); track key(p)) { <li><b>{{ named(p.field) }}</b><ng-container [ngTemplateOutlet]="point" [ngTemplateOutletContext]="{ $implicit: p }" /></li> }</ul></section>
    }
    <div class="cards">
      @for (c of cards(); track c.name) {
        <section class="card"><h2>{{ c.name }}</h2>
          @if (c.shown.length) { <div class="fields">@for (f of c.shown; track f.key) { <ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: f }" /> }</div> }
          @if (c.usual.length) { <details><summary>{{ c.usual.length }} usual {{ c.usual.length === 1 ? 'value' : 'values' }}</summary><div class="fields">@for (f of c.usual; track f.key) { <ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: f }" /> }</div></details> }
        </section>
      }
    </div>
    <section class="card forms"><h2>Forms</h2><p class="muted">What the customer sees and gives at each step.</p>
      @for (p of at('forms'); track key(p)) { <ng-container [ngTemplateOutlet]="point" [ngTemplateOutletContext]="{ $implicit: p }" /> }
      <div class="wide-table"><table>
        <thead><tr><th>Field</th><th>Label</th><th>Value comes from</th><th>Shown</th><th>Required</th><th>Minimum</th><th>Maximum</th></tr></thead>
        @for (a of forms(); track a.name) {
          <tbody>
            <tr><th colspan="7" scope="rowgroup">{{ a.name }}@if (!a.fields.length) { <span class="muted">Nothing is asked here.</span> }
              @for (p of at('apis.' + a.name + '.form'); track key(p)) { <ng-container [ngTemplateOutlet]="point" [ngTemplateOutletContext]="{ $implicit: p }" /> }</th></tr>
            @for (f of a.fields; track f.name) {
              <tr>
                <td><b [title]="'' + f['parentHierarchy']">{{ f.name }}</b></td>
                <td><input #label [attr.aria-label]="'Label of ' + f.name" [value]="f.label" (change)="field(a.name, f, { label: label.value.trim() || f.label, hint: label.value.trim() || f.label })" (keydown.enter)="label.blur()" /></td>
                <td>{{ origin(f) }}</td>
                <td><input type="checkbox" [attr.aria-label]="f.name + ' is shown'" [checked]="f['showExpression'] === 'true'" (change)="field(a.name, f, { showExpression: $any($event.target).checked ? 'true' : 'false', visible: $any($event.target).checked })" /></td>
                <td><input type="checkbox" [attr.aria-label]="f.name + ' is required'" [checked]="f['mandatory']" (change)="field(a.name, f, { mandatory: $any($event.target).checked })" /></td>
                @for (m of limits; track m) { <td><input #limit type="number" class="limit" [attr.aria-label]="(m === 'fieldMin' ? 'Minimum of ' : 'Maximum of ') + f.name" [value]="f[m] ?? ''" (change)="field(a.name, f, limitOf(m, limit.value))" (keydown.enter)="limit.blur()" /></td> }
              </tr>
              @for (p of at('apis.' + a.name + '.form.' + f.name); track key(p)) { <tr class="of"><td colspan="7"><ng-container [ngTemplateOutlet]="point" [ngTemplateOutletContext]="{ $implicit: p }" /></td></tr> }
            }
          </tbody>
        }</table></div></section>
    <section class="card"><h2>Route</h2>
      <div class="fields three">
        @for (r of route(); track r.name) { <div class="field"><label [attr.for]="r.path ? 'ob-r-' + r.name : null">{{ r.name }}</label>@if (r.path) { <input #box class="mono" [id]="'ob-r-' + r.name" [value]="r.value" (change)="onboardings.change(partner().id, [{ path: r.path, value: box.value.trim() || undefined }])" (keydown.enter)="box.blur()" /> } @else { <output class="mono">{{ r.value || 'not set' }}</output> }</div> }
      </div>
      @for (p of at('route', true); track key(p)) { <ng-container [ngTemplateOutlet]="point" [ngTemplateOutletContext]="{ $implicit: p }" /> }
      <div class="wide-table"><table>
        <thead><tr><th>API</th><th>Our address</th><th>Flow template</th></tr></thead>
        <tbody>@for (c of calls(); track c.flow) { <tr><td><b>{{ c.api }}</b></td><td class="mono">{{ c.url }}</td><td class="mono">{{ c.flow }}</td></tr> }</tbody></table></div></section>
    @if (asked().length || made().report.later.length || made().report.notUsed.length) {
      <section class="card notes"><h2>For later</h2><p class="muted">None of this holds you up.</p>
        @if (asked().length) { <h3>Ask the partner <button class="link" (click)="copy()">{{ copied() ? 'Copied' : 'Copy the questions' }}</button></h3><ul>@for (c of asked(); track key(c)) { <li>{{ c.why }}</li> }</ul> }
        @if (made().report.later.length) { <h3>The partner wants it, and it is not in the JSON yet</h3><ul>@for (l of made().report.later; track l.field) { <li><b>{{ named(l.field) }}</b> {{ l.why }}</li> }</ul> }
        @if (made().report.notUsed.length) { <h3>In the contract, and the biller has no field for it</h3><p>{{ made().report.notUsed.join(', ') }}</p> }
      </section>
    }

    <ng-template #one let-f>
      <div class="field" [class.whole]="f.kind === 'json'" [attr.data-open]="f.from === 'missing' || waits(f.points) || null"><label [attr.for]="'ob-' + f.key" [title]="f.key">{{ nice(f.key) }}</label><app-origin [from]="f.from" [why]="f.why" />
        @switch (f.kind) {
          @case ('yes') { <select [id]="'ob-' + f.key" (change)="set(f, $any($event.target).value)"><option value="true" [selected]="f.value === true">Yes</option><option value="false" [selected]="f.value === false">No</option></select> }
          @case ('pick') { <select [id]="'ob-' + f.key" (change)="set(f, $any($event.target).value)">@if (!f.value) { <option value="" selected disabled>Choose</option> }@for (c of f.choices; track c) { <option [value]="c" [selected]="c === f.value">{{ c }}</option> }</select> }
          @case ('json') { <textarea #area class="mono" [rows]="lines(f.value)" spellcheck="false" [id]="'ob-' + f.key" [value]="json(f.value)" (change)="set(f, area.value)"></textarea> }
          @default { <input #box [type]="f.kind === 'number' ? 'number' : 'text'" autocomplete="off" spellcheck="false" [id]="'ob-' + f.key" [attr.list]="f.ideas.length ? 'ob-ideas-' + f.key : null" [placeholder]="f.kind === 'words' ? 'none, or several with commas' : f.from === 'missing' ? 'Enter it' : 'not set'" [value]="shown(f)" (change)="set(f, box.value)" (keydown.enter)="box.blur()" />
            @if (f.ideas.length) { <datalist [id]="'ob-ideas-' + f.key">@for (i of f.ideas; track i) { <option [value]="i"></option> }</datalist> } }
        }
        @if (fault()?.key === f.key) { <p class="bad">{{ fault()!.why }}</p> }
        @else if (f.from === 'derived' && !f.points.length || f.from === 'missing') { <p>{{ f.why }}</p> }
        @if (f.mine) { <p><button class="link" (click)="onboardings.answer(partner().id, f.key, undefined)">Undo what you entered</button></p> }
        @for (p of f.points; track key(p)) { <ng-container [ngTemplateOutlet]="point" [ngTemplateOutletContext]="{ $implicit: p }" /> }
      </div>
    </ng-template>
    <ng-template #point let-p>
      @let done = seen(p);
      <div class="point" [class.done]="done" [attr.data-open]="done ? null : true"><p [title]="p.why">{{ p.why }}</p>
        @if (p.field.startsWith('api:')) { <button class="link" (click)="step.emit(1)">Give it a name</button><button class="link" (click)="onboardings.answer(partner().id, p.field, null)">Leave it out</button> }
        @else {
          @if (template(p.field)) { <button class="link" (click)="step.emit(1)">Open the APIs</button> }
          <label class="tick"><input type="checkbox" [checked]="done" (change)="onboardings.see(partner().id, [p], $any($event.target).checked)" />{{ lacks(p) ? 'I will add it outside of here' : 'It is right' }}</label>
        }</div>
    </ng-template>
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; } .cards { columns: 2 32rem; column-gap: .75rem; } .cards .card { break-inside: avoid; margin-bottom: .75rem; } .card { padding: .625rem .875rem .75rem; } h2 { margin-bottom: .25rem; } h3 { margin-top: .5rem; font-size: .875rem; } .forms > p, .notes > p { font-size: .875rem; } summary { cursor: pointer; padding-top: .375rem; color: var(--soft); font-size: .875rem; }
    .todo { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; } .todo p { margin-right: .5rem; } .todo .btn { min-height: 2rem; }
    .fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: start; gap: .5rem 1rem; } .fields.three { grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr)); } details .fields { padding-top: .375rem; }
    .field { display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: .1875rem .5rem; scroll-margin: 6rem; } .field.whole { grid-column: 1 / -1; } .field label { color: var(--soft); font-size: .875rem; overflow-wrap: anywhere; } .field > :is(input, select, textarea, output, p, .point) { grid-column: 1 / -1; } .field > :is(input, select, textarea) { width: 100%; padding-block: .3125rem; } .field output { padding: .3125rem 0; overflow-wrap: anywhere; } .field > p { font-size: .8125rem; color: var(--muted); overflow-wrap: anywhere; } .field > .bad { color: var(--bad); }
    .point { display: flex; align-items: center; flex-wrap: wrap; gap: .125rem .75rem; margin: .125rem 0; padding: .3125rem .625rem; border-radius: .375rem; background: var(--warn-soft); font-size: .8125rem; font-weight: 400; scroll-margin: 6rem; } .point p { flex: 1 1 14rem; overflow-wrap: anywhere; } .point.done { flex-wrap: nowrap; background: none; padding: 0; color: var(--muted); } .point.done p { flex: 1 1 0; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .tick input { width: .875rem; height: .875rem; } .tick { display: inline-flex; align-items: center; gap: .375rem; white-space: nowrap; color: inherit !important; font-size: inherit !important; font-weight: 500; }
    li { padding: .25rem 0; overflow-wrap: anywhere; } li + li { border-top: 1px solid var(--line); } li b { font-weight: 600; } .notes li { font-size: .875rem; color: var(--soft); }
    .wide-table { overflow-x: auto; margin-top: .375rem; } table { width: 100%; border-collapse: collapse; } th { text-align: left; font-weight: 500; font-size: .875rem; color: var(--soft); white-space: nowrap; } th, td { padding: .25rem .875rem .25rem 0; border-top: 1px solid var(--line); vertical-align: middle; } tbody th { padding-top: .5rem; color: var(--ink); font-weight: 600; white-space: normal; } tbody th .muted { margin-left: .75rem; font-weight: 400; } .of td { padding-top: 0; border-top: 0; } td b { font-weight: 500; } td.mono { overflow-wrap: anywhere; min-width: 10rem; } td input:not([type='checkbox']) { width: 100%; min-width: 9rem; padding-block: .25rem; } td .limit { min-width: 5rem !important; width: 6rem !important; }
    @media (max-width: 720px) { .fields { grid-template-columns: minmax(0, 1fr); } }
  `,
})
export class OnboardDetails {
  protected readonly onboardings = inject(Onboardings);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly partner = input.required<Partner>();
  readonly made = input.required<OnboardingRecord>();
  /** Back to the APIs, to give one of them a name or to change its template. */
  readonly step = output<number>();
  protected readonly limits = ['fieldMin', 'fieldMax'];
  protected readonly key = keyOf;
  protected readonly nice = nice;
  /** What has to be done, without what is asked in a field of its own: a field that is missing is entered there. */
  private readonly points = computed(() => {
    const { missing, confirm } = this.made().report;
    return [...missing.filter((point) => !this.fills(point.field)), ...confirm.filter((point) => !asksPartner(point))];
  });
  protected readonly asked = computed(() => this.made().report.confirm.filter(asksPartner));
  private readonly open = computed(() => this.onboardings.open(this.partner(), this.made()));
  protected readonly waiting = computed(() => this.open().confirm);
  protected readonly count = computed(() => this.waiting().length + this.open().missing.length);
  protected readonly things = computed(() => told(this.open().missing.length, this.waiting().length));
  protected readonly fault = signal<{ key: string; why: string } | null>(null);
  protected readonly copied = signal(false);

  /** The points that stand at a place on this page. */
  protected at(place: string, below = false): Point[] {
    return this.points().filter(({ field }) => field === place || (below && field.startsWith(place + '.')));
  }
  /** Those that belong to nothing that is shown here. */
  protected readonly loose = computed(() => {
    const forms = this.forms().flatMap((api) => [`apis.${api.name}.form`, ...api.fields.map((f) => `apis.${api.name}.form.${f.name}`)]);
    const known = new Set(['forms', ...forms]);
    return this.points().filter(({ field }) => !known.has(field) && !this.fills(field) && !/^route(?:\.|$)/.test(field));
  });
  protected lacks(point: Point) {
    return this.made().report.missing.includes(point);
  }
  protected waits(points: Point[]) {
    return points.some((point) => !this.seen(point));
  }
  protected template(field: string) {
    return /^apis\.[^.]+\.(?:request|response|domain|httpMethod|url)|^apis\.[^.]+$/.test(field);
  }
  private last = -1;
  /** One after the other, from the top. */
  protected next() {
    const all = [...this.host.nativeElement.querySelectorAll<HTMLElement>('[data-open]')].filter((one) => !one.parentElement?.closest('[data-open]'));
    if (!all.length) return;
    this.last = (this.last + 1) % all.length;
    all[this.last].scrollIntoView?.({ block: 'center', behavior: 'smooth' });
    (all[this.last].querySelector<HTMLElement>('input, select, textarea') ?? all[this.last].querySelector('button'))?.focus({ preventScroll: true });
  }

  protected seen(point: Point) {
    return this.onboardings.of(this.partner()).seen.includes(keyOf(point));
  }
  /** apis.ProcessTxn.form.bankCode is “ProcessTxn, bankCode”. */
  protected named(field: string) {
    const parts = field.replace(/^api:/, '').split('.').filter((part) => !['apis', 'form', 'request', 'response', 'filters'].includes(part));
    return parts.length > 1 || /^api/.test(field) ? parts.join(', ') : nice(parts[0] ?? field);
  }
  protected text(value: unknown) {
    return typeof value === 'string' ? value : JSON.stringify(value);
  }
  protected json(value: unknown) {
    return JSON.stringify(value, null, 1);
  }
  protected lines(value: unknown) {
    return Math.min(9, this.json(value).split('\n').length);
  }
  /** Is it a field of the biller, which can be entered here? */
  protected fills(field: string) {
    return field in this.made().record && !ELSEWHERE.includes(field);
  }
  private readonly fields = computed(() => {
    const { record, report } = this.made();
    const [answers, rules] = [this.onboardings.of(this.partner()).answers, this.onboardings.rules()?.biller ?? {}];
    const said = new Map(report.fromContract.map((one) => [one.field, one.said]));
    const how = new Map(report.derived.map((one) => [one.field, one.how]));
    const lacks = new Map(report.missing.map((one) => [one.field, one]));
    return Object.keys(record).filter((key) => !ELSEWHERE.includes(key)).map((key): Setting => {
      const [mine, choices, missing, points] = [key in answers, rules[key]?.allowed ?? [], lacks.get(key), this.at(key).filter((point) => !this.lacks(point))];
      const from: Source = missing ? 'missing' : mine ? 'you' : points.length && !this.waits(points) ? 'seen' : said.has(key) ? 'contract' : how.has(key) || key === 'code' ? 'derived' : 'usual';
      const why = missing ? missing.why : mine ? '' : said.has(key) ? `Contract, ${said.get(key)}` : how.get(key) ?? rules[key]?.note ?? '';
      return { key, value: record[key], kind: kindOfValue(record[key] ?? rules[key]?.value, choices), from, why, mine, choices, points, ideas: Array.isArray(missing?.suggestion) ? missing.suggestion : [] };
    });
  });
  protected readonly cards = computed(() => {
    const [all, placed] = [this.fields(), new Set(CARDS.flatMap(([, keys]) => keys))];
    return CARDS.map(([name, keys]) => {
      const mine = keys.length ? keys.flatMap((key) => all.find((f) => f.key === key) ?? []) : all.filter((f) => !placed.has(f.key));
      // The code stands for these three already, and the APIs have the names.
      const quiet = (f: Setting) => !f.points.length && (f.from === 'usual' || (f.from === 'derived' && ['routeId', 'partnerForm', 'flows'].includes(f.key)));
      return { name, shown: mine.filter((f) => !quiet(f)), usual: mine.filter(quiet) };
    }).filter((card) => card.shown.length + card.usual.length);
  });
  protected shown(f: Setting) {
    return Array.isArray(f.value) ? f.value.join(', ') : f.value === null || f.value === undefined ? '' : String(f.value);
  }
  protected set(f: Setting, text: string) {
    this.fault.set(null);
    try {
      const value = f.key === 'channels' ? typedAs('words', text) : typedAs(f.kind, text);
      if (JSON.stringify(value) !== JSON.stringify(f.value)) void this.onboardings.answer(this.partner().id, f.key, value);
    } catch {
      this.fault.set({ key: f.key, why: 'This is no valid JSON, so it is not used.' });
    }
  }

  protected readonly forms = computed(() => (this.made().record['apis'] as Json[]).filter((api) => /^(?:LookupDetails|ProcessTxn)/.test(String(api['name']))).map((api) => ({ name: String(api['name']), fields: ((api['formMapping'] as { form?: { fields?: Field[] } } | undefined)?.form?.fields ?? []) })));
  protected origin(f: Field) {
    if (!f['requirePrevResData']) return f['showExpression'] === 'true' ? 'The customer' : 'Goes along with another field';
    const [from, where] = [String(f['prevFlowName']), String(f['prevResKeyHierarchy'])];
    if (f['prevResKeyType'] === 'Array') return `A list from ${from}, shown by ${f['prevResDisplayKey']}`;
    return where.endsWith('lookupRequest') ? `Asked in ${from}` : `The answer of ${from}, ${f['prevResKey']}`;
  }
  protected limitOf(which: string, text: string): Json {
    return { [which]: text.trim() === '' ? null : Number(text) };
  }
  protected field(api: string, field: Field, values: Json) {
    void this.onboardings.change(this.partner().id, Object.entries(values).map(([key, value]) => ({ path: ['apis', api, 'formMapping', 'form', 'fields', field.name, key], value })));
  }

  protected readonly calls = computed(() => (this.made().record['apis'] as Json[]).flatMap((api) => (api['apiMappings'] as Json[]).map((mapping) => {
    const pass = mapping['passthrough'] as (Json & { template: Json }) | null;
    return { api: String(api['name']), url: String(mapping['url'] ?? 'Backbone'), flow: String(pass?.template['flowName'] ?? mapping['partnerFlowName'] ?? '') };
  })));
  protected readonly route = computed<{ name: string; value: string; path?: string[] }[]>(() => {
    const route = this.made().record['route'] as Json & { predicates: { args: { pattern: string } }[]; filters: { name: string }[]; metadata: Json };
    return [
      { name: 'Path', value: route.predicates.map((one) => one.args.pattern).join(', ') }, { name: 'Filters', value: route.filters.map((one) => one.name).join(', ') },
      { name: 'Connect timeout (ms)', value: String(route.metadata['connect-timeout'] ?? ''), path: ['route', 'metadata', 'connect-timeout'] }, { name: 'Response timeout (ms)', value: String(route.metadata['response-timeout'] ?? ''), path: ['route', 'metadata', 'response-timeout'] },
    ];
  });
  protected async copy() {
    await navigator.clipboard?.writeText(this.asked().map((c, i) => `${i + 1}. ${c.why}`).join('\n')).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    }).catch(() => undefined);
  }
}
