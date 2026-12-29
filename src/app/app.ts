import { Component, computed, effect, HostListener, inject, signal, untracked, viewChild } from '@angular/core';
import { Cases } from './core/cases';
import { Desk } from './core/desk';
import { Nav } from './core/nav';
import { Partners } from './core/partners';
import { Records } from './core/records';
import { Session } from './core/session';
import { Theme } from './core/theme';
import { Works } from './core/works';
import { Activity } from './pages/activity';
import { AnswerPage } from './pages/answer';
import { CreatePage } from './pages/create';
import { Home } from './pages/home';
import { KnowledgePage } from './pages/knowledge';
import { LivePage } from './pages/live';
import { PartnerPage } from './pages/partner';
import { PassesPage } from './pages/passes';
import { RecordPage } from './pages/record';
import { ReplicatePage } from './pages/replicate';
import { RoomPage } from './pages/room';
import { WorkPage } from './pages/work';
import { Box } from './ui/box';
import { Icon } from './ui/icon';
import { LOCKED } from './ui/locked';
import { Mark } from './ui/mark';
import { SignIn } from './ui/sign-in';

@Component({
  selector: 'app-root',
  imports: [Activity, AnswerPage, Box, CreatePage, Home, Icon, KnowledgePage, LivePage, Mark, PartnerPage, PassesPage, RecordPage, ReplicatePage, RoomPage, SignIn, WorkPage],
  template: `
    @if (session.auuid()) {
      <header>
        <button class="ico small" aria-label="Menu" [attr.aria-expanded]="rail()" (click)="rail.set(!rail()); $event.stopPropagation()"><app-icon name="menu" /></button>
        <a class="mark" href="#/" aria-label="Biller AI, start page"><app-mark /><span class="wide">Biller AI</span></a>
        @if (desk.locked()) { <span class="only wide" [title]="LOCKED">Read only</span> }
        <div class="grow">@if (nav.page() !== 'home') { <app-box /> }</div>
        <div class="me">
          <button class="who" [attr.aria-expanded]="menu()" [attr.aria-label]="'Signed in as ' + session.auuid()" (click)="menu.set(!menu()); $event.stopPropagation()"><app-icon name="person" /><span class="wide">Profile</span></button>
          @if (menu()) {
            <div class="pop">
              <button class="opt" (click)="theme.toggle()"><app-icon [name]="theme.name() === 'dark' ? 'sun' : 'moon'" />{{ theme.name() === 'dark' ? 'Light theme' : 'Dark theme' }}</button>
              <button class="opt" (click)="session.signOut()"><app-icon name="exit" />Sign out</button>
            </div>
          }
        </div>
        <label class="where"><app-icon name="globe" /><select class="country" aria-label="Country" [value]="desk.opco()" (change)="desk.choose($any($event.target).value)">
          <option value="">All countries</option>
          @for (o of desk.opcos(); track o.code) { <option [value]="o.code" [selected]="o.code === desk.opco()">{{ o.name }}</option> }
        </select></label>
        <span class="auuid wide" title="Signed in with this AUUID">{{ session.auuid() }}</span>
        @if (desk.busy()) { <i class="line"></i> }
      </header>
      <p class="sr" aria-live="polite">{{ desk.busy() }}</p>
      @if (desk.online() === false) { <p class="bar bad" role="alert">The backend is not reachable. Check that it is running. Nothing you did here is lost.</p> }
      @else if (desk.outdated()) { <p class="bar" role="status">The deployed backend is older than this page, so most of it will not work. Deploy the latest backend.</p> }
      <div class="body">
        <nav aria-label="Pages" [class.shown]="rail()">
          <a href="#/" title="Home" [attr.aria-current]="at() === 'home' ? 'page' : null"><app-icon name="home" /><span>Home</span></a>
          <a href="#/new/template" title="Flow Template" [attr.aria-current]="at() === 'template' ? 'page' : null"><app-icon name="flow" /><span>Flow Template</span></a>
          @if (desk.connected()) {
            @for (k of kinds; track k[0]) { <button [title]="'New ' + k[1].toLowerCase()" [attr.aria-label]="'New ' + k[1].toLowerCase()" [attr.aria-current]="at() === k[0] ? 'page' : null" (click)="records.create(k[0])"><app-icon [name]="k[0]" /><span>{{ k[1] }}</span></button> }
            <a href="#/replicate" title="Replicate" [attr.aria-current]="at() === 'replicate' ? 'page' : null"><app-icon name="copy" /><span>Replicate</span></a>
          }
          <a href="#/room" title="All partners" [attr.aria-current]="at() === 'room' ? 'page' : null"><app-icon name="room" /><span>All partners</span></a>
          <a href="#/knowledge" title="Knowledge" [attr.aria-current]="at() === 'knowledge' ? 'page' : null"><app-icon name="book" /><span>Knowledge</span></a>
          <a href="#/activity" title="Activity" [attr.aria-current]="at() === 'activity' ? 'page' : null"><app-icon name="clock" /><span>Activity</span></a>
        </nav>
        <main>
          @switch (nav.page()) {
            @case ('t') { <app-work-page /> }
            @case ('knowledge') { <app-knowledge-page /> }
            @case ('activity') { <app-activity /> }
            @case ('partner') { <app-partner-page /> }
            @case ('answer') { <app-answer-page /> }
            @case ('home') { <app-home /> }
            @case ('live') { <app-live-page /> }
            @case ('room') { <app-room /> }
            @case ('replicate') { <app-replicate-page /> }
            @default { @if (nav.page() === 'new' && nav.parts()[0] === 'template') { <app-create-page /> } @else if (nav.page() === 'passthrough' && nav.parts().length < 3) { <app-passes-page /> } @else { <app-record-page /> } }
          }
        </main>
      </div>
      @if (dropping()) { <div class="drop" aria-hidden="true"><div><app-icon name="file" /><p>Drop it anywhere</p><span>A sample, a template, or a whole document</span></div></div> }
      @if (desk.toast(); as t) {
        <div class="toast" [class]="t.tone + (records.edits() && nav.page() !== 't' ? ' up' : '')" [attr.role]="t.tone === 'bad' ? 'alert' : 'status'"><app-icon [name]="t.tone === 'bad' ? 'alert' : t.tone === 'info' ? 'info' : 'check'" /><p>{{ t.text }}</p>@if (t.action) { <button class="btn" (click)="act(t.action)">{{ t.action.name }}</button> }<button class="ico s" aria-label="Dismiss" (click)="desk.toast.set(null)"><app-icon name="close" /></button></div>
      }
    } @else { <app-sign-in /> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 100dvh; }
    header { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: .75rem; height: var(--bar); padding: 0 1rem 0 .75rem; background: var(--card); border-bottom: 1px solid var(--line); }
    .mark { display: flex; align-items: center; gap: .75rem; padding: .25rem; color: var(--ink); text-decoration: none; font: 400 1.125rem/1.3 var(--head); white-space: nowrap; border-radius: var(--round); }
    .only { padding: .125rem .5625rem; border-radius: var(--round); background: var(--warn-soft); color: var(--warn); font-size: .8125rem; font-weight: 600; white-space: nowrap; }
    header .grow { display: flex; justify-content: flex-end; } header app-box { max-width: 34rem; }
    .me { position: relative; } .who { display: flex; align-items: center; gap: .375rem; min-height: 2.25rem; padding: 0 .5rem; border-radius: var(--round); font-weight: 500; } .who:hover { background: var(--hover); } .who app-icon, .where app-icon { width: 1.25rem; height: 1.25rem; color: var(--soft); }
    .where, .auuid { display: flex; align-items: center; gap: .25rem; min-height: 1.75rem; padding-left: .75rem; border-left: 1px solid var(--line-strong); color: var(--soft); } .auuid { font-size: .8125rem; white-space: nowrap; } .country { field-sizing: content; max-width: 11rem; border-color: transparent !important; font-weight: 500; }
    .me .pop { right: 0; top: calc(100% + .375rem); width: 11.5rem; padding: .375rem; } .me .opt app-icon { color: var(--muted); width: 1.125rem; height: 1.125rem; }
    .body { flex: 1; display: flex; align-items: stretch; min-width: 0; }
    /* The bar on the left: a sign for each part, and red for the one you are in. */
    nav { flex: none; position: sticky; top: var(--bar); align-self: flex-start; z-index: 10; display: flex; flex-direction: column; width: var(--rail); height: calc(100dvh - var(--bar)); padding: .5rem 0; overflow-y: auto; scrollbar-width: none; background: var(--card); border-right: 1px solid var(--line); }
    nav > * { flex: none; display: grid; place-items: center; width: 100%; height: 2.875rem; color: var(--soft); text-decoration: none; } nav > :hover { background: var(--hover); color: var(--ink); } nav > [aria-current] { background: var(--brand); color: #fff; } nav :focus-visible { outline-offset: -3px; } nav span { display: none; } nav app-icon { width: 1.375rem; height: 1.375rem; } .small { display: none; }
    /* Something is going on. */
    .line { position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; overflow: hidden; } .line::after { content: ''; position: absolute; inset: 0; width: 30%; background: linear-gradient(90deg, var(--ours), var(--theirs)); animation: run 1s ease-in-out infinite; } @keyframes run { from { translate: -100%; } to { translate: 340%; } }
    .bar { padding: .5rem 1rem; text-align: center; background: var(--warn-soft); } .bar.bad { background: var(--bad-soft); }
    main { flex: 1; min-width: 0; display: flex; flex-direction: column; } main > * { flex: 1; min-width: 0; }
    .toast { position: fixed; z-index: 60; left: 50%; bottom: 1.25rem; translate: -50%; display: flex; align-items: center; gap: .75rem; width: max-content; max-width: min(40rem, calc(100vw - 1.5rem)); padding: .5rem .5rem .5rem .875rem; border-radius: var(--round); background: var(--card); border: 1px solid var(--line-strong); box-shadow: var(--float); animation: rise .22s cubic-bezier(.2, .8, .3, 1.1); } .toast.up { bottom: 5.5rem; } .toast > app-icon { color: var(--good); } .toast.bad > app-icon { color: var(--bad); } .toast.info > app-icon { color: var(--muted); } .toast p { padding: .25rem 0; overflow-wrap: anywhere; max-height: 9rem; overflow-y: auto; } @keyframes rise { from { opacity: 0; translate: -50% .75rem; } }
    .drop { position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; background: var(--shade); } .drop div { display: grid; justify-items: center; gap: .25rem; padding: 2.5rem 3.5rem; border-radius: var(--round); background: var(--card); border: 2px dashed var(--ours); } .drop app-icon { width: 2.25rem; height: 2.25rem; color: var(--ours); } .drop p { font-weight: 600; font-size: 1.125rem; } .drop span { color: var(--muted); }
    @media (max-width: 720px) {
      header { gap: .375rem; padding: 0 .5rem; } .small { display: inline-grid; } .country { max-width: 6rem; } .where { padding-left: .25rem; border: 0; } .where app-icon { display: none; } .who { padding: 0 .25rem; }
      nav { display: none; position: fixed; left: 0; width: 14rem; box-shadow: var(--float); } nav.shown { display: flex; } nav > * { display: flex; gap: .875rem; padding: 0 1rem; text-align: left; } nav span { display: inline; }
      /* There is little room, so it gets all of it while someone types. */
      header app-box:focus-within { position: absolute; z-index: 2; inset: .5rem .5rem auto; width: auto; }
    }
  `,
})
export class App {
  protected readonly desk = inject(Desk);
  protected readonly nav = inject(Nav);
  protected readonly session = inject(Session);
  protected readonly theme = inject(Theme);
  private readonly works = inject(Works);
  private readonly cases = inject(Cases);
  protected readonly records = inject(Records);
  private readonly partners = inject(Partners);
  protected readonly LOCKED = LOCKED;
  protected readonly menu = signal(false);
  /** The bar on the left, where there is no room for it beside the page. */
  protected readonly rail = signal(false);
  /** The part of the app that a page belongs to. */
  protected readonly at = computed(() => {
    const page = this.nav.page() === 'new' ? this.nav.parts()[0] : this.nav.page();
    return ['t', 'partner', 'live', 'answer'].includes(page) ? 'template' : page;
  });
  protected readonly kinds: ['biller' | 'route' | 'passthrough', string][] = [['biller', 'Biller'], ['route', 'Route'], ['passthrough', 'Pass-through']];
  protected readonly dropping = signal(false);
  private readonly box = viewChild(Box);
  private readonly home = viewChild(Home);

  constructor() {
    effect(() => {
      if (!this.session.auuid()) return;
      untracked(() => {
        this.works.start();
        this.cases.start();
        this.partners.start();
        void this.desk.start();
      });
    });
    effect(() => {
      this.nav.page();
      this.nav.parts();
      untracked(() => this.rail.set(false));
      // What can be undone is on the page before. What was said just now is about this one.
      if (untracked(() => Date.now() - (this.desk.toast()?.at ?? 0)) > 600) this.desk.toast.set(null);
    });
    effect(() => {
      const work = this.works.current();
      document.title = (work ? work.name + ', ' : '') + 'Biller AI';
    });
  }

  @HostListener('document:click') protected shut() {
    this.menu.set(false);
    this.rail.set(false);
  }
  @HostListener('document:keydown.escape') protected escape() {
    this.shut();
  }
  protected act(action: { run: () => void }) {
    this.desk.toast.set(null);
    action.run();
  }

  @HostListener('document:dragover', ['$event']) protected over(event: DragEvent) {
    if (!event.dataTransfer?.types.includes('Files') || !this.session.auuid()) return;
    event.preventDefault();
    this.dropping.set(true);
  }
  @HostListener('document:dragleave', ['$event']) protected out(event: DragEvent) {
    if (!event.relatedTarget) this.dropping.set(false);
  }
  @HostListener('document:drop', ['$event']) protected dropped(event: DragEvent) {
    if (!this.dropping()) return;
    event.preventDefault();
    this.dropping.set(false);
    (this.home()?.box() ?? this.box())?.files(event.dataTransfer?.files);
  }
}
