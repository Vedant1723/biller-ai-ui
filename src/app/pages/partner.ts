import { Component, computed, inject, signal } from '@angular/core';
import { Api, OWN } from '../core/api';
import { Desk } from '../core/desk';
import { Operation, Partner, Preset, ReviewItem, Question } from '../core/models';
import { Nav } from '../core/nav';
import { addressOf, baseOf, fits, kinds, outcomeOf, own as withoutTemplate, Partners, questionsOf, said, tidy } from '../core/partners';
import { verdict } from '../core/text';
import { SIDES, Works } from '../core/works';
import { Icon } from '../ui/icon';
import { Theirs } from '../ui/theirs';

/** From this many APIs on they can be searched, and the ones that fit ours come first. */
const MANY = 12;
const AT_ONCE = 30;
const QUESTIONS = 6;
type Kind = 'all' | 'ours' | 'own';

/** A document of a partner: every API in it. Those that fit our standard APIs are built, the others show the partner's own request and response. */
const TOPICS: Record<string, string> = {
  amount_unit: 'Unit of the amount', currency: 'Currency', date_format: 'Dates', timezone: 'Time zone', msisdn_format: 'Phone number', authentication: 'Authentication',
  duplicate_handling: 'The same reference twice', timeout_retry: 'Time-out and trying again', pending_status: 'Pending payments', reversal: 'Reversal',
};
/** “for all 12 APIs”, “for Bill Payment and Buy Token”. */
export function aboutWhich({ operations }: Question, all: number): string {
  if (operations.length === all && all > 1) return `for all ${all} APIs`;
  return operations.length > 3 ? `for ${operations.length} APIs, such as ${operations[0]}` : `for ${[operations.slice(0, -1).join(', '), operations.at(-1)].filter(Boolean).join(' and ')}`;
}

@Component({
  selector: 'app-partner-page',
  imports: [Icon, Theirs],
  template: `
    @if (partner(); as p) {
      <div class="page">
        <header>
          <div class="grow"><input #name class="h1" aria-label="Name of the partner" maxlength="60" [value]="p.partner" (change)="partners.rename(p.id, name.value.trim() || p.partner)" (keydown.enter)="name.blur()" /><p>{{ summary() }}</p></div>
          @if (partners.waiting(); as left) { <span class="wait"><span class="spin"></span>{{ left === 1 ? 'Building' : 'Building, ' + left + ' to go' }}</span>@if (left > 1) { <button class="btn" (click)="partners.waiting.set(0)">Stop</button> } }
          @else if (!open() && left() > 1) { <button class="btn" (click)="partners.buildOwn(p.id)">Generate the other {{ left() }}</button> }
          @else if (open()) { <button class="btn" (click)="partners.buildRest(p.id)">{{ open() === 1 ? 'Build the one that is left' : 'Build the other ' + open() }}</button> }
          <a class="btn" [href]="'#/onboard/' + p.id" title="Verify every API and every detail, and get the onboarding JSON"><app-icon name="contract" />Onboard this partner</a>
          <button class="ico" aria-label="Remove this document from my list" title="Remove from my list" (click)="partners.remove(p.id)"><app-icon name="trash" /></button>
        </header>
        @if (base(); as now) {
          <div class="where" [class.dummy]="dummies()"><label for="p-base">Domain of the partner</label>
            @if ((p.domains?.length ?? 0) > 1) { <div class="tabs" role="group" aria-label="Domains in the document">@for (d of p.domains!.slice(0, 4); track d.url) { <button [attr.aria-pressed]="tidy(d.url) === now" [title]="d.url" (click)="partners.rebase(p.id, d.url)">{{ d.label || host(d.url) }}</button> }</div> }
            <input #domain id="p-base" class="mono" spellcheck="false" autocomplete="off" [value]="now" (change)="move(p, domain)" (keydown.enter)="domain.blur()" />
            <p>{{ dummies() ? 'The document does not say it, so this is a dummy one. Enter the real one and every API gets it.' : (p.base ? '' : 'From the document. ') + (others() ? others() + ' of the APIs below ' + (others() === 1 ? 'is' : 'are') + ' at another address.' : 'Every API below has it.') }}</p></div>
        }
        @for (w of p.warnings; track $index) { <div class="say warn"><app-icon name="alert" /><p>{{ w }}</p></div> }
        @if (p.questions?.length) {
          <details class="left"><summary>{{ p.questions!.length === 1 ? 'One question' : p.questions!.length + ' questions' }} for the partner that the document leaves open</summary>
            <ul>@for (q of p.questions; track q.topic) { <li>{{ q.question }} <span class="muted">{{ about(q, p.operations.length) }}</span></li> }</ul>
            <button class="btn" (click)="copy(p)">{{ copied() ? 'Copied' : 'Copy them' }}</button></details>
        }
        @if (p.operations.length > many || (ours() && own() && p.operations.length > 4)) {
          <div class="find">
            @if (p.operations.length > many) { <input #find type="search" aria-label="Find an API in this document" placeholder="Find an API" [value]="wanted()" (input)="wanted.set(find.value); most.set(atOnce)" /> }
            @if (ours() && own()) { <div class="tabs" role="group" aria-label="Which APIs to show">@for (k of kinds; track k[0]) { <button [attr.aria-pressed]="kind() === k[0]" (click)="kind.set(k[0]); most.set(atOnce)">{{ k[1] }} {{ k[0] === 'all' ? p.operations.length : k[0] === 'ours' ? ours() : own() }}</button> }</div> }
          </div>
        }
        <ul>
          @for (o of shown(); track o.id) {
            <li class="card">
              <div class="top">
                <div class="grow"><h2>{{ o.name }}</h2>@if (o.method || o.url || o.page || type(o)) { <p class="mono">@if (type(o); as t) { <span class="type" title="The type of the partner’s messages">{{ t }}</span> }{{ [o.method, o.url].join(' ') }}@if (o.dummyUrl) { <span class="state warn" [title]="o.addressNote">dummy address</span> }@if (o.page) { <span class="page-no">page {{ o.page }}</span> }</p> }</div>
                @if (partners.building() === o.id) { <span class="wait"><span class="spin"></span>Building</span> }
                @else if (fits(o)) { <label>Filled from our <select [attr.aria-label]="'Our standard API for ' + o.name" (change)="partners.choose(p.id, o.id, $any($event.target).value || null)">@for (s of choices(o); track s.id) { <option [value]="s.id" [selected]="s.id === o.preset">{{ s.name }}</option> }<option value="">None of these</option></select></label> }
              </div>
              @if (o.addressNote && !o.dummyUrl) { <p class="why">{{ o.addressNote }}</p> }
              @if (quote(o); as q) { <blockquote>{{ q }}</blockquote> }
              @if (outcomeOf(o); as how) { <p class="why" [title]="o.outcome!.evidence">{{ how }}</p> }
              @if (fits(o)) {
                @if (basis(o); as b) { <p class="why">{{ b }}</p> }
                @if (work(o); as w) {
                  <a class="open" [href]="'#/t/' + w.id">@for (s of sides; track s) { @if (w.sides[s]; as d) { <span><b>{{ s === 'request' ? 'Request' : 'Response' }}</b> <span class="state" [class]="verdict(d.view).tone">{{ verdict(d.view).text }}</span></span> } @else if (works.asleep(w.id)) { <span><b>{{ s === 'request' ? 'Request' : 'Response' }}</b></span> } }<span class="grow"></span><span class="btn">Open</span></a>
                } @else if (partners.building() !== o.id && !partners.waiting()) { <div><button class="btn" (click)="partners.build(p.id, o.id)">{{ o.problem ? 'Try again' : 'Build it' }}</button></div> }
              } @else {
                <p class="why">{{ why(o) }}</p>
                <app-theirs [operation]="o" />
                <div class="ways">
                  @if (o.request || o.response) { <button class="btn main" [disabled]="!!partners.building()" (click)="partners.build(p.id, o.id, OWN)">Generate its templates</button> }
                  @if (o.skipped?.suggestion; as id) { <button class="btn" (click)="partners.choose(p.id, o.id, id)">It is our {{ named(id) }}</button> }
                  <button class="btn" (click)="enter(p, o)">Start from an empty one</button>
                  <label class="btn plain">Fill it from one of ours<app-icon name="chevron" /><select [attr.aria-label]="'One of our standard APIs for ' + o.name" (change)="partners.choose(p.id, o.id, $any($event.target).value)"><option value="" disabled selected></option>@for (s of presets(); track s.id) { <option [value]="s.id">{{ s.name }}</option> }</select></label>
                </div>
              }
              @if (o.problem) { <div class="say warn"><app-icon name="alert" /><p>{{ o.problem }}</p></div> }
              @if (questionsOf(o); as open) { @if (open.length) { <div class="asks"><h3>Ask the partner</h3><ul>@for (r of asked(o, open); track $index) { <li [class.must]="r.blocking">{{ r.question }}</li> }</ul>@if (open.length > questions && !all().has(o.id)) { <button class="link" (click)="showAll(o.id)">{{ open.length - questions }} more</button> }</div> } }
              @if (o.warnings.length || o.headers.length || o.plan?.authentication || o.facts?.length) { <details><summary>More from the document</summary>@for (f of o.facts; track f.topic) { @if (f.conflicts) { <p>{{ topic(f.topic) }}: it says different things. @for (c of f.conflicts; track $index) { “{{ c.quote }}”{{ c.page ? ' (page ' + c.page + ')' : '' }}{{ $last ? '.' : ' and ' }} }</p> } @else { <p>{{ topic(f.topic) }}: “{{ f.quote }}”{{ f.page ? ' (page ' + f.page + ')' : '' }}</p> } }@for (w of o.warnings; track $index) { <p>{{ w }}</p> }@if (o.headers.length) { <p>Headers it expects: <span class="mono">{{ headers(o) }}</span>. They are set on the route or the template record, not in the template.</p> }@if (!stated(o, 'authentication') && o.plan?.authentication; as login) { <p>Login: {{ login }}</p> }</details> }
            </li>
          } @empty { <li class="muted">No API in this document is called “{{ wanted() }}”.</li> }
        </ul>
        @if (found().length > most()) { <div><button class="btn" (click)="most.set(most() + 2 * atOnce)">Show more, {{ found().length - most() }} are left</button></div> }
        @if (leftOut(); as l) { <p class="muted">Not about the APIs, so left out: {{ l }}.</p> }
      </div>
    } @else { <div class="page"><h1>This document is not in your list any more</h1><p class="muted">Drop the file again to read it. <a class="link" href="#/">Go to the start page</a></p></div> }
  `,
  styles: `
    .left { padding: .75rem 1rem; border: 1px solid var(--line); border-radius: .75rem; } .left summary { cursor: pointer; font-weight: 560; } .left ul { display: grid; gap: .5rem; margin: .75rem 0; } .left li { overflow-wrap: anywhere; }
    .page { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; max-width: 66rem; align-content: start; } header { display: flex; align-items: start; flex-wrap: wrap; gap: .5rem 1rem; } header p { color: var(--soft); margin-top: .125rem; } header .grow { flex-basis: 16rem; } .h1 { display: block; width: min(100%, 40rem); font-size: 1.5rem; font-weight: 640; font-stretch: 112%; letter-spacing: -.018em; margin-left: -.5rem; padding: .0625rem .4375rem !important; border-color: transparent !important; background: none; } .h1:hover { border-color: var(--line-strong) !important; } .h1:focus { border-color: var(--ours) !important; }
    .find { display: flex; flex-wrap: wrap; align-items: center; gap: .625rem 1rem; } .find input { flex: 0 1 20rem; } .page > ul { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; } li.card { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; padding: 1.125rem 1.25rem; } .top { display: flex; align-items: start; gap: .25rem 1rem; flex-wrap: wrap; } .top .grow { flex-basis: 18rem; } .top .mono { color: var(--muted); overflow-wrap: anywhere; } .page-no { margin-left: .75rem; } .type { margin-right: .75rem; font-weight: 560; color: var(--theirs); } .top label { color: var(--soft); } .top select { padding: .125rem .375rem !important; border-color: transparent; background: none; color: var(--ours); font-weight: 560; } .top select:hover { border-color: var(--line-strong); } .wait { display: flex; align-items: center; gap: .5rem; min-height: 2.25rem; color: var(--soft); } .top .wait { min-height: 0; }
    .where { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem .75rem; } .where label { font-weight: 560; } .where input { flex: 0 1 24rem; min-width: 12rem; } .where p { color: var(--soft); flex: 1 1 14rem; } .where.dummy { padding: .75rem 1rem; border-radius: .75rem; background: var(--warn-soft); } .top .state { margin-left: .75rem; }
    blockquote { margin: 0; padding-left: .875rem; border-left: 3px solid var(--theirs); color: var(--soft); overflow-wrap: anywhere; } .why { color: var(--soft); }
    .open { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem 1.75rem; padding: .625rem .625rem .625rem 1rem; border-radius: .75rem; background: var(--paper); color: inherit; text-decoration: none; } .open:hover { background: var(--hover); } .open b { font-weight: 600; margin-right: .5rem; }
    .ways { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; } .ways .btn { min-height: 2rem; } .ways label { position: relative; } .ways label:focus-within { outline: 2px solid var(--ours); } .ways select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; font-size: 1rem; }
    .asks { padding: .75rem 1rem; border-radius: .75rem; background: var(--warn-soft); } .asks li { padding: .1875rem 0 .1875rem 1rem; position: relative; overflow-wrap: anywhere; } .asks li::before { content: ''; position: absolute; left: 0; top: .75rem; width: .375rem; height: .375rem; border-radius: 50%; background: var(--line-strong); } .asks .must::before { background: var(--warn); } .asks .link { margin: .25rem 0 0 1rem; } summary { cursor: pointer; color: var(--soft); font-weight: 560; } details p { margin-top: .375rem; color: var(--soft); overflow-wrap: anywhere; }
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
  protected readonly fits = fits;
  protected readonly type = kinds;
  protected readonly questionsOf = questionsOf;
  protected readonly outcomeOf = outcomeOf;
  protected readonly many = MANY;
  protected readonly atOnce = AT_ONCE;
  protected readonly OWN = OWN;
  /** Those that none of our standard APIs fits, and that have no template yet. */
  protected readonly left = computed(() => (this.partner() ? withoutTemplate(this.partner()!).length : 0));
  protected readonly questions = QUESTIONS;
  protected readonly kinds: [Kind, string][] = [['all', 'All'], ['ours', 'From our standard APIs'], ['own', 'Their own']];
  protected readonly presets = signal<Preset[]>([]);
  protected readonly wanted = signal('');
  protected readonly kind = signal<Kind>('all');
  protected readonly most = signal(AT_ONCE);
  /** APIs whose questions are all shown. */
  protected readonly all = signal<ReadonlySet<string>>(new Set());
  protected readonly partner = computed(() => this.partners.all().find((p) => p.id === this.nav.parts()[0]));
  protected readonly ours = computed(() => this.partner()?.operations.filter(fits).length ?? 0);
  protected readonly own = computed(() => (this.partner()?.operations.length ?? 0) - this.ours());
  /** Those that fit one of ours and wait for someone to build them. */
  protected readonly open = computed(() => this.partner()?.operations.filter((o) => fits(o) && !o.work && !o.problem).length ?? 0);
  protected readonly summary = computed(() => {
    const [ours, own] = [this.ours(), this.own()];
    const all = `${ours + own} ${ours + own === 1 ? 'API' : 'APIs'} in ${this.partner()!.filename}.`;
    if (!own) return all;
    const theirs = own === 1 ? 'does something else and shows the partner’s own request and response' : 'do something else and show the partner’s own request and response';
    return `${all} ${ours ? `${ours} ${ours === 1 ? 'fits' : 'fit'} our standard APIs, ${own} ${theirs}.` : `None of them fits our standard APIs, so ${own === 1 ? 'it shows' : 'they show'} the partner’s own request and response.`}`;
  });
  protected readonly found = computed(() => {
    const [all, kind, words] = [this.partner()?.operations ?? [], this.kind(), this.wanted().toLowerCase().split(/\s+/).filter(Boolean)];
    const some = all.filter((o) => (kind === 'all' || fits(o) === (kind === 'ours')) && words.every((w) => `${o.name} ${o.method} ${o.url}`.toLowerCase().includes(w)));
    return all.length > MANY ? [...some.filter(fits), ...some.filter((o) => !fits(o))] : some;
  });
  protected readonly shown = computed(() => this.found().slice(0, this.most()));
  protected readonly leftOut = computed(() => {
    const names = this.partner()?.leftOut ?? [];
    return names.slice(0, 12).join(', ') + (names.length > 12 ? ` and ${names.length - 12} more` : '');
  });

  constructor() {
    this.load();
  }
  protected work(o: Operation) {
    return this.works.all().find((w) => w.id === o.work);
  }
  protected named(id: string) {
    return this.presets().find((s) => s.id === id)?.name ?? id.replace(/([a-z])([A-Z])/g, '$1 $2');
  }
  protected choices(o: Operation) {
    const all = this.presets().length ? this.presets() : [{ id: o.preset!, name: this.named(o.preset!) }];
    return o.preset === OWN ? [{ id: OWN, name: 'proposal for this API' }, ...all.filter((s) => s.id !== OWN)] : all;
  }
  /** What the document says the API does. The name alone, which stands above already, is no such thing. */
  protected quote(o: Operation) {
    const words = o.plan?.evidence || o.skipped?.evidence || '';
    return words && words !== o.name && (!o.plan?.basis || o.plan.basis.includes('description') || o.plan.basis.includes('learned')) ? words : '';
  }
  /** How it was recognised, when the document does not say what it does. */
  protected basis(o: Operation) {
    const basis = o.preset === o.planPreset ? (o.plan?.basis ?? []) : [];
    if (basis.includes('learned')) return 'Read the way it was chosen here before.';
    if (!basis.length || basis.includes('description')) return '';
    const from = basis.map((b) => ({ name: 'its name', fields: 'its fields', address: 'its address' })[b]).filter(Boolean);
    return `The document does not say what it does. ${from.length ? `This is from ${from.join(' and ')}, so check that it is right.` : ''}`.trim();
  }
  protected why(o: Operation) {
    const reason = o.skipped?.reason ?? 'It is not clear which of our APIs this is.';
    return o.skipped?.suggestion ? `${reason} It could be our ${this.named(o.skipped.suggestion)}.` : reason;
  }
  protected asked(o: Operation, open: ReviewItem[]) {
    return this.all().has(o.id) ? open : [...open].sort((a, b) => Number(b.blocking) - Number(a.blocking)).slice(0, QUESTIONS);
  }
  protected showAll(id: string) {
    this.all.update((all) => new Set(all).add(id));
  }
  /** Whether the document says something about it, which is shown with its page. */
  protected stated(o: Operation, topic: string) {
    return !!o.facts?.some((f) => f.topic === topic);
  }
  /** For which of the APIs something is asked. */
  protected about(q: Question, all: number) {
    return aboutWhich(q, all);
  }
  protected topic(name: string) {
    return TOPICS[name] ?? name;
  }
  protected readonly copied = signal(false);
  /** The questions as a text for an e-mail to the partner. */
  protected async copy(p: Partner) {
    const text = (p.questions ?? []).map((q, i) => `${i + 1}. ${q.question} (${aboutWhich(q, p.operations.length)})`).join('\n');
    await navigator.clipboard?.writeText(text).then(() => {
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 2000);
    }).catch(() => undefined);
  }
  protected readonly tidy = tidy;
  /** Nothing when the APIs are not at one place. */
  protected readonly base = computed(() => (this.partner() ? baseOf(this.partner()!) : ''));
  protected readonly dummies = computed(() => !!this.partner()?.operations.some((o) => o.dummyUrl));
  /** APIs that the document puts somewhere else. */
  protected readonly others = computed(() => this.partner()?.operations.filter((o) => !o.url.startsWith(this.base())).length ?? 0);
  protected host(url: string) {
    return url.replace(/^https?:\/\//i, '');
  }
  protected move(partner: Partner, box: HTMLInputElement) {
    if (tidy(box.value)) this.partners.rebase(partner.id, box.value);
    else this.desk.say('This is no domain. Write it like https://api.partner.com.', 'bad');
    box.value = this.base();
  }
  /** To the form for a new template, with the samples of this API. There our own request and response can be entered. */
  protected enter(partner: Partner, o: Operation) {
    this.works.seed.set({ partner: partner.partner, opco: partner.opco, request: said(o.request), response: said(o.response), failure: said(o.errorResponse), url: addressOf(o), method: o.method, ...(o.dummyUrl ? { dummy: addressOf(o) } : {}) });
    this.nav.go('new', 'template');
  }
  protected load() {
    if (!this.presets().length) void this.api.presets().then((all) => this.presets.set(all)).catch(() => undefined);
  }
  protected headers(o: Operation) {
    return o.headers.map((h) => h.name).join(', ');
  }
}
