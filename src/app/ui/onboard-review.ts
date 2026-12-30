import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { Desk } from '../core/desk';
import { Json, OnboardingRecord, Partner } from '../core/models';
import { differences, Onboardings } from '../core/onboardings';
import { object } from '../core/text';
import { save } from '../core/zip';
import { Icon } from './icon';
import { JsonView } from './json';

/** The finished onboarding JSON. Every pass-through in it holds the templates that were verified. */
@Component({
  selector: 'app-onboard-review',
  imports: [Icon, JsonView],
  template: `
    <section class="card">
      <header><h2>Pass-throughs and their templates</h2><p class="muted">{{ backbone() ? 'With BACKBONE there are no pass-throughs. The templates are created on their own.' : 'Each one has its verified templates in the JSON.' }}</p></header>
      <ul>@for (p of passes(); track p.flow) {
        <li><app-icon [name]="p.verified ? 'check' : 'alert'" [class]="p.verified ? 'good' : 'bad'" /><b>{{ p.api }}</b><span class="mono grow">{{ p.flow }}</span><span class="state" [class]="p.verified ? 'good' : 'bad'">{{ p.verified ? 'Verified templates' : 'Not verified' }}</span></li>
      }</ul>
    </section>
    <section class="json">
      <header>
        <h2>Onboarding JSON</h2>
        @if (changed()) { <button class="btn main use" [disabled]="!typed() || onboardings.busy()" (click)="use()">Use the changes</button><button class="btn" (click)="discard()">Reset</button> }
        @else if (own()) { <span class="muted">{{ own() }} {{ own() === 1 ? 'value was' : 'values were' }} changed by hand.</span><button class="link" (click)="onboardings.change(partner().id, undone())">Take them back</button> }
        <span class="grow"></span>
        <button class="btn" [disabled]="changed()" (click)="copy()"><app-icon [name]="copied() ? 'check' : 'copy'" />{{ copied() ? 'Copied' : 'Copy' }}</button>
        <button class="btn main load" [disabled]="changed()" (click)="download()"><app-icon name="download" />Download</button>
      </header>
      @for (n of [round()]; track n) { <app-json [value]="whole()" [begin]="draft()" [editable]="true" label="The onboarding JSON" (typed)="draft.set($event)" /> }
    </section>
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; } header { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem 1rem; } .card > header { padding: .875rem 1.25rem; } li { display: flex; align-items: center; flex-wrap: wrap; gap: .25rem 1rem; padding: .625rem 1.25rem; border-top: 1px solid var(--line); } li b { width: 11rem; font-weight: 600; } li .mono { color: var(--muted); overflow-wrap: anywhere; } li app-icon.good { color: var(--good); } li app-icon.bad { color: var(--bad); }
    .json { display: grid; gap: .625rem; } app-json { height: min(46rem, 72dvh); background: var(--card); }
  `,
})
export class OnboardReview {
  private readonly desk = inject(Desk);
  protected readonly onboardings = inject(Onboardings);
  readonly partner = input.required<Partner>();
  readonly made = input.required<OnboardingRecord>();
  readonly step = output<number>();
  protected readonly round = signal(0);
  protected readonly draft = linkedSignal<Json, string | null>({ source: () => this.made().record, computation: () => null });
  protected readonly whole = computed(() => this.made().record);
  protected readonly typed = computed(() => (this.draft()?.trim() ? object(this.draft()!) : null));
  protected readonly changed = computed(() => this.draft() !== null && JSON.stringify(this.typed()) !== JSON.stringify(this.whole()));
  protected readonly own = computed(() => this.onboardings.of(this.partner()).changes.length);
  protected readonly undone = computed(() => this.onboardings.of(this.partner()).changes.map(({ path }) => ({ path, value: undefined })));
  protected readonly copied = signal(false);
  protected readonly backbone = computed(() => !!this.made().templates?.length);
  protected readonly passes = computed(() => (this.made().record['apis'] as Json[]).flatMap((api) => {
    const one = this.made().apis.find((a) => a.name === api['name']);
    const verified = !!one && this.onboardings.state(this.partner(), one.id) === 'yes';
    return (api['apiMappings'] as Json[]).map((mapping) => ({ api: String(api['name']), flow: String((mapping['passthrough'] as { template?: Json } | null)?.template?.['flowName'] ?? mapping['partnerFlowName'] ?? ''), verified }));
  }));

  protected discard() {
    this.draft.set(null);
    this.round.update((n) => n + 1);
  }
  /** What was typed becomes changes of single values, so that everything else is still worked out. */
  protected async use() {
    const changes = differences(this.whole(), this.typed());
    if (!changes) return this.desk.say('A field was added or removed at the top of the record. The platform knows only the fields that are there, so change their values.', 'bad');
    await this.onboardings.change(this.partner().id, changes);
  }
  protected text() {
    return JSON.stringify(this.whole(), null, 2);
  }
  protected async copy() {
    try {
      await navigator.clipboard.writeText(this.text());
      this.copied.set(true);
      setTimeout(() => this.copied.set(false), 1500);
    } catch {
      this.desk.say('The browser did not allow copying. Download it instead.', 'bad');
    }
  }
  protected download() {
    save(new Blob([this.text()], { type: 'application/json' }), `${String(this.whole()['code'] || 'biller')}-onboarding.json`);
  }
}
