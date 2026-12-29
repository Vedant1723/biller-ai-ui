import { Component, computed, effect, HostListener, inject, linkedSignal, signal, untracked } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Json, Preset, Side } from '../core/models';
import { Nav } from '../core/nav';
import { Partners } from '../core/partners';
import { Proofs } from '../core/proofs';
import { shownUrl, SIDES, Work, Works } from '../core/works';
import { save as deliver, zip } from '../core/zip';
import { Details } from '../ui/details';
import { History } from '../ui/history';
import { Icon } from '../ui/icon';
import { Raw } from '../ui/raw';
import { Save, slug } from '../ui/save';
import { Shown, Transformation, Transforms } from '../ui/transformation';

/** One flow template, laid out as in Control Room. Its transformations, its raw conf and its versions open over it. */
@Component({
  selector: 'app-work-page',
  imports: [Details, History, Icon, Raw, Save, Transformation],
  template: `
    @if (work(); as w) {
      <div class="top">
        <button class="ico back" aria-label="Back" [title]="document() ? 'Back to ' + document()!.partner : 'Back to the start page'" (click)="leave()"><app-icon name="back" /></button>
        <h1>Flow Template</h1>
        <button class="btn" title="The whole flow template as Sculpt keeps it" (click)="open.set('raw')">raw conf</button>
        @if (w.live) { <button class="btn" title="Who changed it and how, and the way back to how it was" (click)="open.set('versions')">Versions</button> }
        <div class="more">
          <button class="ico" aria-label="More" [attr.aria-expanded]="menu()" (click)="menu.set(!menu()); $event.stopPropagation()"><app-icon name="more" /></button>
          @if (menu()) {
            <div class="pop">
              @if (w.live && awake()) { <button class="opt" (click)="works.replicate([{ opco: w.opco, flow: w.live.id, tenant: w.live.tenantId || w.opco }])"><app-icon name="copy" />Replicate to other countries</button> }
              @if (w.live) { <button class="opt" (click)="works.openLive(w.opco, w.live.id, w.live.tenantId, true)"><app-icon name="undo" />Go back to what is live</button> }
              <button class="opt" (click)="works.approve(w)"><app-icon name="book" />Remember this mapping</button>
              <button class="opt" (click)="download()"><app-icon name="download" />Download templates and samples</button>
              <button class="opt" (click)="works.remove(w.id)"><app-icon name="trash" />Remove from my list</button>
            </div>
          }
        </div>
        <span class="grow"></span>
        <div class="acts">
          <button class="btn main save" [disabled]="(w.live && !works.dirty(w)) || proofs.busy(w)" [title]="untested().length ? 'It is tested first, and saved when the tests pass' : 'Save it to Sculpt'" (click)="save()">@if (proofs.busy(w)) { <span class="spin"></span>Testing } @else { {{ w.live ? 'Update' : 'Create' }} }</button>
          <button class="btn cancel" title="Your changes stay in your list" (click)="leave()">Cancel</button>
        </div>
      </div>
      <div class="line">
        @if (w.live) {
          <b>{{ w.name }}</b><span>Live in {{ desk.country(w.opco) }}@if (w.also?.length) {, also in @for (t of w.also!.slice(0, 4); track t.opco; let last = $last) {<button class="link" [title]="t.flow" (click)="works.openLive(t.opco, t.flow, t.tenant)">{{ desk.country(t.opco) }}</button>{{ last ? '' : ', ' }}}@if (w.also!.length > 4) { and {{ w.also!.length - 4 }} more}}</span>
          @if (w.whose; as p) { <a class="link" [href]="'#/live/' + p.id">All {{ p.templates }} of {{ p.name }}</a> }
          @if (changes(w); as n) { <span class="state warn">{{ n }} {{ n === 1 ? 'field' : 'fields' }} changed</span> }
        } @else {
          <label>Partner<input #name class="name" aria-label="Name of the partner" placeholder="Name the partner" spellcheck="false" [value]="w.name" (change)="works.rename(w, name.value.trim())" (keydown.enter)="name.blur()" /></label>
          @if (w.preset || w.ours) { <label>Filled from our<select aria-label="Our standard API" (mousedown)="load()" (focus)="load()" (change)="$any($event.target).value && works.rebuild(w, $any($event.target).value)">@if (!w.preset) { <option value="" selected>own samples</option> }@for (p of presets(); track p.id) { <option [value]="p.id" [selected]="p.id === w.preset?.id">{{ p.name }}</option> }</select></label> }
        }
      </div>
      @if (!works.asleep(w.id)) {
        <app-details [work]="w" [record]="recorded(w)" [values]="filled(w)" (edit)="edit($event)" (look)="edit($event, 'fields')">
          @if (works.unread().includes(w.id)) { <div class="card empty"><p class="muted">The other fields could not be read. <button class="link" (click)="works.refill(w)">Try again</button></p></div> }
          @else { <div class="card empty"><p class="muted">{{ desk.connected() ? 'Reading the other fields' : 'The systems of the organisation are not connected, so the other fields of a flow template are not known here.' }}</p></div> }
        </app-details>
      }
      @switch (open()) {
        @case (null) {}
        @case ('raw') {
          <app-raw [value]="recorded(w) ? whole() : null" [about]="aboutRaw(w)" [(draft)]="draft" (used)="use($event)" (closed)="open.set(null)">
            @if (works.unread().includes(w.id)) { <p class="muted">The fields could not be read. <button class="link" (click)="works.refill(w)">Try again</button></p> }
            @else { <p class="muted">{{ desk.connected() ? 'Reading the fields' : 'The systems of the organisation are not connected, so the fields of a flow template are not known here.' }}</p> }
          </app-raw>
        }
        @case ('versions') { @if (w.live) { <app-history kind="template" [opco]="w.opco" [params]="w.live" [name]="w.name" (done)="open.set(null)" /> } }
        @case ('save') { <app-save [work]="w" (done)="open.set(null)" /> }
        @default { <app-transformation [work]="w" [kind]="$any(open())" [first]="first()" (closed)="open.set(null)" /> }
      }
    } @else {
      <div class="page"><h1>This is not in your list any more</h1><p class="muted">It may have been removed, or it was made in another browser. <a class="link" href="#/">Go to the start page</a></p></div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; gap: 1rem; padding: 1rem clamp(.75rem, 1.6vw, 1.5rem) 2rem; }
    .top { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem; } .back { margin-left: -.5rem; } h1 { margin-right: .5rem; } .acts { display: flex; gap: .5rem; } .more { position: relative; } .more .pop { left: 0; top: calc(100% + .25rem); width: 18rem; padding: .375rem; } .more .opt app-icon { width: 1.0625rem; height: 1.0625rem; color: var(--muted); }
    .line { display: flex; align-items: baseline; flex-wrap: wrap; gap: .375rem 1.5rem; padding: 0 .25rem; color: var(--soft); } .line b { font-weight: 500; color: var(--ink); overflow-wrap: anywhere; } .line label { display: flex; align-items: baseline; gap: .5rem; white-space: nowrap; } .name { width: min(18rem, 60vw); color: var(--ink); } .line select { color: var(--ink); max-width: 16rem; }
    .empty { padding: 1.25rem; } @media (max-width: 720px) { .acts { width: 100%; } .acts .btn { flex: 1; } }
  `,
})
export class WorkPage {
  private readonly api = inject(Api);
  private readonly nav = inject(Nav);
  protected readonly desk = inject(Desk);
  protected readonly partners = inject(Partners);
  protected readonly proofs = inject(Proofs);
  protected readonly works = inject(Works);
  protected readonly work = this.works.current;
  protected readonly menu = signal(false);
  private readonly id = computed(() => this.works.current()?.id);
  /** What is open over the page: one of the transformations, the raw conf, the versions, or the last look before it is saved. */
  protected readonly open = linkedSignal<string | undefined, Transforms | 'raw' | 'versions' | 'save' | null>({ source: this.id, computation: () => null });
  protected readonly first = signal<Shown>('editor');
  /** The sides that have to pass their tests before it can be saved. */
  protected readonly untested = computed(() => (this.work() ? this.proofs.open(this.work()!) : []));
  /** The raw conf as someone typed it, until it is submitted. */
  protected readonly draft = linkedSignal<string | undefined, string | null>({ source: this.id, computation: () => null });
  protected readonly whole = computed<Json>(() => this.works.raw(this.work()!));
  private readonly loaded = signal<Preset[]>([]);
  protected readonly presets = computed(() => (this.loaded().length ? this.loaded() : this.work()?.preset ? [this.work()!.preset!] : []));
  protected readonly awake = computed(() => !this.desk.busy() && !this.works.asleep(this.work()!.id));
  /** The contract that it was made from. */
  protected readonly document = computed(() => (this.work()?.partner ? this.partners.find(this.work()!.partner!) : undefined));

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

  protected edit(kind: Transforms, view: Shown = 'editor') {
    this.first.set(view);
    this.open.set(kind);
  }
  /** Back to where it was opened from. What was changed stays in the list. */
  protected leave() {
    const document = this.document();
    if (document) this.nav.go('partner', document.id);
    else this.nav.go();
  }
  /** Run the tests that have to pass. Each side is tested on its own. */
  private async prove(): Promise<boolean> {
    const work = this.work()!;
    for (const side of this.untested()) {
      const done = await this.proofs.run(this.works.all().find((w) => w.id === work.id) ?? work, side).catch((error: Error) => (this.desk.say(error.message, 'bad'), null));
      if (!done || this.id() !== work.id) return false;
      if (done.proof.ok) continue;
      const first = done.proof.checks.find((c) => c.ok === false);
      this.desk.say(`The ${side} does not pass its tests, so nothing is saved. ${first ? `${first.name}: ${first.said || 'it goes wrong'}` : ''}`.trim(), 'bad', { name: 'Show', run: () => this.edit(side, 'test') });
      return false;
    }
    return true;
  }
  /** Without a passed test nothing is saved, so the tests run first. */
  protected async save() {
    const work = this.work();
    if (!work || (work.live && !this.works.dirty(work)) || this.proofs.busy(work)) return;
    if ((await this.prove()) && this.id() === work.id) this.open.set('save');
  }
  /** Its record as it is live, or as a new one begins. */
  protected recorded(work: Work): Json | null {
    const record = work.live ? work.record : this.works.beginning();
    return record ? this.spoken(work, record) : null;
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
  protected aboutRaw(work: Work) {
    return !work.live ? 'The whole record as it would be created. You can change it here too.' : this.works.dirty(work) ? 'The whole record with your changes, which are not saved yet.' : `The whole record as it is live in ${this.desk.country(work.opco)}. You can change it here too.`;
  }
  /** The whole record, as someone changed it as JSON. */
  protected async use(value: Json) {
    const work = this.work()!;
    const { fixed, failed } = await this.works.rewrite(work, value);
    if (failed || work.id !== this.id()) return;
    this.draft.set(null);
    this.open.set(null);
    const names = new Intl.ListFormat('en-GB').format(fixed);
    if (fixed.length) this.desk.say(fixed.some((key) => key === 'flowName' || key === 'tenantId') ? `${names} cannot be changed in a live template. To have it under another name, replicate it.` : `${names} ${fixed.length === 1 ? 'is' : 'are'} set by Sculpt and cannot be changed.`, 'info');
  }

  @HostListener('document:click') protected shut() {
    this.menu.set(false);
  }
  @HostListener('document:keydown', ['$event']) protected keys(event: KeyboardEvent) {
    if (!this.work() || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== 's') return;
    event.preventDefault();
    if (!this.open()) void this.save();
  }
  protected load() {
    if (!this.loaded().length) void this.api.presets().then((all) => this.loaded.set(all)).catch(() => undefined);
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
