import { Component, input, output } from '@angular/core';
import { Edit, Explained } from '../core/models';
import { Icon } from './icon';

/** What a template does, or what a part of FreeMarker means, for someone who asked. */
@Component({
  selector: 'app-answer',
  imports: [Icon],
  host: { role: 'status' },
  template: `
    @if (!bare()) { <header><b>{{ answer().title }}</b><button class="ico s" aria-label="Close the answer" (click)="closed.emit()"><app-icon name="close" /></button></header> }
    @if (answer().lines.length) {
      <ul>@for (l of answer().lines; track $index) {
        <li [class.bad]="l.serious"><p>{{ l.text }}@if (l.line) { <small>line {{ l.line }}</small> }</p>@for (f of l.fixes; track f.text) { <button class="btn" (click)="fix.emit(f.edits)">{{ f.text }}</button> }</li>
      }</ul>
    }
    @if (answer().code; as c) { <code>{{ c }}</code> }
    @for (c of answer().cards; track c.name) {
      <div class="about"><p><b class="mono">{{ c.name }}</b> {{ c.text }}</p>@if (c.example) { <p class="mono gives"><span>{{ c.example }}</span> writes <span>{{ c.gives }}</span></p> }</div>
    }
  `,
  styles: `
    :host { display: block; padding: .625rem .5rem .75rem 1rem; border-bottom: 1px solid var(--line); background: var(--paper); overflow-wrap: anywhere; }
    header { display: flex; align-items: center; gap: .5rem; } header b { flex: 1; font-weight: 600; } li { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .75rem; padding: .1875rem .5rem .1875rem 0; } li p { flex: 1 1 16rem; } li.bad p { color: var(--bad); } li .btn { min-height: 1.875rem; } small { margin-left: .5rem; font-size: .8125rem; color: var(--muted); }
    code { display: block; margin: .375rem .5rem .5rem 0; padding: .5rem .75rem; border: 1px solid var(--line); border-radius: var(--round); background: var(--card); white-space: pre-wrap; } .about { padding: .25rem .5rem .25rem 0; } .about b { font-weight: 600; } .gives { color: var(--muted); font-size: .8125rem; white-space: pre-wrap; } .gives span { color: var(--ink); }
  `,
})
export class AnswerCard {
  readonly answer = input.required<Explained>();
  /** Its title stands somewhere else, and it cannot be closed. */
  readonly bare = input(false);
  readonly fix = output<Edit[]>();
  readonly closed = output<void>();
}
