import { Component, computed, input, model, output, signal } from '@angular/core';
import { Json } from '../core/models';
import { object } from '../core/text';
import { Icon } from './icon';
import { JsonView } from './json';
import { Popup } from './popup';

/** A flow template as one JSON, the way Sculpt keeps it: to look at, to copy, and to change in one go. */
@Component({
  selector: 'app-raw',
  imports: [Icon, JsonView, Popup],
  template: `
    <app-popup heading="Raw conf" (escaped)="dirty() || closed.emit()">
      <button acts class="btn main submit" [disabled]="!dirty() || !typed()" title="Use these changes in the flow template" (click)="used.emit(typed()!)">Submit</button>
      <button acts class="btn cancel" (click)="cancel()">Cancel</button>
      <button acts class="btn reset" [disabled]="!dirty()" (click)="discard()">Reset</button>
      <p acts class="muted">{{ about() }}</p>
      <button tools class="btn plain" (click)="copy()"><app-icon [name]="copied() ? 'check' : 'copy'" />{{ copied() ? 'Copied' : 'Copy' }}</button>
      @if (value(); as v) { @for (n of [round()]; track n) { <app-json [value]="v" [begin]="draft()" [editable]="true" label="The flow template as JSON" (typed)="draft.set($event)" /> } }
      @else { <ng-content /> }
    </app-popup>
  `,
  styles: `app-json { height: 100%; border: 0; box-shadow: var(--lift); } p { min-width: 0; }`,
})
export class Raw {
  /** null: it is not there yet, and what is projected says so. */
  readonly value = input.required<Json | null>();
  readonly about = input('');
  /** What someone typed and did not use yet. null: nothing. */
  readonly draft = model<string | null>(null);
  /** The whole record, as someone changed it. */
  readonly used = output<Json>();
  readonly closed = output<void>();
  protected readonly typed = computed(() => (this.draft()?.trim() ? object(this.draft()!) : null));
  protected readonly dirty = computed(() => this.draft() !== null && JSON.stringify(this.typed()) !== JSON.stringify(this.value()));
  protected readonly round = signal(0);
  protected readonly copied = signal(false);

  protected discard() {
    this.draft.set(null);
    this.round.update((n) => n + 1);
  }
  protected cancel() {
    this.discard();
    this.closed.emit();
  }
  protected async copy() {
    await navigator.clipboard?.writeText(JSON.stringify(this.value(), null, 2)).catch(() => undefined);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
  }
}
