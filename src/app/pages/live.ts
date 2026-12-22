import { Component, computed, effect, inject, signal } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { LivePartner, Twin } from '../core/models';
import { Nav } from '../core/nav';
import { Works } from '../core/works';
import { Icon } from '../ui/icon';

const list = (names: string[]) => new Intl.ListFormat('en-GB').format(names);

/** One partner in every country: which of its APIs are live where. What is missing somewhere can be put there from here. */
@Component({
  selector: 'app-live-page',
  imports: [Icon],
  template: `
    @if (partner(); as p) {
      <div class="page">
        <header><h1>{{ p.name }}</h1><p>{{ p.templates }} live {{ p.templates === 1 ? 'template' : 'templates' }} in {{ where() }}</p></header>
        <div class="card table">
          <table>
            <thead><tr><th scope="col">API</th>@for (c of p.countries; track c) { <th scope="col">{{ desk.country(c) }}</th> }</tr></thead>
            <tbody>
              @for (a of p.apis; track a.api) {
                <tr><th scope="row">{{ a.name }}</th>
                  @for (c of p.countries; track c) {
                    <td>@for (t of at(a.live, c); track t.flow) { <button class="link mono" [title]="t.flow" (click)="works.openLive(t.opco, t.flow, t.tenant)">{{ t.flow }}</button>@if (t.off) { <span class="state off">Disabled</span> } } @empty { <button class="btn plain" [title]="'Put ' + a.live[0].flow + ' there too'" (click)="works.replicate(a.live[0].opco, a.live[0].flow, a.live[0].tenant, [c])"><app-icon name="plus" />Replicate here</button> }</td>
                  }
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (p.billers.length) {
          <section class="card"><h2>Billers with its name</h2><ul>@for (b of p.billers; track b.opco + b.code) { <li><button class="link" (click)="nav.go('biller', b.opco, b.code)">{{ b.name }}</button><span class="muted">{{ desk.country(b.opco) }}</span><span class="mono muted">{{ b.code }}</span>@if (b.off) { <span class="state off">Disabled</span> }</li> }</ul></section>
        }
        <p class="muted small">This comes from the names of the live templates, as they were last read. <a class="link" href="#/knowledge/templates">Read them again</a></p>
      </div>
    } @else if (problem()) { <div class="page"><h1>Nothing is live under this name</h1><p class="muted">{{ problem() }}</p></div> }
  `,
  styles: `
    .page { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; max-width: 76rem; align-content: start; } header p { color: var(--soft); margin-top: .1875rem; } .table { overflow-x: auto; } table { width: 100%; border-collapse: collapse; } th, td { text-align: left; padding: .625rem 1.125rem; border-top: 1px solid var(--line); vertical-align: middle; } thead th { border: 0; color: var(--muted); font-weight: 560; white-space: nowrap; } tbody th { font-weight: 600; white-space: nowrap; } tbody tr { height: 3.5rem; } tbody th, tbody td { padding-block: .25rem; } td { min-width: 11rem; } td .link { overflow-wrap: anywhere; } td .state { margin-left: .625rem; font-size: .8125rem; } td .btn { min-height: 1.875rem; margin-left: -.875rem; }
    section { padding: 1.125rem 1.25rem; } li { display: flex; align-items: baseline; gap: .875rem; padding: .3125rem 0; }
  `,
})
export class LivePage {
  private readonly api = inject(Api);
  protected readonly desk = inject(Desk);
  protected readonly nav = inject(Nav);
  protected readonly works = inject(Works);
  protected readonly partner = signal<LivePartner | null>(null);
  protected readonly problem = signal('');
  protected readonly where = computed(() => list(this.partner()!.countries.map((c) => this.desk.country(c))));

  constructor() {
    effect(() => {
      const [id, ready] = [this.nav.parts()[0] ?? '', !!this.desk.status()];
      if (!ready || !id) return;
      this.api.partner(id).then((found) => (this.partner.set(found), this.problem.set('')), (error) => (this.partner.set(null), this.problem.set((error as Error).message)));
    });
  }
  protected at(live: (Twin & { off: boolean })[], opco: string) {
    return live.filter((t) => t.opco === opco);
  }
}
