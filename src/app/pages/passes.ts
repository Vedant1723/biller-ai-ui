import { Component, effect, inject, signal, untracked } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { show } from '../core/fields';
import { Json } from '../core/models';
import { Nav } from '../core/nav';
import { Records } from '../core/records';
import { Icon } from '../ui/icon';

/** The pass-throughs of one route. The organisation lists them only by route. */
@Component({
  selector: 'app-passes-page',
  imports: [Icon],
  template: `
    @if (items(); as all) {
      <div class="page">
        <header><div class="grow"><h1>Pass-throughs of {{ route() }}</h1><p>In {{ desk.country(opco()) }}. <a class="link" [href]="'#/route/' + opco() + '/' + route()">Open the route</a></p></div><button class="btn" (click)="records.create('passthrough', opco(), { routeId: route() })"><app-icon name="plus" />New pass-through</button></header>
        <ul class="card">
          @for (i of all; track $index) {
            <li><button (click)="nav.go('passthrough', opco(), route(), show(i['id']))"><b>{{ show(i['name']) || 'No name' }}</b><span class="mono grow">{{ show(i['method']) }} {{ show(i['domain']) }}{{ show(i['apiUrl']) }}</span>@if (i['valid'] === false) { <span class="state off">Disabled</span> }<app-icon name="right" /></button></li>
          } @empty { <li class="none">This route has no pass-throughs yet, or it does not exist.</li> }
        </ul>
      </div>
    } @else if (problem()) { <div class="page"><h1>They could not be listed</h1><p class="muted">{{ problem() }}</p></div> }
  `,
  styles: `
    .page { display: grid; gap: 1rem; max-width: 66rem; align-content: start; } header { display: flex; align-items: center; gap: 1rem; flex-wrap: wrap; } header p { color: var(--soft); margin-top: .1875rem; } h1 { overflow-wrap: anywhere; } .card { overflow: hidden; } li + li { border-top: 1px solid var(--line); } .none { padding: 1rem 1.25rem; color: var(--muted); }
    li button { display: flex; align-items: center; gap: 1rem; width: 100%; padding: .75rem 1rem .75rem 1.25rem; } li button:hover { background: var(--hover); } li button:focus-visible { outline-offset: -2px; } li .mono { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } li app-icon { color: var(--muted); }
    @media (max-width: 720px) { header .grow { flex-basis: 100%; } li button { flex-wrap: wrap; gap: 0 1rem; } li .mono { order: 1; flex-basis: 80%; } li app-icon { margin-left: auto; } }
  `,
})
export class PassesPage {
  private readonly api = inject(Api);
  protected readonly desk = inject(Desk);
  protected readonly nav = inject(Nav);
  protected readonly records = inject(Records);
  protected readonly show = show;
  protected readonly opco = signal('');
  protected readonly route = signal('');
  protected readonly items = signal<Json[] | null>(null);
  protected readonly problem = signal('');

  constructor() {
    effect(() => {
      const [[opco, route], ready] = [this.nav.parts(), !!this.desk.status()];
      if (!ready || !opco || !route) return;
      this.opco.set(opco);
      this.route.set(route);
      this.items.set(null);
      this.problem.set('');
      // Once: what goes on meanwhile is no reason to ask again.
      untracked(() => void this.desk.run('Looking', () => this.api.read('passthrough', opco, { id: route }).catch((error) => (this.problem.set((error as Error).message), null))).then((answer) => answer && opco + route === this.opco() + this.route() && this.items.set(answer.items ?? [])));
    });
  }
}
