import { Component, input } from '@angular/core';
import { Line } from '../core/models';

const KINDS: Record<string, string> = { '+': 'plus', '-': 'minus', '…': 'gap', ' ': '' };

/** The changed lines of a template, with a little of what is around them. */
@Component({
  selector: 'app-lines',
  host: { '[class.wrap]': 'wrap()' },
  template: `<pre tabindex="0">@for (l of lines(); track $index) {<span [class]="kinds[l.kind]">{{ l.kind === '…' ? '⋯' : l.kind + ' ' + l.text }}</span>}</pre>`,
  styles: `
    :host { display: block; min-width: 0; } pre { margin: 0; max-height: 19rem; overflow: auto; border: 1px solid var(--line); border-radius: var(--round); background: var(--paper); font: var(--code); padding: .5rem 0; }
    span { display: block; padding: 0 .875rem; white-space: pre; width: max-content; min-width: 100%; } .plus { background: var(--good-soft); color: var(--good); } .minus { background: var(--bad-soft); color: var(--bad); } :host(.wrap) span { white-space: pre-wrap; overflow-wrap: anywhere; width: auto; } .gap { color: var(--muted); }
  `,
})
export class Lines {
  readonly lines = input.required<Line[]>();
  /** Long lines go on in the next one, as with an address that stands on a single line. */
  readonly wrap = input(false);
  protected readonly kinds = KINDS;
}
