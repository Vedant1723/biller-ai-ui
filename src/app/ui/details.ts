import { NgTemplateOutlet } from '@angular/common';
import { Component, computed, effect, inject, input, output, untracked } from '@angular/core';
import { Desk } from '../core/desk';
import { Json, Side } from '../core/models';
import { DOCUMENTS, Partners, questionsOf } from '../core/partners';
import { Proofs } from '../core/proofs';
import { verdict } from '../core/text';
import { shownUrl, SIDES, Work, Works } from '../core/works';
import { Icon } from './icon';
import { Settings, TEXTS } from './settings';
import { NAMES, Transforms } from './transformation';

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

/** The fields that stand in the form, and those that belong to one of the four transformations. Everything else is listed below them. */
const FORM = ['application', 'namespace', 'connectionType', 'downstreamName', 'status', 'serviceNames', 'connectionDetails'];
const TEXT = ['headerTemplate', 'requestTransformationType', 'responseTransformationType', ...Object.keys(TEXTS)];

/** The flow template as in Control Room: its fields, the contract it comes from, and a way into its four transformations with the state of their tests. */
@Component({
  selector: 'app-details',
  imports: [Icon, NgTemplateOutlet, Settings],
  template: `
    <ng-template #one let-key><app-settings [record]="record()!" [values]="values()" [fresh]="!work().live" [only]="[key]" (changed)="works.set(work(), $event.key, $event.value)" /></ng-template>
    @if (record()) { <div class="tags"><ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: 'application' }" /></div> }
    @if (record()) { <section class="card" aria-label="Name space"><div class="grid"><ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: 'namespace' }" /></div></section> }
    <section class="card" aria-label="Flow template">
      <div class="grid">
        <div class="mat">
          <label for="set-flowName">Flow Name *</label>
          @if (work().live) { <output id="set-flowName">{{ work().live!.id }}</output> }
          @else {
            <input #flow id="set-flowName" autocomplete="off" spellcheck="false" maxlength="120" [placeholder]="work().who ? 'Choose a country, and a name is suggested' : 'Name the partner above, and a name is suggested'" [value]="works.called(work())" (change)="rename(flow.value)" />
            @if (work().suggested; as s) {
              @if (s.name && !work().flow) { <p class="hint">{{ s.why }}.</p> }
              @if (others().length) { <p class="hint">Or: @for (o of others(); track o) { <button type="button" class="link" (click)="rename(o)">{{ o }}</button> }</p> }
            }
          }
        </div>
        @if (record()) { <ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: 'connectionType' }" /> }
        <div class="mat">
          <label for="set-domain">Domain *</label>
          <input #domain id="set-domain" autocomplete="off" spellcheck="false" placeholder="https://partner.example" [value]="site().domain" (change)="address(domain.value, site().path)" />
          @if (choices().length > 1) { <div class="tabs" role="group" aria-label="Domains in the document">@for (d of choices(); track d.url) { <button type="button" [attr.aria-pressed]="d.url === site().domain" [title]="d.url" (click)="address(d.url, site().path)">{{ d.label }}</button> }</div> }
          @if (dummy()) { <p class="hint warn">The document does not say the domain, so this is a dummy one. Enter the real one before you save.</p> }
          @else if (fromDocument()) { <p class="hint">From the document.</p> }
          @if (was(); as url) { <button type="button" class="link was" (click)="works.set(work(), 'url', url)">was {{ url }}</button> }
        </div>
        @if (record()) { <ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: 'downstreamName' }" /> }
        <div class="mat">
          <label for="set-httpMethod">HTTP Method *</label>
          <select #method id="set-httpMethod" (change)="works.set(work(), 'httpMethod', method.value)">@for (m of methods; track m) { <option [selected]="m === http()">{{ m }}</option> }</select>
        </div>
        @if (record()) { <ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: 'status' }" /> }
        <div class="mat">
          <label for="set-tenantId">OPCO *</label>
          @if (work().live) { <output id="set-tenantId">{{ desk.country(work().opco) }}@if ((work().live!.tenantId || work().opco) !== work().opco) {, {{ work().live!.tenantId }}}</output> }
          @else {
            <select #tenant id="set-tenantId" (change)="move(tenant.value)">
              @if (!work().opco) { <option value="" selected>Choose a country</option> }
              @if (own(); as t) { <option value="" selected>{{ t }}</option> }
              @for (o of desk.opcos(); track o.code) { <option [value]="o.code" [selected]="!own() && o.code === work().opco">{{ o.name }}</option> }
            </select>
            @if (guessed()) { <p class="hint">The document is about {{ desk.country(work().opco) }}. Choose another country if it is for that one.</p> }
          }
        </div>
        @if (record()) { <ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: 'serviceNames' }" /> }
        <div class="mat">
          <label for="set-path">Endpoint</label>
          <input #path id="set-path" autocomplete="off" spellcheck="false" placeholder="/v1/payments" [value]="site().path" (change)="address(site().domain, path.value)" />
        </div>
      </div>
    </section>
    @if (record()) { <section class="card" aria-label="Connection details"><h2>Connection Details</h2><ng-container [ngTemplateOutlet]="one" [ngTemplateOutletContext]="{ $implicit: 'connectionDetails' }" /></section> }

    <section class="card steps" aria-label="Contracts and transformation templates">
      <div class="step">
        <b class="no"><app-icon [name]="document() ? 'edit' : 'upload'" /></b>
        <div>
          <h3>Upload API Contracts</h3>
          @if (document(); as d) { <p>From <a class="link" [href]="'#/partner/' + d.id">{{ d.filename }}</a>@if (operation()?.page; as page) {, page {{ page }}}@if (work().says; as said) {. {{ said }}}</p> }
          @if (questions().length) { <div class="asks"><h4>Ask the partner</h4><ul>@for (q of questions(); track $index) { <li>{{ q }}</li> }</ul></div> }
          <button type="button" class="btn contract" [disabled]="!!desk.busy()" (click)="file.click()"><app-icon name="upload" />{{ document() ? 'Upload another contract' : 'Upload a contract' }}</button>
          <input #file type="file" class="sr" tabindex="-1" aria-hidden="true" multiple [accept]="accepts" (change)="take(file.files); file.value = ''" />
        </div>
      </div>
      <div class="step">
        <b class="no">2</b>
        <div>
          <h3>Configure Transformation Templates</h3>
          <div class="go">@for (k of kinds; track k) { <button type="button" class="btn" [class.main]="has(k)" (click)="edit.emit(k)">Edit {{ names[k] }}</button> }</div>
          @for (s of sides; track s) {
            @if (work().sides[s]; as d) {
              <div class="about" [attr.aria-label]="names[s]" role="group">
                <p><b>{{ s === 'request' ? 'Request' : 'Response' }}</b><span>{{ d.view.source_format }} to {{ d.view.target_format }}</span>@if (state(s); as v) { @if (v.tone === 'good') { <span class="state good">{{ v.text }}</span> } @else { <button type="button" class="state look" [class]="v.tone" title="Look at it" (click)="look.emit(s)">{{ v.text }}</button> } }
                  @if (proofs.busy(work(), s)) { <span class="wait"><span class="spin"></span>Testing</span> }
                  @else if (proofs.of(work(), s); as p) { <span class="state" [class]="p.ok ? 'good' : 'bad'">{{ p.ok ? 'Tests passed' : 'Tests failed' }}</span> }
                  @else if (proofs.needed(work()).includes(s)) { <span class="muted">{{ proofs.stale(work(), s) ? 'Changed since it was tested' : 'Not tested yet' }}</span> }</p>
                @for (r of works.remarks(work(), s); track r.kind + r.field) { <button type="button" class="say warn remark" title="Look at it" (click)="look.emit(s)"><app-icon name="alert" /><span>{{ r.text }}</span></button> }
                @if (proofs.of(work(), s); as p) { @if (!p.ok) { <ul class="checks">@for (c of p.checks; track $index) { @if (c.ok === false) { <li><app-icon name="close" /><span>{{ c.name }}@if (c.said) {: {{ c.said }}}</span></li> } }</ul> } }
              </div>
            } @else if (missing(s); as why) {
              <div class="say warn"><app-icon name="alert" /><p>{{ why }}</p>@if (operation()?.missing?.[s]) { <button type="button" class="btn" [disabled]="!!partners.building()" (click)="partners.build(document()!.id, operation()!.id)">@if (partners.building()) { <span class="spin"></span> }Build it again</button> }</div>
            }
          }
        </div>
      </div>
    </section>
    @if (record(); as r) {
      <details class="card rest"><summary>Other fields</summary><app-settings [record]="r" [values]="values()" [fresh]="!work().live" [texts]="{}" [skip]="skip" (changed)="works.set(work(), $event.key, $event.value)" /></details>
    } @else { <ng-content /> }
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; } .card { padding: 1rem 1.25rem 1.25rem; } .tags { max-width: 50rem; padding: 0 .25rem; }
    .grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 1rem 2.5rem; align-items: start; } .mat { display: grid; justify-items: start; min-width: 0; } .mat > :is(input, select, output) { width: 100%; min-height: 2.0625rem; padding: .375rem .125rem; } label { color: var(--muted); font-size: .75rem; } output { border-bottom: 1px dotted var(--line-strong); color: var(--muted); overflow-wrap: anywhere; }
    .hint { margin-top: .25rem; color: var(--muted); font-size: .8125rem; overflow-wrap: anywhere; } .hint.warn { color: var(--warn); } .hint .link { margin-right: .75rem; } .was { margin-top: .25rem; font-size: .8125rem; color: var(--muted); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    /* The two steps, one below the other, with a line between them. */
    .step { position: relative; display: grid; grid-template-columns: 1.625rem minmax(0, 1fr); gap: .875rem; } .step + .step { margin-top: 1.5rem; } .step:first-child::before { content: ''; position: absolute; left: .75rem; top: 2.125rem; bottom: -1.125rem; border-left: 1px solid var(--line-strong); } .no { display: grid; place-items: center; width: 1.625rem; height: 1.625rem; border-radius: 50%; background: #283593; color: #fff; font-size: .8125rem; font-weight: 500; } .no app-icon { width: .9375rem; height: .9375rem; } .step > div { display: grid; justify-items: start; gap: .625rem; min-width: 0; } .step h3 { padding-top: .1875rem; } .step p { color: var(--soft); overflow-wrap: anywhere; }
    .go { display: flex; flex-wrap: wrap; gap: .5rem; } .about { display: grid; gap: .5rem; width: 100%; } .about > p { display: flex; flex-wrap: wrap; gap: .125rem 1.25rem; } .about b { min-width: 4.5rem; font-weight: 500; color: var(--ink); } .look:hover { text-decoration: underline; } .wait { display: flex; align-items: center; gap: .5rem; } .remark { width: 100%; max-width: 60rem; text-align: left; } .remark:hover { filter: brightness(.98); } .say { align-items: center; } .checks { display: grid; gap: .25rem; color: var(--bad); } .checks li { display: flex; gap: .5rem; overflow-wrap: anywhere; } .checks app-icon { width: 1rem; height: 1rem; margin-top: .125rem; }
    .asks { width: 100%; max-width: 60rem; padding: .625rem .875rem; border-radius: var(--round); background: var(--warn-soft); } .asks h4 { margin: 0; font-weight: 500; font-size: .875rem; } .asks ul { display: grid; gap: .25rem; margin-top: .25rem; list-style: disc; padding-left: 1.125rem; }
    .rest { padding: 0; } summary { padding: .875rem 1.25rem; font: 400 1.0625rem/1.4 var(--head); cursor: pointer; } .rest app-settings { padding: .25rem 1.25rem 1.25rem; }
    @media (max-width: 1080px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } } @media (max-width: 720px) { .grid { grid-template-columns: minmax(0, 1fr); } .card { padding-inline: .875rem; } .rest { padding: 0; } .go .btn { flex: 1 1 100%; } }
  `,
})
export class Details {
  protected readonly desk = inject(Desk);
  protected readonly works = inject(Works);
  protected readonly proofs = inject(Proofs);
  protected readonly partners = inject(Partners);
  protected readonly sides = SIDES;
  protected readonly methods = METHODS;
  protected readonly skip = [...ABOVE, ...FORM, ...TEXT];
  protected readonly names = NAMES;
  protected readonly kinds: Transforms[] = ['request', 'response', 'url', 'header'];
  protected readonly accepts = DOCUMENTS;
  readonly work = input.required<Work>();
  /** The record as it is live, or as a new one begins. null: it is not read yet, and what is projected says so. */
  readonly record = input.required<Json | null>();
  readonly values = input.required<Json>();
  /** Open one of its transformations. */
  readonly edit = output<Transforms>();
  /** The fields of a side, where a remark can be settled. */
  readonly look = output<Side>();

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
  protected readonly document = computed(() => (this.work().partner && !this.work().live ? this.partners.find(this.work().partner!) : undefined));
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

  /** Is there something in this transformation? */
  protected has(kind: Transforms): boolean {
    const work = this.work();
    if (kind === 'url') return !!shownUrl(work);
    if (kind === 'header') return !!String(work.settings?.['headerTemplate'] ?? work.record?.['headerTemplate'] ?? '').trim();
    return !!work.sides[kind];
  }
  protected take(files: FileList | null) {
    if (files?.length) void this.partners.readAll(Array.from(files));
  }
  protected state(side: Side) {
    const found = verdict(this.work().sides[side]!.view);
    return found.tone === 'good' && this.works.remarks(this.work(), side).length ? { tone: 'warn', text: 'Worth a look' } : found;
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
