import { Component, computed, effect, ElementRef, inject, linkedSignal, model, signal, untracked } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { getAt, show } from '../core/fields';
import { apiOf } from '../core/labels';
import { Choices } from '../core/models';
import { compose } from '../core/naming';
import { NOUN, Records } from '../core/records';
import { Icon } from './icon';
import { Locked } from './locked';

/** What a pass-through does, and how it is called in its name. */
const DOES: [string, string][] = [['process-txn', 'Pay'], ['lookup-details', 'Look up a customer or a bill'], ['txn-status', 'Ask for the status of a payment'], ['reverse-txn', 'Reverse a payment'], ['', 'Something else']];
const PATHS: [RegExp, string][] = [[/status|requery/i, 'txn-status'], [/revers|refund|cancel/i, 'reverse-txn'], [/look-?up|enquir|inquir|detail|validat|verif|(?:customer|bill|account)s?$/i, 'lookup-details'], [/pay|purchas|process|charge|debit|vend|transact|topup|recharge/i, 'process-txn']];
/** What a path says about that. Its end says most: /payments/status is no payment, and /bills/pay is one. */
export function doesOf(path: string): string {
  for (const part of path.split(/[?#]/)[0].split('/').filter(Boolean).reverse()) for (const [words, does] of PATHS) if (words.test(part)) return does;
  return 'process-txn';
}

/** A new biller, route or pass-through: only what has to be known, filled in as far as it can be worked out. Everything else is one click away. */
@Component({
  selector: 'app-form',
  imports: [Icon, Locked],
  template: `
    @if (records.opened(); as o) {
      <form (submit)="$event.preventDefault(); done()" novalidate>
        <app-locked />
        <div class="row"><label for="new-country">Country</label><div><select #country id="new-country" (change)="records.move(country.value)">@for (c of desk.opcos(); track c.code) { <option [value]="c.code" [selected]="c.code === o.opco">{{ c.name }}</option> }</select></div></div>
        @if (o.kind !== 'passthrough') {
          <div class="row"><label for="new-name">{{ o.kind === 'biller' ? 'Name' : 'Partner' }}</label><div><input #name id="new-name" autocomplete="off" spellcheck="false" placeholder="Kilima Power" [value]="said()" [attr.aria-invalid]="lacks('name')" (input)="call(name.value)" />@if (lacks('name')) { <p class="bad">Give it a name.</p> } @else { <p>{{ o.kind === 'biller' ? 'What customers see.' : 'The route ID is made from it.' }}</p> }</div></div>
        }
        @switch (o.kind) {
          @case ('biller') {
            <div class="row"><label for="new-code">Code</label><div><input #code id="new-code" class="mono" autocomplete="off" spellcheck="false" [placeholder]="'kilima-power-' + o.opco.toLowerCase()" [value]="text('code')" [attr.aria-invalid]="taken() || lacks('code')" (input)="own.set(true); set('code', code.value.trim())" />
              @if (taken()) { <p class="bad">There is a biller with this code already. <button type="button" class="link" (click)="records.go('biller', o.opco, { id: text('code') })">Open it</button></p> }
              @else if (lacks('code')) { <p class="bad">Give it a code.</p> }
              @else { <p>It identifies the biller, and stays the same from then on.@if (choices()?.habit?.of) { Written like the others in {{ desk.country(o.opco) }}. }</p> }</div></div>
            <div class="row"><label for="new-category">Category</label><div><input #category id="new-category" list="new-categories" autocomplete="off" spellcheck="false" placeholder="ELECTRICITY" [value]="text('categoryCode')" (input)="set('categoryCode', category.value.trim())" /><datalist id="new-categories">@for (c of choices()?.categories ?? []; track c) { <option [value]="c"></option> }</datalist></div></div>
            <div class="row"><span class="label" id="new-route-label">Route</span><div role="group" aria-labelledby="new-route-label">
              <div class="tabs" role="radiogroup" aria-label="Which route">@for (w of ways; track w[0]) { <button type="button" role="radio" [attr.aria-checked]="way() === w[0]" [attr.aria-selected]="way() === w[0]" (click)="choose(w[0])">{{ w[1] }}</button> }</div>
              @if (way() === 'new') { <input #uri id="new-uri" class="mono" aria-label="Address of the partner" autocomplete="off" spellcheck="false" placeholder="https://api.partner.example" [value]="records.route()" [attr.aria-invalid]="lacks('uri')" (input)="records.route.set(uri.value.trim())" />@if (lacks('uri')) { <p class="bad">Enter the address of the partner, starting with https://. Or choose “Later”.</p> } @else { <p>A route to this address is created with the biller, and called {{ text('code') || 'like its code' }}.</p> } }
              @if (way() === 'known') { <input #route id="new-uri" class="mono" aria-label="Route ID" list="new-routes" autocomplete="off" spellcheck="false" placeholder="Type a part of its ID" [value]="text('routeId')" [attr.aria-invalid]="lacks('uri')" (input)="set('routeId', route.value.trim())" />@if (lacks('uri')) { <p class="bad">Choose a route.</p> } }
              @if (way() === 'later') { <p>The biller cannot be paid until it has one.</p> }
            </div></div>
          }
          @case ('route') {
            <div class="row"><label for="new-code">Route ID</label><div><input #ident id="new-code" class="mono" autocomplete="off" spellcheck="false" [placeholder]="'kilima-power-' + o.opco.toLowerCase()" [value]="text('routeId')" [attr.aria-invalid]="taken() || lacks('code')" (input)="own.set(true); set('routeId', ident.value.trim())" />
              @if (taken()) { <p class="bad">There is a route with this ID already. <button type="button" class="link" (click)="records.go('route', o.opco, { id: text('routeId') })">Open it</button></p> }
              @else if (lacks('code')) { <p class="bad">Give it an ID.</p> }
              @else { <p>It is part of the address that we call, and stays the same from then on.</p> }</div></div>
            <div class="row"><label for="new-uri">Partner address</label><div><input #uri id="new-uri" class="mono" autocomplete="off" spellcheck="false" placeholder="https://api.partner.example" [value]="text('uri')" [attr.aria-invalid]="lacks('uri')" (input)="set('uri', uri.value.trim())" />@if (lacks('uri')) { <p class="bad">Enter the full address, starting with https://.</p> } @else { <p>Only the host. The paths belong to the pass-throughs.</p> }</div></div>
            <div class="row"><label for="new-wait">Longest wait</label><div class="pair"><input #wait id="new-wait" type="number" min="1" max="120" [value]="seconds()" (input)="records.set(0, ['metadata', 'response-timeout'], '' + Math.round(+wait.value * 1000))" /><span>seconds for an answer of the partner</span></div></div>
          }
          @case ('passthrough') {
            <div class="row"><label for="new-code">Route</label><div><input #route id="new-code" class="mono" list="new-routes" autocomplete="off" spellcheck="false" placeholder="Type a part of its ID" [value]="text('routeId')" [attr.aria-invalid]="lacks('code')" (input)="on(route.value.trim())" />@if (lacks('code')) { <p class="bad">Choose the route that it belongs to.</p> } @else if (choices() && text('routeId') && !choices()!.routes.includes(text('routeId'))) { <p>No biller in {{ desk.country(o.opco) }} uses this route.</p> }</div></div>
            <div class="row"><label for="new-does">What it does</label><div><select #what id="new-does" (change)="chosen.set(what.value); rename()">@for (d of doing; track d[0]) { <option [value]="d[0]" [selected]="d[0] === does()">{{ d[1] }}</option> }</select></div></div>
            <div class="row"><label for="new-uri">Partner address</label><div><div class="pair"><select #method aria-label="Method" (change)="set('method', method.value)">@for (m of ['POST', 'GET', 'PUT', 'PATCH', 'DELETE']; track m) { <option [selected]="m === text('method')">{{ m }}</option> }</select><input #address id="new-uri" class="mono" autocomplete="off" spellcheck="false" placeholder="https://api.partner.example/v1/payments" [value]="whole()" [attr.aria-invalid]="lacks('uri')" (input)="at(address.value.trim())" /></div>@if (lacks('uri')) { <p class="bad">Enter the full address with its path, starting with https://.</p> }</div></div>
            <div class="row"><label for="new-name">Name</label><div><input #pass id="new-name" class="mono" autocomplete="off" spellcheck="false" [value]="text('name')" [attr.aria-invalid]="lacks('name')" (input)="own.set(true); set('name', pass.value.trim())" />@if (lacks('name')) { <p class="bad">Give it a name.</p> }</div></div>
          }
        }
        <datalist id="new-routes">@for (r of choices()?.routes ?? []; track r) { <option [value]="r"></option> }</datalist>
        @if (choices()?.problem; as p) { <div class="say warn"><app-icon name="alert" /><p>The records of {{ desk.country(o.opco) }} could not be listed, so nothing can be suggested. {{ p }}</p></div> }
        <div class="end"><button type="button" class="btn plain" [attr.aria-expanded]="all()" (click)="all.set(!all())">All settings<app-icon name="chevron" [style.rotate]="all() ? '180deg' : null" /></button><button class="btn main" [disabled]="!!desk.busy()">Create the {{ noun[o.kind] }}{{ o.kind === 'biller' && records.route() ? ' and its route' : '' }}</button></div>
      </form>
    }
  `,
  styles: `
    form { display: grid; gap: 1.125rem; } .row { display: grid; grid-template-columns: 9.5rem minmax(0, 1fr); gap: .375rem 1rem; } label, .label { font-weight: 560; padding-top: .4375rem; } .row > div { display: grid; grid-template-columns: minmax(0, 1fr); gap: .4375rem; } .row input:not([type='number']), .row select { width: 100%; } p { color: var(--muted); font-size: .875rem; } p.bad { color: var(--bad); } [aria-invalid='true'] { border-color: var(--bad) !important; }
    .row .pair { display: flex; align-items: center; gap: .625rem; } .row .pair select { width: auto; flex: none; } .row .pair input[type='number'] { width: 5.5rem; } .pair span { color: var(--soft); } .tabs { justify-self: start; }
    .end { display: flex; flex-wrap: wrap; justify-content: space-between; gap: .5rem; margin-top: .375rem; padding-top: 1.25rem; border-top: 1px solid var(--line); } .end .plain { margin-left: -.875rem; } .end app-icon { transition: rotate var(--quick); }
    @media (max-width: 720px) { .row { grid-template-columns: minmax(0, 1fr); } label, .label { padding: 0; } }
  `,
})
export class NewForm {
  private readonly api = inject(Api);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly desk = inject(Desk);
  protected readonly records = inject(Records);
  /** Are all settings shown below the form? */
  readonly all = model(false);
  protected readonly Math = Math;
  protected readonly noun = NOUN;
  protected readonly doing = DOES;
  protected readonly ways: [string, string][] = [['new', 'A new one'], ['known', 'One that exists'], ['later', 'Later']];
  private readonly opco = computed(() => this.records.opened()?.opco ?? '');
  private readonly kind = computed(() => this.records.opened()?.kind);
  protected readonly choices = signal<Choices | null>(null);
  /** The name of the partner as it is typed. The code or ID is made from it, until someone writes an own one. */
  protected readonly said = linkedSignal({ source: this.kind, computation: () => untracked(() => this.text('name') || this.records.opened()?.name || this.guess()) });
  protected readonly own = linkedSignal({ source: this.kind, computation: () => untracked(() => !!this.text(this.kind() === 'biller' ? 'code' : this.kind() === 'route' ? 'routeId' : 'name')) });
  /** What it is for: what a biller waits for, what someone chose, or what its path says. */
  protected readonly chosen = signal<string | null>(this.records.purpose() ? (DOES.find((d) => d[0] && apiOf(d[0]) === this.records.purpose())?.[0] ?? '') : null);
  protected readonly does = computed(() => this.chosen() ?? doesOf(this.text('apiUrl')));
  protected readonly way = linkedSignal<unknown, string>({ source: this.kind, computation: () => untracked(() => (this.text('routeId') ? 'known' : 'new')) });
  /** Someone pressed the button, so from now on it says what is missing. */
  private readonly tried = linkedSignal({ source: this.kind, computation: () => false });
  private readonly typed = signal('');
  protected readonly whole = computed(() => this.typed() || this.text('domain') + this.text('apiUrl'));
  protected readonly seconds = computed(() => Number(show(getAt(this.records.opened()?.sheets[0].body, ['metadata', 'response-timeout']))) / 1000 || 5);
  protected readonly taken = computed(() => {
    const [kind, known] = [this.kind(), this.choices()];
    const ident = this.text(kind === 'route' ? 'routeId' : 'code').toLowerCase();
    return kind !== 'passthrough' && !!ident && !!known && (kind === 'route' ? known.routes : known.codes).some((c) => c.toLowerCase() === ident);
  });
  private readonly missing = computed(() => {
    const kind = this.kind();
    const full = (text: string) => /^https?:\/\/[^\s/?#]+/.test(text);
    const uri = kind === 'biller' ? (this.way() === 'new' ? full(this.records.route()) : this.way() === 'later' || !!this.text('routeId')) : kind === 'route' ? full(this.text('uri')) : full(this.text('domain')) && !!this.text('apiUrl');
    return [kind !== 'route' && !this.text('name') ? 'name' : '', !this.text(kind === 'biller' ? 'code' : 'routeId') ? 'code' : '', uri ? '' : 'uri'].filter(Boolean);
  });

  constructor() {
    effect(() => {
      const opco = this.opco();
      this.choices.set(null);
      if (!opco) return;
      untracked(() => {
        if (this.said()) this.call(this.said());
        if (this.kind() !== 'passthrough') return;
        this.rename();
        this.reach(this.text('routeId'));
      });
      this.api.choices(opco).then((found) => {
        if (this.opco() !== opco) return;
        this.choices.set(found);
        if (this.said() && this.kind() !== 'passthrough') this.call(this.said());
      }).catch(() => undefined);
    });
  }
  protected text(key: string) {
    const sheet = this.records.opened()?.sheets[0];
    return sheet ? show(sheet.body[key]) : '';
  }
  /** Kilima Power from kilima-power-ke, for someone who gave the code first. */
  private guess() {
    const words = this.text(this.kind() === 'biller' ? 'code' : 'routeId').replace(/([a-z])([A-Z])/g, '$1 $2').split(/[^A-Za-z0-9]+/).filter((w) => w && w.toLowerCase() !== this.opco().toLowerCase());
    return this.kind() === 'passthrough' ? '' : words.map((w) => w[0].toUpperCase() + w.slice(1)).join(' ');
  }
  protected lacks(what: string) {
    return this.tried() && this.missing().includes(what);
  }
  protected set(key: string, value: string) {
    this.records.set(0, [key], value);
  }
  protected call(name: string) {
    const kind = this.kind();
    this.said.set(name);
    if (kind === 'biller') this.set('name', name);
    if (this.own() || kind === 'passthrough') return;
    const code = compose(name, this.opco(), this.desk.country(this.opco()), this.choices()?.habit ?? { pattern: '{partner}-{cc}', case: 'lower', join: '-' });
    this.set(kind === 'route' ? 'routeId' : 'code', code);
  }
  protected choose(way: string) {
    this.way.set(way);
    if (way !== 'known') this.set('routeId', '');
    if (way !== 'new') this.records.route.set('');
  }
  /** A pass-through goes where its route goes, unless someone says otherwise. */
  protected on(route: string) {
    this.set('routeId', route);
    this.rename();
    if (this.choices()?.routes.includes(route)) this.reach(route);
  }
  private reach(route: string) {
    if (!route || this.whole()) return;
    const opco = this.opco();
    this.api.read('route', opco, { id: route }).then((answer) => this.text('routeId') === route && !this.whole() && this.at(show(answer.record?.['uri']).replace(/\/+$/, '')), () => undefined);
  }
  protected rename() {
    if (!this.own()) this.set('name', [this.text('routeId'), this.does()].filter(Boolean).join('-'));
  }
  /** People paste the whole address. The record keeps the host and the path apart. */
  protected at(address: string) {
    this.typed.set(address);
    const [, domain, path] = /^(https?:\/\/[^\s/?#]+)?(.*)$/s.exec(address)!;
    // We receive it on the same path, unless someone wrote another one.
    if (this.text('requestUrl') === this.text('apiUrl')) this.set('requestUrl', path);
    this.set('domain', domain ?? '');
    this.set('apiUrl', path);
    this.rename();
  }
  protected done() {
    this.tried.set(true);
    const first = this.missing()[0];
    if (first) return void this.host.nativeElement.querySelector<HTMLElement>('#new-' + first)?.focus();
    void this.records.review();
  }
}
