import { Component, computed, input } from '@angular/core';

const TOKENS =
  /(<#--[\s\S]*?-->)|(<\/?#(?:->|[^>"']|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')*>)|(\$\{(?:[^}"']|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')*\})|("(?:\\.|[^"\\$])*"(?=\s*:))|(<\/?[A-Za-z_][^<>]*>)/g;
const KINDS = ['comment', 'directive', 'value', 'key', 'tag'];

@Component({
  selector: 'app-code',
  template: `<pre tabindex="0"><code>@for (part of parts(); track $index) {<span [class]="part.kind">{{ part.text }}</span>}</code></pre>`,
  styles: `
    :host { display: block; min-width: 0; }
    pre { margin: 0; padding: 1rem; overflow: auto; max-height: inherit; font: var(--code); white-space: pre-wrap; overflow-wrap: anywhere; tab-size: 2; }
    .comment { color: var(--muted); }
    .directive { color: var(--target); }
    .value { color: var(--source); font-weight: 600; }
    .key, .tag { color: var(--soft); }
  `,
})
export class Code {
  readonly text = input.required<string>();
  protected readonly parts = computed(() => {
    const text = this.text();
    const parts: { kind: string; text: string }[] = [];
    let end = 0;
    for (const match of text.matchAll(TOKENS)) {
      if (match.index > end) parts.push({ kind: '', text: text.slice(end, match.index) });
      parts.push({ kind: KINDS[match.slice(1).findIndex((g) => g !== undefined)], text: match[0] });
      end = match.index + match[0].length;
    }
    if (end < text.length) parts.push({ kind: '', text: text.slice(end) });
    return parts;
  });
}
