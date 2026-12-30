import { Component, inject, input, signal } from '@angular/core';
import { Desk } from '../core/desk';
import { OnboardedApi, OnboardingRecord, Operation, Partner, Side } from '../core/models';
import { Onboardings } from '../core/onboardings';
import { kinds } from '../core/partners';
import { verdict } from '../core/text';
import { Nav } from '../core/nav';
import { SIDES, Works } from '../core/works';
import { Icon } from './icon';

/** What can be opened of an API: a side of its transformation, or its address. */
type Transforms = Side | 'url';
type Shown = 'fields' | 'test';
const NAMES: Record<Transforms, string> = { request: 'Request', response: 'Response', url: 'Address and details' };
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'];

/** Every API of the contract under the name that the platform calls it by. Its transformations open on the page where every transformation is changed. */
@Component({
  selector: 'app-onboard-apis',
  imports: [Icon],
  template: `
    <ul class="apis">
      @for (one of made().apis; track one.id) {
        @let o = operation(one.id);
        @let state = onboardings.state(partner(), one.id);
        <li class="card" [class.yes]="state === 'yes'">
          <div class="head">
            <select class="called" [attr.aria-label]="'Name of ' + one.api + ' on the platform'" [value]="one.name" (change)="name(one.id, $any($event.target).value)">
              @for (n of names(one.name); track n) { <option [value]="n" [selected]="n === one.name">{{ n }}</option> }
              <option value="-">Leave it out</option>
            </select>
            <div class="grow"><b>{{ one.api }}</b>@if (o) { <p class="mono">@if (o.method) { {{ o.method }} } @else { <select class="method" [attr.aria-label]="'Method of ' + one.api" (change)="onboardings.method(partner().id, one.id, $any($event.target).value)"><option value="" disabled selected>Method?</option>@for (m of methods; track m) { <option>{{ m }}</option> }</select> } {{ o.url }}@if (type(o); as t) { <span class="type">{{ t }}</span> }</p> }</div>
            @if (state === 'yes') { <span class="state good">Verified</span><button class="link" (click)="onboardings.unverify(partner().id, one.id)">Take back</button> }
            @else { @if (state === 'changed') { <span class="state warn">Changed after it was verified</span> }<button class="btn main verify" [disabled]="!!onboardings.testing() || !!desk.busy() || onboardings.busy()" title="Both templates are tested. When they pass, they go into the onboarding JSON" (click)="ask(one)">@if (onboardings.testing() === one.id) { <span class="spin"></span>Testing } @else { Verify }</button> }
          </div>
          @if (says(o); as q) { <p class="why">{{ q }}</p> }
          <div class="sides">
            @for (k of partsOf(one, o); track k) {
              <button class="side" [disabled]="!!desk.busy() || !!onboardings.testing()" (click)="open(one, k)"><span>{{ titles[k] }}</span>@if (look(one, k); as l) { <span class="state" [class]="l.tone">{{ l.text }}</span> }<app-icon name="edit" /></button>
            }
          </div>
          @if (looking() === one.id) {
            <div class="look" role="group" aria-label="Look at these fields first"><p>{{ doubts(one).length === 1 ? 'Look at this field first.' : 'Look at these fields first.' }}</p>
              <ul>@for (d of doubts(one); track d.side + d.target) { <li><button class="link mono" [title]="'Open the ' + d.side" (click)="open(one, d.side, 'fields')">{{ d.target }}</button><span class="mono">{{ d.source || 'nothing' }}</span><span class="grow">{{ d.reason }}</span></li> }</ul>
              <div><button class="btn main right" (click)="verify(one)">{{ doubts(one).length === 1 ? 'It is right, verify' : 'They are right, verify' }}</button><button class="btn" (click)="looking.set(null)">Cancel</button></div></div>
          }
          @if (wrong()?.api === one.id) { <div class="say bad" role="alert"><app-icon name="alert" /><p>The {{ wrong()!.side }} is not verified. {{ wrong()!.why }}</p><button class="btn" (click)="open(one, wrong()!.side, 'test')">Show</button></div> }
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
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; } .apis { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; } .apis > li { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; padding: 1rem 1.25rem; border-left: 3px solid var(--line-strong); } .apis > .yes { border-left-color: var(--good); }
    .head { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem 1.25rem; } .called { width: 13rem; font-weight: 600; } .head .grow { flex-basis: 16rem; } .head p { color: var(--muted); overflow-wrap: anywhere; } .type { margin-left: .75rem; color: var(--theirs); } .method { padding-block: 0; } .why { color: var(--soft); }
    .sides { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 17rem), 1fr)); gap: .5rem; } .side { display: flex; align-items: center; gap: .75rem; min-height: 2.5rem; padding: .25rem .75rem; border-radius: .5rem; background: var(--paper); } .side:hover:not(:disabled) { background: var(--hover); } .side > :first-child { font-weight: 500; } .side .state { margin-left: auto; font-size: .8125rem; } .side app-icon { width: 1rem; height: 1rem; color: var(--muted); } .side > app-icon:nth-child(2) { margin-left: auto; }
    .look { display: grid; gap: .625rem; padding: .875rem 1rem; border-radius: .5rem; background: var(--warn-soft); } .look li { display: flex; flex-wrap: wrap; gap: .125rem 1.25rem; padding: .25rem 0; } .look .link { width: 14rem; text-align: left; overflow-wrap: anywhere; } .look span.mono { width: 14rem; color: var(--ours); overflow-wrap: anywhere; } .look .grow { flex-basis: 16rem; color: var(--soft); } .look div { display: flex; gap: .5rem; }
    .say { align-items: center; } .say p { flex: 1; }
    .out h2 { padding: .875rem 1.25rem .5rem; } .out li { display: flex; align-items: center; flex-wrap: wrap; gap: .25rem 1rem; padding: .5rem 1.25rem; border-top: 1px solid var(--line); } .out .grow { color: var(--soft); flex-basis: 14rem; } .out select { width: 11rem; }
  `,
})
export class OnboardApis {
  protected readonly desk = inject(Desk);
  protected readonly onboardings = inject(Onboardings);
  private readonly nav = inject(Nav);
  private readonly works = inject(Works);
  readonly partner = input.required<Partner>();
  readonly made = input.required<OnboardingRecord>();
  protected readonly parts: Transforms[] = ['request', 'response', 'url'];
  protected readonly titles = NAMES;
  protected readonly methods = METHODS;
  protected readonly type = kinds;
  protected readonly wrong = signal<{ api: string; side: Side; why: string } | null>(null);

  /** With GET no message is sent, so there is no request to verify. */
  protected partsOf(one: OnboardedApi, o?: Operation): Transforms[] {
    const sends = o?.method !== 'GET' || !!one.request || !!this.onboardings.opened(this.partner(), one.id)?.sides.request;
    return this.parts.filter((k) => sends || k !== 'request');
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
  protected look(one: OnboardedApi, kind: Transforms): { tone: string; text: string } | null {
    if (kind !== 'request' && kind !== 'response') return null;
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
  /** On its own page, like every other transformation. From there it goes back to the Partner Agent. */
  protected async open(one: OnboardedApi, kind: Transforms, first: Shown = 'fields') {
    const work = await this.onboardings.work(this.partner().id, one);
    if (!work) return;
    if (kind !== 'url') this.works.patch(work.id, { side: kind }, false);
    this.nav.go('t', work.id, kind === 'url' ? 'details' : first === 'test' ? 'test' : 'side');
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
