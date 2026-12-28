import { Component, computed, effect, inject, input, output, untracked } from '@angular/core';
import { Desk } from '../core/desk';
import { Json, Side } from '../core/models';
import { Partners, questionsOf } from '../core/partners';
import { Check, Proofs } from '../core/proofs';
import { verdict } from '../core/text';
import { shownUrl, SIDES, Work, Works } from '../core/works';
import { Icon } from './icon';
import { Settings } from './settings';

const METHODS = ['POST', 'GET', 'PUT', 'PATCH', 'DELETE'];
/** They have a place of their own at the top. */
const ABOVE = ['flowName', 'tenantId', 'url', 'httpMethod'];

/** https://partner.example/v1/pay as the domain and what stands behind it. An address without a domain is all path. */
export function cut(url: string): { domain: string; path: string } {
  const domain = url.match(/^https?:\/\/[^/?#]*/i)?.[0] ?? '';
  return { domain, path: url.slice(domain.length) };
}
/** Both together again. A domain is taken as people write it: without https:// or with a slash at its end. */
export function whole(domain: string, path: string): string {
  const site = domain.trim().replace(/\/+$/, '');
  const rest = path.trim();
  return (site && !/^[a-z][\w+.-]*:\/\//i.test(site) ? 'https://' : '') + site + (site && rest && !/^[/?#]/.test(rest) ? '/' : '') + rest;
}

/** The first page of a template: what it is called and where it goes, a way into both transformations with the state of their tests, and every other field of it. */
@Component({
  selector: 'app-details',
  imports: [Icon, Settings],
  template: `
    <section class="card flow" aria-label="Template details">
      <header><h2>Template details</h2>@if (work().says; as said) { <p>{{ said }}</p> }</header>
      <div class="row">
        <label for="set-flowName">Flow name</label>
        <div>
          @if (work().live) { <output id="set-flowName" class="mono">{{ work().live!.id }}</output> }
          @else {
            <input #flow id="set-flowName" class="mono" autocomplete="off" spellcheck="false" maxlength="120" [placeholder]="work().who ? 'Choose a country, and a name is suggested' : 'Name the partner above, and a name is suggested'" [value]="works.called(work())" (change)="rename(flow.value)" />
            @if (work().suggested; as s) {
              @if (s.name && !work().flow) { <p class="hint">{{ s.why }}.</p> }
              @if (others().length) { <p class="hint">Or: @for (o of others(); track o) { <button type="button" class="link mono" (click)="rename(o)">{{ o }}</button> }</p> }
            }
          }
        </div>
      </div>
      <div class="row">
        <label for="set-tenantId">Tenant ID</label>
        <div>
          @if (work().live) { <output id="set-tenantId"><span class="mono">{{ work().live!.tenantId || work().opco }}</span>&ngsp;&ngsp;{{ desk.country(work().opco) }}</output> }
          @else {
            <select #tenant id="set-tenantId" (change)="move(tenant.value)">
              @if (!work().opco) { <option value="" selected>Choose a country</option> }
              @if (own(); as t) { <option value="" selected>{{ t }}</option> }
              @for (o of desk.opcos(); track o.code) { <option [value]="o.code" [selected]="!own() && o.code === work().opco">{{ o.code }}, {{ o.name }}</option> }
            </select>
            @if (guessed()) { <p class="hint">The document is about {{ desk.country(work().opco) }}. Choose another country if it is for that one.</p> }
          }
        </div>
      </div>
      <div class="row">
        <label for="set-domain">Domain</label>
        <div>
          <input #domain id="set-domain" class="mono" autocomplete="off" spellcheck="false" placeholder="https://partner.example" [value]="site().domain" (change)="address(domain.value, site().path)" />
          @if (choices().length > 1) { <div class="tabs" role="group" aria-label="Domains in the document">@for (d of choices(); track d.url) { <button type="button" [attr.aria-pressed]="d.url === site().domain" [title]="d.url" (click)="address(d.url, site().path)">{{ d.label }}</button> }</div> }
          @if (dummy()) { <p class="hint warn">The document does not say the domain, so this is a dummy one. Enter the real one before you save.</p> }
          @else if (fromDocument()) { <p class="hint">From the document.</p> }
          @if (was(); as url) { <button type="button" class="link was" (click)="works.set(work(), 'url', url)">was {{ url }}</button> }
        </div>
      </div>
      <div class="row">
        <label for="set-path">Endpoint</label>
        <div class="pair">
          <select #method id="set-httpMethod" aria-label="HTTP method" (change)="works.set(work(), 'httpMethod', method.value)">@for (m of methods; track m) { <option [selected]="m === http()">{{ m }}</option> }</select>
          <input #path id="set-path" class="mono" autocomplete="off" spellcheck="false" placeholder="/v1/payments" [value]="site().path" (change)="address(site().domain, path.value)" />
        </div>
      </div>
      @if (questions().length) { <div class="asks"><h3>Ask the partner</h3><ul>@for (q of questions(); track $index) { <li>{{ q }}</li> }</ul></div> }
    </section>
    <div class="two">
      @for (s of sides; track s) {
        <section class="card side" [attr.aria-label]="name(s)">
          <button type="button" class="btn go" (click)="edit.emit(s)"><app-icon [name]="work().sides[s] ? 'code' : 'plus'" /><span>{{ work().sides[s] ? '' : 'Add the ' }}{{ name(s) }}</span><app-icon name="right" /></button>
          @if (work().sides[s]; as d) {
            <p class="about"><span>{{ d.view.source_format }} to {{ d.view.target_format }}</span>@if (d.view.rows.length) { <span>{{ d.view.rows.length }} {{ d.view.rows.length === 1 ? 'field' : 'fields' }}</span> }@if (state(s); as v) { <span class="state" [class]="v.tone">{{ v.text }}</span> }</p>
            @for (r of works.remarks(work(), s); track r.kind + r.field) { <button type="button" class="say warn remark" title="Look at it" (click)="look.emit(s)"><app-icon name="alert" /><span>{{ r.text }}</span></button> }
            @if (proofs.of(work(), s); as p) {
              <ul class="checks">@for (c of p.checks; track $index) { <li [class]="tone(c)"><app-icon [name]="c.ok === true ? 'check' : c.ok === false ? 'close' : 'info'" /><span>{{ c.name }}@if (c.said) {&ngsp;<small>{{ c.said }}</small> }</span></li> }</ul>
            } @else { <p class="muted none">{{ proofs.stale(work(), s) ? 'It changed after the last test, so test it again.' : proofs.needed(work()).includes(s) ? 'Not tested yet.' : 'It is as it is live.' }}</p> }
            <div class="foot"><button type="button" class="btn" [disabled]="proofs.busy(work(), s)" (click)="test.emit(s)">@if (proofs.busy(work(), s)) { <span class="spin"></span>Testing } @else { <app-icon name="play" />Test the {{ s }} }</button><button type="button" class="btn plain" (click)="bench.emit(s)">Try other inputs</button></div>
          } @else if (missing(s); as why) {
            <div class="say warn"><app-icon name="alert" /><p>{{ why }}</p></div>
            @if (operation()?.missing?.[s]) { <div class="foot"><button type="button" class="btn" [disabled]="!!partners.building()" (click)="partners.build(document()!.id, operation()!.id)">@if (partners.building()) { <span class="spin"></span> }Build it again</button></div> }
          } @else { <p class="muted none">{{ s === 'request' ? 'This template has no request yet.' : 'This template has no response yet.' }}</p> }
        </section>
      }
    </div>
    @if (record(); as r) {
      <section class="card rest" aria-label="Other fields of the flow template"><h2>Other fields</h2><app-settings [record]="r" [values]="values()" [fresh]="!work().live" [texts]="texts()" [skip]="above" (changed)="works.set(work(), $event.key, $event.value)" (open)="text.emit($event)" /></section>
    } @else { <ng-content /> }
  `,
  styles: `
    :host { display: grid; gap: .75rem; max-width: 76rem; width: 100%; } .flow, .rest { padding: 1.25rem 1.375rem 1.375rem; } header { margin-bottom: .75rem; } header p { margin-top: .125rem; color: var(--soft); max-width: 46rem; } .rest h2 { margin-bottom: .875rem; }
    .row { display: grid; grid-template-columns: minmax(8rem, 12rem) minmax(0, 42rem); gap: .25rem 1.25rem; padding: .625rem 0; border-top: 1px solid var(--line); } .row > label { padding-top: .4375rem; font-weight: 560; } .row > div { display: grid; justify-items: start; gap: .375rem; min-width: 0; } .row > div > input { width: 100%; } .row .pair { display: flex; gap: .5rem; } .pair input { flex: 1; } output { padding: .4375rem 0; overflow-wrap: anywhere; } .hint { color: var(--muted); font-size: .875rem; overflow-wrap: anywhere; } .hint.warn { color: var(--warn); } .hint .link { margin-right: .75rem; } .was { font-size: .8125rem; color: var(--muted); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .remark { width: 100%; text-align: left; } .remark:hover { filter: brightness(.98); } .asks { margin-top: .75rem; padding: .75rem 1rem; border-radius: .75rem; background: var(--warn-soft); } .asks ul { display: grid; gap: .25rem; margin-top: .25rem; list-style: disc; padding-left: 1.125rem; }
    .two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; } .side { display: flex; flex-direction: column; gap: .75rem; padding: 1.125rem 1.25rem; } .go { justify-content: start; min-height: 2.75rem; font-size: 1rem; font-weight: 620; } .go span { flex: 1; } .go app-icon:last-child { color: var(--muted); }
    .about { display: flex; flex-wrap: wrap; gap: .125rem 1rem; color: var(--soft); } .checks { display: grid; gap: .3125rem; } .checks li { display: flex; gap: .5rem; } .checks app-icon { flex: none; width: 1.0625rem; height: 1.0625rem; margin-top: .1875rem; color: var(--good); } .checks .bad app-icon { color: var(--bad); } .checks .warn app-icon { color: var(--warn); } .checks span { min-width: 0; overflow-wrap: anywhere; } .checks small { display: block; font-size: .875rem; color: var(--soft); } .checks .bad small { color: var(--bad); }
    .foot { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: auto; }
    @media (max-width: 720px) { .row { grid-template-columns: minmax(0, 1fr); } .row > label { padding: 0; } .two { grid-template-columns: minmax(0, 1fr); } }
  `,
})
export class Details {
  protected readonly desk = inject(Desk);
  protected readonly works = inject(Works);
  protected readonly proofs = inject(Proofs);
  protected readonly partners = inject(Partners);
  protected readonly sides = SIDES;
  protected readonly methods = METHODS;
  protected readonly above = ABOVE;
  readonly work = input.required<Work>();
  /** The record as it is live, or as a new one begins. null: it is not read yet, and what is projected says so. */
  readonly record = input.required<Json | null>();
  readonly values = input.required<Json>();
  readonly texts = input.required<Json>();
  /** Open a transformation, test it, or try it with other inputs. */
  readonly edit = output<Side>();
  readonly test = output<Side>();
  readonly bench = output<Side>();
  /** The fields of a side, where a remark can be settled. */
  readonly look = output<Side>();
  /** A template or a sample of the list below, where it is changed. */
  readonly text = output<string>();

  protected readonly site = computed(() => cut(this.work().sides.request?.view.url || !this.work().live ? shownUrl(this.work()) : String(this.work().settings?.['url'] ?? this.record()?.['url'] ?? this.work().url)));
  protected readonly http = computed(() => String((this.work().live ? (this.work().settings?.['httpMethod'] ?? this.record()?.['httpMethod']) : this.work().method) || 'POST'));
  /** A tenant that is no country, when someone set one in the JSON. */
  protected readonly own = computed(() => {
    const tenant = String(this.work().settings?.['tenantId'] ?? '');
    return tenant && tenant !== this.work().opco ? tenant : '';
  });
  protected readonly others = computed(() => {
    const { suggested, flow } = this.work();
    return suggested ? [suggested.name, ...suggested.others].filter((name) => name && name !== (flow ?? suggested.name)) : [];
  });
  private readonly document = computed(() => (this.work().partner && !this.work().live ? this.partners.find(this.work().partner!) : undefined));
  /** The API of the document that it was made from. */
  protected readonly operation = computed(() => this.document()?.operations.find((o) => o.work === this.work().id));
  /** Why a side is not there, '' when nobody asked for it. */
  protected missing(side: Side): string {
    const operation = this.operation();
    if (!operation || (operation.method === 'GET' && side === 'request')) return '';
    return operation.missing?.[side] ? `It could not be built. ${operation.missing[side]}` : operation[side] ? '' : `The document has no ${side} for this API. Paste a sample to add it, or ask the partner for one.`;
  }
  /** What the document leaves open about this API. */
  protected readonly questions = computed(() => {
    const operation = this.operation();
    return operation ? [...questionsOf(operation)].sort((a, b) => Number(b.blocking) - Number(a.blocking)).slice(0, 5).map((r) => r.question) : [];
  });
  /** The address of a live template, when it is another one now. */
  protected readonly was = computed(() => {
    const before = this.work().live ? (this.work().sides.request?.shown || String(this.work().record?.['url'] ?? '')) : '';
    return before && before !== whole(this.site().domain, this.site().path) ? before : '';
  });
  protected readonly choices = computed(() => (this.document()?.domains ?? []).slice(0, 4).map((d) => ({ url: cut(d.url).domain, label: d.label || cut(d.url).domain.replace(/^https?:\/\//, '') })).filter((d, i, all) => d.url && all.findIndex((o) => o.url === d.url) === i));
  protected readonly dummy = computed(() => !!this.work().dummy && cut(this.work().dummy!).domain === this.site().domain);
  protected readonly fromDocument = computed(() => this.choices().some((d) => d.url === this.site().domain));
  /** Nobody chose a country, and the document says one. */
  protected readonly guessed = computed(() => !!this.document() && !this.document()!.opco && !!this.work().opco && !this.desk.opco() && !this.own());

  constructor() {
    // A new template gets a name as soon as there is a partner and a country to make it from.
    effect(() => {
      const work = this.work();
      untracked(() => void this.works.suggest(work));
    });
  }

  protected name(side: Side) {
    return side === 'request' ? 'Request Transformation' : 'Response Transformation';
  }
  protected state(side: Side) {
    const found = verdict(this.work().sides[side]!.view);
    return found.tone === 'good' && this.works.remarks(this.work(), side).length ? { tone: 'warn', text: 'Worth a look' } : found;
  }
  protected tone(check: Check) {
    return check.ok === true ? 'good' : check.ok === false ? 'bad' : 'warn';
  }
  /** An empty name brings the suggestion back. */
  protected rename(name: string) {
    const [typed, work] = [name.trim(), this.work()];
    this.works.patch(work.id, { flow: typed && typed !== work.suggested?.name ? typed : undefined });
  }
  protected move(opco: string) {
    if (!opco) return;
    const { tenantId: _, ...rest } = this.work().settings ?? {};
    this.works.patch(this.work().id, { opco, settings: Object.keys(rest).length ? rest : undefined });
  }
  protected address(domain: string, path: string) {
    const url = whole(domain, path);
    if (url !== whole(this.site().domain, this.site().path)) void this.works.set(this.work(), 'url', url);
  }
}
