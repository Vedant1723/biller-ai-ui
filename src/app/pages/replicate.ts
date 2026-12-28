import { Component, computed, effect, ElementRef, HostListener, inject, signal, untracked, viewChild } from '@angular/core';
import { Desk } from '../core/desk';
import { HIDDEN } from '../core/fields';
import { Along, Copies, Copy, Draft, Json, Source } from '../core/models';
import { Nav } from '../core/nav';
import { object } from '../core/text';
import { idOf, pathOf, SIDES, sourceOf, sourcesIn, Work, Works } from '../core/works';
import { Icon } from '../ui/icon';
import { JsonView } from '../ui/json';
import { Lines } from '../ui/lines';
import { Locked } from '../ui/locked';
import { Pick } from '../ui/pick';

const list = (names: string[]) => new Intl.ListFormat('en-GB').format(names);
const METHODS = ['POST', 'GET', 'PUT', 'PATCH', 'DELETE'];
/** So many templates at once. Each is prepared for every country, which is several calls. */
const MOST = 20;
const other = (a: unknown, b: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);

/** One template in one country: what it would be there, and what someone changed in it. */
interface Row {
  key: string;
  /** Which template, by its id. */
  of: string;
  opco: string;
  busy: boolean;
  copy?: Copy;
  /** These two decide which record it is, so it is asked again when they change. */
  name?: string;
  tenant?: string;
  /** Texts that are written differently there. */
  texts?: Record<string, string>;
  /** Every other field that someone changed, by its name in Sculpt. undefined: it was taken out. */
  edits?: Json;
  /** The headers and the address as they are typed. */
  headers?: string;
  typed?: string;
  /** What is unfolded. */
  form?: boolean;
  more?: boolean;
  lines?: boolean;
  json?: boolean;
  /** The JSON as it is typed is not usable. */
  odd?: boolean;
  /** It is live there already, and is only replaced when someone says so. */
  over?: boolean;
  step?: 'saving' | 'saved';
  problem?: string;
}
/** What is known about a template that was chosen. */
interface Info extends Partial<Copies> {
  problem?: string;
  /** It is open here with changes that are not saved. They go along, unless someone wants it as it is live. */
  work?: Work;
  live?: boolean;
}

/** Live templates for other countries: search and choose them, choose the countries or all of them, look at what is different in each, and save them with one button. */
@Component({
  selector: 'app-replicate-page',
  imports: [Icon, JsonView, Lines, Locked, Pick],
  template: `
    <div class="page">
      <header><h1>Replicate templates</h1><p>Choose templates and countries. You see what each copy would be, and nothing is saved until you press the button at the bottom.</p></header>
      <app-locked />
      <div class="choose">
        <section class="card">
          <h2>Templates@if (sources().length > 3) { <small>{{ sources().length }} chosen</small><button type="button" class="link none" (click)="leaveAll()">Remove all</button> }</h2>
          <app-pick #pick [chosen]="sources()" (add)="take($event)" (drop)="leave($event)" />
          @if (sources().length) {
            <ul class="taken" aria-label="Chosen templates">
              @for (s of sources(); track idOf(s)) {
                <li><app-icon name="template" /><span class="grow"><button type="button" class="link mono" title="Open it" (click)="works.openLive(s.opco, s.flow, s.tenant)">{{ s.flow }}</button><span class="muted">{{ about(s) }}</span>
                  @if (info(s)?.work) { <span class="own">{{ info(s)!.live ? 'as it is live' : 'with your changes that are not saved yet' }} <button type="button" class="link" (click)="asLive(s, !info(s)!.live)">{{ info(s)!.live ? 'Use my changes' : 'Use it as it is live' }}</button></span> }
                  @if (info(s)?.problem) { <span class="lost">{{ info(s)!.problem }}</span> }</span>
                  <button type="button" class="ico s" [attr.aria-label]="'Leave out ' + s.flow" (click)="leave(s)"><app-icon name="close" /></button></li>
              }
            </ul>
            @if (rest(); as r) { <p class="muted small">The partner has {{ r.length }} more live {{ r.length === 1 ? 'template' : 'templates' }} there. <button type="button" class="link" [title]="flows(r)" (click)="take(r)">Add {{ r.length === 1 ? 'it' : 'them' }}</button></p> }
          }
        </section>
        <section class="card">
          <h2>Where to</h2>
          <div class="chips">
            <button type="button" class="chip all" [attr.aria-pressed]="everywhere()" (click)="all()">@if (everywhere()) { <app-icon name="check" /> }All {{ places().length }} countries</button>
            @for (c of places(); track c) { <button type="button" class="chip" [class.near]="there().includes(c)" [title]="there().includes(c) ? 'Live there already' : ''" [attr.aria-pressed]="to().includes(c)" (click)="toggle(c)">@if (to().includes(c)) { <app-icon name="check" /> }{{ desk.country(c) }}</button> }
            @if (home(); as h) { <button type="button" class="chip" [attr.aria-pressed]="to().includes(h)" (click)="toggle(h)">@if (to().includes(h)) { <app-icon name="check" /> }{{ desk.country(h) }}, with another name</button> }
          </div>
          @if (there().length) { <p class="muted small">Live already in {{ names(there()) }}.</p> }
        </section>
      </div>

      @if (live().length > 1) { <div class="say"><app-icon name="info" /><p>{{ live().length }} are live there already, and stay as they are.</p><button type="button" class="btn" (click)="replaceAll()">Replace all {{ live().length }}</button></div> }
      @for (g of groups(); track g.opco) {
        <section class="card place" [class.single]="!g.opco" [attr.aria-label]="g.opco ? desk.country(g.opco) : 'Copies'">
          @if (g.opco) { <h2>{{ desk.country(g.opco) }}@if (g.rows.length > 1) { <small>{{ tally(g.rows) }}</small> }</h2> }
          @for (r of g.rows; track r.key) {
            <article [class.saved]="r.step === 'saved'" [attr.aria-label]="title(r)">
              <div class="head">
                @if (!g.opco) { <h2>{{ desk.country(r.opco) }}</h2> }
                <span class="mono name">{{ r.name || r.copy?.flow || source(r).flow }}</span>
                @if (r.busy) { <span class="muted wait"><span class="spin"></span>Preparing</span> } @else if (state(r); as s) { <span class="state" [class]="s[0]">{{ s[1] }}</span> }
                @if (!shown(r) && !r.busy && !r.step && !kept(r) && looks(r); as n) { <span class="look">{{ n === 1 ? '1 thing' : n + ' things' }} to look at</span> }
                <span class="grow"></span>
                @if (kept(r) && !twins().has(r.key)) { <button type="button" class="link" (click)="set(r, { over: true })">Replace it</button> }
                @if (r.copy?.draft && !r.step && !kept(r)) {
                  <button type="button" class="link" [attr.aria-expanded]="shown(r)" (click)="set(r, { form: !shown(r) })">{{ shown(r) ? 'Fold' : 'Edit' }}</button>
                  <button type="button" class="link" title="The whole record that is saved there" [attr.aria-expanded]="!!r.json" (click)="set(r, { json: !r.json, odd: false })">JSON</button>
                }
                @if (r.copy && changes(r)) { <button type="button" class="link" title="The lines of the templates that are different there" [attr.aria-expanded]="!!r.lines" (click)="set(r, { lines: !r.lines })">Changes</button> }
                @if (!r.step) { <button type="button" class="ico s" [attr.aria-label]="'Leave out ' + title(r)" (click)="skip(r)"><app-icon name="close" /></button> }
              </div>
              @if (r.problem) { <div class="say bad" role="alert"><app-icon name="alert" /><p>{{ r.problem }}</p><button type="button" class="btn" (click)="prepare([r])">Prepare it again</button></div> }
              @if (r.copy; as c) {
                @if (shown(r)) {
                  <div class="form">
                    @if (c.state !== 'there') { <label class="row"><span>Name in Sculpt</span><input #name class="mono" spellcheck="false" [value]="r.name ?? c.flow" (input)="set(r, { name: name.value.trim() }); later(r)" /></label> }
                    @if (c.draft) {
                      <div class="row"><span>Address</span><div class="pair"><select #method [attr.aria-label]="'Method in ' + title(r)" (change)="put(r, 'httpMethod', method.value)">@for (m of methods; track m) { <option [selected]="m === body(r)['httpMethod']">{{ m }}</option> }</select><input #url class="mono" spellcheck="false" [attr.aria-label]="'Address in ' + title(r)" placeholder="https://partner.example/pay" [value]="address(r)" (input)="readdress(r, url.value.trim())" /></div></div>
                      @if (from(r); as f) { <p class="note" [class.look]="f[0]">{{ f[1] }}</p> }
                      @if (keys(r); as k) { <p class="note" [class.look]="k[0]">{{ k[1] }}</p> }
                      @if (swaps(r).length) { <p class="note swaps">Changed for {{ c.name }}:@for (x of swaps(r); track x.before) { <span class="swap"><s class="mono">{{ x.before }}</s> <b class="mono">{{ x.after }}</b></span> }</p> }
                      @for (d of c.doubts; track d) { <p class="note look">{{ d }}</p> }
                      @for (t of texts(r); track t.text) {
                        @if (!t.mine) { <p class="note look">It still says “{{ t.text }}”. <button type="button" class="link" (click)="reword(r, t)">Change it</button></p> }
                        @else { <div class="row"><span>Text</span><div class="pair"><input #said spellcheck="false" [attr.aria-label]="'Instead of “' + t.text + '” in ' + title(r)" [value]="t.instead" (input)="say(r, t.text, said.value)" /><button type="button" class="btn plain" (click)="say(r, t.text, null)">Leave it</button></div></div><p class="note">Instead of “{{ t.text }}”.</p> }
                      }
                      @if (r.more) {
                        @if (c.state !== 'there') { <label class="row"><span>Tenant</span><input #tenant class="mono" spellcheck="false" [value]="r.tenant ?? c.tenant" (input)="set(r, { tenant: tenant.value.trim() }); later(r)" /></label> }
                        <label class="row"><span>Headers</span><textarea #heads class="mono" [rows]="Math.min(9, pretty(c.headers).split('\\n').length + 1)" spellcheck="false" [value]="r.headers ?? pretty($any(body(r)['headers'] ?? {}))" (input)="heading(r, heads.value)"></textarea></label>
                        @if (c.state !== 'there') { <label class="row"><span>Switched on</span><input type="checkbox" [checked]="body(r)['status'] !== 'DISABLED'" (change)="put(r, 'status', $any($event.target).checked ? 'ENABLED' : 'DISABLED')" /></label> }
                      } @else { <button type="button" class="link more" (click)="set(r, { more: true })">{{ c.state === 'there' ? 'Headers' : 'Tenant, headers and state' }}</button> }
                    }
                  </div>
                }
                @if (r.json && c.draft && r.step !== 'saved') { <app-json [value]="body(r)" [editable]="true" [label]="'JSON of ' + title(r)" (changed)="rewrite(r, $event)" (valid)="set(r, { odd: !$event })" /> }
                @if (r.lines) { @for (s of both; track s) { @if (c.lines[s]; as lines) { <div><h3>{{ s === 'request' ? 'Request template' : 'Response template' }}</h3><app-lines [lines]="lines" /></div> } } @if (c.lines.url; as lines) { <div><h3>URL</h3><app-lines [lines]="lines" [wrap]="true" /></div> } }
              }
            </article>
          }
        </section>
      } @empty { @if (sources().length) { <p class="muted next">Now choose where to.</p> } }
      @if (rows().length) {
        <footer class="bar"><p>@if (open()) { <span class="look">{{ open() }}</span> } @else { {{ said() }} }</p><button class="btn main" [disabled]="!ready().length || saving() || desk.locked()" (click)="save()">{{ saving() ? 'Saving' : ready().length ? 'Replicate ' + where(ready()) : saved().length ? 'Saved' : 'Replicate' }}</button></footer>
      }
    </div>
  `,
  styles: `
    .page { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; max-width: 80rem; align-content: start; } header p { color: var(--soft); margin-top: .1875rem; } .choose { display: grid; grid-template-columns: minmax(0, 1.25fr) minmax(0, 1fr); gap: 1rem; align-items: start; } section { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; padding: 1rem 1.125rem 1.125rem; } h2 { font-size: 1rem; } h2 .none { float: right; font-size: .875rem; font-weight: 400; font-stretch: 100%; } h2 small { margin-left: .75rem; font-weight: 400; font-size: .875rem; color: var(--muted); } h3 { margin: .125rem 0 .375rem; font-size: .875rem; color: var(--soft); } .small { font-size: .875rem; }
    .taken li { display: flex; align-items: start; gap: .625rem; padding: .375rem 0; } .taken li + li { border-top: 1px solid var(--line); } .taken app-icon { width: 1.0625rem; height: 1.0625rem; margin-top: .1875rem; color: var(--muted); } .taken .ico app-icon { margin: 0; } .taken .grow { display: flex; flex-wrap: wrap; gap: 0 .875rem; } .taken .mono { overflow-wrap: anywhere; text-align: left; } .own { color: var(--ours); font-size: .875rem; } .lost { color: var(--bad); font-size: .875rem; }
    .chips { display: flex; flex-wrap: wrap; gap: .4375rem; } .chip { display: inline-flex; align-items: center; gap: .3125rem; min-height: 2.125rem; padding: .25rem .875rem; border: 1px solid var(--line-strong); border-radius: 2rem; font-weight: 560; transition: background var(--quick), border-color var(--quick); } .chip:hover { background: var(--hover); } .chip.near { border-color: var(--ours); } .chip[aria-pressed='true'] { background: var(--ink); border-color: var(--ink); color: var(--card); } .chip app-icon { width: 1rem; height: 1rem; margin-left: -.25rem; }
    .place { gap: 0; padding-bottom: .5rem; } article { display: grid; grid-template-columns: minmax(0, 1fr); gap: .75rem; padding: .5rem 0 .625rem; } article + article, article:has(+ article) { border-bottom: 0; } article + article { border-top: 1px solid var(--line); } .head { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .875rem; min-height: 1.875rem; } .name { font-weight: 560; min-width: 0; overflow-wrap: anywhere; } .saved .name { color: var(--soft); } .single .head h2 { width: 9.5rem; font-size: .9375rem; } .single { padding-block: .25rem; }
    .form { display: grid; grid-template-columns: minmax(0, 1fr); gap: .625rem; max-width: 60rem; } .row { display: grid; grid-template-columns: 8rem minmax(0, 1fr); align-items: center; gap: .75rem; } .row > span { font-weight: 560; } .row input[type='checkbox'] { justify-self: start; } .pair { display: flex; gap: .5rem; } .pair input { flex: 1; min-width: 0; } textarea { resize: vertical; }
    .note { margin-left: 8.75rem; margin-top: -.25rem; color: var(--soft); font-size: .875rem; overflow-wrap: anywhere; } .look { color: var(--warn); font-size: .875rem; } .swaps { display: flex; flex-wrap: wrap; gap: 0 .875rem; } .swap { display: inline-flex; gap: .375rem; } s { color: var(--muted); } .swap b { font-weight: 600; color: var(--ink); } .more { margin-left: 8.75rem; justify-self: start; }
    .bar { position: sticky; bottom: 0; z-index: 4; display: flex; align-items: center; gap: 1rem; margin: 0 -1rem -1.5rem; padding: .75rem 1rem 1rem; background: var(--paper); border-top: 1px solid var(--line); } .bar p { flex: 1; color: var(--soft); } .wait { display: flex; gap: .5rem; align-items: center; } .say { align-items: center; } .say .btn { margin-left: auto; min-height: 1.875rem; } .next { padding: 0 .25rem; }
    @media (max-width: 900px) { .choose { grid-template-columns: minmax(0, 1fr); } } @media (max-width: 720px) { .single .head h2 { width: 100%; } .row { grid-template-columns: minmax(0, 1fr); gap: .125rem; } .note, .more { margin-left: 0; } .bar { flex-wrap: wrap; } .bar .btn { width: 100%; } }
  `,
})
export class ReplicatePage {
  protected readonly desk = inject(Desk);
  private readonly nav = inject(Nav);
  protected readonly works = inject(Works);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly pick = viewChild(Pick);
  protected readonly idOf = idOf;
  protected readonly methods = METHODS;
  protected readonly Math = Math;
  protected readonly both = SIDES;
  /** The templates stand in the address of the page, so that a reload, Back and a shared link all work. */
  protected readonly sources = computed(() => sourcesIn(this.nav.parts()));
  private readonly infos = signal<Record<string, Info>>({});
  /** The countries that were chosen. */
  protected readonly to = signal<string[]>([]);
  protected readonly rows = signal<Row[]>([]);
  /** Copies that someone left out. */
  private readonly skipped = signal<string[]>([]);
  protected readonly saving = signal(false);
  private readonly clocks = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly turns = new Map<string, number>();
  private readonly asked = new Set<string>();

  /** Countries in the order of their names. */
  private readonly byName = (a: string, b: string) => this.desk.country(a).localeCompare(this.desk.country(b));
  /** The only country that all of them come from. To copy one there, it needs another name. */
  protected readonly home = computed(() => (this.sources().length === 1 ? this.sources()[0].opco : ''));
  protected readonly places = computed(() => this.desk.opcos().map((o) => o.code).filter((c) => !this.sources().length || this.sources().some((s) => s.opco !== c)).sort(this.byName));
  protected readonly everywhere = computed(() => this.places().length > 0 && this.places().every((c) => this.to().includes(c)));
  /** Countries where all of them are live already. */
  protected readonly there = computed(() => {
    const known = this.sources().map((s) => [s.opco, ...(this.info(s)?.there ?? [])]);
    return known.length ? this.places().filter((c) => known.every((places) => places.includes(c))) : [];
  });
  /** What else the partner has in the same country, when they are all of one partner. It is only offered. */
  protected readonly rest = computed(() => {
    const [first, ...more] = this.sources();
    if (!first || more.some((s) => s.opco !== first.opco)) return null;
    const taken = new Set(this.sources().map((s) => s.flow));
    const along = (this.info(first)?.along ?? []).filter((a: Along) => !taken.has(a.flow));
    return along.length && more.every((s) => (this.info(first)?.along ?? []).some((a) => a.flow === s.flow)) ? along.map((a) => ({ opco: first.opco, flow: a.flow, tenant: a.tenant })) : null;
  });
  protected readonly groups = computed(() => {
    const order = this.sources().map(idOf);
    const named = (a: Row, b: Row) => this.byName(a.opco, b.opco);
    // One template: a line for each country. Several: a card for each country.
    if (new Set(this.rows().map((r) => r.of)).size < 2) return this.rows().length ? [{ opco: '', rows: [...this.rows()].sort(named) }] : [];
    return [...new Set(this.rows().map((r) => r.opco))].sort(this.byName).map((opco) => ({ opco, rows: this.rows().filter((r) => r.opco === opco).sort((a, b) => order.indexOf(a.of) - order.indexOf(b.of)) }));
  });
  protected readonly saved = computed(() => this.rows().filter((r) => r.step === 'saved'));
  /** Copies that would have the name of an earlier one, because the same template was chosen in several countries: whose copy that is. */
  protected readonly twins = computed(() => {
    const [first, twins] = [new Map<string, Row>(), new Map<string, string>()];
    for (const r of this.rows()) {
      if (!r.copy?.draft) continue;
      const at = [r.opco, r.copy.tenant, r.copy.flow].join('|').toLowerCase();
      const one = first.get(at);
      if (one) twins.set(r.key, sourceOf(one.of).flow);
      else first.set(at, r);
    }
    return twins;
  });
  protected readonly live = computed(() => this.rows().filter((r) => this.kept(r) && !this.twins().has(r.key)));
  /** Those that one press of the button saves. */
  protected readonly ready = computed(() => this.rows().filter((r) => !r.busy && !r.step && r.copy?.draft && !this.kept(r) && !this.twins().has(r.key) && !this.lacks(r)));
  /** The first thing that someone still has to do. */
  protected readonly open = computed(() => this.rows().map((r) => (r.busy || r.step || !r.copy?.draft || this.kept(r) || this.twins().has(r.key) ? '' : this.lacks(r))).find(Boolean) ?? '');
  protected readonly said = computed(() => {
    const [busy, failed] = [this.rows().filter((r) => r.busy).length, this.rows().filter((r) => !r.busy && !r.step && !r.copy?.draft && r.copy?.state !== 'same').length];
    const [fresh, over] = [this.ready().filter((r) => r.copy!.state === 'new').length, this.ready().filter((r) => r.copy!.state === 'there').length];
    return [busy && `Preparing ${busy}`, this.saved().length && `${this.saved().length} saved`, fresh + over > 1 && fresh && `${fresh} new`, fresh + over > 1 && over && `${over} replaced`, failed && `${failed} cannot be copied`].filter(Boolean).join(', ');
  });

  constructor() {
    // “Copy it to Uganda” names the countries on the way here.
    effect(() => {
      const named = this.works.copying();
      if (named) untracked(() => (this.to.set(named), this.skipped.set([]), this.works.copying.set(null)));
    });
    effect(() => {
      const [sources, ready] = [this.sources(), !!this.desk.status()];
      if (ready) untracked(() => sources.forEach((s) => void this.know(s)));
    });
    // One row for every template in every country that was chosen. What was saved stays in sight.
    effect(() => {
      const [sources, to, skipped, ready] = [this.sources(), this.to(), this.skipped(), !!this.desk.status()];
      if (!ready) return;
      const wanted = sources.flatMap((s) => to.filter((c) => c !== s.opco || c === this.home()).map((opco) => ({ key: `${idOf(s)}|${opco}`, of: idOf(s), opco }))).filter((w) => !skipped.includes(w.key));
      untracked(() => {
        const now = this.rows();
        const fresh: Row[] = wanted.filter((w) => !now.some((r) => r.key === w.key)).map((w) => ({ ...w, busy: true }));
        const kept = now.filter((r) => r.step || wanted.some((w) => w.key === r.key));
        if (fresh.length || kept.length !== now.length) this.rows.set([...kept, ...fresh]);
        if (fresh.length) void this.prepare(fresh);
      });
    });
    setTimeout(() => !this.sources().length && this.pick()?.focus());
  }

  // ---------------------------------------------------------------- choosing

  protected info(source: Source): Info | undefined {
    return this.infos()[idOf(source)];
  }
  protected source(row: Row): Source {
    return this.sources().find((s) => idOf(s) === row.of) ?? sourceOf(row.of);
  }
  protected about(source: Source) {
    const what = this.info(source)?.what;
    return this.desk.country(source.opco) + (what && what !== source.flow ? `, ${what}` : '');
  }
  protected take(more: Source[]) {
    const now = this.sources();
    const fresh = more.filter((s) => !now.some((n) => idOf(n) === idOf(s)));
    if (now.length + fresh.length > MOST) this.desk.say(`Up to ${MOST} templates at once. ${now.length + fresh.length - MOST} of them are left out.`, 'info');
    this.nav.replace('replicate', ...pathOf([...now, ...fresh].slice(0, MOST)));
  }
  protected leave(source: Source) {
    this.nav.replace('replicate', ...pathOf(this.sources().filter((s) => idOf(s) !== idOf(source))));
    this.skipped.update((all) => all.filter((key) => !key.startsWith(idOf(source) + '|')));
    if (!this.sources().length) this.pick()?.focus();
  }
  protected leaveAll() {
    this.nav.replace('replicate');
    this.skipped.set([]);
    this.pick()?.focus();
  }
  protected toggle(opco: string) {
    this.to.update((now) => (now.includes(opco) ? now.filter((c) => c !== opco) : [...now, opco]));
    this.skipped.update((all) => all.filter((key) => !key.endsWith('|' + opco)));
  }
  protected all() {
    // Another name in the same country is a choice of its own.
    const own = this.to().filter((c) => c === this.home());
    this.to.set(this.everywhere() ? own : [...this.places(), ...own]);
    this.skipped.set([]);
  }
  /** Only this one copy, and not the country for the others. */
  protected skip(row: Row) {
    const last = this.rows().filter((r) => r.opco === row.opco).length === 1;
    if (last) this.toggle(row.opco);
    else this.skipped.update((all) => [...all, row.key]);
  }
  /** Where it is live and what it is for. That is known here, so it takes no time. */
  private async know(source: Source) {
    const id = idOf(source);
    if (this.asked.has(id)) return;
    this.asked.add(id);
    const [work, found] = await Promise.all([this.works.changed(source), this.works.copies(source).catch((error: Error) => ({ problem: error.message }) as Info)]);
    this.infos.update((all) => ({ ...all, [id]: { ...found, work } }));
  }
  protected asLive(source: Source, live: boolean) {
    this.infos.update((all) => ({ ...all, [idOf(source)]: { ...all[idOf(source)], live } }));
    void this.prepare(this.rows().filter((r) => r.of === idOf(source) && !r.step));
  }

  // ---------------------------------------------------------------- what each would be

  /** One call for each template, with all of its countries. Three at a time. */
  protected async prepare(rows: Row[]) {
    const todo = [...new Set(rows.map((r) => r.of))];
    const next = async () => {
      for (let of = todo.shift(); of; of = todo.shift()) await this.ask(of, rows.filter((r) => r.of === of));
    };
    await Promise.all([next(), next(), next()]);
  }
  private async ask(of: string, rows: Row[]) {
    const turn = new Map(rows.map((r) => [r.key, (this.turns.get(r.key) ?? 0) + 1]));
    turn.forEach((t, key) => this.turns.set(key, t));
    const update = (change: (r: Row) => Partial<Row>) => this.rows.update((all) => all.map((r) => (turn.has(r.key) && this.turns.get(r.key) === turn.get(r.key) ? { ...r, ...change(r) } : r)));
    update(() => ({ busy: true, problem: '', step: undefined }));
    const source = sourceOf(of);
    await this.know(source);
    const wanted = this.rows().filter((r) => turn.has(r.key));
    if (!wanted.length) return;
    try {
      const info = this.info(source);
      const { places } = await this.works.copies(source, wanted.map((r) => ({ opco: r.opco, name: r.name ?? '', tenant: r.tenant ?? '', texts: r.texts ?? {} })), info?.live ? undefined : info?.work);
      update((r) => ({ busy: false, copy: places.find((p) => p.opco === r.opco) }));
    } catch (error) {
      update(() => ({ busy: false, copy: undefined, problem: (error as Error).message }));
    }
  }
  protected later(row: Row) {
    clearTimeout(this.clocks.get(row.key));
    this.set(row, { busy: true });
    this.clocks.set(row.key, setTimeout(() => void this.prepare([row]), 400));
  }
  protected set(row: Row, values: Partial<Row>) {
    this.rows.update((all) => all.map((r) => (r.key === row.key ? { ...r, ...values } : r)));
  }
  /** The record as it is saved, with everything that someone changed. */
  protected body(row: Row): Json {
    const body: Json = { ...row.copy!.draft!.body, ...row.edits };
    for (const key of Object.keys(body)) if (body[key] === undefined) delete body[key];
    return body;
  }
  protected put(row: Row, key: string, value: unknown) {
    this.set(row, { edits: { ...this.now(row).edits, [key]: value } });
  }
  /** The address as people read it, with a name in braces for what is filled when it is called. */
  protected address(row: Row): string {
    const url = String(this.body(row)['url'] ?? '');
    return row.typed ?? (row.edits && 'url' in row.edits ? url : row.copy!.pattern || url);
  }
  protected readdress(row: Row, typed: string) {
    const url = String(this.body(row)['url'] ?? '');
    if (!/<#|\$\{/.test(url)) return this.put(row, 'url', typed);
    // It is code, and what fills it stays.
    clearTimeout(this.clocks.get('url ' + row.key));
    this.set(row, { typed, busy: true, problem: '' });
    this.clocks.set('url ' + row.key, setTimeout(async () => {
      const made = typed ? await this.works.address(url, typed).catch((error: Error) => error) : '';
      if (this.now(row).typed !== typed) return;
      if (made instanceof Error) return this.set(row, { busy: false, problem: made.message });
      this.put(row, 'url', made);
      this.set(row, { busy: false });
    }, 350));
  }
  private now(row: Row) {
    return this.rows().find((r) => r.key === row.key) ?? row;
  }
  protected heading(row: Row, text: string) {
    const headers = object(text);
    this.set(row, { headers: text, ...(headers ? { edits: { ...this.now(row).edits, headers } } : {}) });
  }
  /** Someone changed the JSON. What is different from the draft is kept, so that both views say the same. */
  protected rewrite(row: Row, value: Json) {
    const [now, base] = [this.now(row), row.copy!.draft!.body];
    const edits = Object.fromEntries([...new Set([...Object.keys(base), ...Object.keys(value)])].filter((key) => other(value[key], base[key]) || (key in base && !(key in value))).map((key) => [key, value[key]]));
    const [name, tenant] = [String(value['flowName'] ?? ''), String(value['tenantId'] ?? '')];
    const moved = name !== (now.name ?? now.copy!.flow) || tenant !== (now.tenant ?? now.copy!.tenant);
    delete edits['flowName'];
    delete edits['tenantId'];
    this.set(row, { edits, headers: undefined, typed: undefined, ...(moved ? { name, tenant } : {}) });
    if (moved) this.later(row);
  }

  // ---------------------------------------------------------------- what is said about each

  /** What is live there stays as it is, unless someone says otherwise. */
  protected kept(row: Row) {
    return row.copy?.state === 'there' && !row.over && !row.step;
  }
  protected replaceAll() {
    const keys = this.live().map((r) => r.key);
    this.rows.update((all) => all.map((r) => (keys.includes(r.key) ? { ...r, over: true } : r)));
  }
  /** Which template and where, for someone who hears it. */
  protected title(row: Row) {
    return this.desk.country(row.opco) + (this.sources().length > 1 ? ', ' + this.source(row).flow : '');
  }
  /** “to Uganda”, “3 templates to Uganda and Rwanda”. */
  protected where(rows: Row[]) {
    const [places, templates] = [[...new Set(rows.map((r) => r.opco))].sort(this.byName), new Set(rows.map((r) => r.of)).size];
    return `${templates > 1 ? templates + ' templates ' : ''}to ${places.length > 2 ? places.length + ' countries' : this.names(places)}`;
  }
  protected tally(rows: Row[]) {
    const count = (test: (r: Row) => unknown) => rows.filter(test).length;
    const said = [[count((r) => r.copy?.state === 'new' && !r.step && !this.twins().has(r.key)), 'new'], [count((r) => (r.copy?.state === 'there' || r.copy?.state === 'same') && !this.twins().has(r.key)), 'live there already'], [count((r) => r.step === 'saved'), 'saved']] as const;
    return said.filter(([n]) => n).map(([n, what]) => `${n} ${what}`).join(', ');
  }
  protected state(row: Row): [string, string] | null {
    if (row.step) return row.step === 'saved' ? ['good', 'Saved'] : ['off', 'Saving'];
    const copy = row.copy;
    if (!copy) return null;
    const twin = this.twins().get(row.key);
    if (twin) return ['off', `Not needed, the copy of ${twin} has this name`];
    if (copy.state === 'new') return ['off', 'New there'];
    if (this.kept(row)) return copy.off ? ['off', 'There already but disabled, and stays as it is'] : ['good', 'Live there already, and stays as it is'];
    if (copy.state === 'there') return ['warn', `Its ${list(SIDES.filter((s) => copy.lines[s]))} template${copy.lines.request && copy.lines.response ? 's are' : ' is'} replaced`];
    return copy.state !== 'same' ? ['bad', copy.why] : copy.off ? ['off', 'The same is there already, but disabled'] : ['good', 'The same is live there already'];
  }
  /** With one or two copies everything is shown. With more, only what still lacks something. */
  protected shown(row: Row) {
    if (row.step || row.busy && !row.copy || !row.copy || row.copy.state === 'same' || row.copy.state === 'failed' || this.kept(row)) return false;
    return row.form ?? (!this.twins().has(row.key) && (this.rows().length < 3 || !row.copy.draft || !!this.lacks(row)));
  }
  /** How many things about it are worth a look. */
  protected looks(row: Row) {
    if (!row.copy?.draft || this.twins().has(row.key)) return 0;
    return row.copy.doubts.length + row.copy.says.length + [this.from(row), this.keys(row)].filter((said) => said?.[0]).length;
  }
  protected changes(row: Row) {
    return SIDES.some((s) => row.copy!.lines[s]?.length) || !!row.copy!.lines.url?.length;
  }
  /** Texts that still speak of the other country, and those that someone wrote anew. */
  protected texts(row: Row) {
    const mine = Object.keys(row.texts ?? {});
    return [...mine.map((text) => ({ text, instead: row.texts![text], mine: true })), ...row.copy!.says.filter((s) => !mine.includes(s.text)).map((s) => ({ ...s, mine: false }))].sort((a, b) => a.text.localeCompare(b.text));
  }
  /** What was changed by itself. A text that someone wrote anew stands in its own line. */
  protected swaps(row: Row) {
    return row.copy!.changed.filter((c) => row.texts?.[c.before] === undefined);
  }
  protected reword(row: Row, { text, instead }: { text: string; instead: string }) {
    this.say(row, text, instead);
    setTimeout(() => {
      const box = [...this.host.nativeElement.querySelectorAll('input')].find((i) => i.getAttribute('aria-label') === `Instead of “${text}” in ${this.title(row)}`);
      box?.focus();
      box?.select();
    });
  }
  protected say(row: Row, text: string, instead: string | null) {
    const { [text]: _, ...others } = this.now(row).texts ?? {};
    this.set(row, { texts: instead === null ? others : { ...others, [text]: instead } });
    this.later(row);
  }
  /** Where the address comes from, and whether someone should look at it. */
  protected from(row: Row): [boolean, string] | null {
    const { comes, name } = row.copy!;
    if (row.edits && 'url' in row.edits) return null;
    if (comes.url === 'sibling') return [false, `This is where ${comes.flow} calls the partner.`];
    if (comes.url === 'changed') return [true, 'The country was changed in it. Check that this address exists.'];
    return comes.url === 'same' ? [false, `The same as in ${this.desk.country(this.source(row).opco)}. Change it if the partner has another one in ${name}.`] : null;
  }
  /** Whose keys are sent. They are never shown here. */
  protected keys(row: Row): [boolean, string] | null {
    const { comes, name, headers, state } = row.copy!;
    const hidden = Object.keys(headers).filter((h) => headers[h] === HIDDEN);
    if (!hidden.length || state === 'there' || (row.edits && 'headers' in row.edits)) return null;
    const own = hidden.filter((h) => comes.headers?.includes(h));
    if (own.length === hidden.length) return [false, `${list(hidden)} ${hidden.length === 1 ? 'is' : 'are'} taken from ${comes.flow}.`];
    return [true, `${list(hidden.filter((h) => !own.includes(h)))}: the key of ${this.desk.country(this.source(row).opco)} is used. Put in another one under Headers if ${name} has its own.`];
  }
  private lacks(row: Row): string {
    const [copy, name] = [row.copy!, this.title(row)];
    if (!copy.draft) return '';
    if (row.odd) return `The JSON for ${name} has a mistake in it.`;
    if (row.headers !== undefined && !object(row.headers)) return `The headers for ${name} are not valid JSON.`;
    if (!this.body(row)['url']) return `Add the address for ${name}.`;
    return copy.draft.missing.find((m) => m !== 'Add url.') ?? '';
  }
  protected pretty(headers: Json) {
    return Object.keys(headers).length ? JSON.stringify(headers, null, 2) : '';
  }
  protected flows(sources: Source[]) {
    return sources.map((s) => s.flow).join('\n');
  }
  protected names(opcos: string[]) {
    return list(opcos.map((c) => this.desk.country(c)));
  }

  // ---------------------------------------------------------------- saving

  @HostListener('window:keydown', ['$event']) protected keysDown(event: KeyboardEvent) {
    if (event.key !== 's' || !(event.ctrlKey || event.metaKey)) return;
    event.preventDefault();
    void this.save();
  }
  /** Three at a time, each on its own: one that fails does not stop the others. */
  protected async save() {
    const todo = this.ready();
    if (!todo.length || this.saving() || this.desk.locked()) return;
    this.saving.set(true);
    let at = 0;
    const next = async () => {
      while (at < todo.length) {
        const row = todo[at++];
        const draft: Draft = { ...row.copy!.draft!, body: this.body(row) };
        this.set(row, { step: 'saving', problem: '', json: false, lines: false });
        try {
          const answer = await this.works.applyThere(draft);
          this.set(row, { step: 'saved', problem: answer.unsaved?.length ? (answer.note ?? '') : '' });
        } catch (error) {
          // It opens where the mistake is.
          this.set(row, { step: undefined, form: true, problem: (error as Error).message });
        }
      }
    };
    await Promise.all([next(), next(), next()]);
    this.saving.set(false);
    const [saved, failed] = [this.saved().filter((r) => todo.some((t) => t.key === r.key)), this.rows().filter((r) => r.problem && r.step !== 'saved' && todo.some((t) => t.key === r.key))];
    if (failed.length) {
      setTimeout(() => this.host.nativeElement.querySelector('article .say.bad')?.closest('article')?.scrollIntoView?.({ block: 'center' }));
      return this.desk.say(`${saved.length ? `${saved.length} saved, ` : ''}${failed.length} not. The reason is shown at each.`, 'bad');
    }
    const [one] = saved;
    if (one) this.desk.say(`Replicated ${this.where(saved)}.`, 'good', saved.length === 1 ? { name: 'Open it', run: () => this.works.openLive(one.opco, one.copy!.flow, one.copy!.tenant) } : undefined);
  }
}
