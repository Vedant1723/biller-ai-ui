import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Json, OnboardingRecord, Partner, Point } from '../core/models';
import { asksPartner, keyOf, Onboardings } from '../core/onboardings';
import { nice } from '../core/labels';
import { Icon } from './icon';

type Tab = 'todo' | 'biller' | 'forms' | 'route';
const TABS: [Tab, string][] = [['todo', 'To do'], ['biller', 'Biller'], ['forms', 'Forms'], ['route', 'Route and account']];
/** They have places of their own on the page, or the platform fills them in. */
const ELSEWHERE = ['apis', 'route', 'account', 'schedule', 'metadata', 'tenantId', 'createdDate', 'lastModifiedBy', 'lastModifiedDate'];
interface Setting { key: string; value: unknown; kind: 'yes' | 'pick' | 'words' | 'json' | 'number' | 'text'; from: string; group: string; mine: boolean; choices: string[] }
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

/** Everything that was mapped besides the templates: what is missing, what has to be confirmed, the fields of the biller, the forms, the route and the account. */
@Component({
  selector: 'app-onboard-details',
  imports: [Icon],
  template: `
    <div class="tabs" role="tablist" aria-label="Details">@for (t of tabs; track t[0]) { <button role="tab" [attr.aria-selected]="tab() === t[0]" (click)="tab.set(t[0])">{{ t[1] }}@if (t[0] === 'todo' && count(); as n) { <span class="count">{{ n }}</span> }</button> }</div>
    @switch (tab()) {
      @case ('todo') {
        @if (!missing().length && !confirm().length) { <div class="say good"><app-icon name="check" /><p>Nothing is missing.</p></div> }
        @if (missing().length) {
          <section class="card"><header><h2>Missing</h2><p class="muted">The contract does not say it.</p></header>
            <ul>@for (m of missing(); track key(m)) {
              <li [class.done]="seen(m)">
                <div class="grow"><b>{{ named(m.field) }}</b><p>{{ m.why }}</p></div>
                @if (fills(m.field)) {
                  @if (m.suggestion?.length) { <select [attr.aria-label]="named(m.field)" (change)="fill(m.field, $any($event.target).value)"><option value="" disabled selected>Choose</option>@for (s of m.suggestion; track s) { <option>{{ s }}</option> }</select> }
                  <input #box [attr.aria-label]="'Enter ' + named(m.field)" [placeholder]="m.suggestion?.length ? 'or enter another one' : 'Enter it'" (change)="box.value.trim() && fill(m.field, box.value)" (keydown.enter)="box.blur()" />
                } @else if (m.field.startsWith('api:')) { <button class="btn" (click)="apis.emit()">Give it a name</button><button class="btn" (click)="onboardings.answer(partner().id, m.field, null)">Leave it out</button> }
                @else { <label class="tick"><input type="checkbox" [checked]="seen(m)" (change)="onboardings.see(partner().id, [m], $any($event.target).checked)" />I will add it outside of here</label> }
              </li>
            }</ul></section>
        }
        @if (confirm().length) {
          <section class="card"><header><h2>Please confirm</h2><p class="muted">There is a value, and it needs your eye.</p><span class="grow"></span>@if (waiting().length > 1) { <button class="btn" (click)="onboardings.see(partner().id, waiting(), true)">All of them are right</button> }</header>
            <ul>@for (c of confirm(); track key(c)) {
              <li [class.done]="seen(c)">
                <div class="grow"><b>{{ named(c.field) }}</b><p>{{ c.why }}</p>@if (c.value !== undefined) { <p class="mono now">{{ text(c.value) }}</p> }</div>
                @if (place(c.field); as t) { <button class="link" (click)="tab.set(t)">Change it</button> }
                <label class="tick"><input type="checkbox" [checked]="seen(c)" (change)="onboardings.see(partner().id, [c], $any($event.target).checked)" />It is right</label>
              </li>
            }</ul></section>
        }
        @if (asked().length) {
          <section class="card"><header><h2>Ask the partner</h2><p class="muted">It does not hold you up.</p><span class="grow"></span><button class="btn" (click)="copy()">{{ copied() ? 'Copied' : 'Copy them' }}</button></header>
            <ul>@for (c of asked(); track key(c)) { <li><p>{{ c.why }}</p></li> }</ul></section>
        }
        @if (made().report.later.length) {
          <section class="card"><header><h2>Skipped for now</h2><p class="muted">The partner wants it, and it is not in the JSON yet.</p></header>
            <ul>@for (l of made().report.later; track l.field) { <li><div class="grow"><b>{{ named(l.field) }}</b><p>{{ l.why }}</p></div></li> }</ul></section>
        }
        @if (made().report.notUsed.length) { <p class="muted">The contract also gives these, and the biller has no field for them: {{ made().report.notUsed.join(', ') }}.</p> }
      }
      @case ('biller') {
        @for (g of groups(); track g.name) {
          <details class="card" [open]="g.open"><summary><h2>{{ g.name }}</h2><p class="muted">{{ g.about }}</p></summary>
            <div class="fields">
              @for (f of g.fields; track f.key) {
                <div class="field" [class.mine]="f.mine"><label [attr.for]="'ob-' + f.key">{{ nice(f.key) }}<small class="mono">{{ f.key }}</small></label>
                  <div>
                    @switch (f.kind) {
                      @case ('yes') { <select [id]="'ob-' + f.key" (change)="set(f, $any($event.target).value)"><option value="true" [selected]="f.value === true">Yes</option><option value="false" [selected]="f.value === false">No</option></select> }
                      @case ('pick') { <select [id]="'ob-' + f.key" (change)="set(f, $any($event.target).value)">@if (!f.value) { <option value="" selected disabled>Choose</option> }@for (c of f.choices; track c) { <option [selected]="c === f.value">{{ c }}</option> }</select> }
                      @case ('json') { <textarea #area class="mono" [rows]="lines(f.value)" spellcheck="false" [id]="'ob-' + f.key" [value]="json(f.value)" (change)="set(f, area.value)"></textarea> }
                      @default { <input #box [type]="f.kind === 'number' ? 'number' : 'text'" autocomplete="off" spellcheck="false" [id]="'ob-' + f.key" [placeholder]="f.kind === 'words' ? 'none, or several with commas' : 'not set'" [value]="shown(f)" (change)="set(f, box.value)" (keydown.enter)="box.blur()" /> }
                    }
                    <p class="from" [class.bad]="fault()?.key === f.key">{{ fault()?.key === f.key ? fault()!.why : f.from }}@if (f.mine) { <button class="link" (click)="onboardings.answer(partner().id, f.key, undefined)">Undo</button> }</p>
                  </div></div>
              }
            </div></details>
        }
      }
      @case ('forms') {
        <p class="muted">What the customer sees and gives at each step.</p>
        @for (a of forms(); track a.name) {
          <section class="card"><header><h2>{{ a.name }}</h2>@if (!a.fields.length) { <p class="muted">Nothing is asked here.</p> }</header>
            @if (a.fields.length) {
              <div class="wide-table"><table>
                <thead><tr><th>Field</th><th>Label</th><th>Value comes from</th><th>Shown</th><th>Required</th><th>Minimum</th><th>Maximum</th></tr></thead>
                <tbody>@for (f of a.fields; track f.name) {
                  <tr>
                    <td><b>{{ f.name }}</b><small class="mono">{{ f['parentHierarchy'] }}</small></td>
                    <td><input #label [attr.aria-label]="'Label of ' + f.name" [value]="f.label" (change)="field(a.name, f, { label: label.value.trim() || f.label, hint: label.value.trim() || f.label })" (keydown.enter)="label.blur()" /></td>
                    <td>{{ origin(f) }}</td>
                    <td><input type="checkbox" [attr.aria-label]="f.name + ' is shown'" [checked]="f['showExpression'] === 'true'" (change)="field(a.name, f, { showExpression: $any($event.target).checked ? 'true' : 'false', visible: $any($event.target).checked })" /></td>
                    <td><input type="checkbox" [attr.aria-label]="f.name + ' is required'" [checked]="f['mandatory']" (change)="field(a.name, f, { mandatory: $any($event.target).checked })" /></td>
                    @for (m of limits; track m) { <td><input #limit type="number" class="limit" [attr.aria-label]="(m === 'fieldMin' ? 'Minimum of ' : 'Maximum of ') + f.name" [value]="f[m] ?? ''" (change)="field(a.name, f, limitOf(m, limit.value))" (keydown.enter)="limit.blur()" /></td> }
                  </tr>
                }</tbody></table></div>
            }</section>
        }
      }
      @case ('route') {
        <section class="card"><header><h2>Calls</h2><p class="muted">From our API to the pass-through, its template and the partner.</p></header>
          <div class="wide-table"><table>
            <thead><tr><th>API</th><th>Our address</th><th>Flow template</th><th>Partner</th></tr></thead>
            <tbody>@for (c of calls(); track c.flow) { <tr><td><b>{{ c.api }}</b></td><td class="mono">{{ c.url }}</td><td class="mono">{{ c.flow }}</td><td class="mono">{{ c.method }} {{ c.partner }}</td></tr> }</tbody></table></div></section>
        <section class="card"><header><h2>Route</h2></header>
          <div class="fields">
            @for (r of route(); track r.name) { <div class="field"><label [attr.for]="r.path ? 'ob-r-' + r.name : null">{{ r.name }}</label><div>@if (r.path) { <input #box class="mono" [id]="'ob-r-' + r.name" [value]="r.value" (change)="onboardings.change(partner().id, [{ path: r.path, value: box.value.trim() || undefined }])" (keydown.enter)="box.blur()" /> } @else { <output class="mono">{{ r.value || 'not set' }}</output> }</div></div> }
          </div></section>
        <section class="card"><header><h2>Settlement account</h2></header>
          <div class="fields">@for (r of account(); track r[0]) { <div class="field"><span>{{ r[0] }}</span><output class="mono">{{ r[1] || 'not set' }}</output></div> }</div></section>
        <p class="muted">Everything else can be changed in the JSON in the next step.</p>
      }
    }
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; } .tabs { justify-self: start; } .count { min-width: 1.25rem; padding: 0 .375rem; border-radius: .75rem; background: var(--warn-soft); color: var(--warn); font-size: .8125rem; text-align: center; }
    header, summary { display: flex; align-items: baseline; flex-wrap: wrap; gap: .25rem 1rem; padding: .875rem 1.25rem; } header .btn { align-self: center; }
    summary { cursor: pointer; } summary::before { content: '›'; color: var(--muted); font-size: 1.25rem; line-height: 1; transition: rotate var(--quick); } [open] > summary::before { rotate: 90deg; }
    li { display: flex; align-items: center; flex-wrap: wrap; gap: .375rem 1.25rem; padding: .75rem 1.25rem; border-top: 1px solid var(--line); } li .grow { flex-basis: 20rem; } li p { color: var(--soft); overflow-wrap: anywhere; } li b { font-weight: 600; } li.done b, li.done p { color: var(--muted); } li > input { width: 14rem; } .now { color: var(--ink) !important; } .tick { display: flex; align-items: center; gap: .5rem; white-space: nowrap; }
    .fields { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 30rem), 1fr)); gap: 0 2.5rem; padding: 0 1.25rem 1rem; } .field { display: grid; grid-template-columns: 13rem minmax(0, 1fr); gap: 1rem; padding: .625rem 0; border-top: 1px solid var(--line); } .field > :first-child { padding-top: .25rem; color: var(--soft); overflow-wrap: anywhere; } .field small { display: block; color: var(--muted); font-size: .75rem; } .field :is(input, select, textarea) { width: 100%; } .field output { display: block; padding-top: .25rem; overflow-wrap: anywhere; } .from { margin-top: .25rem; font-size: .8125rem; color: var(--muted); overflow-wrap: anywhere; } .from.bad { color: var(--bad); } .from .link { margin-left: .5rem; }
    .wide-table { overflow-x: auto; padding: 0 1.25rem 1rem; } table { width: 100%; border-collapse: collapse; } th { text-align: left; font-weight: 500; color: var(--soft); white-space: nowrap; } th, td { padding: .5rem 1rem .5rem 0; border-top: 1px solid var(--line); vertical-align: middle; } td b { font-weight: 600; } td small { display: block; color: var(--muted); font-size: .75rem; } td.mono { overflow-wrap: anywhere; min-width: 10rem; } td input:not([type='checkbox']) { width: 100%; min-width: 9rem; } td .limit { min-width: 5rem !important; width: 6rem !important; }
    @media (max-width: 720px) { .field { grid-template-columns: minmax(0, 1fr); gap: .25rem; } li > input, li > select { width: 100%; } }
  `,
})
export class OnboardDetails {
  protected readonly onboardings = inject(Onboardings);
  readonly partner = input.required<Partner>();
  readonly made = input.required<OnboardingRecord>();
  /** Back to the APIs, to give one of them a name. */
  readonly apis = output<void>();
  protected readonly tabs = TABS;
  protected readonly limits = ['fieldMin', 'fieldMax'];
  protected readonly key = keyOf;
  protected readonly nice = nice;
  protected readonly tab = signal<Tab>('todo');
  protected readonly missing = computed(() => this.made().report.missing);
  protected readonly confirm = computed(() => this.made().report.confirm.filter((point) => !asksPartner(point)));
  protected readonly asked = computed(() => this.made().report.confirm.filter(asksPartner));
  protected readonly waiting = computed(() => this.onboardings.open(this.partner(), this.made()).confirm);
  protected readonly count = computed(() => this.waiting().length + this.onboardings.open(this.partner(), this.made()).missing.length);
  protected readonly fault = signal<{ key: string; why: string } | null>(null);
  protected readonly copied = signal(false);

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
  protected fill(field: string, text: string) {
    const rule = this.onboardings.rules()?.biller[field];
    void this.onboardings.answer(this.partner().id, field, field === 'channels' ? typedAs('words', text) : typedAs(kindOfValue(rule?.value), text));
  }
  /** Where on this page a point can be changed. */
  protected place(field: string): Tab | null {
    if (field === 'forms' || /^apis\.[^.]+\.form/.test(field)) return 'forms';
    return field.startsWith('route') ? 'route' : this.fills(field) ? 'biller' : null;
  }

  protected readonly groups = computed(() => {
    const { record, report } = this.made();
    const [answers, rules] = [this.onboardings.of(this.partner()).answers, this.onboardings.rules()?.biller ?? {}];
    const said = new Map(report.fromContract.map((one) => [one.field, one.said]));
    const how = new Map(report.derived.map((one) => [one.field, one.how]));
    const lacks = new Set(report.missing.map((one) => one.field));
    const all = Object.keys(record).filter((key) => !ELSEWHERE.includes(key)).map((key): Setting => {
      const [mine, choices] = [key in answers, rules[key]?.allowed ?? []];
      const group = lacks.has(key) ? 'lacks' : mine || said.has(key) || how.has(key) || key === 'code' ? 'known' : 'usual';
      const from = mine ? 'You entered it.' : said.has(key) ? `Contract, ${said.get(key)}` : how.get(key) ?? (group === 'lacks' ? 'The contract does not say it.' : rules[key]?.note ?? '');
      return { key, value: record[key], kind: kindOfValue(record[key], choices), from, group, mine, choices };
    });
    const groups: [string, string, string][] = [['lacks', 'Missing', 'Enter these to go on.'], ['known', 'From the contract', 'Taken from it, worked out from it, or entered by you.'], ['usual', 'Usual values', 'The same for every biller, because the contract says nothing else. Open them to have a look.']];
    return groups.map(([id, name, about]) => ({ name, about, open: id !== 'usual', fields: all.filter((f) => f.group === id) })).filter((g) => g.fields.length);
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
    return { api: String(api['name']), url: String(mapping['url'] ?? 'Backbone'), flow: String(pass?.template['flowName'] ?? mapping['partnerFlowName'] ?? ''), method: String(pass?.template['httpMethod'] ?? ''), partner: pass ? `${pass['domain'] ?? ''}${pass['apiUrl'] ?? ''}` : '' };
  })));
  protected readonly route = computed<{ name: string; value: string; path?: string[] }[]>(() => {
    const route = this.made().record['route'] as Json & { predicates: { args: { pattern: string } }[]; filters: { name: string }[]; metadata: Json };
    return [
      { name: 'Path', value: route.predicates.map((one) => one.args.pattern).join(', ') }, { name: 'Domain of the partner', value: String(route['uri'] ?? ''), path: ['route', 'uri'] }, { name: 'Filters', value: route.filters.map((one) => one.name).join(', ') },
      { name: 'Connect timeout (ms)', value: String(route.metadata['connect-timeout'] ?? ''), path: ['route', 'metadata', 'connect-timeout'] }, { name: 'Response timeout (ms)', value: String(route.metadata['response-timeout'] ?? ''), path: ['route', 'metadata', 'response-timeout'] },
    ];
  });
  protected readonly account = computed<[string, string][]>(() => {
    const account = (this.made().record['account'] as Json[])[0] ?? {};
    const details = (account['details'] ?? {}) as Json;
    return [['Address', String(account['address'] ?? '')], ['Type', [account['addressType'], account['accountType']].filter(Boolean).join(', ')], ['MSISDN', String(details['msisdn'] ?? '')], ['Nickname', String(details['nickName'] ?? '')], ['Bank product code', String(details['bankProductCode'] ?? '')]];
  });

  protected async copy() {
    await navigator.clipboard?.writeText(this.asked().map((c, i) => `${i + 1}. ${c.why}`).join('\n')).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    }).catch(() => undefined);
  }
}
