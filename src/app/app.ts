import { afterRenderEffect, Component, effect, ElementRef, HostListener, inject, signal, untracked, viewChild } from '@angular/core';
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
import { OnboardPage } from './pages/onboard';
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
  imports: [Activity, AnswerPage, Box, CreatePage, Home, Icon, KnowledgePage, LivePage, Mark, OnboardPage, PartnerPage, PassesPage, RecordPage, ReplicatePage, RoomPage, SignIn, WorkPage],
  template: `
    @if (session.auuid()) {
      <header>
        <a class="mark" href="#/" aria-label="Biller AI, start page"><app-mark /><span class="wide">Biller AI</span></a>
        @if (desk.locked()) { <span class="only wide" [title]="LOCKED">Read only</span> }
        <div class="grow">@if (nav.page() !== 'home') { <app-box /> }</div>
        <div class="me new">
          <button class="btn" [attr.aria-expanded]="making()" aria-label="New" title="Create a template, biller, route or pass-through" (click)="making.set(!making()); menu.set(false); $event.stopPropagation()"><app-icon name="plus" /><span class="wide">New</span></button>
          @if (making()) {
            <div class="pop">
              <button class="opt" (click)="nav.go('new', 'template')"><app-icon name="template" />Template</button>
              @if (desk.connected()) { @for (k of kinds; track k[0]) { <button class="opt" (click)="records.create(k[0])"><app-icon [name]="k[0]" />{{ k[1] }}</button> } }
            </div>
          }
        </div>
        <nav aria-label="Pages" class="wide">
          <a href="#/onboard" [attr.aria-current]="nav.page() === 'onboard' ? 'page' : null"><app-icon name="contract" /><span>Partner Agent</span></a>
          <a href="#/room" [attr.aria-current]="nav.page() === 'room' ? 'page' : null"><app-icon name="room" /><span>Control room</span></a>
          @if (desk.connected()) { <a href="#/replicate" [attr.aria-current]="nav.page() === 'replicate' ? 'page' : null"><app-icon name="copy" /><span>Replicate</span></a> }
          <a href="#/knowledge" [attr.aria-current]="nav.page() === 'knowledge' ? 'page' : null"><app-icon name="book" /><span>Knowledge</span></a>
          <a href="#/activity" [attr.aria-current]="nav.page() === 'activity' ? 'page' : null"><app-icon name="clock" /><span>Activity</span></a>
        </nav>
        <select class="country" aria-label="Country" [value]="desk.opco()" (change)="desk.choose($any($event.target).value)">
          <option value="">All countries</option>
          @for (o of desk.opcos(); track o.code) { <option [value]="o.code" [selected]="o.code === desk.opco()">{{ o.name }}</option> }
        </select>
        <div class="me">
          <button class="ico" [attr.aria-expanded]="menu()" [attr.aria-label]="'Signed in as ' + session.auuid()" (click)="menu.set(!menu()); making.set(false); $event.stopPropagation()"><span>{{ session.auuid().slice(0, 2) }}</span></button>
          @if (menu()) {
            <div class="pop">
              <p>{{ session.auuid() }}</p>
              <a class="opt narrow" href="#/onboard"><app-icon name="contract" />Partner Agent</a>
              <a class="opt narrow" href="#/room"><app-icon name="room" />Control room</a>
              @if (desk.connected()) { <a class="opt narrow" href="#/replicate"><app-icon name="copy" />Replicate</a> }
              <a class="opt narrow" href="#/knowledge"><app-icon name="book" />Knowledge</a>
              <a class="opt narrow" href="#/activity"><app-icon name="clock" />Activity</a>
              <button class="opt" (click)="theme.toggle()"><app-icon [name]="theme.name() === 'dark' ? 'sun' : 'moon'" />{{ theme.name() === 'dark' ? 'Light theme' : 'Dark theme' }}</button>
              <button class="opt" (click)="session.signOut()"><app-icon name="exit" />Sign out</button>
            </div>
          }
        </div>
        @if (desk.busy()) { <i class="line"></i> }
      </header>
      <p class="sr" aria-live="polite">{{ desk.busy() }}</p>
      @if (desk.online() === false) { <p class="bar bad" role="alert">The backend is not reachable. Check that it is running. Nothing you did here is lost.</p> }
      @else if (desk.outdated()) { <p class="bar" role="status">The deployed backend is older than this page, so most of it will not work. Deploy the latest backend.</p> }
      <main>
        @switch (nav.page()) {
          @case ('t') { <app-work-page /> }
          @case ('knowledge') { <app-knowledge-page /> }
          @case ('activity') { <app-activity /> }
          @case ('partner') { <app-partner-page /> }
          @case ('onboard') { <app-onboard-page /> }
          @case ('answer') { <app-answer-page /> }
          @case ('home') { <app-home /> }
          @case ('live') { <app-live-page /> }
          @case ('room') { <app-room /> }
          @case ('replicate') { <app-replicate-page /> }
          @default { @if (nav.page() === 'new' && nav.parts()[0] === 'template') { <app-create-page /> } @else if (nav.page() === 'passthrough' && nav.parts().length < 3) { <app-passes-page /> } @else { <app-record-page /> } }
        }
      </main>
      @if (dropping()) { <div class="drop" aria-hidden="true"><div><app-icon name="file" /><p>Drop it anywhere</p><span>A sample, a template, or a whole document</span></div></div> }
      @if (desk.toast(); as t) {
        <div #toast popover="manual" class="toast" [class]="t.tone + (records.edits() && nav.page() !== 't' ? ' up' : '')" [attr.role]="t.tone === 'bad' ? 'alert' : 'status'"><app-icon [name]="t.tone === 'bad' ? 'alert' : t.tone === 'info' ? 'info' : 'check'" /><p>{{ t.text }}</p>@if (t.action) { <button class="btn" (click)="act(t.action)">{{ t.action.name }}</button> }<button class="ico s" aria-label="Dismiss" (click)="desk.toast.set(null)"><app-icon name="close" /></button></div>
      }
    } @else { <app-sign-in /> }
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 100dvh; }
    header { position: sticky; top: 0; z-index: 20; display: flex; align-items: center; gap: .75rem; height: var(--bar); padding: 0 1rem 0 1.125rem; background: var(--card); border-bottom: 1px solid var(--line); }
    .mark { display: flex; align-items: center; gap: .625rem; color: var(--ink); text-decoration: none; font-weight: 680; font-stretch: 112%; font-size: 1.0625rem; letter-spacing: -.02em; white-space: nowrap; border-radius: .375rem; } .mark app-mark.own + span { padding-left: .75rem; border-left: 1px solid var(--line-strong); }
    .only { padding: .125rem .5625rem; border-radius: 1rem; background: var(--warn-soft); color: var(--warn); font-size: .8125rem; font-weight: 600; white-space: nowrap; }
    header .grow { display: flex; justify-content: center; } header app-box { max-width: 44rem; }
    nav { display: flex; gap: .125rem; } nav a { display: flex; align-items: center; gap: .4375rem; padding: .4375rem .75rem; border-radius: .5rem; color: var(--soft); text-decoration: none; font-weight: 560; } nav a:hover { background: var(--hover); color: var(--ink); } nav a[aria-current] { color: var(--ink); background: var(--well); } nav app-icon { width: 1.125rem; height: 1.125rem; }
    .country { field-sizing: content; max-width: 11rem; border-color: transparent; background-color: transparent; font-weight: 560; color: var(--soft); } .country:hover { background: var(--hover); }
    .me { position: relative; } .new .btn { padding-inline: .625rem .875rem; } .new .pop { width: 11.5rem !important; right: auto; left: 0; } .me .ico { border-radius: 50%; background: var(--well); font-weight: 640; font-size: .8125rem; color: var(--ink); } .me .pop { right: 0; top: calc(100% + .375rem); width: 13rem; padding: .375rem; } .me p { padding: .5rem .75rem; font-weight: 600; border-bottom: 1px solid var(--line); margin-bottom: .375rem; overflow-wrap: anywhere; } .me a { color: inherit; text-decoration: none; } .me .opt app-icon { color: var(--muted); width: 1.125rem; height: 1.125rem; }
    /* Something is going on. */
    .line { position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; overflow: hidden; } .line::after { content: ''; position: absolute; inset: 0; width: 30%; background: linear-gradient(90deg, var(--ours), var(--theirs)); animation: run 1s ease-in-out infinite; } @keyframes run { from { translate: -100%; } to { translate: 340%; } }
    .bar { padding: .5rem 1rem; text-align: center; background: var(--warn-soft); } .bar.bad { background: var(--bad-soft); }
    main { flex: 1; min-width: 0; display: flex; flex-direction: column; } main > * { flex: 1; min-width: 0; }
    .toast { position: fixed; inset: auto auto 1.25rem 50%; margin: 0; color: var(--ink); z-index: 60; translate: -50%; display: flex; align-items: center; gap: .75rem; width: max-content; max-width: min(40rem, calc(100vw - 1.5rem)); padding: .5rem .5rem .5rem .875rem; border-radius: .875rem; background: var(--card); border: 1px solid var(--line-strong); box-shadow: var(--float); animation: rise .22s cubic-bezier(.2, .8, .3, 1.1); } .toast.up { bottom: 5.5rem; } .toast > app-icon { color: var(--good); } .toast.bad > app-icon { color: var(--bad); } .toast.info > app-icon { color: var(--muted); } .toast p { padding: .25rem 0; overflow-wrap: anywhere; max-height: 9rem; overflow-y: auto; } @keyframes rise { from { opacity: 0; translate: -50% .75rem; } }
    .drop { position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; background: var(--shade); } .drop div { display: grid; justify-items: center; gap: .25rem; padding: 2.5rem 3.5rem; border-radius: 1.25rem; background: var(--card); border: 2px dashed var(--ours); } .drop app-icon { width: 2.25rem; height: 2.25rem; color: var(--ours); } .drop p { font-weight: 640; font-size: 1.125rem; } .drop span { color: var(--muted); }
    @media (max-width: 1080px) { nav a span { display: none; } }
    @media (max-width: 720px) { header { gap: .375rem; padding: 0 .5rem 0 .75rem; } .country { max-width: 6rem; padding-inline: .25rem; } /* There is little room, so it gets all of it while someone types. */ header app-box:focus-within { position: absolute; z-index: 2; inset: .625rem .5rem auto; width: auto; } }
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
  protected readonly making = signal(false);
  protected readonly kinds: ['biller' | 'route' | 'passthrough', string][] = [['biller', 'Biller'], ['route', 'Route'], ['passthrough', 'Pass-through']];
  protected readonly dropping = signal(false);
  private readonly box = viewChild(Box);
  private readonly home = viewChild(Home);
  private readonly toast = viewChild<ElementRef<HTMLElement>>('toast');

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
      // What can be undone is on the page before. What was said just now is about this one.
      if (untracked(() => Date.now() - (this.desk.toast()?.at ?? 0)) > 600) this.desk.toast.set(null);
    });
    afterRenderEffect(() => {
      // Over a window that is open, too.
      if (this.desk.toast()) {
        const box = this.toast()?.nativeElement;
        if (box?.matches(':popover-open')) box.hidePopover?.();
        box?.showPopover?.();
      }
    });
    effect(() => {
      const work = this.works.current();
      document.title = (work ? work.name + ', ' : '') + 'Biller AI';
    });
  }

  @HostListener('document:click') protected shut() {
    this.menu.set(false);
    this.making.set(false);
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
    // On its own page a contract is dropped to onboard the partner.
    const contract = this.nav.page() === 'onboard' && event.dataTransfer?.files[0];
    if (contract) return void this.partners.read(contract, true);
    (this.home()?.box() ?? this.box())?.files(event.dataTransfer?.files);
  }
}
