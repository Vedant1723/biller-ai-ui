import { Component, computed, inject } from '@angular/core';
import { Store } from './core/store';
import { Hub, HubView } from './hub/hub';
import { AGENTS } from './hub/hub-models';
import { HubStore, Place } from './hub/hub-store';
import { Icon, IconName } from './ui/icon';
import { Studio } from './ui/studio';

@Component({
  selector: 'app-root',
  imports: [Hub, Studio, Icon],
  template: `
    <nav aria-label="Biller AI">
      <button class="mark" aria-label="Biller AI, start again" title="Biller AI" (click)="home()"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3 28 10v12L16 29 4 22V10z" /><path class="in" d="M16 10.5 21.5 13.7v6.1L16 23l-5.5-3.2v-6.1z" /></svg></button>
      @for (p of places; track p.id) {
        <button [class]="p.tone" [attr.aria-current]="place() === p.id ? 'page' : null" (click)="go(p.id)"><app-icon [name]="p.icon" /><span>{{ p.name }}</span></button>
      }
    </nav>
    <main>
      @if (store.online() === false) { <p class="offline" role="alert">The backend is not reachable. Check that it is running.</p> }
      @if (hubView(); as view) { <app-hub [view]="view" /> } @else { <app-studio /> }
    </main>
  `,
  styles: `
    :host { display: grid; grid-template-columns: 5.25rem minmax(0, 1fr); height: 100dvh; }
    nav { display: flex; flex-direction: column; align-items: stretch; gap: .25rem; padding: .75rem .375rem; background: var(--rail); overflow-y: auto; } nav button { --tone: var(--ink); display: grid; justify-items: center; gap: .25rem; padding: .625rem .125rem; border-radius: .75rem; color: var(--muted); font-size: .75rem; font-weight: 550; } nav button:hover { color: var(--ink); background: var(--side); } nav button[aria-current] { color: var(--tone); background: var(--side); } nav app-icon { width: 1.375rem; height: 1.375rem; }
    .biller { --tone: var(--biller) !important; } .route { --tone: var(--route) !important; } .passthrough { --tone: var(--passthrough) !important; } .template { --tone: var(--template) !important; }
    .mark { margin-bottom: .5rem; } .mark svg { width: 2.25rem; height: 2.25rem; fill: none; stroke: var(--ink); stroke-width: 2; stroke-linejoin: round; } .mark .in { fill: var(--biller); stroke: none; }
    main { display: flex; flex-direction: column; min-width: 0; min-height: 0; } app-hub, app-studio { flex: 1; min-height: 0; } .offline { margin: 0; padding: .5rem 1rem; background: var(--bad-soft); color: var(--ink); text-align: center; }
    @media (max-width: 860px) { :host { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto; } main { order: -1; } nav { flex-direction: row; justify-content: space-around; padding: .25rem; overflow-x: auto; } nav button { padding: .375rem .25rem; flex: 1; font-size: .6875rem; min-width: 3.25rem; } nav .mark { display: none; } }
  `,
})
export class App {
  protected readonly store = inject(Store);
  private readonly hub = inject(HubStore);
  protected readonly place = this.hub.place;
  protected readonly hubView = computed(() => (this.place() === 'studio' ? null : (this.place() as HubView)));
  private readonly icons: Record<string, IconName> = { biller: 'biller', route: 'route', passthrough: 'pass', template: 'template' };
  protected readonly places: { id: Place; name: string; icon: IconName; tone: string }[] = [
    { id: 'talk', name: 'Ask', icon: 'ask', tone: '' },
    ...AGENTS.map((a) => ({ id: a.kind, name: a.name, icon: this.icons[a.kind], tone: a.kind })),
    { id: 'studio', name: 'Transform', icon: 'transform', tone: 'template' },
    { id: 'history', name: 'Changes', icon: 'history', tone: '' },
  ];

  constructor() {
    void this.store.start().then(() => this.hub.load());
  }

  protected go(place: Place) {
    this.place.set(place);
    if (place === 'history') {
      this.hub.history.set(null);
      void this.hub.loadHistory();
    }
  }
  protected home() {
    this.hub.reset();
    this.go('talk');
  }
}
