import { Component, computed, effect, inject, OnDestroy, signal, untracked } from '@angular/core';
import { Icon } from '../ui/icon';
import { HubApi } from './hub-api';
import { TemplateSummary } from './hub-models';
import { HubStore } from './hub-store';

/** Find a Sculpt template by typing part of its flow name. Results come as you type, a page at a time. */
@Component({
  selector: 'app-template-search',
  imports: [Icon],
  template: `
    <form role="search" (submit)="$event.preventDefault(); exact()">
      <label for="template-search">Flow name</label>
      <div class="box">
        <app-icon name="search" />
        <input id="template-search" type="search" autocomplete="off" spellcheck="false" maxlength="120" placeholder="Type part of a flow name, such as pay" [value]="query()" (input)="query.set($any($event.target).value)" (keydown.arrowdown)="focusFirst($event)" />
        @if (loading()) { <span class="spin" role="status" aria-label="Searching"></span> }
      </div>
    </form>
    <p class="meta" aria-live="polite">
      @if (problem()) { <span class="bad">{{ problem() }}</span> }
      @else if (result(); as r) {
        @if (r.total) { {{ r.total }} {{ r.total === 1 ? 'template' : 'templates' }} in {{ store.country() }}{{ r.query ? ' matching “' + r.query + '”' : '' }} }
        @else { No templates{{ r.query ? ' matching “' + r.query + '”' : '' }} in {{ store.country() }}. Check the spelling, or search with fewer letters. }
      }
    </p>
    @if (items().length) {
      <ul class="results">
        @for (t of items(); track t.flowName + t.tenantId) {
          <li>
            <button [disabled]="!!store.busy()" (click)="open(t)">
              <span class="name">{{ t.flowName }}</span>
              <span class="tags">
                @if (t.tenantId && t.tenantId !== store.opco()) { <em>tenant {{ t.tenantId }}</em> }
                @if (t.status === 'DISABLED') { <em class="off">disabled</em> }
              </span>
              <span class="sides">
                <i [class.on]="t.hasRequest">Request{{ t.requestType ? ' ' + type(t.requestType) : '' }}</i>
                <i [class.on]="t.hasResponse">Response{{ t.responseType ? ' ' + type(t.responseType) : '' }}</i>
                @if (t.updatedAt) { <span>Changed {{ t.updatedAt.slice(0, 10) }}</span> }
              </span>
            </button>
          </li>
        }
      </ul>
      @if (!result()?.last) { <button class="more chip" [disabled]="loading()" (click)="more()">Show more</button> }
    }
  `,
  styles: `
    :host { display: block; margin-top: .875rem; }
    label { display: block; font-size: .875rem; color: var(--soft); margin-bottom: .25rem; }
    .box { display: flex; align-items: center; gap: .5rem; padding: 0 .75rem; border: 1px solid var(--line); border-radius: .5rem; background: var(--rail); } .box:focus-within { border-color: var(--source); }
    .box app-icon { width: 1rem; height: 1rem; color: var(--muted); flex: none; } .box input { flex: 1; border: 0; background: none; padding: .625rem 0; outline: none; font-size: 1rem; }
    .spin { width: .875rem; height: .875rem; border-radius: 50%; border: 2px solid var(--line); border-top-color: var(--template); animation: turn .7s linear infinite; } @keyframes turn { to { rotate: 1turn; } }
    .meta { min-height: 1.25rem; margin: .5rem 0; color: var(--muted); font-size: .875rem; } .bad { color: var(--bad); }
    .results { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--line); }
    .results button { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: .25rem .75rem; width: 100%; text-align: left; padding: .625rem .25rem; border-bottom: 1px solid var(--line); transition: background .12s; }
    .results button:hover, .results button:focus-visible { background: var(--side); } .name { font-weight: 550; overflow-wrap: anywhere; }
    .tags { display: flex; gap: .375rem; } em { font-style: normal; font-size: .75rem; color: var(--soft); padding: 0 .375rem; border: 1px solid var(--line); border-radius: .25rem; } em.off { color: var(--muted); }
    .sides { grid-column: 1 / -1; display: flex; flex-wrap: wrap; gap: .25rem .875rem; font-size: .8125rem; color: var(--muted); } .sides i { font-style: normal; } .sides i::before { content: '○ '; } .sides i.on { color: var(--soft); } .sides i.on::before { content: '● '; color: var(--template); }
    .more { margin-top: .75rem; }
    @media (prefers-reduced-motion: reduce) { .spin { animation-duration: 2s; } }
  `,
})
export class TemplateSearch implements OnDestroy {
  protected readonly store = inject(HubStore);
  private readonly api = inject(HubApi);
  protected readonly query = signal('');
  protected readonly loading = signal(false);
  protected readonly problem = signal('');
  protected readonly result = signal<{ total: number; page: number; last: boolean; query: string } | null>(null);
  protected readonly items = signal<TemplateSummary[]>([]);
  private timer = 0;
  private asked = 0;
  private readonly key = computed(() => `${this.store.opco()}|${this.query().trim()}`);

  constructor() {
    // Search shortly after typing stops, and again when the country changes. Empty shows the first page of everything.
    effect(() => {
      this.key();
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => untracked(() => void this.search(0)), this.query().trim() ? 300 : 0);
    });
  }

  protected type(kind: string) {
    const match = /^(JSON|XML|ISO)TO(JSON|XML|ISO)$/.exec(kind.toUpperCase());
    return match ? `${match[1]} → ${match[2]}` : kind;
  }

  private async search(page: number) {
    const query = this.query().trim();
    const ticket = ++this.asked;
    this.loading.set(true);
    try {
      const found = await this.api.templates(this.store.opco(), query, page);
      if (ticket !== this.asked) return; // A newer search has started.
      this.problem.set('');
      this.result.set({ total: found.total, page: found.page, last: found.last, query: found.query });
      this.items.update((all) => (page ? [...all, ...found.items] : found.items));
    } catch (error) {
      if (ticket !== this.asked) return;
      this.problem.set((error as Error).message);
      if (!page) this.items.set([]);
    } finally {
      if (ticket === this.asked) this.loading.set(false);
    }
  }

  protected more() {
    void this.search((this.result()?.page ?? 0) + 1);
  }

  protected open(t: TemplateSummary) {
    void this.store.findTemplate(this.store.opco(), { id: t.flowName, ...(t.tenantId && t.tenantId !== this.store.opco() ? { tenantId: t.tenantId } : {}) });
  }

  /** Enter opens the exact match, or the only result. */
  protected exact() {
    const query = this.query().trim().toLowerCase();
    const items = this.items();
    const hit = items.find((t) => t.flowName.toLowerCase() === query) ?? (items.length === 1 ? items[0] : null);
    if (hit) this.open(hit);
    else if (query) void this.store.findTemplate(this.store.opco(), { id: this.query().trim() });
  }

  protected focusFirst(event: Event) {
    event.preventDefault();
    (document.querySelector('app-template-search .results button') as HTMLElement | null)?.focus();
  }

  ngOnDestroy() {
    clearTimeout(this.timer);
  }
}
