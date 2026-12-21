import { Component, computed, input } from '@angular/core';
import { nice } from './labels';
import { show } from './fields';
import { Change } from './hub-models';

/** Before and after, one row per value. */
@Component({
  selector: 'app-changes',
  template: `
    <table>
      <thead><tr><th scope="col">Field</th>@if (left()) { <th scope="col">{{ left() }}</th> }<th scope="col">{{ right() }}</th></tr></thead>
      <tbody>
        @for (c of short(); track c.path) {
          <tr><th scope="row" [title]="c.path">{{ nice(c.path) }}</th>@if (left()) { <td class="old">{{ text(c.before) }}</td> }<td class="new">{{ text(c.after) }}</td></tr>
        }
      </tbody>
    </table>
    @for (c of long(); track c.path) {
      <section class="long">
        <h4 [title]="c.path">{{ nice(c.path) }}</h4>
        <div class="pair">
          @if (left()) { <div><span>{{ left() }}</span><pre class="was">@for (l of lines(c.before, c.after); track $index) {<i [class.out]="l.gone">{{ l.text }}</i>
}</pre></div> }
          <div><span>{{ right() }}</span><pre class="now">@for (l of lines(c.after, c.before); track $index) {<i [class.in]="l.gone">{{ l.text }}</i>
}</pre></div>
        </div>
      </section>
    }
    @if (changes().length > 100) { <p>Showing 100 of {{ changes().length }}.</p> }
  `,
  styles: `
    :host { display: block; overflow-x: auto; } table { width: 100%; border-collapse: collapse; font-size: .875rem; } th, td { text-align: left; vertical-align: top; padding: .4375rem .625rem .4375rem 0; border-top: 1px solid var(--line); overflow-wrap: anywhere; } thead th { border: 0; color: var(--muted); font-weight: 500; font-size: .8125rem; padding-top: 0; }
    tbody th { font-weight: 600; min-width: 7rem; } td { min-width: 5rem; max-width: 18rem; white-space: pre-wrap; } .old { color: var(--muted); } .new { color: var(--good); font-weight: 600; } p { color: var(--muted); font-size: .875rem; }
    table:not(:has(tbody tr)) { display: none; }
    .long { margin-top: 1rem; } h4 { margin: 0 0 .5rem; font-size: .875rem; } .pair { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: .75rem; } .pair span { display: block; color: var(--muted); font-size: .8125rem; margin-bottom: .25rem; }
    pre { margin: 0; padding: .625rem .75rem; border: 1px solid var(--line); border-radius: .5rem; background: var(--rail); font: var(--code); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 22rem; overflow: auto; } pre i { display: block; min-height: 1.65em; font-style: normal; } .out { background: var(--bad-soft); color: var(--bad); } .in { background: var(--good-soft); color: var(--good); }
  `,
})
export class Changes {
  readonly changes = input.required<Change[]>();
  readonly left = input('Now');
  readonly right = input('After');
  /** Templates and other long text are compared as code, line by line. */
  private readonly isLong = (c: Change) => [c.before, c.after].some((v) => typeof v === 'string' && (v.includes('\n') || v.length > 120));
  protected readonly nice = nice;
  protected readonly short = computed(() => this.changes().slice(0, 100).filter((c) => !this.isLong(c)));
  protected readonly long = computed(() => this.changes().slice(0, 100).filter((c) => this.isLong(c)));
  protected lines(value: unknown, other: unknown) {
    const theirs = new Set(show(other).split('\n'));
    return show(value).split('\n').map((text) => ({ text, gone: !theirs.has(text) }));
  }
  protected text(value: unknown) {
    const text = value === null || value === undefined ? 'not set' : show(value) || 'empty';
    return text.length > 400 ? text.slice(0, 400) + '…' : text;
  }
}
