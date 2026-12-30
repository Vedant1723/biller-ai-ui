import { Component, computed, effect, HostListener, inject, linkedSignal, signal, untracked, viewChild } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Json, Preset, Side, View } from '../core/models';
import { Nav } from '../core/nav';
import { Onboardings } from '../core/onboardings';
import { Partners } from '../core/partners';
import { Proofs } from '../core/proofs';
import { bare, isPaste, object, verdict } from '../core/text';
import { shownUrl, SIDES, Work, Works } from '../core/works';
import { save as deliver, zip } from '../core/zip';
import { Bench } from '../ui/bench';
import { Details } from '../ui/details';
import { History } from '../ui/history';
import { Icon } from '../ui/icon';
import { Pane, Shown } from '../ui/pane';
import { Raw } from '../ui/raw';
import { Sample } from '../ui/sample';
import { Save, slug } from '../ui/save';
import { TEXTS } from '../ui/settings';
import { FieldTable } from '../ui/table';
import { Wires } from '../ui/wires';

const LEARNED = /^(?:Learned from|As in |You approved)/;

@Component({
  selector: 'app-work-page',
  imports: [Bench, Details, FieldTable, History, Icon, Pane, Raw, Sample, Save, Wires],
  template: `
    @if (work(); as w) {
      <div class="top">
        <div class="title">
          @if (onboarding(); as p) { <a class="from" [href]="'#/onboard/' + p.id + '/apis'"><app-icon name="back" />Partner Agent, {{ p.partner }}</a> }
          @else if (w.partner && partners.find(w.partner); as p) { <a class="from" [href]="'#/partner/' + p.id"><app-icon name="back" />{{ p.partner }}</a> }
          @if (w.live) { <h1>{{ w.name }}</h1> } @else { <input #name class="h1" aria-label="Name of the partner" placeholder="Name the partner" spellcheck="false" [value]="w.name" (change)="works.rename(w, name.value.trim())" (keydown.enter)="name.blur()" /> }
          <p>
            @if (w.live) {
              <span>Live in {{ desk.country(w.opco) }}@if (w.also?.length) {, also in @for (t of w.also!.slice(0, 4); track t.opco; let last = $last, i = $index) {<button class="link" [title]="t.flow" (click)="works.openLive(t.opco, t.flow, t.tenant)">{{ desk.country(t.opco) }}</button>{{ last ? '' : ', ' }}}@if (w.also!.length > 4) { and {{ w.also!.length - 4 }} more}}</span>
              @if (w.whose; as p) { <a class="link" [href]="'#/live/' + p.id">All {{ p.templates }} of {{ p.name }}</a> }
            }
            @else if (w.preset || w.ours) {
              <label>Filled from our <select aria-label="Our standard API" (mousedown)="load()" (focus)="load()" (change)="$any($event.target).value && works.rebuild(w, $any($event.target).value)">@if (!w.preset) { <option value="" selected>own samples</option> }@for (p of presets(); track p.id) { <option [value]="p.id" [selected]="p.id === w.preset?.id">{{ p.name }}</option> }</select></label>
            }
            @if (shownUrl(w); as url) { <span class="mono wide" [title]="url">{{ w.method }} {{ url }}</span> }
          </p>
        </div>
        <div class="acts">
          @if (now(); as n) {
            <button class="ico" aria-label="Undo" title="Undo (Ctrl Z)" [disabled]="!n.past.length" (click)="works.undo(w.id, side())"><app-icon name="undo" /></button>
            <button class="ico" aria-label="Redo" title="Redo (Ctrl Y)" [disabled]="!n.future.length" (click)="works.redo(w.id, side())"><app-icon name="redo" /></button>
          }
          <div class="more">
            <button class="ico" aria-label="More" [attr.aria-expanded]="menu()" (click)="menu.set(!menu()); $event.stopPropagation()"><app-icon name="more" /></button>
            @if (menu()) {
              <div class="pop">
                <button class="opt" (click)="works.approve(w)"><app-icon name="book" />Remember this mapping</button>
                <button class="opt" (click)="download()"><app-icon name="download" />Download templates and samples</button>
                @if (w.live) { <button class="opt" (click)="past.set(true)"><app-icon name="clock" />History and earlier versions</button> }
                @if (w.live) { <button class="opt" (click)="works.openLive(w.opco, w.live.id, w.live.tenantId, true)"><app-icon name="undo" />Go back to what is live</button> }
                <button class="opt" (click)="works.remove(w.id)"><app-icon name="trash" />Remove from my list</button>
              </div>
            }
          </div>
          @if (w.live && awake()) { <button class="btn copy" aria-label="Replicate" title="The same template in other countries" (click)="works.replicate([{ opco: w.opco, flow: w.live.id, tenant: w.live.tenantId || w.opco }])"><app-icon name="copy" /><span class="wide">Replicate</span></button> }
          @if (!w.live || unsaved(w)) {
            @if (proofs.busy(w)) { <button class="btn" disabled><span class="spin"></span>Testing</button> }
            @else if (untested().length) { <button class="btn run" [title]="'The ' + untested().join(' and the ') + (untested().length > 1 ? ' have' : ' has') + ' to pass the tests before it can be saved'" [disabled]="!awake()" (click)="prove()"><app-icon name="play" />Run tests</button> }
            @else if (proofs.needed(w).length) { <span class="state good passed">Tests passed</span> }
          }
          @if (onboarding(); as p) { <a class="btn main agent" title="Verify the API there, and it goes into the onboarding JSON" [href]="'#/onboard/' + p.id + '/apis'">Back to verify it</a> }
          @else { <button class="btn main" [disabled]="(w.live && !unsaved(w)) || untested().length > 0" [title]="untested().length ? 'Run the tests first. It can be saved when they pass.' : ''" (click)="save()">{{ w.live && !unsaved(w) ? 'Saved in Sculpt' : 'Save to Sculpt' }}</button> }
        </div>
      </div>
      <div class="sides">
        <div class="tabs" role="tablist" aria-label="Sides">
          <button role="tab" title="What it is called, where it goes, and every other field of the flow template" [attr.aria-selected]="tab() === 'details'" (click)="settings()">Details@if (changes(w); as n) { <span class="state warn">{{ n }} changed</span> }</button>
          @for (s of sides; track s) {
            <button role="tab" [attr.aria-selected]="side() === s && tab() === 'side'" (click)="tab.set('side'); first.set(null); works.patch(w.id, { side: s }, false); view.set('fields')">{{ s === 'request' ? 'Request' : 'Response' }}@if (w.sides[s]; as d) { @if (state(w, s, d.view); as v) { <span class="state" [class]="v.tone">{{ v.text }}</span> } } @else if (awake()) { <app-icon name="plus" /> }</button>
          }
          <button role="tab" title="Try it with an input of your own, or with inputs that are worth trying" [attr.aria-selected]="tab() === 'test'" (click)="test()"><app-icon name="play" />Test</button>
          <button role="tab" title="The whole flow template as Sculpt keeps it, to look at, to copy and to change" [attr.aria-selected]="tab() === 'json'" (click)="settings('json')">JSON@if (draft() !== null && tab() !== 'json') { <span class="state warn">Not used yet</span> }</button>
        </div>
        @if (hint() && tab() === 'side') { <p class="hint wide">{{ hint() }}</p> }
        @if (tab() === 'side' && now()?.view?.rows?.length && !now()!.view.unreadable) { <div class="tabs how" role="group" aria-label="How it is shown">@for (h of ways; track h[0]) { <button [attr.aria-pressed]="how() === h[0]" [title]="h[2]" (click)="how.set(h[0])">{{ h[1] }}</button> }</div> }
      </div>
      @if (tab() === 'test' && now()) {
        <section class="card" aria-label="Test"><app-bench [work]="w" [side]="side()" /></section>
      } @else if (tab() === 'details') {
        <app-details [work]="w" [record]="recorded(w)" [values]="filled(w)" [texts]="texts(w)" (edit)="editor($event)" (test)="prove([$event])" (bench)="test($event)" (look)="fields($event)" (text)="show($event)">
          @if (works.unread().includes(w.id)) { <div class="card empty"><p class="muted">The other fields could not be read. <button class="link" (click)="works.refill(w)">Try again</button></p></div> }
          @else { <div class="card empty"><p class="muted">{{ desk.connected() ? 'Reading the other fields' : 'The systems of the organisation are not connected, so the other fields of a flow template are not known here.' }}</p></div> }
        </app-details>
      } @else if (tab() === 'json') {
        @if (recorded(w)) { <section class="card" aria-label="The flow template as JSON"><app-raw [value]="raw()" [about]="aboutRaw(w)" [(draft)]="draft" (used)="use($event)" /></section> }
        @else if (works.unread().includes(w.id)) { <div class="card empty"><p class="muted">The fields could not be read. <button class="link" (click)="works.refill(w)">Try again</button></p></div> }
        @else { <div class="card empty"><p class="muted">{{ desk.connected() ? 'Reading the fields' : 'The systems of the organisation are not connected, so the fields of a flow template are not known here.' }}</p></div> }
      } @else if (now(); as n) {
        @for (r of works.remarks(w, side()); track r.kind + r.field) {
          <div class="say warn remark"><app-icon name="alert" /><p>{{ r.text }}</p>@if (r.fix) { <button class="btn" (click)="works.fix(w, r)">{{ r.fix.label }}</button> }<button class="ico s" aria-label="Leave it as it is" title="Leave it as it is" (click)="works.leave(w, r)"><app-icon name="close" /></button></div>
        }
        <div class="tabs small" role="tablist" aria-label="View">@for (v of [['fields', 'Fields'], ['texts', 'Output and texts']]; track v[0]) { <button role="tab" [attr.aria-selected]="view() === v[0]" (click)="view.set($any(v[0]))">{{ v[1] }}</button> }</div>
        <div class="cols" [class.code]="n.view.unreadable && !n.view.rows.length && how() !== 'code'" [class.editor]="how() === 'code'" [class.texts]="view() === 'texts'">
          @if (n.view.unreadable) { <div class="say why"><app-icon name="info" /><p>{{ n.view.unreadable }}{{ n.view.rows.length ? ' This is what it writes.' : '' }}</p></div> }
          @if (how() === 'code') { <section class="card fields write" [attr.aria-label]="side() === 'request' ? 'FreeMarker editor of the request' : 'FreeMarker editor of the response'"><app-pane [work]="w" [side]="side()" first="template" [alone]="true" /></section> }
          @else if (!n.view.unreadable || n.view.rows.length) { <section class="card fields" [attr.aria-label]="side() === 'request' ? 'What the partner gets' : 'What we get back'">@if (how() === 'lines' && !n.view.unreadable) { <app-wires [work]="w" [side]="side()" (more)="choose($event)" /> } @else { <app-table [work]="w" [side]="side()" /> }</section> }
          <aside class="card"><app-pane [work]="w" [side]="side()" [beside]="how() === 'code'" [first]="how() === 'code' ? 'output' : (first() ?? (n.view.unreadable ? 'template' : 'output'))" /></aside>
        </div>
      } @else if (awake()) {
        <form class="card empty" (submit)="$event.preventDefault(); add(there(), here())">
          <h2>{{ side() === 'request' ? 'What does the partner need to receive?' : 'What does the partner answer?' }}</h2>
          <div class="pair" [class.turn]="side() === 'request'">
            <app-sample class="theirs" name="side-theirs" [label]="side() === 'request' ? 'Partner’s request' : 'Partner’s response'" [rows]="13" hint="Paste a sample: JSON, XML or ISO lines" [text]="there()" (typed)="there.set($event)" />
            <app-icon name="to" />
            <app-sample class="ours" name="side-ours" [label]="side() === 'request' ? 'Our request' : 'Our response'" [rows]="13" [hint]="'Left empty, it is taken from ' + (w.preset?.name ?? 'the one of our APIs that fits') + '. Or paste your own: JSON or XML'" [text]="here()" (typed)="here.set($event)" />
          </div>
          <button class="btn main" [disabled]="!sample(there()) || !!desk.busy()">Build it</button>
        </form>
      }
      @if (past() && w.live) { <app-history kind="template" [opco]="w.opco" [params]="w.live" [name]="w.name" (done)="past.set(false)" /> }
      @if (saving()) { <app-save [work]="w" (done)="saving.set(false)" /> }
    } @else {
      <div class="page"><h1>This is not in your list any more</h1><p class="muted">It may have been removed, or it was made in another browser. <a class="link" href="#/">Go to the start page</a></p></div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: .75rem; padding: 1rem clamp(.75rem, 1.6vw, 1.5rem) 1.5rem; }
    .top { display: flex; align-items: start; gap: 1rem; } .title { flex: 1; min-width: 0; } h1, .h1 { font-size: 1.375rem; font-weight: 640; font-stretch: 112%; letter-spacing: -.018em; line-height: 1.25; overflow-wrap: anywhere; } .h1 { display: block; width: min(100%, 40rem); margin: -.1875rem 0 -.1875rem -.5rem; padding: .125rem .4375rem !important; border-color: transparent !important; background: none; text-overflow: ellipsis; } .h1:hover { border-color: var(--line-strong) !important; } .h1:focus { border-color: var(--ours) !important; }
    .title p { display: flex; align-items: center; gap: .375rem 1rem; margin-top: .25rem; color: var(--soft); min-width: 0; } .title .mono { flex: 1 1 0; min-width: 8rem; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .title select { padding: .125rem .375rem !important; border-color: transparent; background: none; font-weight: 560; color: var(--ours); } .title select:hover { border-color: var(--line-strong); } label { white-space: nowrap; }
    .from { display: inline-flex; align-items: center; gap: .125rem; color: var(--soft); text-decoration: none; font-weight: 560; font-size: .875rem; } .from:hover { color: var(--ink); } .from app-icon { width: 1rem; height: 1rem; margin-left: -.25rem; }
    .acts { display: flex; align-items: center; gap: .25rem; } .acts .copy { margin-left: .5rem; } .acts .main { margin-left: .25rem; } .more { position: relative; } .more .pop { right: 0; top: calc(100% + .25rem); width: 18rem; padding: .375rem; } .more .opt app-icon { width: 1.0625rem; height: 1.0625rem; color: var(--muted); }
    .sides { display: flex; align-items: center; gap: 1rem; } .sides .state { font-size: .8125rem; } .sides app-icon { width: 1rem; height: 1rem; } .sides > .tabs { flex: none; } .how { margin-left: auto; } .hint { min-width: 0; color: var(--muted); font-size: .875rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .remark { align-items: center; flex-wrap: wrap; padding-block: .4375rem; } .remark p { flex: 1 1 14rem; } .remark .btn { min-height: 2rem; background: var(--card); }
    .small { display: none; align-self: start; font-size: .875rem; }
    .cols { flex: 1; display: grid; grid-template-columns: minmax(0, 1.18fr) minmax(0, 1fr); gap: .75rem; align-items: start; } .cols.code { grid-template-columns: 1fr; } .why { grid-column: 1 / -1; }
    aside { position: sticky; top: calc(var(--bar) + .75rem); min-height: 24rem; max-height: calc(100dvh - var(--bar) - 1.5rem); overflow: hidden; display: flex; } aside app-pane { flex: 1; } .code aside { height: calc(100dvh - var(--bar) - 13rem); }
    .fields { min-width: 0; } .cols.editor { grid-template-columns: minmax(0, 1.35fr) minmax(0, 1fr); } .write { display: flex; height: calc(100dvh - var(--bar) - 11.5rem); min-height: 26rem; overflow: hidden; } .write app-pane { flex: 1; } .passed { padding: 0 .5rem; font-size: .875rem; } .run { margin-left: .5rem; }
    .empty { display: grid; gap: 1rem; padding: 1.5rem; max-width: 76rem; width: 100%; } .empty .btn { justify-self: end; } .pair { display: grid; grid-template-columns: minmax(0, 1fr) 1.25rem minmax(0, 1fr); gap: .875rem; } .pair > app-icon { align-self: center; width: 1.25rem; height: 1.25rem; color: var(--muted); } .turn .ours { order: -1; } .turn app-icon { order: 0; } .turn .theirs { order: 1; } .theirs { --voice: var(--theirs); } .ours { --voice: var(--ours); }
    @media (max-width: 1080px) { .small { display: inline-flex; } .cols { grid-template-columns: 1fr; } .cols aside { display: none; position: static; height: 70dvh; } .cols.texts aside, .cols.code aside { display: flex; } .cols.texts .fields { display: none; } }
    @media (max-width: 720px) { .pair { grid-template-columns: minmax(0, 1fr); gap: .5rem; } .pair > app-icon { rotate: 90deg; justify-self: center; } .top { flex-wrap: wrap; } .title { flex-basis: 100%; } .acts { width: 100%; } .acts .main { margin-left: auto; } .sides { flex-wrap: wrap; gap: .5rem; } .sides .hint { display: none; } .sides > .tabs:first-child { flex: 1 1 100%; } .sides > .tabs:first-child button { flex: 1 0 auto; flex-direction: column; gap: 0; padding: .3125rem .5rem; } .sides > .tabs:first-child button > app-icon { display: none; } }
  `,
})
export class WorkPage {
  private readonly api = inject(Api);
  protected readonly desk = inject(Desk);
  protected readonly nav = inject(Nav);
  protected readonly partners = inject(Partners);
  protected readonly works = inject(Works);
  protected readonly sides = SIDES;
  protected readonly verdict = verdict;
  protected readonly shownUrl = shownUrl;
  protected readonly bare = bare;
  protected readonly menu = signal(false);
  protected readonly saving = signal(false);
  protected readonly past = signal(false);
  protected readonly view = signal<'fields' | 'texts'>('fields');
  /** Which work is open. What someone looks at stays while its values change. */
  private readonly id = computed(() => this.works.current()?.id);
  /** What it is called and where it goes comes first, for every template. Then one side, a test of it, or its record as JSON. */
  protected readonly tab = linkedSignal<string | undefined, 'details' | 'side' | 'test' | 'json'>({ source: computed(() => [this.id(), this.nav.parts()[1]].join('/')), computation: () => (['side', 'test'] as const).find((tab) => tab === this.nav.parts()[1]) ?? 'details' });
  /** The partner that is onboarded with it. Its templates go into the onboarding JSON and not to Sculpt. */
  private readonly onboardings = inject(Onboardings);
  protected readonly onboarding = computed(() => (this.work() ? this.onboardings.whose(this.work()!) : undefined));
  protected readonly proofs = inject(Proofs);
  /** The sides that have to pass their tests before it can be saved. */
  protected readonly untested = computed(() => (this.work() ? this.proofs.open(this.work()!) : []));
  /** The JSON of the whole record as someone typed it, until it is used. */
  protected readonly draft = linkedSignal<string | undefined, string | null>({ source: this.id, computation: () => null });
  protected readonly raw = computed<Json>(() => this.works.raw(this.work()!));
  /** The text that someone asked for, from there. */
  protected readonly first = linkedSignal<string | undefined, Shown | null>({ source: this.id, computation: () => null });
  private readonly loaded = signal<Preset[]>([]);
  protected readonly work = this.works.current;
  protected readonly side = computed<Side>(() => this.work()!.side);
  protected readonly now = computed(() => this.work()!.sides[this.side()]);
  protected readonly presets = computed(() => (this.loaded().length ? this.loaded() : this.work()?.preset ? [this.work()!.preset!] : []));
  protected readonly awake = computed(() => !this.desk.busy() && !this.works.asleep(this.work()!.id));

  /** What is worth knowing about how it was filled, in one line. */
  protected readonly hint = computed(() => {
    const view = this.now()?.view;
    if (!view || view.unreadable) return '';
    if (view.added?.length) return `${view.added.map(bare).join(' and ')} ${view.added.length === 1 ? 'was' : 'were'} added to our request, because this partner needs ${view.added.length === 1 ? 'it' : 'them'}.`;
    const learned = view.rows.filter((r) => LEARNED.test(r.reason ?? '')).length;
    if (view.live_template) return `Filled like the live template ${view.live_template.flow}, ${this.desk.country(view.live_template.country)}.`;
    return learned ? `${learned} of ${view.rows.length} fields are filled from what was learned.` : '';
  });

  constructor() {
    effect(() => {
      const id = this.work()?.id;
      if (id) untracked(() => void this.works.wake(id));
    });
    effect(() => {
      // How a new record begins is shown with its details.
      if (this.work() && !this.work()!.live && this.desk.connected() && !this.works.beginning()) untracked(() => void this.works.begins());
    });
    effect(() => {
      // After a reload it can take a moment until the systems of the organisation are there.
      const work = this.work();
      if (work?.live && !work.record && this.desk.connected() && !this.works.asleep(work.id) && !this.works.unread().includes(work.id)) untracked(() => void this.works.refill(work));
    });
  }

  /** The fields as a list, as a picture with lines between both sides, or the code itself. */
  protected readonly how = signal<'list' | 'lines' | 'code'>('list');
  protected readonly ways: ['list' | 'lines' | 'code', string, string][] = [['list', 'List', 'Every field, and what fills it'], ['lines', 'Lines', 'What fills what, as lines between both sides'], ['code', 'FreeMarker', 'The template itself, with what it writes beside it']];
  private readonly table = viewChild(FieldTable);
  /** Back to the list, with everything that can be chosen for this field. */
  protected choose(target: string) {
    this.how.set('list');
    setTimeout(() => this.table()?.show(target));
  }
  /** The transformation in the FreeMarker editor. A side that is not there yet is begun with a sample. */
  protected editor(side: Side) {
    this.how.set('code');
    this.first.set(null);
    this.view.set('fields');
    this.works.patch(this.work()!.id, { side }, false);
    this.tab.set('side');
  }
  /** The fields of a side as a list. */
  protected fields(side: Side) {
    this.editor(side);
    this.how.set('list');
  }
  /** Run the tests that have to pass. Each side is tested on its own. */
  protected async prove(sides: Side[] = this.untested()) {
    const work = this.work()!;
    const wrong: Side[] = [];
    for (const side of sides) {
      const done = await this.proofs.run(this.works.all().find((w) => w.id === work.id) ?? work, side).catch((error: Error) => (this.desk.say(error.message, 'bad'), null));
      if (!done) return;
      if (!done.proof.ok) wrong.push(side);
    }
    if (this.id() !== work.id) return;
    const names = sides.join(' and the ');
    if (!wrong.length) this.desk.say(`The ${names} ${sides.length > 1 ? 'pass their' : 'passes its'} tests.${this.untested().length ? ` The ${this.untested().join(' and the ')} still has to.` : this.onboarding() ? '' : ' You can save it now.'}`, 'good');
    else {
      const first = this.work()!.tested?.[wrong[0]]?.checks.find((c) => c.ok === false);
      this.desk.say(`The ${wrong.join(' and the ')} ${wrong.length > 1 ? 'do' : 'does'} not pass. ${first ? `${first.name}: ${first.said || 'it goes wrong'}` : ''}`.trim(), 'bad', this.tab() === 'test' ? undefined : { name: 'Show', run: () => this.test(wrong[0]) });
    }
  }
  /** Its record as it is live, or as a new one begins. */
  protected recorded(work: Work): Json | null {
    const record = work.live ? work.record : this.works.beginning();
    return record ? this.spoken(work, record) : null;
  }
  /** The side that is there is tested, when the other one is still to be built. */
  protected test(side?: Side) {
    if (side) this.works.patch(this.work()!.id, { side }, false);
    const work = this.work()!;
    const there = SIDES.find((s) => work.sides[s]);
    if (!work.sides[this.side()] && there) this.works.patch(work.id, { side: there }, false);
    this.tab.set('test');
  }
  protected settings(tab: 'details' | 'json' = 'details') {
    this.tab.set(tab);
  }
  /** What a new template has for the fields that a work keeps in places of their own, and everything that was changed. */
  protected filled(work: Work): Json {
    const url = work.sides.request?.view.url ? { url: shownUrl(work) } : work.live ? {} : { url: work.url };
    return { ...(work.live ? {} : { httpMethod: work.method, headers: work.headers ?? {}, flowName: this.works.called(work) }), ...url, ...work.settings };
  }
  /** The record with its address as people read it, when the request fills it. */
  protected spoken(work: Work, record: Json): Json {
    return work.live && work.sides.request?.shown ? { ...record, url: work.sides.request.shown } : record;
  }
  protected changes(work: Work) {
    return work.live ? Object.keys(work.settings ?? {}).length : 0;
  }
  /** The templates and samples as they are on the page now. */
  protected texts(work: Work): Json {
    const { request, response } = work.sides;
    const type = (view?: View) => (view ? `${view.source_format}TO${view.target_format}` : '');
    return {
      requestTemplate: request?.view.template ?? '', requestInput: request?.view.made ? '' : request?.view.source ?? '', idealRequestOutput: request?.view.target ?? '', requestTransformationType: type(request?.view),
      responseTemplate: response?.view.template ?? '', responsePayload: response?.view.made ? '' : response?.view.source ?? '', responseIdealResponse: response?.view.target ?? '', responseTransformationType: type(response?.view),
    };
  }
  protected aboutRaw(work: Work) {
    return !work.live ? 'The whole record as it would be created. You can change it here too.' : this.works.dirty(work) ? 'The whole record with your changes, which are not saved yet.' : `The whole record as it is live in ${this.desk.country(work.opco)}. You can change it here too.`;
  }
  /** The whole record, as someone changed it as JSON. */
  protected async use(value: Json): Promise<boolean> {
    const work = this.work()!;
    const { fixed, failed } = await this.works.rewrite(work, value);
    if (failed) return false;
    if (work.id === this.id()) this.draft.set(null);
    const names = new Intl.ListFormat('en-GB').format(fixed);
    if (fixed.length) this.desk.say(fixed.some((key) => key === 'flowName' || key === 'tenantId') ? `${names} cannot be changed in a live template. To have it under another name, replicate it.` : `${names} ${fixed.length === 1 ? 'is' : 'are'} set by Sculpt and cannot be changed.`, 'info');
    return true;
  }
  protected unsaved(work: Work) {
    return this.draft() !== null || this.works.dirty(work);
  }
  /** What someone typed as JSON goes along. */
  protected async save() {
    if (this.onboarding()) return;
    const draft = this.draft();
    if (draft !== null) {
      const value = draft.trim() ? object(draft) : null;
      if (!value) {
        this.tab.set('json');
        return this.desk.say('The JSON has a mistake in it. Put it right or discard it first.', 'bad');
      }
      if (!(await this.use(value))) return;
    }
    // Without a passed test nothing is saved. Ctrl S runs them first.
    if (this.untested().length) await this.prove();
    const work = this.work();
    if (work && !this.untested().length && (!work.live || this.works.dirty(work))) this.saving.set(true);
  }
  /** A template or a sample, where it is changed. */
  protected show(key: string) {
    const [side, shown] = TEXTS[key];
    if (shown === 'template') return this.editor(side);
    this.how.set('list');
    this.tab.set('side');
    this.first.set(shown);
    this.view.set('texts');
    this.works.patch(this.work()!.id, { side }, false);
  }

  /** A side that works can still have something that is worth a look. */
  protected state(work: Work, side: Side, view: View) {
    const found = verdict(view);
    return found.tone === 'good' && this.works.remarks(work, side).length ? { tone: 'warn', text: 'Worth a look' } : found;
  }

  @HostListener('document:click') protected shut() {
    this.menu.set(false);
  }
  @HostListener('document:keydown', ['$event']) protected keys(event: KeyboardEvent) {
    const [work, key] = [this.work(), event.key.toLowerCase()];
    if (!work || !(event.ctrlKey || event.metaKey) || this.saving()) return;
    if (key === 's') {
      event.preventDefault();
      void this.save();
    } else if ((key === 'z' || key === 'y') && !/^(?:INPUT|TEXTAREA)$/.test((event.target as HTMLElement).tagName)) {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) this.works.redo(work.id, this.side());
      else this.works.undo(work.id, this.side());
    }
  }

  protected load() {
    if (!this.loaded().length) void this.api.presets().then((all) => this.loaded.set(all)).catch(() => undefined);
  }
  /** The partner's sample for the side that is not there yet, while it is typed. */
  protected readonly there = linkedSignal<string, string>({ source: computed(() => (this.works.current()?.id ?? '') + this.works.current()?.side), computation: () => '' });
  /** Our own sample for it, when it is none of our APIs. */
  protected readonly here = linkedSignal<string, string>({ source: computed(() => (this.works.current()?.id ?? '') + this.works.current()?.side), computation: () => '' });
  protected sample(text: string) {
    return isPaste(text) || text.includes('=');
  }
  protected add(text: string, ours: string) {
    if (this.sample(text)) void this.works.addSide(this.work()!, this.side(), text, ours);
  }
  protected download() {
    const work = this.work()!;
    const files: Record<string, string> = {};
    for (const side of SIDES) {
      const view = work.sides[side]?.view;
      if (!view) continue;
      const kind = (format: string) => (format === 'XML' ? 'xml' : format === 'ISO' ? 'txt' : 'json');
      files[`${side}.ftl`] = view.template;
      if (view.source) files[`${side}-input.${kind(view.source_format)}`] = view.source;
      if (view.target) files[`${side}-sample.${kind(view.target_format)}`] = view.target;
      if (view.test.output) files[`${side}-output.${kind(view.target_format)}`] = view.test.output;
      if (side === 'request' && /<#|\$\{/.test(view.url ?? '')) files['url.ftl'] = view.url!;
    }
    deliver(zip(Object.entries(files).map(([name, text]) => ({ name, text }))), (slug(work.name || work.about || '') || 'template') + '.zip');
  }
}
