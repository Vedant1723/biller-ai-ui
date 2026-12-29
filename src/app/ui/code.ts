import { Component, computed, ElementRef, input, output, viewChild } from '@angular/core';

const TOKENS =
  /(<#--[\s\S]*?-->)|(<\/?[#@](?:->|[^>"']|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')*>)|([$#]\{(?:[^}"']|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')*\})|("(?:\\.|[^"\\$])*"(?=\s*:))|(<\/?[A-Za-z_][^<>]*>)|("(?:\\.|[^"\\$<])*")/g;
const KINDS = ['comment', 'logic', 'from', 'to', 'tag', 'text'];
/** In plain JSON only its names have a colour. A template in it is one long text. */
const NAMES = /("(?:\\.|[^"\\])*"(?=\s*:))|("(?:\\.|[^"\\])*")/g;

/** Text in the colours of its two voices: what is read from the input, and the names of what is written. Can be edited. */
@Component({
  selector: 'app-code',
  host: { '[class.answer]': "direction() === 'RESPONSE'", '[class.editable]': 'editable()', '[class.wraps]': 'wrap()', '[class.gutter]': 'wrap() && numbered()' },
  template: `
    @if (numbered() && !wrap()) { <div class="numbers" aria-hidden="true" #numbers>@for (n of lines(); track $index) {<span [class.mark]="n === marked()">{{ n }}</span>}</div> }
    <div class="field">
      <pre #shown [attr.tabindex]="editable() ? null : 0" [attr.aria-hidden]="editable() || null"><code>@if (wrap() && numbered()) {@for (row of rows(); track $index) {<span class="row" [class.mark]="$index + 1 === marked()" [attr.data-line]="$index + 1">@for (part of row; track $index) {<span [class]="part.kind">{{ part.text }}</span>}</span>}} @else {@for (part of parts(); track $index) {<span [class]="part.kind">{{ part.text }}</span>}
}</code></pre>
      @if (editable()) {
        <textarea #box [attr.aria-label]="label()" spellcheck="false" autocomplete="off" autocapitalize="off" [attr.wrap]="wrap() ? 'soft' : 'off'" [value]="text()" (input)="typed.emit(box.value)" (scroll)="follow()" (keydown.tab)="indent($any($event))"></textarea>
      }
    </div>
  `,
  styles: `
    /* The editor of Control Room: dark on a light page, too. */
    :host { --paper: #1b1b1b; --card: #1e1e1e; --ink: #d4d4d4; --muted: #8b8b8b; --line: #333; --line-strong: #5a5a5a; --bad: #ff9b90; --bad-soft: #4b1f1f; color-scheme: dark; color: var(--ink); scrollbar-color: #5a5a5a transparent; display: flex; min-width: 0; min-height: 0; overflow: hidden; background: var(--card); }
    .field { position: relative; flex: 1; min-width: 0; display: grid; } .field > * { grid-area: 1 / 1; }
    pre, textarea { margin: 0; padding: .875rem 1rem; font: var(--code); tab-size: 2; white-space: pre; overflow: auto; border: 0 !important; border-radius: 0; box-shadow: none !important; }
    :host(.wraps) :is(pre, textarea) { white-space: pre-wrap; overflow-wrap: anywhere; } textarea { width: 100%; height: 100%; resize: none; background: transparent; color: transparent; caret-color: var(--ink); } textarea::selection { background: #264f78aa; color: transparent; }
    .editable pre, :host(.editable) pre { overflow: hidden; pointer-events: none; }
    .numbers { flex: none; padding: .875rem 0; overflow: hidden; text-align: right; user-select: none; color: var(--muted); font: var(--code); font-size: .75rem; line-height: 1.788; border-right: 1px solid var(--line); background: var(--card); } .numbers span { display: block; padding: 0 .625rem 0 .875rem; opacity: .75; } .numbers .mark { background: var(--bad-soft); color: var(--bad); opacity: 1; }
    /* Long lines go on below, and the number stands at their first row. */
    :host(.gutter) :is(pre, textarea) { padding-left: 4rem; scrollbar-gutter: stable; } :host(.gutter) .field::before { content: ''; grid-area: 1 / 1; width: 3.125rem; border-right: 1px solid var(--line); } .row { display: block; position: relative; min-height: 1lh; } .row::before { content: attr(data-line); position: absolute; left: -4rem; width: 2.5rem; text-align: right; color: var(--muted); opacity: .75; font-size: .75rem; } .row.mark { background: var(--bad-soft); } .row.mark::before { color: var(--bad); opacity: 1; }
    .comment { color: #7fae6b; font-style: italic; } .logic { color: #c99bdc; } .from { color: #e3d58a; } .to { color: #9cdcfe; } .tag { color: #6cb2ee; } .text { color: #d59a7d; }
  `,
})
export class Code {
  readonly text = input.required<string>();
  readonly direction = input<'REQUEST' | 'RESPONSE'>('REQUEST');
  readonly editable = input(false);
  readonly numbered = input(false);
  readonly marked = input(0);
  readonly label = input('Text');
  /** One long line, such as an address, goes on in the next one. */
  readonly wrap = input(false);
  /** A whole record, and no template. */
  readonly json = input(false);
  readonly typed = output<string>();
  /** Put something around what is selected, or at the caret. hold: what stands there when nothing is selected. */
  insert(before: string, after: string, hold: string) {
    const box = this.box()?.nativeElement;
    if (!box) return;
    const [start, end] = [box.selectionStart, box.selectionEnd];
    const inner = box.value.slice(start, end) || hold;
    this.typed.emit(box.value.slice(0, start) + before + inner + after + box.value.slice(end));
    setTimeout(() => (box.focus(), box.setSelectionRange(start + before.length, start + before.length + inner.length)));
  }
  private readonly shown = viewChild<ElementRef<HTMLElement>>('shown');
  private readonly numbers = viewChild<ElementRef<HTMLElement>>('numbers');
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');
  protected readonly lines = computed(() => Array.from({ length: Math.min(this.text().split('\n').length, 5000) }, (_, i) => i + 1));
  protected readonly parts = computed(() => {
    const text = this.text();
    const [tokens, kinds] = this.json() ? [NAMES, ['to', 'text']] : [TOKENS, KINDS];
    const parts: { kind: string; text: string }[] = [];
    let end = 0;
    // Colouring every piece of a very long text would make typing slow.
    for (const match of text.length > 120_000 ? [] : text.matchAll(tokens)) {
      if (match.index > end) parts.push({ kind: '', text: text.slice(end, match.index) });
      parts.push({ kind: kinds[match.slice(1).findIndex((g) => g !== undefined)], text: match[0] });
      end = match.index + match[0].length;
    }
    if (end < text.length) parts.push({ kind: '', text: text.slice(end) });
    return parts;
  });

  /** The same, line by line. */
  protected readonly rows = computed(() => {
    const rows: { kind: string; text: string }[][] = [[]];
    for (const part of this.parts()) {
      const [first, ...more] = part.text.split('\n');
      if (first) rows.at(-1)!.push({ kind: part.kind, text: first });
      for (const text of more) rows.push(text ? [{ kind: part.kind, text }] : []);
    }
    return rows;
  });

  protected follow() {
    const [box, shown, numbers] = [this.box()?.nativeElement, this.shown()?.nativeElement, this.numbers()?.nativeElement];
    if (!box || !shown) return;
    shown.scrollTop = box.scrollTop;
    shown.scrollLeft = box.scrollLeft;
    if (numbers) numbers.scrollTop = box.scrollTop;
  }
  /** Tab indents, as in any code editor. Escape and then Tab leaves the field. */
  protected indent(event: KeyboardEvent) {
    const box = event.target as HTMLTextAreaElement;
    if (event.shiftKey || box.dataset['leave']) return;
    event.preventDefault();
    box.setRangeText('  ', box.selectionStart, box.selectionEnd, 'end');
    this.typed.emit(box.value);
  }
}
