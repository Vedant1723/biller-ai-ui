import { Component, computed, inject, input, OnInit, output, signal, viewChild } from '@angular/core';
import { ApiError } from '../core/api';
import { Desk } from '../core/desk';
import { Draft, Json, Place, Side, View } from '../core/models';
import { nice } from '../core/labels';
import { show } from '../core/fields';
import { Desked, shownUrl, SIDES, Work, Works } from '../core/works';
import { Dialog } from './dialog';
import { Icon } from './icon';
import { Lines } from './lines';
import { Locked } from './locked';

const list = (names: string[]) => new Intl.ListFormat('en-GB').format(names);
const SAMPLES: Record<string, string> = { requestInput: 'our request', idealRequestOutput: 'the partner’s request', responsePayload: 'the partner’s response', responseIdealResponse: 'our response' };

/**
 * One last look at what changes in Sculpt, and one button. A new template needs its partner, country and address, and gets its name from them.
 * For a live one, the other countries where the partner is live can get the same change.
 */
@Component({
  selector: 'app-save',
  imports: [Dialog, Icon, Lines, Locked],
  template: `
    <app-dialog #box width="52rem" [heading]="work().live ? 'Save ' + work().name : 'Save as a new template'" (closed)="done.emit()" (done)="save()">
      @if (!desk.connected()) {
        <div class="say warn"><app-icon name="alert" /><p>The organisation's systems are not connected, so nothing can be saved to Sculpt from here. You can download the template from the menu.</p></div>
      } @else {
        <app-locked>You can download the template from the menu.</app-locked>
        @if (!work().live) {
          @if (naming()) {
            <div class="row"><label for="save-name">Name in Sculpt</label><input #name id="save-name" class="mono" spellcheck="false" [value]="named()" (input)="named.set(name.value); later()" /></div>
          } @else {
            <div class="row"><label for="save-partner">Partner</label><input #who id="save-partner" spellcheck="false" autocomplete="off" placeholder="Kilima Power" [attr.autofocus]="!work().who ? '' : null" [value]="partner()" (input)="partner.set(who.value); later()" /></div>
          }
          <div class="row"><label for="save-country">Country</label><select #country id="save-country" (change)="to(country.value)">@if (!opco()) { <option value="" selected>Choose a country</option> }@for (o of desk.opcos(); track o.code) { <option [value]="o.code" [selected]="o.code === opco()">{{ o.name }}</option> }</select></div>
        }
        @if (!work().live || more()) {
          <div class="row"><label for="save-url">Partner address</label><div class="pair"><select #method aria-label="Method" (change)="http.set(method.value); later()">@for (m of methods; track m) { <option [selected]="m === http()">{{ m }}</option> }</select><input #url id="save-url" class="mono" spellcheck="false" placeholder="https://partner.example/pay" [value]="address()" (input)="address.set(url.value.trim()); later()" /></div></div>
          @if (dummy()) { <div class="say warn"><app-icon name="alert" /><p>This is a dummy address, because the document does not say the real one. You can save it now and change it later.</p></div> }
          @if (more()) { <div class="row"><label for="save-headers">Headers</label><textarea #heads id="save-headers" class="mono" rows="2" spellcheck="false" placeholder='{"Accept": "application/json"}' [value]="headers()" (input)="headers.set(heads.value); later()"></textarea></div> }
        }
        @if (!work().live && !naming() && draft()?.name; as name) { <p class="called">In Sculpt it is called <b class="mono">{{ name }}</b>&ngsp;&ngsp;<button type="button" class="link"(click)="named.set(name); naming.set(true)">Change</button></p> }
        @if (draft(); as d) {
          @for (s of changedSides(); track s) {
            <section><h3>{{ s === 'request' ? 'Request template' : 'Response template' }}</h3><app-lines [lines]="d.lines![s]!" /></section>
          }
          @if (work().live && d.lines?.url?.length) { <section><h3>URL</h3><app-lines [lines]="d.lines!.url!" [wrap]="true" /></section> }
          @if (d.bare || complete()) {
            <label class="bare"><input type="checkbox" [checked]="complete()" (change)="complete.set($any($event.target).checked); look()" /><span>Also put braces around {{ d.bare || 'the' }} {{ d.bare === 1 ? 'reference' : 'references' }} that {{ d.bare === 1 ? 'is' : 'are' }} live without them, such as <span class="mono">$body.x</span>. Sculpt sends those as plain text.</span></label>
          }
          @if (others().length) {
            <section><h3>Also</h3><dl>@for (c of others(); track c.path) { <dt [title]="c.path">{{ nice(c.path) }}</dt><dd class="mono"><s>{{ cut(c.before) }}</s> {{ cut(c.after) }}</dd> }</dl></section>
          }
          @if (samples(); as text) { <p class="called">{{ text }}</p> }
          @if (places().length) {
            <section>
              <h3>The same change elsewhere</h3>
              <ul class="places">
                @for (p of places(); track p.opco + p.flow) {
                  <li [class.off]="p.state !== 'ready'">
                    <label><input type="checkbox" [disabled]="p.state !== 'ready'" [checked]="chosen().includes(p)" (change)="choose(p)" /><b>{{ p.name }}</b></label>
                    <span class="grow">@if (p.state === 'ready') { <span class="mono">{{ p.flow }}</span> }@if (p.why) { <span class="why">{{ p.why }}</span> }</span>
                    @if (p.draft) { <button type="button" class="link" [attr.aria-expanded]="seen() === p" [attr.aria-label]="'What changes in ' + p.name" (click)="seen.set(seen() === p ? null : p)">{{ seen() === p ? 'Hide' : 'Look' }}</button> }
                    @if (seen() === p) { @for (s of sides; track s) { @if (p.draft!.lines?.[s]; as lines) { <app-lines [lines]="lines" /> } } @if (p.draft!.lines?.url; as lines) { <app-lines [lines]="lines" [wrap]="true" /> } }
                  </li>
                }
              </ul>
            </section>
          } @else if (searching()) { <p class="muted wait"><span class="spin"></span>Looking for this partner in other countries</p> }
          @if (work().live && !d.changes.length) { <p class="muted">Nothing is different from what is live.</p> }
          @for (w of d.warnings; track w) { <div class="say warn"><app-icon name="info" /><p>{{ w }}</p></div> }
        } @else if (!problem() && work().live) { <p class="muted wait"><span class="spin"></span>Comparing with what is live</p> }
        @if (problem()) { <div class="say bad" role="alert"><app-icon name="alert" /><p>{{ problem() }}</p>@if (again()) { <button type="button" class="btn" (click)="look()">Compare again</button> }</div> }
      }
      <ng-container ngProjectAs="[foot]">
      @if (!more() && desk.connected()) { <button type="button" class="btn plain" (click)="more.set(true)">{{ work().live ? 'Address and headers' : 'Headers' }}</button> }
      @if (open().length) { <span class="open">{{ open() }}</span> }
      <span class="grow"></span>
      <button type="button" class="btn plain" (click)="box.close()">Cancel</button>
      <button class="btn main" [disabled]="!ready()">{{ saving() ? 'Saving' : 'Save to ' + target() }}</button>
      </ng-container>
    </app-dialog>
  `,
  styles: `
    .row { display: grid; grid-template-columns: 8.5rem minmax(0, 1fr); align-items: center; gap: .75rem; } label { font-weight: 500; } .pair { display: flex; gap: .5rem; } .pair input { flex: 1; } textarea { resize: vertical; }
    .bare { display: flex; gap: .625rem; align-items: start; font-weight: 400; } .bare input { margin-top: .25rem; } h3 { margin-bottom: .375rem; }
    .called { color: var(--soft); } .called b { color: var(--ink); overflow-wrap: anywhere; margin-right: .5rem; } .places { border: 1px solid var(--line); border-radius: var(--round); } .places li { display: flex; flex-wrap: wrap; align-items: baseline; gap: .25rem .75rem; padding: .5rem .875rem; } .places li + li { border-top: 1px solid var(--line); } .places label { display: flex; gap: .625rem; align-items: baseline; min-width: 9rem; } .places .grow { display: grid; min-width: 0; color: var(--soft); overflow-wrap: anywhere; } .places .off b { font-weight: 400; color: var(--soft); } .why { font-size: .875rem; } .places app-lines { flex: 1 0 100%; width: 0; }
    dl { display: grid; grid-template-columns: 11rem minmax(0, 1fr); gap: .375rem .75rem; } dt { color: var(--soft); } dd { overflow-wrap: anywhere; } s { color: var(--muted); margin-right: .375rem; } .wait { display: flex; gap: .5rem; align-items: center; } .say .btn { margin-left: auto; min-height: 1.875rem; }
    .open { color: var(--warn); font-size: .875rem; padding-left: .625rem; }
    @media (max-width: 720px) { .row { grid-template-columns: 1fr; gap: .25rem; } dl { grid-template-columns: 1fr; } .places label { flex: 1; } .places .grow { order: 1; flex-basis: 100%; } .places app-lines { order: 2; } }
  `,
})
export class Save implements OnInit {
  protected readonly desk = inject(Desk);
  private readonly works = inject(Works);
  readonly work = input.required<Work>();
  readonly done = output<void>();
  private readonly box = viewChild.required(Dialog);
  protected readonly nice = nice;
  protected readonly methods = ['POST', 'GET', 'PUT', 'PATCH', 'DELETE'];
  protected readonly sides = SIDES;
  /** A name of its own, when someone gives one. Otherwise it is made from the partner. */
  protected readonly named = signal('');
  protected readonly naming = signal(false);
  protected readonly partner = signal('');
  protected readonly places = signal<Place[]>([]);
  protected readonly chosen = signal<Place[]>([]);
  protected readonly seen = signal<Place | null>(null);
  protected readonly searching = signal(false);
  protected readonly opco = signal('');
  protected readonly address = signal('');
  /** One that was made before the backend took the example values out of an address. */
  protected readonly plain = (url = '') => (this.work().exact ? url : url.replace(/[?#].*$/, ''));
  /** The domain is still the one that stands in for an unknown one. */
  protected readonly dummy = computed(() => {
    const site = (url = '') => url.match(/^https?:\/\/[^/?#]+/i)?.[0].toLowerCase();
    return !!this.work().dummy && site(this.address()) === site(this.work().dummy);
  });
  /** The request fills the address, so another one is changed there. The view with it, until it is saved. */
  private moved?: { typed: string; view: View };
  protected readonly http = signal('POST');
  protected readonly headers = signal('');
  protected readonly more = signal(false);
  protected readonly draft = signal<Draft | null>(null);
  protected readonly problem = signal('');
  protected readonly again = signal(false);
  protected readonly saving = signal(false);
  protected readonly complete = signal(false);
  private clock?: ReturnType<typeof setTimeout>;
  private turn = 0;

  protected readonly changedSides = computed<Side[]>(() => SIDES.filter((s) => this.work().live && this.draft()?.lines?.[s]?.length));
  /** Templates and samples are shown on the page already. */
  protected readonly others = computed(() => (this.draft()?.changes ?? []).filter((c) => !/^(?:requestTemplate|responseTemplate|requestInput|responsePayload|idealRequestOutput|responseIdealResponse)$/.test(c.path) && !(c.path === 'url' && this.draft()!.lines?.url)));
  protected readonly samples = computed(() => {
    const names = (this.work().live ? (this.draft()?.changes ?? []) : []).flatMap((c) => SAMPLES[c.path] ?? []);
    return names.length ? `The ${names.length === 1 ? 'sample' : 'samples'} of ${list(names)} ${names.length === 1 ? 'changes' : 'change'}${this.changedSides().length || this.others().length ? ' too' : ''}.` : '';
  });
  private readonly blank = computed(() => {
    try {
      return Object.entries(JSON.parse(this.headers() || '{}')).filter(([, value]) => value === '').map(([name]) => name);
    } catch {
      return [];
    }
  });
  /** What is still missing, as one thing to do. */
  protected readonly open = computed(() => {
    if (!this.desk.connected()) return '';
    if (!this.work().live) {
      if (this.naming() ? !this.named().trim() : !this.partner().trim()) return this.naming() ? 'Give it a name.' : 'Name the partner.';
      if (!this.opco()) return 'Choose a country.';
      if (!this.address()) return 'Add the partner address.';
      if (this.blank().length) return `Fill in the header ${this.blank()[0]}, or remove it.`;
    }
    return (this.draft()?.missing[0] ?? '').replace('Add url.', 'Add the partner address.');
  });
  protected readonly target = computed(() => {
    const names = [this.desk.country(this.opco()) || 'Sculpt', ...this.chosen().map((p) => p.name)];
    return names.length > 3 ? `${names.length} countries` : list(names);
  });
  protected readonly ready = computed(() => !!this.draft() && !this.desk.locked() && !this.open() && !this.saving() && !this.problem() && (!this.work().live || !!this.draft()!.changes.length));

  ngOnInit() {
    const work = this.work();
    const said = (key: string) => String(work.record?.[key] ?? '');
    this.named.set(this.works.called(work));
    this.naming.set(!work.live && !!this.works.called(work));
    this.partner.set(work.who ?? '');
    this.complete.set(!!work.complete);
    this.opco.set(work.opco || this.desk.opco());
    this.address.set(shownUrl(work) && work.sides.request?.view.url ? shownUrl(work) : work.live ? String(work.settings?.['url'] ?? said('url')) : this.plain(work.url));
    this.http.set((work.live ? String(work.settings?.['httpMethod'] ?? said('httpMethod')) : work.method) || 'POST');
    const headers = (work.live ? (work.settings?.['headers'] ?? work.record?.['headers']) : work.headers) as Json | undefined;
    this.headers.set(headers && Object.keys(headers).length ? JSON.stringify(headers, null, 2) : '');
    // A key that was left out of the cURL command has to be put in.
    this.more.set(work.live ? ['url', 'httpMethod', 'headers'].some((key) => key in (work.settings ?? {})) : this.blank().length > 0);
    void this.look();
    if (work.live && this.desk.connected()) void this.search();
  }

  /** Where else the partner is live, and whether the same change fits there. It is offered, and nothing is chosen by itself. */
  private async search() {
    this.searching.set(true);
    const found = await this.works.elsewhere(this.work()).catch(() => null);
    this.searching.set(false);
    this.places.set((found?.places ?? []).filter((p) => p.state !== 'already'));
  }
  protected choose(place: Place) {
    this.chosen.update((all) => (all.includes(place) ? all.filter((p) => p !== place) : [...all, place]));
  }
  /** Another country. A name that was made for the first one is made again. */
  protected async to(opco: string) {
    this.opco.set(opco);
    const work = this.work();
    if (opco && !work.flow && work.suggested) {
      this.works.patch(work.id, { opco }, false);
      await this.works.suggest({ ...work, opco });
      // The page hands the work on a moment later, so this asks for it as it is now.
      this.named.set(this.works.called(this.works.all().find((w) => w.id === work.id) ?? work));
    }
    this.later();
  }
  protected later() {
    clearTimeout(this.clock);
    this.clock = setTimeout(() => void this.look(), 350);
  }
  protected async look() {
    this.problem.set('');
    this.again.set(false);
    const called = this.naming() ? { name: this.named().trim() } : { partner: this.partner().trim() };
    if (!this.desk.connected() || !this.opco() || (!this.work().live && !Object.values(called)[0])) return this.draft.set(null);
    let headers: Json = {};
    try {
      headers = this.headers().trim() ? JSON.parse(this.headers()) : {};
    } catch {
      return this.problem.set('The headers are not valid JSON. Write them as {"name": "value"}.');
    }
    const turn = ++this.turn;
    const [live, request] = [this.work().live, this.work().sides.request];
    try {
      const work = request?.view.url ? await this.readdressed(request) : this.work();
      const values = { ...this.work().settings, ...(live && !this.more() ? {} : { ...(request?.view.url ? {} : { url: this.address() }), httpMethod: this.http(), headers }) };
      const draft = await this.works.draft({ ...work, opco: this.opco() }, values, { ...called, complete: this.complete() });
      if (turn === this.turn) this.draft.set(draft);
    } catch (error) {
      if (turn !== this.turn) return;
      this.draft.set(null);
      this.problem.set((error as Error).message);
      this.again.set(true);
    }
  }
  /** The work with the address that stands in the box, when that is another one. */
  private async readdressed(request: Desked): Promise<Work> {
    const typed = this.address();
    if (!typed || typed === (request.view.pattern || request.view.url)) {
      this.moved = undefined;
      return this.work();
    }
    if (this.moved?.typed !== typed) this.moved = { typed, view: await this.works.readdress(request.view, typed) };
    return { ...this.work(), url: this.moved.view.url!, sides: { ...this.work().sides, request: { ...request, view: this.moved.view } } };
  }
  protected async save() {
    if (!this.ready()) return;
    this.saving.set(true);
    this.problem.set('');
    try {
      if (this.moved) this.works.take(this.work(), 'request', this.moved.view);
      const answer = await this.works.apply(this.work(), this.draft()!);
      const [done, failed]: [string[], string[]] = [[this.desk.country(this.opco())], []];
      for (const place of this.chosen())
        try {
          await this.works.applyThere(place.draft!);
          done.push(place.name);
        } catch (error) {
          failed.push(`${place.name} was not changed: ${(error as Error).message}`);
        }
      if (this.chosen().length) this.desk.say([`Saved in ${list(done)}.`, ...failed].join(' '), failed.length ? 'bad' : 'good');
      else this.desk.say(answer.reply, answer.unsaved?.length ? 'info' : 'good');
      this.box().close();
    } catch (error) {
      this.problem.set((error as Error).message);
      this.again.set((error as ApiError).status === 409);
    } finally {
      this.saving.set(false);
    }
  }
  protected cut(value: unknown) {
    const text = show(value);
    return text.length > 160 ? text.slice(0, 157) + '…' : text;
  }
}

/** For the name of a file: only what a name cannot have is replaced. */
export function slug(name: string): string {
  return name.normalize('NFKD').replace(/\p{M}/gu, '').replace(/[^\w.\-]+/g, '-').replace(/^-+|-+$/g, '').toLowerCase().slice(0, 80);
}
