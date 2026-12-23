import { Component, computed, effect, HostListener, inject, signal, untracked } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Preset, Side, View } from '../core/models';
import { Nav } from '../core/nav';
import { Partners } from '../core/partners';
import { bare, isPaste, verdict } from '../core/text';
import { SIDES, Work, Works } from '../core/works';
import { save, zip } from '../core/zip';
import { History } from '../ui/history';
import { Icon } from '../ui/icon';
import { Pane } from '../ui/pane';
import { Replicate } from '../ui/replicate';
import { Save, slug } from '../ui/save';
import { FieldTable } from '../ui/table';

const LEARNED = /^(?:Learned from|As in |You approved)/;

@Component({
  selector: 'app-work-page',
  imports: [FieldTable, History, Icon, Pane, Replicate, Save],
  template: `
    @if (work(); as w) {
      <div class="top">
        <div class="title">
          @if (w.partner && partners.find(w.partner); as p) { <a class="from" [href]="'#/partner/' + p.id"><app-icon name="back" />{{ p.partner }}</a> }
          @if (w.live) { <h1>{{ w.name }}</h1> } @else { <input #name class="h1" aria-label="Name of the partner" placeholder="Name the partner" spellcheck="false" [value]="w.name" (change)="works.rename(w, name.value.trim())" (keydown.enter)="name.blur()" /> }
          <p>
            @if (w.live) {
              <span>Live in {{ desk.country(w.opco) }}@if (w.also?.length) {, also in @for (t of w.also!.slice(0, 4); track t.opco; let last = $last, i = $index) {<button class="link" [title]="t.flow" (click)="works.openLive(t.opco, t.flow, t.tenant)">{{ desk.country(t.opco) }}</button>{{ last ? '' : ', ' }}}@if (w.also!.length > 4) { and {{ w.also!.length - 4 }} more}}</span>
              @if (w.whose; as p) { <a class="link" [href]="'#/live/' + p.id">All {{ p.templates }} of {{ p.name }}</a> }
            }
            @else if (w.preset) {
              <label>Filled from our <select aria-label="Our standard API" (mousedown)="load()" (focus)="load()" (change)="works.rebuild(w, $any($event.target).value)">@for (p of presets(); track p.id) { <option [value]="p.id" [selected]="p.id === w.preset!.id">{{ p.name }}</option> }</select></label>
            }
            @if (w.url) { <span class="mono wide" [title]="w.url">{{ w.method }} {{ w.url }}</span> }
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
          @if (w.live && awake()) { <button class="btn copy" aria-label="Replicate" title="The same template in other countries" (click)="works.copying.set({ to: [] })"><app-icon name="copy" /><span class="wide">Replicate</span></button> }
          <button class="btn main" [disabled]="!w.live ? false : !works.dirty(w)" (click)="saving.set(true)">{{ w.live && !works.dirty(w) ? 'Saved in Sculpt' : 'Save to Sculpt' }}</button>
        </div>
      </div>
      <div class="sides">
        <div class="tabs" role="tablist" aria-label="Sides">
          @for (s of sides; track s) {
            <button role="tab" [attr.aria-selected]="side() === s" (click)="works.patch(w.id, { side: s }, false); view.set('fields')">{{ s === 'request' ? 'Request' : 'Response' }}@if (w.sides[s]; as d) { @if (state(w, s, d.view); as v) { <span class="state" [class]="v.tone">{{ v.text }}</span> } } @else if (awake()) { <app-icon name="plus" /> }</button>
          }
        </div>
        @if (hint()) { <p class="hint wide">{{ hint() }}</p> }
      </div>
      @if (now(); as n) {
        @for (r of works.remarks(w, side()); track r.kind + r.field) {
          <div class="say warn remark"><app-icon name="alert" /><p>{{ r.text }}</p>@if (r.fix) { <button class="btn" (click)="works.fix(w, r)">{{ r.fix.label }}</button> }<button class="ico s" aria-label="Leave it as it is" title="Leave it as it is" (click)="works.leave(w, r)"><app-icon name="close" /></button></div>
        }
        <div class="tabs small" role="tablist" aria-label="View">@for (v of [['fields', 'Fields'], ['texts', 'Output and texts']]; track v[0]) { <button role="tab" [attr.aria-selected]="view() === v[0]" (click)="view.set($any(v[0]))">{{ v[1] }}</button> }</div>
        <div class="cols" [class.code]="n.view.unreadable" [class.texts]="view() === 'texts'">
          @if (n.view.unreadable) { <div class="say why"><app-icon name="info" /><p>{{ n.view.unreadable }}</p></div> }
          @else { <section class="card fields" [attr.aria-label]="side() === 'request' ? 'What the partner gets' : 'What we get back'"><app-table [work]="w" [side]="side()" /></section> }
          <aside class="card"><app-pane [work]="w" [side]="side()" [first]="n.view.unreadable ? 'template' : 'output'" /></aside>
        </div>
      } @else if (awake()) {
        <div class="card empty">
          <h2>{{ side() === 'request' ? 'What does the partner need to receive?' : 'What does the partner answer?' }}</h2>
          <p class="muted">Paste a sample{{ side() === 'request' ? ' of its request' : ' of its reply' }}. JSON, XML or ISO lines all work, and the template is built at once.</p>
          <textarea class="mono" [attr.aria-label]="side() === 'request' ? 'A sample of the partner request' : 'A sample of the partner reply'" placeholder="Paste it here" (input)="add($any($event.target).value)"></textarea>
        </div>
      }
      @if (past() && w.live) { <app-history kind="template" [opco]="w.opco" [params]="w.live" [name]="w.name" (done)="past.set(false)" /> }
      @if (saving()) { <app-save [work]="w" (done)="saving.set(false)" /> }
      @if (w.live && awake() && works.copying(); as c) { <app-replicate [work]="w" [to]="c.to" [all]="!!c.all" (done)="works.copying.set(null)" /> }
    } @else {
      <div class="page"><h1>This is not in your list any more</h1><p class="muted">It may have been removed, or it was made in another browser. <a class="link" href="#/">Go to the start page</a></p></div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: .75rem; padding: 1rem clamp(.75rem, 1.6vw, 1.5rem) 1.5rem; }
    .top { display: flex; align-items: start; gap: 1rem; } .title { flex: 1; min-width: 0; } h1, .h1 { font-size: 1.375rem; font-weight: 640; font-stretch: 112%; letter-spacing: -.018em; line-height: 1.25; overflow-wrap: anywhere; } .h1 { display: block; width: min(100%, 40rem); margin: -.1875rem 0 -.1875rem -.5rem; padding: .125rem .4375rem !important; border-color: transparent !important; background: none; text-overflow: ellipsis; } .h1:hover { border-color: var(--line-strong) !important; } .h1:focus { border-color: var(--ours) !important; }
    .title p { display: flex; align-items: center; gap: .375rem 1rem; margin-top: .25rem; color: var(--soft); min-width: 0; } .title .mono { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .title select { padding: .125rem .375rem !important; border-color: transparent; background: none; font-weight: 560; color: var(--ours); } .title select:hover { border-color: var(--line-strong); } label { white-space: nowrap; }
    .from { display: inline-flex; align-items: center; gap: .125rem; color: var(--soft); text-decoration: none; font-weight: 560; font-size: .875rem; } .from:hover { color: var(--ink); } .from app-icon { width: 1rem; height: 1rem; margin-left: -.25rem; }
    .acts { display: flex; align-items: center; gap: .25rem; } .acts .copy { margin-left: .5rem; } .acts .main { margin-left: .25rem; } .more { position: relative; } .more .pop { right: 0; top: calc(100% + .25rem); width: 18rem; padding: .375rem; } .more .opt app-icon { width: 1.0625rem; height: 1.0625rem; color: var(--muted); }
    .sides { display: flex; align-items: center; gap: 1rem; } .sides .state { font-size: .8125rem; } .sides app-icon { width: 1rem; height: 1rem; } .hint { color: var(--muted); font-size: .875rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .remark { align-items: center; flex-wrap: wrap; padding-block: .4375rem; } .remark p { flex: 1 1 14rem; } .remark .btn { min-height: 2rem; background: var(--card); }
    .small { display: none; align-self: start; font-size: .875rem; }
    .cols { flex: 1; display: grid; grid-template-columns: minmax(0, 1.18fr) minmax(0, 1fr); gap: .75rem; align-items: start; } .cols.code { grid-template-columns: 1fr; } .why { grid-column: 1 / -1; }
    aside { position: sticky; top: calc(var(--bar) + .75rem); min-height: 24rem; max-height: calc(100dvh - var(--bar) - 1.5rem); overflow: hidden; display: flex; } aside app-pane { flex: 1; } .code aside { height: calc(100dvh - var(--bar) - 13rem); }
    .fields { min-width: 0; }
    .empty { display: grid; gap: .5rem; padding: 1.5rem; max-width: 56rem; width: 100%; } .empty textarea { min-height: 18rem; margin-top: .5rem; resize: vertical; }
    @media (max-width: 1080px) { .small { display: inline-flex; } .cols { grid-template-columns: 1fr; } .cols aside { display: none; position: static; height: 70dvh; } .cols.texts aside, .cols.code aside { display: flex; } .cols.texts .fields { display: none; } }
    @media (max-width: 720px) { .top { flex-wrap: wrap; } .title { flex-basis: 100%; } .acts { width: 100%; } .acts .main { margin-left: auto; } .sides .tabs { flex: 1; } .sides .tabs button { flex: 1; flex-direction: column; gap: 0; padding-block: .3125rem; } }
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
  protected readonly bare = bare;
  protected readonly menu = signal(false);
  protected readonly saving = signal(false);
  protected readonly past = signal(false);
  protected readonly view = signal<'fields' | 'texts'>('fields');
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
    if (!work || !(event.ctrlKey || event.metaKey) || this.saving() || this.works.copying()) return;
    if (key === 's') {
      event.preventDefault();
      if (!work.live || this.works.dirty(work)) this.saving.set(true);
    } else if ((key === 'z' || key === 'y') && !/^(?:INPUT|TEXTAREA)$/.test((event.target as HTMLElement).tagName)) {
      event.preventDefault();
      if (key === 'y' || event.shiftKey) this.works.redo(work.id, this.side());
      else this.works.undo(work.id, this.side());
    }
  }

  protected load() {
    if (!this.loaded().length) void this.api.presets().then((all) => this.loaded.set(all)).catch(() => undefined);
  }
  protected add(text: string) {
    if (isPaste(text) || text.includes('=')) void this.works.addSide(this.work()!, this.side(), text);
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
    }
    save(zip(Object.entries(files).map(([name, text]) => ({ name, text }))), (slug(work.name || work.about || '') || 'template') + '.zip');
  }
}
