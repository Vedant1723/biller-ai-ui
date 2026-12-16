import { Component, computed, inject, linkedSignal, output, signal } from '@angular/core';
import { Payloads } from '../core/models';
import { emptyPayloads, progress } from '../core/payload';
import { Store } from '../core/store';
import { SideForm } from './side-form';

/** Adds or edits one side of an open transformation. */
@Component({
  selector: 'app-payload-form',
  imports: [SideForm],
  template: `
    <form (submit)="$event.preventDefault(); submit()" (keydown.control.enter)="submit()" (keydown.meta.enter)="submit()">
      <h2>{{ p().direction === 'REQUEST' ? 'Request' : 'Response' }}</h2>
      <app-side-form [(p)]="p" [strict]="strict()" />
      <div class="bottom">
        <label class="toggle" title="Start from mappings you approved for payloads like this one">
          <input type="checkbox" [checked]="p().useLearned" (change)="learned($any($event.target).checked)" />Reuse approved mappings
        </label>
        <span class="grow"></span>
        @if (store.form() && store.version()) { <button type="button" class="quiet" (click)="store.form.set(null)">Cancel</button> }
        <button class="primary" [disabled]="!!store.busy()" title="Ctrl + Enter">{{ store.version() ? 'Generate again' : 'Generate' }}</button>
      </div>
    </form>
  `,
  styles: `
    :host { display: block; width: 100%; }
    form { background: var(--paper); border: 1px solid var(--line); border-radius: 1.375rem; box-shadow: var(--lift); padding: .75rem; }
    h2 { margin: .125rem .25rem .625rem; font-size: 1.0625rem; font-weight: 650; }
    .bottom { display: flex; align-items: center; gap: .625rem; flex-wrap: wrap; margin-top: .75rem; }
  `,
})
export class PayloadForm {
  protected readonly store = inject(Store);
  readonly submitted = output<Payloads>();
  private readonly start = computed(() => this.store.form() ?? emptyPayloads(this.store.side() === 'response' ? 'RESPONSE' : 'REQUEST'));
  protected readonly p = linkedSignal<Payloads>(() => structuredClone(this.start()));
  protected readonly strict = signal(false);

  protected learned(useLearned: boolean) {
    this.p.update((p) => ({ ...p, useLearned }));
  }
  protected submit() {
    this.strict.set(true);
    if (progress(this.p()) === 'ready' && !this.store.busy()) this.submitted.emit(structuredClone(this.p()));
  }
}
