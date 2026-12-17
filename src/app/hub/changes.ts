import { Component, input } from '@angular/core';
import { show } from './fields';
import { Change } from './hub-models';

/** Before and after, one row per value. */
@Component({
  selector: 'app-changes',
  template: `
    <table>
      <thead><tr><th scope="col">Field</th>@if (left()) { <th scope="col">{{ left() }}</th> }<th scope="col">{{ right() }}</th></tr></thead>
      <tbody>
        @for (c of changes().slice(0, 100); track c.path) {
          <tr><th scope="row">{{ c.path }}</th>@if (left()) { <td class="old">{{ text(c.before) }}</td> }<td class="new">{{ text(c.after) }}</td></tr>
        }
      </tbody>
    </table>
    @if (changes().length > 100) { <p>Showing 100 of {{ changes().length }}.</p> }
  `,
  styles: `
    :host { display: block; overflow-x: auto; } table { width: 100%; border-collapse: collapse; font-size: .875rem; } th, td { text-align: left; vertical-align: top; padding: .4375rem .625rem .4375rem 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; } thead th { border: 0; color: var(--muted); font-weight: 500; font-size: .8125rem; padding-top: 0; }
    tbody th { font-weight: 600; min-width: 7rem; } td { min-width: 5rem; max-width: 18rem; white-space: pre-wrap; } .old { color: var(--muted); } .new { color: var(--good); font-weight: 600; } p { color: var(--muted); font-size: .875rem; }
  `,
})
export class Changes {
  readonly changes = input.required<Change[]>();
  readonly left = input('Now');
  readonly right = input('After');
  protected text(value: unknown) {
    const text = value === null || value === undefined ? 'not set' : show(value) || 'empty';
    return text.length > 400 ? text.slice(0, 400) + '…' : text;
  }
}
