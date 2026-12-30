import { Component, computed, effect, ElementRef, inject, signal, untracked, viewChild } from '@angular/core';
import { Desk } from '../core/desk';
import { Partner } from '../core/models';
import { Nav } from '../core/nav';
import { Onboardings } from '../core/onboardings';
import { baseOf, DOCUMENTS, Partners } from '../core/partners';
import { ago } from '../core/text';
import { Icon } from '../ui/icon';
import { OnboardApis } from '../ui/onboard-apis';
import { OnboardDetails } from '../ui/onboard-details';
import { OnboardReview } from '../ui/onboard-review';

export const STEPS = ['contract', 'apis', 'details', 'review'] as const;
export type StepName = (typeof STEPS)[number];
const TITLES: Record<StepName, string> = { contract: 'Contract', apis: 'APIs', details: 'Details', review: 'Onboarding JSON' };

/** Partner Agent: a contract goes in, every API and every detail is verified, and the onboarding JSON comes out. */
@Component({
  selector: 'app-onboard-page',
  imports: [Icon, OnboardApis, OnboardDetails, OnboardReview],
  template: `
    <input #file type="file" hidden [accept]="documents" (change)="pick(file)" />
    @if (partner(); as p) {
      <div class="top">
        <button class="ico back" aria-label="Back to the Partner Agent" title="Back to the Partner Agent" (click)="nav.go('onboard')"><app-icon name="back" /></button>
        <h1>{{ p.partner }}</h1>
        @if (onboardings.busy()) { <span class="wait" role="status"><span class="spin"></span>Working it out</span> }
        <span class="grow"></span>
        @if (at() > 0) { <button class="btn before" (click)="go(at() - 1)">Back</button> }
        @if (at() < 3) { <button class="btn main next" [disabled]="!!hold() || onboardings.busy()" [title]="hold()" (click)="go(at() + 1)">Continue</button> }
      </div>
      <ol class="steps" aria-label="Steps">
        @for (s of steps; track s; let i = $index) {
          <li><button [attr.aria-current]="i === at() ? 'step' : null" [disabled]="i > reach()" [class.done]="i < reach()" (click)="go(i)"><i>@if (i < reach()) { <app-icon name="check" /> } @else { {{ i + 1 }} }</i><span>{{ titles[s] }}</span>@if (told(i); as t) { <small>{{ t }}</small> }</button></li>
        }
      </ol>
      @if (hold(); as why) { @if (at() < 3) { <p class="hold">{{ why }}</p> } }
      @if (onboardings.problem(); as why) { <div class="say bad" role="alert"><app-icon name="alert" /><p>{{ why }} <button class="link" (click)="onboardings.refresh(p.id)">Try again</button></p></div> }
      @switch (step()) {
        @case ('contract') {
          <section class="card what">
            <label for="ob-country">Country</label>
            <select id="ob-country" [value]="p.opco" (change)="onboardings.country(p.id, $any($event.target).value)"><option value="" disabled [selected]="!p.opco">Choose a country</option>@for (o of desk.opcos(); track o.code) { <option [value]="o.code" [selected]="o.code === p.opco">{{ o.name }}</option> }</select>
            <label for="ob-name">Partner</label>
            <input #name id="ob-name" maxlength="60" [value]="p.partner" (change)="name.value.trim() && onboardings.rename(p.id, name.value.trim())" (keydown.enter)="name.blur()" />
            <label for="ob-base">Domain</label>
            <div><input #domain id="ob-base" class="mono" spellcheck="false" autocomplete="off" [value]="base()" (change)="onboardings.rebase(p.id, domain.value); domain.value = base()" (keydown.enter)="domain.blur()" />@if (dummy()) { <p class="warn">The contract does not say it, so this is a dummy one. Enter the real one.</p> }</div>
            <span>Contract</span>
            <p>{{ p.filename }}, {{ p.operations.length }} {{ p.operations.length === 1 ? 'API' : 'APIs' }}. <a class="link" [href]="'#/partner/' + p.id">See what was read</a></p>
          </section>
          @for (w of p.warnings; track $index) { <div class="say warn"><app-icon name="alert" /><p>{{ w }}</p></div> }
          @if (settings().length) {
            <section class="card list"><h2>What the contract says about the partner</h2>
              <dl>@for (s of settings(); track s[0]) { <div><dt>{{ s[0] }}</dt><dd>{{ s[1] }}</dd></div> }</dl></section>
          }
        }
        @case ('apis') { @if (made(); as m) { <app-onboard-apis [partner]="p" [made]="m" /> } }
        @case ('details') { @if (made(); as m) { <app-onboard-details [partner]="p" [made]="m" (apis)="go(1)" /> } }
        @case ('review') { @if (made(); as m) { <app-onboard-review [partner]="p" [made]="m" (step)="go($event)" /> } }
      }
    } @else if (nav.parts()[0]) {
      <h1>This contract is not in your list any more</h1><p class="muted">Upload it again to go on. <a class="link" href="#/onboard">Go to the Partner Agent</a></p>
    } @else {
      <h1>Partner Agent</h1>
      <section class="card begin">
        <p>Upload a partner’s contract. You verify every API, then everything else that was mapped, and get the onboarding JSON.</p>
        <div><button class="btn main" [disabled]="partners.sending() !== undefined" (click)="file.click()"><app-icon name="upload" />Upload a contract</button>
          @if (partners.sending() !== undefined) { <span class="wait" role="status"><span class="spin"></span>{{ partners.step() }}</span> } @else { <span class="muted">or drop it here</span> }</div>
      </section>
      @if (partners.all().length) {
        <section class="card list"><h2>Your contracts</h2>
          <ul>@for (o of partners.all(); track o.id) { <li><a [href]="'#/onboard/' + o.id + '/' + where(o)"><app-icon name="contract" /><b>{{ o.partner }}</b><span class="muted grow">{{ [desk.country(o.opco), o.filename].join(', ') }}</span><span class="state" [class]="o.onboarding ? 'warn' : 'off'">{{ progress(o) }}</span><span class="muted when">{{ ago(o.updated) }}</span></a></li> }</ul></section>
      }
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 1rem; padding: 1rem clamp(.75rem, 1.6vw, 1.5rem) 3rem; }
    .top { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; min-height: 2.25rem; } .back { margin-left: -.5rem; } h1 { overflow-wrap: anywhere; } .wait { display: flex; align-items: center; gap: .5rem; color: var(--soft); }
    .steps { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); background: var(--card); border-radius: .5rem; box-shadow: var(--lift); } .steps button { display: flex; align-items: center; gap: .625rem; width: 100%; min-height: 3.25rem; padding: .375rem 1rem; border-bottom: 2px solid transparent; color: var(--soft); } .steps button:disabled { opacity: 1; color: var(--muted); } .steps button:not(:disabled):hover { background: var(--hover); } .steps [aria-current] { border-color: var(--ours); color: var(--ink); font-weight: 500; }
    .steps i { flex: none; display: grid; place-items: center; width: 1.5rem; height: 1.5rem; border-radius: 50%; border: 1px solid var(--line-strong); font-style: normal; font-size: .8125rem; } .steps .done i { background: var(--good); border-color: var(--good); color: var(--card); } .steps [aria-current] i { border-color: var(--ours); color: var(--ours); } .steps .done[aria-current] i { color: var(--card); border-color: var(--good); } .steps app-icon { width: .9375rem; height: .9375rem; } .steps small { margin-left: auto; font-size: .8125rem; font-weight: 400; color: var(--muted); white-space: nowrap; }
    .hold { color: var(--soft); }
    .what { display: grid; grid-template-columns: 7rem minmax(0, 28rem); align-items: baseline; gap: .75rem 1rem; padding: 1.25rem; } .what > label, .what > span { color: var(--soft); } .what input, .what select { width: 100%; } .what .warn { margin-top: .25rem; color: var(--warn); }
    .list h2 { padding: .875rem 1.25rem .5rem; } dl { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%, 24rem), 1fr)); gap: 0 2rem; padding: 0 1.25rem 1rem; } dl div { display: grid; grid-template-columns: 11rem minmax(0, 1fr); gap: 1rem; padding: .4375rem 0; border-top: 1px solid var(--line); } dt { color: var(--soft); } dd { overflow-wrap: anywhere; }
    .begin { display: grid; gap: .875rem; padding: 1.25rem; } .begin div { display: flex; flex-wrap: wrap; align-items: center; gap: .75rem; }
    li a { display: flex; align-items: center; gap: .875rem; padding: .75rem 1.25rem; border-top: 1px solid var(--line); color: inherit; text-decoration: none; } li a:hover { background: var(--hover); } li a app-icon { color: var(--muted); } li a .grow { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } li b { font-weight: 600; } .when { width: 6rem; text-align: right; }
    @media (max-width: 720px) { .steps span, .steps small, .when { display: none; } .steps button { justify-content: center; } .what { grid-template-columns: minmax(0, 1fr); gap: .25rem; } .what > :is(label, span):not(:first-child) { margin-top: .625rem; } dl div { grid-template-columns: 8rem minmax(0, 1fr); } .top .btn { flex: 1; } }
  `,
})
export class OnboardPage {
  protected readonly desk = inject(Desk);
  protected readonly nav = inject(Nav);
  protected readonly onboardings = inject(Onboardings);
  protected readonly partners = inject(Partners);
  protected readonly file = viewChild<ElementRef<HTMLInputElement>>('file');
  protected readonly documents = DOCUMENTS;
  protected readonly steps = STEPS;
  protected readonly titles = TITLES;
  protected readonly ago = ago;
  protected readonly partner = computed(() => this.partners.all().find((p) => p.id === this.nav.parts()[0]));
  protected readonly made = computed(() => this.onboardings.made()[this.partner()?.id ?? '']);
  protected readonly step = computed<StepName>(() => STEPS.find((s) => s === this.nav.parts()[1]) ?? 'contract');
  protected readonly at = computed(() => STEPS.indexOf(this.step()));
  protected readonly base = computed(() => baseOf(this.partner()!));
  protected readonly dummy = computed(() => !!this.partner()?.operations.some((o) => o.dummyUrl));
  private readonly verified = computed(() => this.made()?.apis.filter((one) => this.onboardings.state(this.partner()!, one.id) === 'yes').length ?? 0);
  private readonly left = computed(() => (this.made() ? this.onboardings.open(this.partner()!, this.made()!) : { missing: [], confirm: [] }));
  /** What the contract states, in the words of the contract. */
  protected readonly settings = computed(() => Object.entries((this.partner() as Partner & { settings?: Record<string, string | Record<string, string>> }).settings ?? {}).map(([name, value]) => [name, typeof value === 'string' ? value : Object.entries(value).filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`).join(', ')]));
  /** What is still to do in a step, or nothing. */
  private readonly todo = computed(() => {
    const [made, all] = [this.made(), this.made()?.apis.length ?? 0];
    const [missing, confirm] = [this.left().missing.length, this.left().confirm.length];
    const things = [missing && `${missing} ${missing === 1 ? 'value is' : 'values are'} missing`, confirm && `${confirm} ${confirm === 1 ? 'point has' : 'points have'} to be confirmed`].filter(Boolean).join(' and ');
    return [
      !this.partner()?.opco ? 'Choose the country to go on.' : made ? '' : this.onboardings.busy() ? 'The contract is being mapped.' : this.onboardings.problem() ? 'The contract could not be mapped.' : 'The contract is being mapped.',
      !all ? 'No API of this contract is onboarded. Give at least one of them a name.' : this.verified() < all ? `Verify every API to go on. ${all - this.verified()} of ${all} ${all - this.verified() === 1 ? 'is' : 'are'} left.` : '',
      things ? `${things[0].toUpperCase()}${things.slice(1)}.` : '',
      '',
    ];
  });
  /** The step that someone can go to: everything before it is done. */
  protected readonly reach = computed(() => { const i = this.todo().findIndex(Boolean); return i < 0 ? 3 : i; });
  protected readonly hold = computed(() => this.todo()[this.at()]);
  protected told(i: number) {
    if (!this.made()) return '';
    if (i === 1) return `${this.verified()} of ${this.made()!.apis.length} verified`;
    const left = this.left().missing.length + this.left().confirm.length;
    return i === 2 && this.reach() >= 2 && left ? `${left} to do` : '';
  }

  constructor() {
    effect(() => {
      const id = this.partner()?.id;
      if (id) untracked(() => void this.onboardings.start(id));
    });
    // A link or a reload cannot skip what is not verified yet.
    effect(() => {
      if (this.partner() && (this.made() || this.onboardings.problem()) && this.at() > this.reach()) untracked(() => this.nav.replace('onboard', this.partner()!.id, STEPS[this.reach()]));
    });
  }
  protected go(i: number) {
    this.nav.go('onboard', this.partner()!.id, STEPS[i]);
  }
  protected pick(input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (file) void this.partners.read(file, true);
  }
  protected where(partner: Partner): StepName {
    return partner.onboarding ? (Object.keys(partner.onboarding.verified).length ? 'review' : 'apis') : 'contract';
  }
  protected progress(partner: Partner) {
    const count = Object.keys(partner.onboarding?.verified ?? {}).length;
    return partner.onboarding ? `${count} ${count === 1 ? 'API' : 'APIs'} verified` : 'Not started';
  }
}
