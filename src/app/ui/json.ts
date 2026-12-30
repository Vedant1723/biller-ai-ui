import { Component, computed, input, linkedSignal, output, untracked } from '@angular/core';
import { Json } from '../core/models';
import { object } from '../core/text';
import { Code } from './code';

/** A whole record as JSON. What someone types is taken as soon as it is valid, and until then it says so. */
@Component({
  selector: 'app-json',
  imports: [Code],
  template: `
    <app-code [text]="text()" [json]="true" [editable]="editable()" [numbered]="true" [marked]="fault()" [label]="label()" [style.height]="height() || null" (typed)="type($event)" />
    @if (fault() !== 0) { <p role="alert">{{ fault() > 0 ? 'Line ' + fault() + ' has a mistake in it.' : 'This has to be a JSON object.' }} It is used as soon as it is right.</p> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-width: 0; border: 1px solid var(--line); border-radius: .625rem; overflow: hidden; } :host:focus-within { border-color: var(--ours); } app-code { flex: 1 1 auto; } p { flex: none; padding: .4375rem .875rem; color: var(--bad); font-size: .875rem; border-top: 1px solid var(--line); }
  `,
})
export class JsonView {
  readonly value = input.required<Json>();
  readonly editable = input(false);
  readonly label = input('JSON');
  /** Without one it fills the place that it has. */
  readonly height = input('');
  /** What someone typed here before and did not use yet. */
  readonly begin = input<string | null>(null);
  readonly typed = output<string>();
  readonly changed = output<Json>();
  /** Is what stands there usable? */
  readonly valid = output<boolean>();
  private readonly shown = computed(() => JSON.stringify(this.value(), null, 2));
  /** What someone typed stays as it was typed. When the record changes somewhere else, it is written anew. */
  private mine = '';
  protected readonly text = linkedSignal<string, string>({ source: this.shown, computation: (now, before) => (!before ? (untracked(this.begin) ?? now) : this.mine && same(this.mine, now) ? this.mine : now) });
  /** The line with a mistake. -1: it is valid, and no object. 0: fine. */
  protected readonly fault = computed(() => {
    const text = this.text();
    if (object(text) && text.trim()) return 0;
    try {
      JSON.parse(text);
      return -1;
    } catch (error) {
      return lineOf(text, (error as Error).message);
    }
  });

  /** Every line in its place. With a mistake in it, it stays as it was typed. */
  format() {
    const value = this.text().trim() ? object(this.text()) : null;
    if (value) this.type(JSON.stringify(value, null, 2));
  }
  protected type(text: string) {
    this.mine = text;
    this.text.set(text);
    this.typed.emit(text);
    const value = text.trim() ? object(text) : null;
    this.valid.emit(!!value);
    if (value) this.changed.emit(value);
  }
}

function same(typed: string, written: string) {
  try {
    return JSON.stringify(JSON.parse(typed)) === JSON.stringify(JSON.parse(written));
  } catch {
    return false;
  }
}
/** Browsers say where a mistake is in words of their own: “at position 41”, “line 3 column 5”. */
function lineOf(text: string, said: string) {
  const line = /line (\d+)/i.exec(said);
  const at = /position (\d+)/i.exec(said);
  return line ? Number(line[1]) : at ? text.slice(0, Number(at[1])).split('\n').length : text.split('\n').length;
}
