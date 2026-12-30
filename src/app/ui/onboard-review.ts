import { Component, computed, inject, input, linkedSignal, signal, viewChild } from '@angular/core';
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
    <section class="json">
      <header>
        <p class="muted">{{ backbone() ? 'With BACKBONE there are no pass-throughs, so its ' + flows() + ' templates are created on their own.' : flows() === 1 ? 'With 1 pass-through and its verified templates.' : 'With ' + flows() + ' pass-throughs and their verified templates.' }}</p>
        @if (changed()) { <button class="btn main use" [disabled]="!typed() || onboardings.busy()" (click)="use()">Use the changes</button><button class="btn" (click)="discard()">Reset</button><button class="btn plain" [disabled]="!typed()" (click)="view().format()">Format</button> }
        @else if (own()) { <span class="muted">{{ own() }} {{ own() === 1 ? 'value was' : 'values were' }} changed by hand.</span><button class="link" (click)="onboardings.change(partner().id, undone())">Take them back</button> }
        <span class="grow"></span>
        <button class="btn" [disabled]="changed()" (click)="copy()"><app-icon [name]="copied() ? 'check' : 'copy'" />{{ copied() ? 'Copied' : 'Copy' }}</button>
        <button class="btn main load" [disabled]="changed()" (click)="download()"><app-icon name="download" />Download</button>
      </header>
      @for (n of [round()]; track n) { <app-json [value]="whole()" [begin]="draft()" [editable]="true" label="The onboarding JSON" (typed)="draft.set($event)" /> }
    </section>
  `,
  styles: `
    header { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; }
    .json { display: grid; gap: .625rem; } app-json { height: calc(100dvh - 15rem); min-height: 20rem; background: var(--card); }
  `,
})
export class OnboardReview {
  private readonly desk = inject(Desk);
  protected readonly onboardings = inject(Onboardings);
  readonly partner = input.required<Partner>();
  readonly made = input.required<OnboardingRecord>();
  protected readonly round = signal(0);
  protected readonly draft = linkedSignal<Json, string | null>({ source: () => this.made().record, computation: () => null });
  protected readonly whole = computed(() => this.made().record);
  protected readonly typed = computed(() => (this.draft()?.trim() ? object(this.draft()!) : null));
  protected readonly changed = computed(() => this.draft() !== null && JSON.stringify(this.typed()) !== JSON.stringify(this.whole()));
  protected readonly own = computed(() => this.onboardings.of(this.partner()).changes.length);
  protected readonly undone = computed(() => this.onboardings.of(this.partner()).changes.map(({ path }) => ({ path, value: undefined })));
  protected readonly copied = signal(false);
  protected readonly backbone = computed(() => !!this.made().templates?.length);
  protected readonly flows = computed(() => (this.made().record['apis'] as Json[]).reduce((sum, api) => sum + (api['apiMappings'] as Json[]).length, 0));
  protected readonly view = viewChild.required(JsonView);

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
