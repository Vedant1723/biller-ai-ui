import { Component, ElementRef, input, output, signal, viewChild } from '@angular/core';
import { pretty } from '../core/text';
import { Icon } from './icon';

/** A box for a sample: pasted, typed, dropped into it, or opened from a file. What comes in one long line is laid out. */
@Component({
  selector: 'app-sample',
  imports: [Icon],
  host: { '[class.over]': 'over()' },
  template: `
    <div class="head"><label [attr.for]="name()">{{ label() }}</label><ng-content /><button type="button" class="ico s" [attr.aria-label]="'Open a file for ' + label()" title="Open a file, or drop it into the box" (click)="file.click()"><app-icon name="upload" /></button></div>
    <textarea #box [id]="name()" class="mono" spellcheck="false" autocomplete="off" [rows]="rows()" [placeholder]="hint()" [value]="text()" (input)="typed.emit(box.value)" (paste)="pasted()" (dragover)="drag($event)" (dragleave)="over.set(false)" (drop)="drop($event)"></textarea>
    <input #file type="file" class="sr" tabindex="-1" aria-hidden="true" accept=".json,.xml,.txt,.log" (change)="open(file.files?.[0]); file.value = ''" />
    @if (says() !== null) { <p>{{ failed() || says() }}</p> }
  `,
  styles: `
    :host { display: block; min-width: 0; } .head { display: flex; align-items: center; gap: .375rem; min-height: 1.75rem; margin-bottom: .1875rem; } label { flex: 1; font-weight: 560; color: var(--voice, inherit); } .ico { color: var(--muted); }
    textarea { width: 100%; resize: vertical; } :host(.over) textarea { border-color: var(--ink) !important; background: var(--hover); } p { min-height: 1.3125rem; margin-top: .125rem; color: var(--muted); font-size: .875rem; }
  `,
})
export class Sample {
  readonly name = input.required<string>();
  readonly label = input.required<string>();
  readonly text = input('');
  readonly hint = input('');
  readonly rows = input(9);
  /** A line below the box. null: there is no place for one. */
  readonly says = input<string | null>(null);
  readonly typed = output<string>();
  protected readonly over = signal(false);
  protected readonly failed = signal('');
  private readonly box = viewChild.required<ElementRef<HTMLTextAreaElement>>('box');

  /** JSON in one line cannot be read by a person. Anything else stays as it was pasted. */
  protected pasted() {
    setTimeout(() => {
      const box = this.box().nativeElement;
      const text = laidOut(box.value);
      if (text !== box.value) this.fill(text);
    });
  }
  private fill(text: string) {
    this.box().nativeElement.value = text;
    this.failed.set('');
    this.typed.emit(text);
  }
  protected drag(event: DragEvent) {
    if (!event.dataTransfer?.types.includes('Files')) return;
    // The page takes files too, for whole documents. Here it belongs to this box.
    event.preventDefault();
    event.stopPropagation();
    this.over.set(true);
  }
  protected drop(event: DragEvent) {
    if (!event.dataTransfer?.files.length) return;
    event.preventDefault();
    event.stopPropagation();
    this.over.set(false);
    void this.open(event.dataTransfer.files[0]);
  }
  protected async open(file?: File) {
    if (!file) return;
    if (file.size > 2_000_000) return void this.failed.set('This file is too large for one sample. A whole document belongs to “From a document of the partner”.');
    const text = await file.text();
    if (/\0/.test(text)) return void this.failed.set('This is no text file. A whole document belongs to “From a document of the partner”.');
    this.fill(laidOut(text.trim()));
  }
}

/** One long line of JSON over several lines. Its values stay exactly as they are. */
export function laidOut(text: string) {
  const said = text.trim();
  return /^[[{]/.test(said) && said.split('\n').length < 3 ? pretty(said) : text;
}
