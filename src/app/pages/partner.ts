import { Component, computed, inject, signal } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Operation, Partner, Preset } from '../core/models';
import { Nav } from '../core/nav';
import { Partners } from '../core/partners';
import { verdict } from '../core/text';
import { SIDES, Works } from '../core/works';
import { Icon } from '../ui/icon';

/** A document of a partner: every API in it, already built, with what it leaves open. */
@Component({
  selector: 'app-partner-page',
  imports: [Icon],
  template: `
    @if (partner(); as p) {
      <div class="page">
        <header>
          <div class="grow"><input #name class="h1" aria-label="Name of the partner" maxlength="60" [value]="p.partner" (change)="partners.rename(p.id, name.value.trim() || p.partner)" (keydown.enter)="name.blur()" /><p>{{ p.operations.length }} {{ p.operations.length === 1 ? 'API' : 'APIs' }} in {{ p.filename }}</p></div>
          <button class="ico" aria-label="Remove this document from my list" title="Remove from my list" (click)="partners.remove(p.id)"><app-icon name="trash" /></button>
        </header>
        @for (w of p.warnings; track w) { <div class="say warn"><app-icon name="alert" /><p>{{ w }}</p></div> }
        <ul>
          @for (o of p.operations; track o.id) {
            <li class="card">
              <div class="top">
                <div class="grow"><h2>{{ o.name }}</h2><p class="mono">{{ [o.method, o.url].join(' ') }}@if (o.page) { <span class="page-no">page {{ o.page }}</span> }</p></div>
                @if (partners.building() === o.id) { <span class="wait"><span class="spin"></span>Building</span> }
                @else if (o.preset) { <label>Filled from our <select [attr.aria-label]="'Our standard API for ' + o.name" (change)="$any($event.target).value ? partners.build(p.id, o.id, $any($event.target).value) : enter(p, o)">@for (s of choices(o); track s.id) { <option [value]="s.id" [selected]="s.id === o.preset">{{ s.name }}</option> }<option value="">None of these, I enter it</option></select></label> }
              </div>
              @if (o.plan?.evidence) { <blockquote>{{ o.plan!.evidence }}</blockquote> }
              @if (work(o); as w) {
                <a class="open" [href]="'#/t/' + w.id">@for (s of sides; track s) { @if (w.sides[s]; as d) { <span><b>{{ s === 'request' ? 'Request' : 'Response' }}</b> <span class="state" [class]="verdict(d.view).tone">{{ verdict(d.view).text }}</span></span> } @else if (works.asleep(w.id)) { <span><b>{{ s === 'request' ? 'Request' : 'Response' }}</b></span> } }<span class="grow"></span><span class="btn">Open</span></a>
              } @else if (o.skipped) {
                <div class="skip"><p>{{ o.skipped.reason }}</p>@if (partners.building() !== o.id) { <span>Build it anyway from our</span>@for (s of presets(); track s.id) { <button class="btn" (click)="partners.build(p.id, o.id, s.id)">{{ s.name }}</button> }<button class="btn" (click)="enter(p, o)">None of these, I enter it</button> }</div>
              } @else if (!o.preset && partners.building() !== o.id) {
                <div class="skip"><p>It is not clear which of our APIs this is.</p>@for (s of presets(); track s.id) { <button class="btn" (click)="partners.build(p.id, o.id, s.id)">{{ s.name }}</button> }<button class="btn" (click)="enter(p, o)">None of these, I enter it</button></div>
              }
              @if (o.problem) { <div class="say warn"><app-icon name="alert" /><p>{{ o.problem }}</p></div> }
              @if (o.review?.length) { <div class="asks"><h3>Ask the partner</h3><ul>@for (r of o.review; track $index) { <li [class.must]="r.blocking">{{ r.question }}</li> }</ul></div> }
              @if (o.warnings.length || o.headers.length) { <details><summary>More from the document</summary>@for (w of o.warnings; track w) { <p>{{ w }}</p> }@if (o.headers.length) { <p>Headers it expects: <span class="mono">{{ headers(o) }}</span>. They are set on the route or the template record, not in the template.</p> }</details> }
            </li>
          }
        </ul>
        @if (p.leftOut?.length) { <p class="muted">Not about the APIs, so left out: {{ p.leftOut!.join(', ') }}.</p> }
      </div>
    } @else { <div class="page"><h1>This document is not in your list any more</h1><p class="muted">Drop the file again to read it. <a class="link" href="#/">Go to the start page</a></p></div> }
  `,
  styles: `
    .page { display: grid; gap: 1rem; max-width: 66rem; align-content: start; } header { display: flex; align-items: start; gap: 1rem; } header p { color: var(--soft); margin-top: .125rem; } .h1 { display: block; width: min(100%, 40rem); font-size: 1.5rem; font-weight: 640; font-stretch: 112%; letter-spacing: -.018em; margin-left: -.5rem; padding: .0625rem .4375rem !important; border-color: transparent !important; background: none; } .h1:hover { border-color: var(--line-strong) !important; } .h1:focus { border-color: var(--ours) !important; }
    .page > ul { display: grid; gap: .75rem; } li.card { display: grid; gap: .75rem; padding: 1.125rem 1.25rem; } .top { display: flex; align-items: start; gap: 1rem; flex-wrap: wrap; } .top .mono { color: var(--muted); overflow-wrap: anywhere; } .page-no { margin-left: .75rem; } label { color: var(--soft); } select { padding: .125rem .375rem !important; border-color: transparent; background: none; color: var(--ours); font-weight: 560; } select:hover { border-color: var(--line-strong); } .wait { display: flex; align-items: center; gap: .5rem; color: var(--soft); }
    blockquote { margin: 0; padding-left: .875rem; border-left: 3px solid var(--theirs); color: var(--soft); overflow-wrap: anywhere; }
    .open { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem 1.75rem; padding: .625rem .625rem .625rem 1rem; border-radius: .75rem; background: var(--paper); color: inherit; text-decoration: none; } .open:hover { background: var(--hover); } .open b { font-weight: 600; margin-right: .5rem; } .skip { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; } .skip p { flex-basis: 100%; color: var(--soft); } .skip .btn { min-height: 2rem; }
    .asks { padding: .75rem 1rem; border-radius: .75rem; background: var(--warn-soft); } .asks li { padding: .1875rem 0 .1875rem 1rem; position: relative; } .asks li::before { content: ''; position: absolute; left: 0; top: .75rem; width: .375rem; height: .375rem; border-radius: 50%; background: var(--line-strong); } .asks .must::before { background: var(--warn); } summary { cursor: pointer; color: var(--soft); font-weight: 560; } details p { margin-top: .375rem; color: var(--soft); }
  `,
})
export class PartnerPage {
  private readonly api = inject(Api);
  private readonly nav = inject(Nav);
  protected readonly desk = inject(Desk);
  protected readonly partners = inject(Partners);
  protected readonly works = inject(Works);
  protected readonly sides = SIDES;
  protected readonly verdict = verdict;
  protected readonly presets = signal<Preset[]>([]);
  protected readonly partner = computed(() => this.partners.all().find((p) => p.id === this.nav.parts()[0]));

  constructor() {
    this.load();
  }
  protected work(o: Operation) {
    return this.works.all().find((w) => w.id === o.work);
  }
  protected choices(o: Operation) {
    return this.presets().length ? this.presets() : [{ id: o.preset!, name: o.preset!.replace(/([a-z])([A-Z])/g, '$1 $2') }];
  }
  /** To the form for a new template, with the samples of this API. There our own request and response can be entered. */
  protected enter(partner: Partner, o: Operation) {
    const said = (sample?: { payload: unknown } | null) => (!sample ? '' : typeof sample.payload === 'string' ? sample.payload : JSON.stringify(sample.payload, null, 2));
    this.works.seed.set({ partner: partner.partner, opco: partner.opco, request: said(o.request), response: said(o.response), failure: said(o.errorResponse) });
    this.nav.go('new', 'template');
  }
  protected load() {
    if (!this.presets().length) void this.api.presets().then((all) => this.presets.set(all)).catch(() => undefined);
  }
  protected headers(o: Operation) {
    return o.headers.map((h) => h.name).join(', ');
  }
}
