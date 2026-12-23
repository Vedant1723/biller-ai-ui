import { Component, computed, effect, inject, linkedSignal, signal, untracked } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { linkOf, show } from '../core/fields';
import { apiName, apiOf } from '../core/labels';
import { Found, Json, Kind } from '../core/models';
import { Nav } from '../core/nav';
import { NOUN, Records } from '../core/records';
import { Works } from '../core/works';
import { Connect } from '../ui/connect';
import { NewForm } from '../ui/form';
import { History } from '../ui/history';
import { Icon } from '../ui/icon';
import { Review } from '../ui/review';
import { SheetFields } from '../ui/sheet';

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, '');

/** A biller with everything that belongs to it, or one route or pass-through. */
@Component({
  selector: 'app-record-page',
  imports: [Connect, History, Icon, NewForm, Review, SheetFields],
  template: `
    @if (records.opened(); as o) {
      <div class="page" [class.slim]="o.fresh">
        <header>
          <div class="grow">
            <h1>{{ o.fresh ? 'New ' + noun[o.kind] : title() }}</h1>
            @if (!o.fresh) {
              <p>{{ first(noun[o.kind]) }} in {{ desk.country(o.opco) }}@switch (o.kind) {
                @case ('passthrough') {, on the route <a class="link" [href]="'#/route/' + o.opco + '/' + o.params.routeId">{{ o.params.routeId }}</a>}
                @case ('route') {. <a class="link" [href]="'#/passthrough/' + o.opco + '/' + o.params.id">Its pass-throughs</a>}
                @default { @if (title() !== o.params.id) {, <span class="mono">{{ o.params.id }}</span>} }
              }</p>
            }
          </div>
          @if (!o.fresh) { <button class="btn plain" title="Who changed it, and how it was before" (click)="past.set(true)"><app-icon name="clock" />History</button> }
          @if (on() !== null && !o.fresh) { <button class="power" role="switch" [attr.aria-checked]="on()" [attr.aria-label]="'Enabled'" (click)="flip()"><i></i>{{ on() ? 'Enabled' : 'Disabled' }}</button> }
        </header>
        @for (f of o.findings; track f.text) { <div class="say" [class]="f.level === 'info' ? '' : f.level"><app-icon [name]="f.level === 'info' ? 'info' : 'alert'" /><p>{{ f.text }}</p></div> }
        @for (p of o.problems; track p) { <div class="say warn"><app-icon name="alert" /><p>{{ p }}</p></div> }

        @if (o.kind === 'biller' && !o.fresh) {
          <section class="card">
            <div class="line"><h2 class="grow">What it calls</h2>@if (!linking()) { <button class="btn" (click)="linking.set(true)"><app-icon name="plus" />Connect an API</button> }</div>
            @if (linking()) { <app-connect class="linking" [near]="near()" (closed)="linking.set(false)" /> }
            <ul class="apis">
              @for (a of apis(); track $index) {
                <li [class.off]="a.off">
                  <div class="call"><b>{{ a.name }}</b>@if (a.fresh) { <span class="state warn">Not saved yet</span> } @else if (a.off) { <span class="state off">Disabled</span> }<span class="mono" [title]="a.address">{{ a.method }} {{ a.address }}</span></div>
                  <div class="links">
                    @if (a.flow) { <button class="btn" [title]="a.near ? 'Not linked in the biller. It was found by its name.' : 'The template of this API'" (click)="works.openLive(o.opco, a.flow, a.tenant)"><app-icon name="template" />{{ a.near ? 'Template' : a.flow }}</button> }
                    @if (a.at) { <button class="btn plain" [attr.aria-expanded]="shown() === a.at" (click)="toggle(a.at)">Pass-through<app-icon name="chevron" [style.rotate]="shown() === a.at ? '180deg' : null" /></button> }
                    @else if (a.lost) { <span class="state bad">Its pass-through does not exist</span> }
                    @if (a.fresh || a.lost || a.off) { <button class="ico s" [attr.aria-label]="'Take ' + a.name + ' off the biller'" title="Take it off the biller" (click)="records.disconnect(a.i)"><app-icon name="trash" /></button> }
                    @if (!a.fresh) { <button class="power s" role="switch" [attr.aria-checked]="!a.off" [attr.aria-label]="a.name" [title]="a.off ? 'Switch it on' : 'Switch it off'" (click)="records.set(0, ['apiMappings', a.i, 'status'], a.off ? 'ENABLED' : 'DISABLED')"><i></i></button> }
                  </div>
                  @if (a.at && shown() === a.at) { <div class="inside"><app-sheet [at]="a.at" /></div> }
                </li>
              } @empty { @if (!linking()) { <li class="muted">Nothing yet. Connect the pass-throughs of its route, or templates.</li> } }
            </ul>
            @if (others().length) {
              <div class="near"><p>Templates with its name that are not connected</p>
                <ul>@for (t of others(); track t.id + t.tenantId) { <li><button class="link" (click)="works.openLive(t.opco, t.id, t.tenantId)">{{ t.name }}</button>@if (apiOf(t.id); as api) { <button class="btn plain" [title]="'Use it for: ' + apiName(api)" (click)="records.connect(api, { partnerFlowName: t.id })">Connect</button> }</li> }</ul>
              </div>
            }
          </section>
          @if (route(); as r) {
            <section class="card">
              <div class="line"><h2>Route</h2><span class="mono grow">{{ show(o.sheets[r].body['routeId']) }}, {{ show(o.sheets[r].body['uri']) }}</span><button class="btn plain" [attr.aria-expanded]="shown() === r" (click)="toggle(r)">Settings<app-icon name="chevron" [style.rotate]="shown() === r ? '180deg' : null" /></button></div>
              @if (shown() === r) { <div class="inside"><app-sheet [at]="r" /></div> }
            </section>
          }
        }
        @if (o.fresh) {
          <section class="card form"><app-form [(all)]="all" /></section>
          @if (all()) { <section class="card pad"><h2>All settings</h2><app-sheet [at]="0" [whole]="true" /></section> }
        } @else { <section class="card pad"><h2>{{ o.kind === 'biller' ? 'Settings of the biller' : 'Settings' }}</h2><app-sheet [at]="0" /></section> }
      </div>
      @if (records.edits(); as n) {
        <div class="bar" role="region" aria-label="Changes"><p><b>{{ n }}</b> {{ n === 1 ? 'change is' : 'changes are' }} not saved</p><button class="btn plain" (click)="records.reset()">Undo {{ n === 1 ? 'it' : 'all' }}</button><button class="btn main" [disabled]="!!desk.busy()" (click)="records.review()">{{ desk.locked() ? 'Review' : 'Review and save' }}</button></div>
      }
      @if (past() && !o.fresh) { <app-history [kind]="o.kind" [opco]="o.opco" [params]="o.params" [name]="title()" (done)="past.set(false)" /> }
      @if (records.drafts()) { <app-review /> }
    } @else if (nav.page() === 'new' && !nav.parts()[1] && desk.status()) {
      <div class="page slim"><h1>New {{ asked() }}</h1><p class="muted">In which country?</p><div class="options">@for (c of desk.opcos(); track c.code) { <button class="btn" (click)="records.move(c.code)">{{ c.name }}</button> }</div></div>
    } @else if (!desk.busy() && desk.status()) {
      <div class="page"><h1>Nothing is open here</h1><p class="muted">It could not be read, or it does not exist. Search for it at the top, or <button class="link" (click)="again()">try again</button>.</p></div>
    }
  `,
  styles: `
    .page { display: grid; grid-template-columns: minmax(0, 1fr); gap: .875rem; max-width: 66rem; padding-bottom: 7rem; } header { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; margin-bottom: .375rem; } header p { color: var(--soft); margin-top: .1875rem; } .card { padding: 1.125rem 1.25rem; } h2 { margin-bottom: .25rem; } .slim { max-width: 46rem; } .form { padding: 1.5rem; } .options { display: flex; flex-wrap: wrap; gap: .5rem; }
    .power { display: inline-flex; align-items: center; gap: .625rem; font-weight: 600; } .power i { position: relative; width: 2.75rem; height: 1.5625rem; border-radius: 1rem; background: var(--line-strong); transition: background var(--quick); } .power i::after { content: ''; position: absolute; top: .1875rem; left: .1875rem; width: 1.1875rem; height: 1.1875rem; border-radius: 50%; background: var(--card); transition: translate var(--quick); } .power[aria-checked='true'] i { background: var(--good); } .power[aria-checked='true'] i::after { translate: 1.1875rem; }
    .apis li { padding: .75rem 0; display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .5rem 1rem; align-items: center; } .apis li + li { border-top: 1px solid var(--line); } .apis li:last-child { padding-bottom: 0; } .call { display: flex; flex-wrap: wrap; gap: .125rem .75rem; align-items: baseline; min-width: 0; } .call .mono { color: var(--muted); overflow-wrap: anywhere; } .off b { color: var(--muted); } .links { display: flex; align-items: center; gap: .375rem; flex-wrap: wrap; } .links .btn { min-height: 2rem; } .btn app-icon { transition: rotate var(--quick); }
    .near { margin-top: .875rem; padding-top: .75rem; border-top: 1px solid var(--line); } .near p { color: var(--muted); font-size: .875rem; margin-bottom: .25rem; } .near li { display: flex; align-items: center; gap: .5rem; min-height: 2rem; } .near .btn { min-height: 1.75rem; } .linking { display: block; margin: .75rem 0 .25rem; } .power.s i { width: 2.25rem; height: 1.3125rem; } .power.s i::after { width: .9375rem; height: .9375rem; } .power.s[aria-checked='true'] i::after { translate: .9375rem; } .inside { grid-column: 1 / -1; padding: .75rem 1rem; border-radius: .75rem; background: var(--paper); } .line { display: flex; align-items: center; gap: 1rem; } .line h2 { margin: 0; } .line .mono { color: var(--muted); overflow-wrap: anywhere; } .line .btn { min-height: 2rem; } .line + .inside { margin-top: .75rem; }
    .bar { position: fixed; z-index: 15; left: 50%; bottom: 1.25rem; translate: -50%; display: flex; align-items: center; gap: .5rem; padding: .5rem .5rem .5rem 1.125rem; border-radius: 1rem; background: var(--card); border: 1px solid var(--line-strong); box-shadow: var(--float); width: max-content; max-width: calc(100vw - 1.5rem); animation: appear var(--quick); } .bar p { margin-right: 1rem; }
    @media (max-width: 720px) { .form { padding: 1rem; } .apis li { grid-template-columns: 1fr; } .bar { width: calc(100vw - 1.5rem); } .bar p { flex: 1; margin: 0; } }
  `,
})
export class RecordPage {
  protected readonly desk = inject(Desk);
  protected readonly records = inject(Records);
  protected readonly works = inject(Works);
  protected readonly nav = inject(Nav);
  private readonly api = inject(Api);
  /** Every setting of a new record, for someone who needs more than the form asks for. */
  protected readonly all = signal(false);
  protected readonly noun = NOUN;
  protected readonly past = linkedSignal<string, boolean>({ source: () => this.nav.parts().join(), computation: () => false });
  /** What is about to be created, while its country is not known. */
  protected readonly asked = computed(() => NOUN[this.nav.parts()[0] as Kind] ?? 'record');
  protected readonly apiName = apiName;
  protected readonly apiOf = apiOf;
  protected readonly show = show;
  /** The sheet that is unfolded: a pass-through, or the route. */
  private readonly address = computed(() => this.nav.parts().join());
  protected readonly shown = linkedSignal<string, number>({ source: this.address, computation: () => 0 });
  protected readonly title = computed(() => {
    const o = this.records.opened()!;
    return show(o.sheets[0]?.body['name']) || show(o.sheets[0]?.body['routeId']) || o.params.id || 'No name yet';
  });
  protected readonly route = computed(() => Math.max(0, this.records.opened()!.sheets.findIndex((s) => s.kind === 'route')));

  private readonly biller = computed(() => {
    const o = this.records.opened();
    return o && !o.fresh ? [o.kind, o.opco, o.params.id] : ['', '', ''];
  }, { equal: (a, b) => a.join() === b.join() });
  /** Templates of this country that have the code of the biller in their name. Few billers say which templates are theirs. */
  protected readonly near = signal<Found[]>([]);
  /** The form for another API of the biller is open. */
  protected readonly linking = linkedSignal<string, boolean>({ source: this.address, computation: () => false });
  protected readonly others = computed(() => {
    const linked = this.apis().map((a) => a.flow);
    return this.near().filter((t) => !linked.includes(t.id)).slice(0, 12);
  });
  /** The APIs in the order of a payment, each with its address and its template. */
  protected readonly apis = computed(() => {
    const o = this.records.opened()!;
    const body = o.sheets[0].body;
    const order = Object.values((body['flowSeq'] ?? {}) as Json).map(String);
    const flows = [...new Set([...order, ...((body['flows'] ?? []) as string[]), 'LookupDetails', 'ProcessTxn', 'TxnStatus'])];
    const saved = new Set(((o.sheets[0].record['apiMappings'] ?? []) as Json[]).filter((m) => m && typeof m === 'object').map(linkOf));
    const rank = (name: string) => (flows.includes(name) ? flows.indexOf(name) : 99);
    return ((body['apiMappings'] ?? []) as Json[])
      .map((m, i) => ({ m, i }))
      .filter(({ m }) => m && typeof m === 'object')
      .map(({ m, i }) => {
        const at = o.sheets.findIndex((s) => s.kind === 'passthrough' && s.params.id === m['passthroughId']);
        const pass = at > 0 ? o.sheets[at].body : null;
        const flow = show(m['partnerFlowName']);
        const near = flow ? undefined : this.near().find((t) => plain(t.id).replace(plain(o.params.id), '') === plain(show(m['apiName'])));
        return { api: show(m['apiName']), name: apiName(show(m['apiName'])), i, fresh: m['id'] === undefined && !saved.has(linkOf(m)), seq: Number(m['seq'] ?? 0), off: m['status'] === 'DISABLED', flow: flow || near?.id || '', tenant: near?.tenantId ?? '', near: !!near, at: Math.max(0, at), lost: !!m['passthroughId'] && at < 0 && !o.problems.length, method: show(pass?.['method']) || '', address: pass ? show(pass['domain']) + show(pass['apiUrl']) : show(m['url']) };
      })
      .sort((a, b) => rank(a.api) - rank(b.api) || a.seq - b.seq);
  });

  constructor() {
    effect((undo) => {
      // Once per biller, and not again with every value that is typed.
      const [kind, opco, id] = this.biller();
      this.near.set([]);
      if (kind !== 'biller' || !id) return;
      let gone = false;
      undo(() => (gone = true));
      this.api.find(id, opco, 'template').then((found) => gone || this.near.set(found.items.filter((t) => plain(t.id).includes(plain(id))))).catch(() => undefined);
    });
    effect(() => {
      const [page, parts, ready] = [this.nav.page(), this.nav.parts(), !!this.desk.status()];
      if (ready && page === 'new')
        return untracked(() => {
          const now = this.records.opened();
          if (!parts[1]) this.records.opened.set(null);
          // A new one that was opened by its address, a reload, or Back.
          else if (!now?.fresh || now.kind !== parts[0] || now.opco !== parts[1]) void this.records.create(parts[0] as Kind, parts[1]);
        });
      if (!ready || !['biller', 'route', 'passthrough'].includes(page)) return;
      untracked(() => void this.records.load(page as Kind, parts[0], page === 'passthrough' ? { routeId: parts[1], id: parts[2] } : { id: parts[1] }));
    });
  }
  protected again() {
    const [page, parts] = [this.nav.page(), this.nav.parts()];
    if (page === 'new') return void this.records.create(parts[0] as Kind, parts[1]);
    void this.records.load(page as Kind, parts[0], page === 'passthrough' ? { routeId: parts[1], id: parts[2] } : { id: parts[1] }, true);
  }
  protected toggle(at: number) {
    this.shown.update((now) => (now === at ? 0 : at));
  }
  protected first(word: string) {
    return word[0].toUpperCase() + word.slice(1);
  }

  /** Is it switched on? null: this kind has no switch. */
  protected readonly on = computed(() => {
    const body = this.records.opened()!.sheets[0].body;
    if (typeof body['status'] === 'string' && /^(?:ENABLED|DISABLED)$/.test(body['status'])) return body['status'] === 'ENABLED';
    const key = this.key();
    return key ? body[key] === true : null;
  });
  private key() {
    const { kind, sheets } = this.records.opened()!;
    const key = kind === 'route' ? 'active' : kind === 'passthrough' ? 'valid' : '';
    return key && typeof sheets[0].body[key] === 'boolean' ? key : '';
  }
  protected flip() {
    const key = this.key();
    this.records.set(0, [key || 'status'], key ? !this.on() : this.on() ? 'DISABLED' : 'ENABLED');
  }
}
