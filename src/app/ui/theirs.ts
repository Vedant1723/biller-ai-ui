import { Component, computed, input, signal } from '@angular/core';
import { Operation, Side } from '../core/models';
import { said } from '../core/partners';
import { SIDES } from '../core/works';
import { Code } from './code';
import { Icon } from './icon';

/** What a partner takes and what it answers, the way its document has them. */
@Component({
  selector: 'app-theirs',
  imports: [Code, Icon],
  template: `
    @for (s of sides(); track s.side) {
      <section>
        <header><h3>{{ s.label }}</h3>@if (s.text) { <span class="kind">{{ s.kind }}</span> }@if (s.text) { <button class="ico s" [attr.aria-label]="'Copy the ' + s.label.toLowerCase()" title="Copy" (click)="copy(s)"><app-icon [name]="copied() === s.side ? 'check' : 'copy'" /></button> }</header>
        @if (s.text) { <app-code [text]="s.text" [json]="s.json" direction="REQUEST" [label]="s.label" /> } @else { <p>The document has none.</p> }
      </section>
    }
  `,
  styles: `
    :host { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 20rem), 1fr)); gap: .75rem; } section { display: flex; flex-direction: column; min-width: 0; max-height: 19rem; overflow: hidden; border: 1px solid var(--line); border-radius: var(--round); } header { flex: none; display: flex; align-items: center; min-height: 2.25rem; padding: 0 .375rem 0 1rem; border-bottom: 1px solid var(--line); } h3 { flex: 1; font-size: .875rem; color: var(--theirs); } .kind { margin-right: .5rem; font-size: .8125rem; color: var(--muted); } .ico { color: var(--muted); } app-code { flex: 1 1 auto; } p { padding: .625rem 1rem; color: var(--muted); }
  `,
})
export class Theirs {
  readonly operation = input.required<Operation>();
  protected readonly copied = signal<Side | ''>('');
  protected readonly sides = computed(() => SIDES.map((side) => {
    const sample = side === 'request' ? this.operation().request : this.operation().response;
    return { side, label: side === 'request' ? 'Partner’s request' : 'Partner’s response', text: said(sample), kind: sample?.format === 'ISO' ? 'ISO 8583' : (sample?.format ?? ''), json: sample?.format === 'JSON' };
  }));

  protected async copy({ side, text }: { side: Side; text: string }) {
    await navigator.clipboard?.writeText(text).catch(() => undefined);
    this.copied.set(side);
    setTimeout(() => this.copied.set(''), 1500);
  }
}
