import { Component, computed, input, model, output, signal } from '@angular/core';
import { Json } from '../core/models';
import { object } from '../core/text';
import { Icon } from './icon';
import { JsonView } from './json';

/** A flow template as one JSON, the way Sculpt keeps it: to look at, to copy, and to change in one go. */
@Component({
  selector: 'app-raw',
  imports: [Icon, JsonView],
  template: `
    <header>
      <p>{{ about() }}</p>
      @if (dirty()) {
        <button class="btn plain" (click)="discard()">Discard</button>
        <button class="btn" [disabled]="!typed()" (click)="used.emit(typed()!)">Use these changes</button>
      } @else { <button class="btn" (click)="copy()"><app-icon [name]="copied() ? 'check' : 'copy'" />{{ copied() ? 'Copied' : 'Copy' }}</button> }
    </header>
    @for (n of [round()]; track n) { <app-json [value]="value()" [begin]="draft()" [editable]="true" label="The flow template as JSON" (typed)="draft.set($event)" /> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; overflow: hidden; border-radius: inherit; height: max(28rem, calc(100dvh - var(--bar) - 11rem)); } header { flex: none; display: flex; align-items: center; gap: .5rem; min-height: 3.5rem; padding: .5rem .75rem .5rem 1.375rem; } p { flex: 1; min-width: 0; color: var(--muted); }
    app-json { flex: 1; min-height: 0; border-width: 1px 0 0; border-color: var(--line) !important; border-radius: 0; }
    @media (max-width: 720px) { header { flex-wrap: wrap; padding-left: 1rem; } p { flex-basis: 100%; } }
  `,
})
export class Raw {
  readonly value = input.required<Json>();
  readonly about = input('');
  /** What someone typed and did not use yet. null: nothing. */
  readonly draft = model<string | null>(null);
  /** The whole record, as someone changed it. */
  readonly used = output<Json>();
  protected readonly typed = computed(() => (this.draft()?.trim() ? object(this.draft()!) : null));
  protected readonly dirty = computed(() => this.draft() !== null && JSON.stringify(this.typed()) !== JSON.stringify(this.value()));
  protected readonly round = signal(0);
  protected readonly copied = signal(false);

  protected discard() {
    this.draft.set(null);
    this.round.update((n) => n + 1);
  }
  protected async copy() {
    await navigator.clipboard?.writeText(JSON.stringify(this.value(), null, 2)).catch(() => undefined);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
  }
}
