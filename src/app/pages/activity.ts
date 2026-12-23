import { Component, computed, inject, signal } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { show } from '../core/fields';
import { nice } from '../core/labels';
import { Past } from '../core/models';
import { Records } from '../core/records';
import { ago } from '../core/text';
import { Icon } from '../ui/icon';

/** What this person has saved, newest first. */
@Component({
  selector: 'app-activity',
  imports: [Icon],
  template: `
    <div class="page">
      <h1>What you have saved</h1>
      @if (problem()) { <div class="say bad"><app-icon name="alert" /><p>{{ problem() }}</p></div> }
      @if (items(); as all) {
        @if (all.length > 8) { <input class="find" placeholder="Find a change" aria-label="Find a change" (input)="query.set($any($event.target).value)" /> }
        @for (d of days(); track d.day) {
          <section><h2>{{ d.day }}</h2>
            <ul class="card">
              @for (p of d.items; track p.id) {
                <li>
                  <details><summary><app-icon [name]="p.kind" /><span class="grow"><b>{{ p.summary }}</b>@if (!p.ok) { <span class="state bad">Not saved</span> }</span><time [attr.datetime]="p.at" [title]="when(p.at)">{{ ago(p.at) }}</time></summary>
                    <div class="more">
                      @if (p.changes.length) { <dl>@for (c of p.changes.slice(0, 30); track c.path) { <dt [title]="c.path">{{ nice(c.path) }}</dt><dd><s>{{ text(c.before) }}</s><b>{{ text(c.after) }}</b></dd> }</dl> }
                      @if (p.ok && p.params.id) { <div class="do"><button class="btn" (click)="records.go(p.kind, p.opco, p.params)">Open it</button>@if (p.back) { <button class="btn" title="It is shown first, and saved when you press Save" (click)="records.putBack(p)"><app-icon name="undo" />Go back to before this</button> }</div> }
                    </div>
                  </details>
                </li>
              }
            </ul>
          </section>
        } @empty { <p class="muted">{{ query() ? 'No change matches “' + query() + '”.' : 'Nothing yet. Everything you save to the organisation’s systems is listed here with its old and new values.' }}</p> }
      } @else if (!problem()) { <p class="wait"><span class="spin"></span>Reading your changes</p> }
    </div>
  `,
  styles: `
    .page { display: grid; gap: 1rem; max-width: 60rem; align-content: start; } .find { width: min(100%, 22rem); } h2 { margin: .5rem 0 .5rem .25rem; } .card { overflow: hidden; } li + li { border-top: 1px solid var(--line); }
    summary { display: flex; align-items: center; gap: .75rem; padding: .75rem 1rem; cursor: pointer; list-style: none; } summary::-webkit-details-marker { display: none; } summary:hover { background: var(--hover); } summary app-icon { color: var(--muted); } summary b { font-weight: 560; margin-right: .75rem; overflow-wrap: anywhere; } time { color: var(--muted); font-size: .875rem; white-space: nowrap; }
    .do { display: flex; flex-wrap: wrap; gap: .5rem; } .more { padding: 0 1rem 1rem 3rem; display: grid; gap: .75rem; justify-items: start; } dl { display: grid; grid-template-columns: minmax(8rem, 12rem) minmax(0, 1fr); gap: .375rem 1rem; } dt { color: var(--soft); } dd { overflow-wrap: anywhere; white-space: pre-wrap; } s { color: var(--muted); margin-right: .5rem; } dd b { font-weight: 560; } .wait { display: flex; align-items: center; gap: .625rem; color: var(--muted); }
    @media (max-width: 720px) { .more { padding-left: 1rem; } dl { grid-template-columns: 1fr; } }
  `,
})
export class Activity {
  private readonly api = inject(Api);
  protected readonly desk = inject(Desk);
  protected readonly records = inject(Records);
  protected readonly nice = nice;
  protected readonly ago = ago;
  protected readonly items = signal<Past[] | null>(null);
  protected readonly problem = signal('');
  protected readonly query = signal('');
  protected readonly days = computed(() => {
    const words = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    const found = new Map<string, Past[]>();
    for (const item of this.items() ?? []) {
      const text = `${item.summary} ${item.opco} ${this.desk.country(item.opco)} ${item.params?.id}`.toLowerCase();
      if (!words.every((w) => text.includes(w))) continue;
      const day = dayOf(item.at);
      found.set(day, [...(found.get(day) ?? []), item]);
    }
    return [...found].map(([day, items]) => ({ day, items }));
  });

  constructor() {
    this.api.history().then((all) => this.items.set(all.map((p) => ({ ...p, changes: p.changes ?? [], params: p.params ?? { id: '' } })))).catch((e: Error) => this.problem.set(e.message));
  }
  protected when(at: string) {
    return new Date(at).toLocaleString();
  }
  protected text(value: unknown) {
    const text = value === null || value === undefined ? 'not set' : show(value) || 'empty';
    return text.length > 240 ? text.slice(0, 240) + '…' : text;
  }
}

export function dayOf(at: string, now = new Date()): string {
  const day = new Date(at);
  const midnight = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((midnight(now) - midnight(day)) / 86_400_000);
  return days <= 0 ? 'Today' : days === 1 ? 'Yesterday' : day.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', ...(day.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }) });
}
