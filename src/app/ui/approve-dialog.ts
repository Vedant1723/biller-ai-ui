import { afterNextRender, Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { detect, fieldLabel, pretty, problem } from '../core/payload';
import { Store } from '../core/store';
import { Icon } from './icon';

@Component({
  selector: 'app-approve-dialog',
  imports: [Icon],
  template: `
    <dialog #dialog (close)="store.approving.set(false)" aria-labelledby="approve-title">
      <form (submit)="$event.preventDefault(); ok() && store.approve(expected(), comment.value)">
        <header><h2 id="approve-title">Approve version {{ version.number }}</h2><button type="button" class="icon" aria-label="Close" (click)="dialog.close()"><app-icon name="close" /></button></header>
        <p>The template is run again on your example. If the result matches the output below, everything here is reused for payloads like this one, and the model learns the field names, for everyone on this service.</p>
        @if (missing.length) { <p class="warn"><app-icon name="alert" />No source yet for {{ missing.join(', ') }}. The sample value will be sent.</p> }
        <label for="expected">Expected output</label>
        <textarea id="expected" spellcheck="false" [value]="expected()" (input)="expected.set($any($event.target).value)" [placeholder]="'Paste the correct ' + version.payloads.targetFormat + ' output for your example'"></textarea>
        <p class="bad" aria-live="polite">{{ error() }}</p>
        @if (filled) { <p class="note">Filled in from your last test. Read it through: approving a wrong value teaches that mistake.</p> }
        <label for="comment">Note (optional)</label>
        <input #comment id="comment" maxlength="2000" />
        <label class="agree"><input type="checkbox" [checked]="clean()" (change)="clean.set($any($event.target).checked)" />These payloads contain no real customer data or credentials</label>
        <footer><button type="button" class="quiet" (click)="dialog.close()">Cancel</button><button class="primary" [disabled]="!ok()">Approve</button></footer>
      </form>
    </dialog>
  `,
  styles: `
    dialog { border: 1px solid var(--line); border-radius: 1.25rem; padding: 1.25rem 1.5rem 1.5rem; width: min(36rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); background: var(--paper); color: var(--ink); box-shadow: 0 1.5rem 4rem rgb(8 28 36 / .25); } dialog::backdrop { background: rgb(8 24 30 / .45); }
    header { display: flex; justify-content: space-between; align-items: center; } h2 { margin: 0; font-size: 1.25rem; letter-spacing: -.01em; } p { margin: .5rem 0 1rem; color: var(--soft); line-height: 1.5; }
    label { font-weight: 600; display: block; margin-bottom: .375rem; } textarea { width: 100%; min-height: 11rem; font: var(--code); padding: .75rem; border-radius: .75rem; resize: vertical; } #comment { width: 100%; }
    .note, .bad { font-size: .875rem; margin: .25rem 0 .875rem; } .bad { color: var(--bad); } .bad:empty { display: none; } .warn { display: flex; gap: .5rem; } .warn app-icon { color: var(--warn); }
    .agree { display: flex; gap: .625rem; align-items: flex-start; font-weight: 400; margin: 1rem 0; } .agree input { margin-top: .25rem; } footer { display: flex; justify-content: flex-end; gap: .5rem; }
  `,
})
export class ApproveDialog {
  protected readonly store = inject(Store);
  protected readonly version = this.store.version()!;
  protected readonly missing = this.store.unmapped().map(fieldLabel);
  private readonly last = this.version.runs.find((r) => r.result.passed && r.input === this.version.payloads.source);
  protected readonly filled = !!this.last;
  protected readonly expected = signal(this.last ? pretty(this.last.result.output, this.version.payloads.targetFormat) : '');
  protected readonly clean = signal(false);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  protected readonly error = computed(() => (detect(this.expected()) ? problem(this.expected(), this.version.payloads.targetFormat) : null));
  protected readonly ok = computed(() => this.clean() && !!this.expected().trim() && !problem(this.expected(), this.version.payloads.targetFormat));

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }
}
