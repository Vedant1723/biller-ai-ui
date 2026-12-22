import { Component, computed, effect, inject, untracked } from '@angular/core';
import { Session } from './core/session';
import { Store } from './core/store';
import { Hub, HubView } from './hub/hub';
import { AGENTS } from './hub/hub-models';
import { HubStore, Place } from './hub/hub-store';
import { Icon, IconName } from './ui/icon';
import { SignIn } from './ui/sign-in';
import { Theme } from './core/theme';
import { Studio } from './ui/studio';

@Component({
  selector: 'app-root',
  imports: [Hub, Studio, Icon, SignIn],
  template: `
    @if (session.auuid()) {
      <nav aria-label="Biller AI">
        <button class="mark" aria-label="Biller AI, start again" title="Biller AI" (click)="home()"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3 28 10v12L16 29 4 22V10z" /><path class="in" d="M16 10.5 21.5 13.7v6.1L16 23l-5.5-3.2v-6.1z" /></svg></button>
        @for (p of places; track p.id) {
          <button [class]="p.tone" [attr.aria-current]="place() === p.id ? 'page' : null" (click)="go(p.id)"><app-icon [name]="p.icon" /><span>{{ p.name }}</span></button>
        }
      </nav>
      <div class="who"><button class="theme" [attr.aria-label]="'Switch to ' + (theme.name() === 'dark' ? 'light' : 'dark') + ' theme'" [title]="'Switch to ' + (theme.name() === 'dark' ? 'light' : 'dark') + ' theme'" (click)="theme.toggle()"><app-icon [name]="theme.name() === 'dark' ? 'sun' : 'moon'" /><span>{{ theme.name() === 'dark' ? 'Light' : 'Dark' }}</span></button><span [title]="session.auuid()">{{ session.auuid() }}</span><button [attr.aria-label]="'Sign out ' + session.auuid()" (click)="leave()"><app-icon name="exit" /><span>Sign out</span></button></div>
      <main>
        @if (store.online() === false) { <p class="offline" role="alert">The backend is not reachable. Check that it is running.</p> }
        @else if (store.outdated()) { <p class="older" role="status">The deployed backend is older than this page. Until the latest one is deployed, some things, such as large documents, will not work.</p> }
        @for (p of [hubView() ? 'hub' : 'studio']; track p) {
          <div class="place">@if (hubView(); as view) { <app-hub [view]="view" /> } @else { <app-studio /> }</div>
        }
        @if (hub.toast(); as t) {
          <div class="toast" [class]="t.tone" role="status"><app-icon [name]="t.tone === 'error' ? 'alert' : 'check'" /><span>{{ t.text }}</span><button class="icon" aria-label="Dismiss" (click)="hub.toast.set(null)"><app-icon name="close" /></button></div>
        }
      </main>
    } @else { <app-sign-in /> }
  `,
  styles: `
    :host { display: grid; grid-template-columns: 5.25rem minmax(0, 1fr); grid-template-rows: minmax(0, 1fr) auto; height: 100dvh; }
    nav { display: flex; flex-direction: column; align-items: stretch; gap: .25rem; padding: .75rem .375rem; background: var(--rail); overflow-y: auto; } nav button { --tone: var(--ink); display: grid; justify-items: center; gap: .25rem; padding: .625rem .125rem; border-radius: .75rem; color: var(--muted); font-size: .75rem; font-weight: 550; } nav button:hover { color: var(--ink); background: var(--side); } nav button[aria-current] { color: var(--tone); background: var(--side); } nav app-icon { width: 1.375rem; height: 1.375rem; }
    .biller { --tone: var(--biller) !important; } .route { --tone: var(--route) !important; } .passthrough { --tone: var(--passthrough) !important; } .template { --tone: var(--template) !important; }
    .mark { margin-bottom: .5rem; } .mark svg { width: 2.25rem; height: 2.25rem; fill: none; stroke: var(--ink); stroke-width: 2; stroke-linejoin: round; } .mark .in { fill: var(--biller); stroke: none; }
    app-sign-in { grid-column: 1 / -1; grid-row: 1 / -1; } .who { padding: .5rem .375rem .75rem; display: grid; gap: .125rem; background: var(--rail); } .who button { display: grid; justify-items: center; gap: .25rem; padding: .5rem .125rem; border-radius: .75rem; color: var(--muted); font-size: .75rem; font-weight: 550; } .who button:hover { color: var(--ink); background: var(--side); } .who app-icon { width: 1.375rem; height: 1.375rem; } .who > span { order: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; text-align: center; font-size: .75rem; color: var(--soft); }
    main { grid-area: 1 / 2 / span 2; display: flex; flex-direction: column; min-width: 0; min-height: 0; position: relative; } .place { flex: 1; min-height: 0; display: flex; flex-direction: column; animation: fade .2s ease-out; } @keyframes fade { from { opacity: 0; } } app-hub, app-studio { flex: 1; min-height: 0; }
    .toast { --tone: var(--biller); position: absolute; right: 1.25rem; bottom: 1.25rem; z-index: 10; display: flex; align-items: center; gap: .625rem; max-width: min(28rem, calc(100% - 2.5rem)); padding: .75rem .75rem .75rem 1rem; border-radius: .875rem; background: var(--side); border: 1px solid var(--line); border-left: 4px solid var(--tone); box-shadow: var(--float); animation: pop .25s cubic-bezier(.2, .9, .3, 1.2); } .toast > app-icon { color: var(--tone); flex: none; } .toast span { flex: 1; font-size: .9375rem; } .toast.route { --tone: var(--route); } .toast.passthrough { --tone: var(--passthrough); } .toast.template { --tone: var(--template); } .toast.error { --tone: var(--bad); } @keyframes pop { from { opacity: 0; translate: 0 1rem; scale: .97; } }
    @media (prefers-reduced-motion: reduce) { .place, .toast { animation: none; } } .offline, .older { margin: 0; padding: .5rem 1rem; background: var(--bad-soft); color: var(--ink); text-align: center; } .older { background: var(--warn-soft); }
    @media (max-width: 860px) { .toast { right: .75rem; left: .75rem; bottom: .75rem; max-width: none; } :host { grid-template-columns: minmax(0, 1fr); grid-template-rows: auto minmax(0, 1fr) auto; } main { grid-area: 2 / 1; } nav { grid-area: 3 / 1; } nav { flex-direction: row; justify-content: space-around; padding: .25rem; overflow-x: auto; } nav button { padding: .375rem .25rem; flex: 1; font-size: .6875rem; min-width: 3.25rem; } nav .mark { display: none; } .who { grid-area: 1 / 1; display: flex; justify-content: flex-end; gap: 1rem; align-items: center; padding: .125rem 1rem; } .who > span { order: -1; margin-right: auto; } .who button { display: flex; align-items: center; padding: .5rem 0; } .who app-icon { width: 1rem; height: 1rem; } }
  `,
})
export class App {
  protected readonly session = inject(Session);
  protected readonly theme = inject(Theme);
  protected readonly store = inject(Store);
  protected readonly hub = inject(HubStore);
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
    // Nothing is loaded before someone has signed in. Signing out reloads the page, so this starts once.
    effect(() => this.session.auuid() && untracked(() => void this.store.start().then(() => this.hub.load())));
  }

  protected go(place: Place) {
    this.place.set(place);
    if (place === 'history') {
      this.hub.history.set(null);
      void this.hub.loadHistory();
    }
  }
  protected leave() {
    if (!(this.hub.edits() || this.hub.panel()?.mode === 'create' || this.store.changes()) || confirm('Sign out? Changes you have not saved will be lost.')) this.session.signOut();
  }
  protected home() {
    this.hub.reset();
    this.go('talk');
  }
}
