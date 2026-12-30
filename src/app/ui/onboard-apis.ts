import { Component, inject, input, signal } from '@angular/core';
import { Desk } from '../core/desk';
import { OnboardedApi, OnboardingRecord, Operation, Partner, Side } from '../core/models';
import { Onboardings } from '../core/onboardings';
import { kinds } from '../core/partners';
import { verdict } from '../core/text';
import { Nav } from '../core/nav';
import { SIDES, Works } from '../core/works';
import { Icon } from './icon';
import { OnboardConfig } from './onboard-config';
import { OnboardTemplate } from './onboard-template';

const NAMES: Record<Side, string> = { request: 'Request', response: 'Response' };
interface Opened { one: OnboardedApi; work: string; side: Side }
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/** Every API of the contract under the name that the platform calls it by. Its templates open in a window, and go on being changed there or on a page of their own. */
@Component({
  selector: 'app-onboard-apis',
  imports: [Icon, OnboardConfig, OnboardTemplate],
  template: `
    <ul class="card apis">
      @for (one of made().apis; track one.id) {
        @let o = operation(one.id);
        @let state = onboardings.state(partner(), one.id);
        <li [class.yes]="state === 'yes'">
          <div class="row">
            <select class="called" [attr.aria-label]="'Name of ' + one.api + ' on the platform'" title="What the platform calls it" [value]="one.name" (change)="name(one.id, $any($event.target).value)">
              @for (n of names(one.name); track n) { <option [value]="n" [selected]="n === one.name">{{ n }}</option> }
              <option value="-">Leave it out</option>
            </select>
            <div class="what"><p><b>{{ one.api }}</b>@if (says(o); as q) { <span [title]="q">{{ q }}</span> }</p>
              @if (o) { <p class="mono" [title]="o.url">@if (o.method) { {{ o.method }} } @else { <select class="method" [attr.aria-label]="'Method of ' + one.api" (change)="onboardings.method(partner().id, one.id, $any($event.target).value)"><option value="" disabled selected>Method?</option>@for (m of methods; track m) { <option>{{ m }}</option> }</select> } {{ path(o.url) }}@if (type(o); as t) { @if (t !== 'JSON') { <span class="type">{{ t }}</span> } }</p> }</div>
            <div class="sides">
              @for (k of partsOf(one, o); track k) {
                <button class="side" [disabled]="!!desk.busy() || !!onboardings.testing()" [title]="'Open the ' + k + ' template'" (click)="open(one, k)">{{ titles[k] }}@if (look(one, k); as l) { <span class="state" [class]="l.tone">{{ l.text }}</span> }</button>
              }
              <button class="side raw" [disabled]="!!desk.busy() || !!onboardings.testing()" title="Request and response configuration as JSON" (click)="config(one)"><app-icon name="code" />JSON@if (drafts()[one.id]) { <span class="state warn">Not saved</span> }</button>
            </div>
            <div class="end">
              @if (state === 'yes') { <span class="state good">Verified</span><button class="link" (click)="onboardings.unverify(partner().id, one.id)">Take back</button> }
              @else { <button class="btn main verify" [disabled]="!!onboardings.testing() || !!desk.busy() || onboardings.busy()" title="Both templates are tested. When they pass, they go into the onboarding JSON" (click)="ask(one)">@if (onboardings.testing() === one.id) { <span class="spin"></span>Testing } @else { {{ state === 'changed' ? 'Verify again' : 'Verify' }} }</button> }
            </div>
          </div>
          @if (looking() === one.id) {
            <div class="look" role="group" aria-label="Look at these fields first"><p>{{ doubts(one).length === 1 ? 'Look at this field first.' : 'Look at these fields first.' }}</p>
              <ul>@for (d of doubts(one); track d.side + d.target) { <li><button class="link mono" [title]="'Open the ' + d.side" (click)="open(one, d.side)">{{ d.target }}</button><span class="mono">{{ d.source || 'nothing' }}</span><span class="grow">{{ d.reason }}</span></li> }</ul>
              <div><button class="btn main right" (click)="verify(one)">{{ doubts(one).length === 1 ? 'It is right, verify' : 'They are right, verify' }}</button><button class="btn" (click)="looking.set(null)">Cancel</button></div></div>
          }
          @if (wrong()?.api === one.id) { <div class="say bad" role="alert"><app-icon name="alert" /><p>The {{ wrong()!.side }} is not verified. {{ wrong()!.why }}</p><button class="btn" (click)="page(one, wrong()!.side, 'test')">Show the test</button></div> }
        </li>
      }
    </ul>
    @if (made().leftOut.length) {
      <section class="card out"><h2>Not onboarded</h2>
        <ul>@for (l of made().leftOut; track l.id) {
          <li><b>{{ l.api }}</b><span class="grow">{{ l.why }}</span>
            <select [attr.aria-label]="'Onboard ' + l.api + ' as'" (change)="name(l.id, $any($event.target).value)"><option value="" disabled selected>Onboard it as</option>@for (n of names(); track n) { <option>{{ n }}</option> }</select></li>
        }</ul></section>
    }
    @if (shown(); as s) { <app-onboard-template [id]="s.work" [side]="s.side" [heading]="s.one.name + ', ' + s.side" (closed)="shown.set(null)" (page)="page(s.one, s.side, 'side')" /> }
    @if (raw(); as r) { <app-onboard-config [id]="r.work" [heading]="r.one.name + ', configuration'" [draft]="drafts()[r.one.id] ?? null" (draftChange)="keep(r.one.id, $event)" (closed)="raw.set(null)" (saved)="saved($event)" /> }
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; } .apis > li { padding: .625rem .875rem; border-top: 1px solid var(--line); box-shadow: inset 3px 0 0 var(--line-strong); } .apis > li:first-child { border-top: 0; border-radius: .875rem .875rem 0 0; } .apis > li:last-child { border-radius: 0 0 .875rem .875rem; } .apis > li:only-child { border-radius: .875rem; } .apis > .yes { box-shadow: inset 3px 0 0 var(--good); }
    .row { display: grid; grid-template-columns: 11rem minmax(10rem, 1fr) auto 11rem; align-items: center; gap: .375rem 1rem; } .called { font-weight: 600; } .what { min-width: 0; } .what p { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .what p span:not(.type) { margin-left: .5rem; color: var(--muted); } .what .mono { color: var(--muted); } .type { margin-left: .75rem; color: var(--theirs); } .method { padding-block: 0; }
    .sides { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: .375rem; } .side { display: inline-flex; align-items: center; gap: .5rem; min-height: 2rem; padding: .125rem .625rem; border: 1px solid var(--line); border-radius: .4375rem; font-weight: 500; white-space: nowrap; } .side:hover:not(:disabled) { background: var(--hover); border-color: var(--line-strong); } .side .state { font-size: .8125rem; font-weight: 400; } .side app-icon { width: 1rem; height: 1rem; color: var(--muted); }
    .end { display: flex; align-items: center; justify-content: flex-end; gap: .75rem; } .end .btn { min-height: 2rem; }
    .look { display: grid; gap: .5rem; margin-top: .625rem; padding: .75rem .875rem; border-radius: .5rem; background: var(--warn-soft); } .look li { display: flex; flex-wrap: wrap; gap: .125rem 1.25rem; padding: .1875rem 0; } .look .link { width: 14rem; text-align: left; overflow-wrap: anywhere; } .look span.mono { width: 14rem; color: var(--ours); overflow-wrap: anywhere; } .look .grow { flex-basis: 16rem; color: var(--soft); } .look div { display: flex; gap: .5rem; }
    .say { align-items: center; margin-top: .625rem; } .say p { flex: 1; }
    .out h2 { padding: .625rem .875rem .375rem; } .out li { display: flex; align-items: center; flex-wrap: wrap; gap: .25rem 1rem; padding: .375rem .875rem; border-top: 1px solid var(--line); } .out .grow { color: var(--soft); flex-basis: 14rem; } .out select { width: 11rem; padding-block: .25rem; }
    @media (max-width: 1240px) { .row { grid-template-columns: 11rem minmax(0, 1fr) auto; } .sides { grid-column: 1 / -1; grid-row: 2; justify-content: flex-start; } } @media (max-width: 720px) { .row { grid-template-columns: minmax(0, 1fr) auto; } .what { grid-column: 1 / -1; grid-row: 2; } .sides { grid-row: 3; } .what p { white-space: normal; overflow-wrap: anywhere; } }
  `,
})
export class OnboardApis {
  protected readonly desk = inject(Desk);
  protected readonly onboardings = inject(Onboardings);
  private readonly nav = inject(Nav);
  private readonly works = inject(Works);
  readonly partner = input.required<Partner>();
  readonly made = input.required<OnboardingRecord>();
  protected readonly titles = NAMES;
  protected readonly methods = METHODS;
  protected readonly type = kinds;
  protected readonly wrong = signal<{ api: string; side: Side; why: string } | null>(null);

  /** With GET no message is sent, so there is no request to verify. */
  protected partsOf(one: OnboardedApi, o?: Operation): Side[] {
    const sends = o?.method !== 'GET' || !!one.request || !!this.onboardings.opened(this.partner(), one.id)?.sides.request;
    return SIDES.filter((k) => sends || k !== 'request');
  }
  protected operation(id: string): Operation | undefined {
    return this.partner().operations.find((o) => o.id === id);
  }
  protected says(o?: Operation) {
    const words = (o as (Operation & { standard?: { purpose?: string } }) | undefined)?.standard?.purpose || o?.plan?.evidence || '';
    return words === o?.name ? '' : words;
  }
  /** The names that the platform knows, without those that another API has. */
  protected names(own = '') {
    const taken = new Set(this.made().apis.map((one) => one.name));
    const known = ['LookupDetails', 'LookupDetails1', 'LookupDetails2', 'ProcessTxn', 'ProcessTxnPull', 'TxnStatus', 'TxnStatusPull', 'CreateAccount', 'AccountStatus', ...Object.keys(this.onboardings.rules()?.apiNames ?? {}).filter((n) => n !== '_')];
    return [...new Set([own, ...known].filter((n) => n && (n === own || !taken.has(n))))];
  }
  protected name(api: string, name: string) {
    this.wrong.set(null);
    void this.onboardings.name(this.partner().id, api, name === '-' ? null : name);
  }
  /** What is known of a side: from its transformation when it is open, and before that from what was generated. */
  protected look(one: OnboardedApi, kind: Side): { tone: string; text: string } | null {
    const work = this.onboardings.opened(this.partner(), one.id);
    const verified = this.onboardings.of(this.partner()).verified[one.id];
    const view = work?.sides[kind]?.view;
    const known = view ? verdict(view) : null;
    // Someone looked at its fields and said that they are right.
    if (known) return known.tone === 'warn' && this.onboardings.state(this.partner(), one.id) === 'yes' ? { tone: 'good', text: 'Works' } : known;
    if (verified) return verified.parts[kind] ? { tone: 'good', text: 'Works' } : { tone: 'off', text: 'None' };
    if (!one[kind]) return { tone: kind === 'request' ? 'off' : 'bad', text: one.problems[kind] ? 'Could not be made' : 'Not in the contract' };
    const open = one[kind]!.result.mappings.filter((row) => row.check).length;
    return open ? { tone: 'warn', text: open === 1 ? '1 field to look at' : `${open} fields to look at` } : { tone: 'good', text: 'Generated' };
  }
  protected path(url: string) {
    return url.replace(/^https?:\/\/[^/]+(?=\/)/, '');
  }
  protected readonly shown = signal<Opened | null>(null);
  protected readonly raw = signal<Opened | null>(null);
  /** What was typed as JSON and is not saved yet, by the id of the API. */
  protected readonly drafts = signal<Record<string, string | null>>({});
  protected keep(api: string, text: string | null) {
    this.drafts.update((all) => ({ ...all, [api]: text }));
  }
  /** A template in its window. A side that is not there yet is begun on the page, from a sample. */
  protected async open(one: OnboardedApi, side: Side) {
    const work = await this.onboardings.work(this.partner().id, one);
    if (work && !work.sides[side]) return this.page(one, side, 'side');
    if (work) this.shown.set({ one, work: work.id, side });
  }
  protected async config(one: OnboardedApi) {
    if (this.desk.connected()) await this.works.begins();
    const work = await this.onboardings.work(this.partner().id, one);
    if (work) this.raw.set({ one, work: work.id, side: 'request' });
  }
  /** Some fields belong to Sculpt, so what was typed there is not taken. */
  protected saved(fixed: string[]) {
    this.raw.set(null);
    if (fixed.length) this.desk.say(`Saved. ${fixed.join(' and ')} ${fixed.length === 1 ? 'is' : 'are'} set by Sculpt and cannot be changed.`, 'info');
  }
  /** On its own page, like every other transformation. From there it goes back to the Partner Agent. */
  protected async page(one: OnboardedApi, side: Side, tab: 'side' | 'test') {
    const work = await this.onboardings.work(this.partner().id, one);
    if (!work) return;
    this.works.patch(work.id, { side }, false);
    this.nav.go('t', work.id, tab);
  }
  protected readonly looking = signal<string | null>(null);
  /** What is filled by a good guess and not by the contract. A person has to say that it is right. */
  protected doubts(one: OnboardedApi) {
    const work = this.onboardings.opened(this.partner(), one.id);
    return SIDES.flatMap((side) => (work?.sides[side]?.view.rows ?? one[side]?.result.mappings ?? []).filter((row) => row.check).map((row) => ({ side, target: row.target_field, source: row.source_field, reason: row.reason ?? '' })));
  }
  protected ask(one: OnboardedApi) {
    if (this.doubts(one).length) this.looking.set(one.id);
    else void this.verify(one);
  }
  protected async verify(one: OnboardedApi) {
    this.looking.set(null);
    this.wrong.set(null);
    const wrong = await this.onboardings.verify(this.partner().id, one).catch((error: Error) => (this.desk.say(error.message, 'bad'), null));
    this.wrong.set(wrong && { api: one.id, ...wrong });
  }
}
