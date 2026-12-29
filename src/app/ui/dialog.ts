import { afterNextRender, Component, ElementRef, input, output, viewChild } from '@angular/core';
import { Icon } from './icon';

let count = 0;

/** A window over the page: a title, what it is about, and one button at the end that does it. A click beside it closes it. */
@Component({
  selector: 'app-dialog',
  imports: [Icon],
  template: `
    <dialog #box [attr.aria-labelledby]="id" [style.--width]="width()" (close)="closed.emit()" (mousedown)="shade($event)">
      <form (submit)="$event.preventDefault(); done.emit()">
        <header><h2 [id]="id">{{ heading() }}</h2><button type="button" class="ico" aria-label="Close" (click)="close()"><app-icon name="close" /></button></header>
        <div class="body"><ng-content /></div>
        <footer><ng-content select="[foot]" /></footer>
      </form>
    </dialog>
  `,
  styles: `
    dialog { width: min(var(--width), calc(100vw - 1.5rem)); max-height: calc(100dvh - 3rem); padding: 0; border: 1px solid var(--line); border-radius: var(--round); background: var(--card); color: var(--ink); box-shadow: var(--float); overflow: hidden; } dialog[open] { animation: appear var(--quick); } dialog::backdrop { background: var(--shade); }
    form { display: flex; flex-direction: column; max-height: calc(100dvh - 3rem - 2px); } header { display: flex; align-items: center; justify-content: space-between; gap: .75rem; padding: .875rem .875rem .875rem 1.375rem; } h2 { font-size: 1.1875rem; min-width: 0; overflow-wrap: anywhere; }
    .body { flex: 1; overflow-y: auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: .875rem; padding: .25rem 1.375rem 1.25rem; align-content: start; }
    footer { display: flex; align-items: center; justify-content: flex-end; gap: .5rem; padding: .75rem .875rem .75rem .75rem; border-top: 1px solid var(--line); background: var(--paper); }
    @media (max-width: 720px) { .body { padding-inline: 1rem; } header { padding-left: 1rem; } footer { flex-wrap: wrap; } }
  `,
})
export class Dialog {
  readonly heading = input.required<string>();
  readonly width = input('44rem');
  readonly closed = output<void>();
  /** The button in the footer, or Enter in a field. */
  readonly done = output<void>();
  protected readonly id = 'dialog-' + ++count;
  private readonly box = viewChild.required<ElementRef<HTMLDialogElement>>('box');

  constructor() {
    // The field with “autofocus” gets the focus, if there is one.
    afterNextRender(() => this.box().nativeElement.showModal?.());
  }
  close() {
    const box = this.box().nativeElement;
    if (box.close) box.close();
    else this.closed.emit();
  }
  protected shade(event: Event) {
    if (event.target === this.box().nativeElement) this.close();
  }
}
