import { Component, inject, signal } from '@angular/core';
import { Store } from '../core/store';
import { ApproveDialog } from './approve-dialog';
import { Icon } from './icon';
import { Home } from './home';
import { LearningPage } from './learning-page';
import { PartnerPage } from './partner-page';
import { PresetsPage } from './presets-page';
import { Sidebar } from './sidebar';
import { Thread } from './thread';
import { Workspace } from './workspace';

/** The transformation agent: documents, mappings, templates, tests and learning. */
@Component({
  selector: 'app-studio',
  imports: [Sidebar, Thread, Workspace, Home, PartnerPage, PresetsPage, LearningPage, ApproveDialog, Icon],
  template: `
    <app-sidebar [class.show]="menu()" (closed)="menu.set(false)" />
    @if (menu()) { <button class="veil" aria-label="Close chat list" (click)="menu.set(false)"></button> }
    <main [class.split]="store.version() && store.panelOpen()">
      <section class="talk">
        <header>
          <button class="icon only-small" aria-label="Open chat list" (click)="menu.set(true)"><app-icon name="menu" /></button>
          @if (store.chat() && store.partner(); as p) { <button class="quiet back" (click)="store.go('partner', p.id)"><app-icon name="back" />{{ p.partner }}</button> }
          <h1>{{ store.chat()?.title }}</h1>
          @if (store.chat()) {
            <div class="seg" role="radiogroup" aria-label="Side">
              @for (s of sides; track s.id) {
                <button role="radio" [attr.aria-checked]="store.side() === s.id" (click)="store.openSide(s.id)">{{ store.sides()[s.id] ? s.name : 'Add ' + s.id }}@if (approved(s.id)) { <app-icon name="check" /> }</button>
              }
            </div>
          }
          @if (store.version() && !store.panelOpen()) { <button class="chip" (click)="store.panelOpen.set(true)"><app-icon name="panel" />Workspace</button> }
        </header>
        @if (store.online() === false) { <p class="offline" role="alert">The transformation service is not reachable. Saved chats still open, but generating and testing will fail.</p> }
        @if (store.chat()) {
          <app-thread />
        } @else {
          @switch (store.page()) {
            @case ('partner') { @if (store.partner()) { <app-partner-page /> } @else { <app-home /> } }
            @case ('presets') { @if (store.presets().length) { <app-presets-page /> } @else { <p class="offline">Your standard APIs could not be loaded. <button class="link" (click)="reload()">Try again</button></p> } }
            @case ('learning') { <app-learning-page /> }
            @default { <app-home /> }
          }
        }
      </section>
      @if (store.version() && store.panelOpen()) { <app-workspace /> }
    </main>
    @if (store.approving() && store.version()) { <app-approve-dialog /> }
  `,
  styles: `
    :host { display: grid; grid-template-columns: 17rem minmax(0, 1fr); height: 100%; min-height: 0; position: relative; }
    main { display: grid; grid-template-columns: minmax(0, 1fr); min-height: 0; min-width: 0; } main.split { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); }
    app-workspace { border-left: 1px solid var(--line); }
    .talk { display: flex; flex-direction: column; min-height: 0; min-width: 0; } .talk > app-thread { flex: 1; min-height: 0; }
    header { display: flex; align-items: center; gap: .5rem; padding: .625rem 1rem; min-height: 3.25rem; } h1 { flex: 1; min-width: 0; margin: 0; font-size: 1rem; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .seg { flex: none; } .seg button { display: inline-flex; align-items: center; gap: .25rem; white-space: nowrap; } .seg app-icon { color: var(--good); width: 1rem; height: 1rem; }
    @media (max-width: 640px) { header { flex-wrap: wrap; } .seg { order: 5; width: 100%; } .seg button { flex: 1; justify-content: center; } }
    .offline { margin: 0 1.25rem .5rem; padding: .625rem .875rem; border-radius: .75rem; background: var(--bad-soft); color: var(--bad); }
    .back { max-width: 40%; overflow: hidden; white-space: nowrap; } .back app-icon { flex: none; }
    .veil { display: none; }
    @media (max-width: 1100px) { main.split { grid-template-columns: minmax(0, 1fr); } app-workspace { position: fixed; inset: 0 0 0 auto; width: min(38rem, 100vw); z-index: 20; box-shadow: 0 0 3rem rgb(8 28 36 / .25); } }
    @media (max-width: 860px) { :host { grid-template-columns: minmax(0, 1fr); } app-sidebar { position: fixed; inset: 0 auto 0 0; width: min(19rem, 85vw); z-index: 30; translate: -100%; visibility: hidden; transition: translate .2s, visibility .2s; } app-sidebar.show { translate: 0; visibility: visible; } .veil { display: block; position: fixed; inset: 0; background: rgb(8 24 30 / .45); z-index: 25; } }
    @media (prefers-reduced-motion: reduce) { app-sidebar { transition: none; } }
  `,
})
export class Studio {
  protected readonly store = inject(Store);
  protected readonly menu = signal(false);

  protected readonly sides = [
    { id: 'request' as const, name: 'Request' },
    { id: 'response' as const, name: 'Response' },
  ];
  protected approved(side: 'request' | 'response') {
    const chat = this.store.sides()[side];
    return chat?.versions.find((v) => v.number === chat.current)?.approved;
  }

  protected reload() {
    void this.store.loadPresets().catch(() => undefined);
  }

  constructor() {
    // On narrower screens the workspace covers the chat, so it opens only when asked for.
    this.store.panelOpen.set(matchMedia('(min-width: 1101px)').matches);
  }
}
