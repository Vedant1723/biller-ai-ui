import { Component, computed, ElementRef, inject, input, OnInit, output, signal, viewChild } from '@angular/core';
import { Desk } from '../core/desk';
import { HIDDEN } from '../core/fields';
import { Along, Copy, Draft, Json } from '../core/models';
import { Nav } from '../core/nav';
import { SIDES, Work, Works } from '../core/works';
import { Dialog } from './dialog';
import { Icon } from './icon';
import { Lines } from './lines';
import { Locked } from './locked';

const list = (names: string[]) => new Intl.ListFormat('en-GB').format(names);
const METHODS = ['POST', 'GET', 'PUT', 'PATCH', 'DELETE'];
const key = (row: { opco: string; of: string }) => row.of + '|' + row.opco;
const same = (a: { opco: string; of: string }, b: { opco: string; of: string }) => key(a) === key(b);

/** One template in one country that was chosen: what it would be there, and what someone changed in it. */
interface Row {
  opco: string;
  /** Which template: empty for the open one, otherwise the name of another one of the partner that goes along. */
  of: string;
  busy: boolean;
  copy?: Copy;
  name?: string;
  tenant?: string;
  url?: string;
  method?: string;
  headers?: string;
  /** Texts that are written differently there. */
  texts?: Record<string, string>;
  /** Created, but not switched on. */
  off?: boolean;
  more?: boolean;
  seen?: boolean;
  /** It went along and is live there already: only replaced when someone says so. */
  over?: boolean;
  /** Folded or not, when someone decided that. With many countries, only their names are shown. */
  fold?: boolean;
  step?: 'saving' | 'saved';
  problem?: string;
}

/**
 * A live template for other countries: choose them, look at what is different in each, change what has to be, and save them all with one button.
 * The partner's other templates can go along, because a partner that is new in a country mostly needs all of them.
 */
@Component({
  selector: 'app-replicate',
  imports: [Dialog, Icon, Lines, Locked],
  template: `
    <app-dialog #box width="54rem" [heading]="'Replicate ' + work().name" (closed)="done.emit()" (done)="save()">
      <app-locked />
      <dl class="about">
        <dt>Live in</dt><dd>{{ desk.country(work().opco) }}@if (changed()) { <span class="muted">, with the changes that you have not saved yet</span> }</dd>
        <dt>Address</dt><dd class="mono">{{ work().method }} {{ work().url || 'none' }}</dd>
        @for (s of sides(); track s.name) { <dt>{{ s.name }}</dt><dd>{{ s.what }}</dd> }
        @if (headers()) { <dt>Headers</dt><dd class="mono">{{ headers() }}</dd> }
      </dl>
      @if (known()?.along?.length) {
        <section class="where">
          <div class="head"><h3>Also replicate</h3>@if (along().length < known()!.along!.length) { <button type="button" class="link" (click)="take(known()!.along!)">All of {{ work().whose?.name ?? 'this partner' }}</button> }</div>
          <div class="chips">@for (a of known()!.along!; track a.flow) { <button type="button" class="chip" [title]="a.flow" [attr.aria-pressed]="along().includes(a)" (click)="take([a])">@if (along().includes(a)) { <app-icon name="check" /> }{{ a.name }}</button> }</div>
        </section>
      }
      <section class="where">
        <div class="head"><h3>Where to</h3>@if (left().length > 1) { <button type="button" class="link" (click)="add(left())">All {{ left().length === others().length ? '' : 'other ' }}countries</button> }</div>
        @if (known(); as k) {
          @if (near().length) { <p class="muted">The partner is live in {{ names(near()) }} already.</p> }
          <div class="chips">@for (c of others(); track c) { <button type="button" class="chip" [class.near]="near().includes(c)" [attr.aria-pressed]="picked().includes(c)" (click)="toggle(c)">@if (picked().includes(c)) { <app-icon name="check" /> }{{ desk.country(c) }}</button> }<button type="button" class="chip" [attr.aria-pressed]="picked().includes(work().opco)" (click)="toggle(work().opco)">@if (picked().includes(work().opco)) { <app-icon name="check" /> }{{ desk.country(work().opco) }}, with another name</button></div>
        } @else if (!problem()) { <p class="muted wait"><span class="spin"></span>Looking where the partner is live</p> }
        @if (problem()) { <div class="say bad" role="alert"><app-icon name="alert" /><p>{{ problem() }}</p></div> }
      </section>
      @for (r of rows(); track r.of + '|' + r.opco) {
        <section class="place" [class.saved]="r.step === 'saved'" [class.folded]="folded(r) || r.copy?.state === 'same'" [attr.aria-label]="title(r)">
          <div class="head">
            <h3>{{ desk.country(r.opco) }}</h3>@if (along().length) { <span class="what">{{ what(r) }}</span> }
            @if (folded(r) && r.copy && !r.step) { <span class="mono name">{{ r.name ?? r.copy.flow }}</span> }
            @if (r.busy) { <span class="muted wait"><span class="spin"></span>Preparing</span> }
            @else if (state(r); as s) { <span class="state" [class]="s[0]">{{ s[1] }}</span> }
            <span class="grow"></span>
            @if (folded(r) && !r.busy && !r.step && !kept(r) && looks(r); as n) { <span class="note look">{{ n === 1 ? '1 thing' : n + ' things' }} to look at</span> }
            @if (kept(r)) { <button type="button" class="link" (click)="set(r, { over: true })">Replace it</button> }
            @if (r.copy?.draft && !r.step && !kept(r) && rows().length > 2) { <button type="button" class="link" [attr.aria-expanded]="!folded(r)" (click)="set(r, { fold: !folded(r) })">{{ folded(r) ? 'Edit' : 'Fold' }}</button> }
            @if (r.copy && changes(r)) { <button type="button" class="link" [attr.aria-expanded]="!!r.seen" (click)="set(r, { seen: !r.seen })">{{ r.seen ? 'Hide' : 'Look' }}</button> }
            @if (!r.step) { <button type="button" class="ico s" [attr.aria-label]="'Leave out ' + title(r)" (click)="drop(r)"><app-icon name="close" /></button> }
          </div>
          @if (r.copy; as c) {
            @if (r.step !== 'saved' && c.state !== 'same' && !folded(r) && !kept(r)) {
              @if (c.state !== 'there') { <label class="row"><span>Name in Sculpt</span><input #name class="mono" spellcheck="false" [value]="r.name ?? c.flow" (input)="set(r, { name: name.value.trim() }); later(r)" /></label> }
              @if (c.draft) {
                <div class="row"><span>Address</span><div class="pair"><select #method [attr.aria-label]="'Method in ' + title(r)" (change)="set(r, { method: method.value })">@for (m of methods; track m) { <option [selected]="m === (r.method ?? c.method)">{{ m }}</option> }</select><input #url class="mono" spellcheck="false" [attr.aria-label]="'Address in ' + title(r)" placeholder="https://partner.example/pay" [value]="r.url ?? c.url" (input)="set(r, { url: url.value.trim() })" /></div></div>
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
                  <label class="row"><span>Headers</span><textarea #heads class="mono" [rows]="Math.min(9, pretty(c.headers).split('\n').length + 1)" spellcheck="false" [value]="r.headers ?? pretty(c.headers)" (input)="set(r, { headers: heads.value })"></textarea></label>
                  @if (c.state !== 'there') { <label class="row"><span>Switched on</span><input type="checkbox" [checked]="!r.off" (change)="set(r, { off: !$any($event.target).checked })" /></label> }
                } @else { <button type="button" class="link more" (click)="set(r, { more: true })">{{ c.state === 'there' ? 'Headers' : 'Tenant, headers and state' }}</button> }
              }
            }
            @if (r.seen) { @for (s of both; track s) { @if (c.lines[s]; as lines) { <div><h4>{{ s === 'request' ? 'Request template' : 'Response template' }}</h4><app-lines [lines]="lines" /></div> } } }
          }
          @if (r.problem) { <div class="say bad" role="alert"><app-icon name="alert" /><p>{{ r.problem }}</p><button type="button" class="btn" (click)="prepare([r])">Prepare it again</button></div> }
        </section>
      }
      <ng-container ngProjectAs="[foot]">
        @if (open()) { <span class="open">{{ open() }}</span> }
        <span class="grow"></span>
        <button type="button" class="btn plain" (click)="box.close()">{{ saved().length ? 'Close' : 'Cancel' }}</button>
        <button class="btn main" [disabled]="!ready().length || saving() || desk.locked()">{{ saving() ? 'Saving' : ready().length ? 'Replicate ' + target() : 'Replicate' }}</button>
      </ng-container>
    </app-dialog>
  `,
  styles: `
    .about { display: grid; grid-template-columns: 8.5rem minmax(0, 1fr); gap: .25rem .75rem; padding: .75rem 1rem; border-radius: .75rem; background: var(--paper); border: 1px solid var(--line); } dt { color: var(--soft); } dd { overflow-wrap: anywhere; } dd.mono { line-height: 1.7; }
    .head { display: flex; align-items: center; gap: .75rem; min-height: 1.75rem; } .where { display: grid; gap: .5rem; margin-top: .25rem; } .where .head { justify-content: space-between; } h4 { margin: .25rem 0 .375rem; font-size: .875rem; font-weight: 560; color: var(--soft); }
    .chips { display: flex; flex-wrap: wrap; gap: .4375rem; } .chip { display: inline-flex; align-items: center; gap: .3125rem; min-height: 2.125rem; padding: .25rem .875rem; border: 1px solid var(--line-strong); border-radius: 2rem; font-weight: 560; transition: background var(--quick), border-color var(--quick); } .chip:hover { background: var(--hover); } .chip.near { border-color: var(--ours); } .chip[aria-pressed='true'] { background: var(--ink); border-color: var(--ink); color: var(--card); } .chip app-icon { width: 1rem; height: 1rem; margin-left: -.25rem; }
    .place { display: grid; grid-template-columns: minmax(0, 1fr); gap: .625rem; padding: .75rem .875rem .875rem 1rem; border: 1px solid var(--line); border-radius: .875rem; animation: appear var(--quick); } .place.saved { background: var(--good-soft); border-color: transparent; } .place.saved, .place.folded { padding-block: .4375rem; } .place.folded + .folded { margin-top: -.375rem; }
    .row { display: grid; grid-template-columns: 7.5rem minmax(0, 1fr); align-items: center; gap: .75rem; } .row > span { font-weight: 560; } .pair { display: flex; gap: .5rem; } .pair input { flex: 1; min-width: 0; } textarea { resize: vertical; }
    .note { margin-left: 8.25rem; margin-top: -.25rem; color: var(--soft); font-size: .875rem; overflow-wrap: anywhere; } .note.look { color: var(--warn); } .swaps { display: flex; flex-wrap: wrap; gap: 0 .875rem; } .swap { display: inline-flex; gap: .375rem; } .head .note { margin: 0; } .what { color: var(--soft); font-weight: 560; } .name { color: var(--soft); min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } s { color: var(--muted); } .swap b { font-weight: 600; color: var(--ink); } .more { margin-left: 8.25rem; justify-self: start; }
    .open { color: var(--warn); font-size: .875rem; padding-left: .625rem; } .wait { display: flex; gap: .5rem; align-items: center; } .say .btn { margin-left: auto; min-height: 1.875rem; }
    @media (max-width: 720px) { .about, .row { grid-template-columns: minmax(0, 1fr); gap: .125rem; } .about dd { margin-bottom: .375rem; } .note, .more { margin-left: 0; } }
  `,
})
export class Replicate implements OnInit {
  protected readonly desk = inject(Desk);
  private readonly nav = inject(Nav);
  private readonly works = inject(Works);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly work = input.required<Work>();
  /** Countries that were named already, such as in “copy it to Uganda”. */
  readonly to = input<string[]>([]);
  /** Everything of the partner goes along from the start. */
  readonly all = input(false);
  readonly done = output<void>();
  private readonly box = viewChild.required(Dialog);
  protected readonly methods = METHODS;
  protected readonly Math = Math;
  protected readonly both = SIDES;
  protected readonly known = signal<{ there: string[]; near: string[]; what?: string; along?: Along[] } | null>(null);
  protected readonly problem = signal('');
  private readonly chosen = signal<Row[]>([]);
  /** The other templates of the partner that go along. */
  protected readonly along = signal<Along[]>([]);
  /** Country by country, and in each the open template first. */
  protected readonly rows = computed(() => {
    const [places, kinds] = [[...new Set(this.chosen().map((r) => r.opco))], ['', ...(this.known()?.along ?? []).map((a) => a.flow)]];
    return [...this.chosen()].sort((a, b) => places.indexOf(a.opco) - places.indexOf(b.opco) || kinds.indexOf(a.of) - kinds.indexOf(b.of));
  });
  protected readonly saving = signal(false);
  private readonly clocks = new Map<string, ReturnType<typeof setTimeout>>();
  private readonly turns = new Map<string, number>();

  protected readonly changed = computed(() => this.works.dirty(this.work()));
  protected readonly sides = computed(() =>
    SIDES.filter((s) => this.work().sides[s]).map((s) => {
      const view = this.work().sides[s]!.view;
      const count = view.rows.length;
      return { name: s === 'request' ? 'Request' : 'Response', what: `${view.unreadable ? 'Code' : `${count} ${count === 1 ? 'field' : 'fields'}`}, ${view.source_format} to ${view.target_format}` };
    }),
  );
  protected readonly headers = computed(() => Object.keys((this.work().record?.['headers'] ?? {}) as Json).join(', '));
  protected readonly others = computed(() => this.desk.opcos().map((o) => o.code).filter((c) => c !== this.work().opco).sort((a, b) => this.desk.country(a).localeCompare(this.desk.country(b))));
  protected readonly picked = computed(() => [...new Set(this.chosen().map((r) => r.opco))]);
  protected readonly left = computed(() => this.others().filter((c) => !this.picked().includes(c)));
  protected readonly near = computed(() => [...(this.known()?.there ?? []), ...(this.known()?.near ?? [])]);
  protected readonly saved = computed(() => this.rows().filter((r) => r.step === 'saved'));
  /** Those that one press of the button saves. */
  protected readonly ready = computed(() => this.rows().filter((r) => !r.busy && !r.step && r.copy?.draft && !this.kept(r) && !this.lacks(r)));
  protected readonly target = computed(() => this.where(this.ready()));
  /** The first thing that someone still has to do. */
  protected readonly open = computed(() => this.rows().map((r) => (r.busy || r.step || !r.copy?.draft || this.kept(r) ? '' : this.lacks(r))).find(Boolean) ?? '');

  ngOnInit() {
    void this.start();
  }
  private async start() {
    try {
      this.known.set(await this.works.copies(this.work()));
      if (this.all()) this.along.set(this.known()!.along ?? []);
      if (this.to().length) this.add(this.to().filter((c) => c !== this.work().opco));
    } catch (error) {
      this.problem.set((error as Error).message);
    }
  }

  // ---------------------------------------------------------------- choosing

  protected toggle(opco: string) {
    const rows = this.chosen().filter((r) => r.opco === opco);
    if (rows.some((r) => r.step)) return;
    if (rows.length) this.chosen.update((all) => all.filter((r) => r.opco !== opco));
    else this.add([opco]);
  }
  /** Another template of the partner goes along to every country, or stays here after all. */
  protected take(which: Along[]) {
    const [now, places] = [this.along(), this.picked().filter((c) => c !== this.work().opco)];
    if (which.length === 1 && now.includes(which[0])) {
      if (this.chosen().some((r) => r.of === which[0].flow && r.step)) return;
      this.along.set(now.filter((a) => a !== which[0]));
      this.chosen.update((all) => all.filter((r) => r.of !== which[0].flow));
      return;
    }
    this.along.set(this.known()!.along!.filter((a) => now.includes(a) || which.includes(a)));
    this.add(places);
  }
  protected drop(row: Row) {
    this.chosen.update((all) => all.filter((r) => !same(r, row)));
  }
  /** These countries, for every template that is taken. In the same country, only the open one gets another name. */
  protected add(opcos: string[]) {
    const wanted = opcos.flatMap((opco) => ['', ...(opco === this.work().opco ? [] : this.along().map((a) => a.flow))].map((of) => ({ opco, of, busy: true })));
    const fresh = wanted.filter((w) => !this.chosen().some((r) => same(r, w)));
    this.chosen.update((all) => [...all, ...fresh]);
    void this.prepare(fresh);
  }
  /** What it would be there. The name decides whether it is a new one, so it is asked again after it was changed. */
  protected async prepare(rows: Pick<Row, 'opco' | 'of'>[]) {
    // One call for each template, with all of its countries.
    await Promise.all([...new Set(rows.map((r) => r.of))].map((of) => this.ask(of, rows.filter((r) => r.of === of))));
  }
  private async ask(of: string, rows: Pick<Row, 'opco' | 'of'>[]) {
    const turn = new Map(rows.map((r) => [key(r), (this.turns.get(key(r)) ?? 0) + 1]));
    turn.forEach((t, k) => this.turns.set(k, t));
    const update = (change: (r: Row) => Partial<Row>) => this.chosen.update((all) => all.map((r) => (turn.has(key(r)) && this.turns.get(key(r)) === turn.get(key(r)) ? { ...r, ...change(r) } : r)));
    update(() => ({ busy: true, problem: '', step: undefined }));
    const wanted = this.chosen().filter((r) => turn.has(key(r)));
    try {
      const { places } = await this.works.copies(this.work(), wanted.map((r) => ({ opco: r.opco, name: r.name ?? '', tenant: r.tenant ?? '', texts: r.texts ?? {} })), this.known()?.along?.find((a) => a.flow === of));
      update((r) => ({ busy: false, copy: places.find((p) => p.opco === r.opco) }));
    } catch (error) {
      update(() => ({ busy: false, problem: (error as Error).message }));
    }
  }
  protected later(row: Row) {
    clearTimeout(this.clocks.get(key(row)));
    this.set(row, { busy: true });
    this.clocks.set(key(row), setTimeout(() => void this.prepare([row]), 400));
  }
  protected set(row: Row, values: Partial<Row>) {
    this.chosen.update((all) => all.map((r) => (same(r, row) ? { ...r, ...values } : r)));
  }

  // ---------------------------------------------------------------- what is said about each

  /** One that only goes along never replaces what is live, unless someone wants that. */
  protected kept(row: Row) {
    return !!row.of && row.copy?.state === 'there' && !row.over && !row.step;
  }
  protected what(row: Row) {
    return row.of ? (this.known()!.along!.find((a) => a.flow === row.of)?.name ?? row.of) : (this.known()?.what ?? this.work().name);
  }
  /** Which template and where, for someone who hears it. */
  protected title(row: Row) {
    return this.desk.country(row.opco) + (this.along().length ? ', ' + this.what(row) : '');
  }
  /** “to Uganda”, “3 templates to Uganda and Rwanda”. */
  private where(rows: Row[]) {
    const places = [...new Set(rows.map((r) => r.opco))];
    return `${rows.length > places.length ? rows.length + ' templates ' : ''}to ${places.length > 2 ? places.length + ' countries' : this.names(places)}`;
  }
  protected state(row: Row): [string, string] | null {
    if (row.step) return row.step === 'saved' ? ['good', 'Saved'] : ['off', 'Saving'];
    const copy = row.copy;
    if (!copy) return null;
    if (copy.state === 'new') return ['off', 'New there'];
    if (this.kept(row)) return ['good', 'Live there already, and stays as it is'];
    if (copy.state === 'there') return ['warn', `Live there already. Its ${list(SIDES.filter((s) => copy.lines[s]))} template${copy.lines.request && copy.lines.response ? 's are' : ' is'} replaced`];
    return copy.state === 'same' ? ['good', 'The same is live there already'] : ['bad', copy.why];
  }
  /** With three or more countries only their names are shown. One that lacks something stays open. */
  protected folded(row: Row) {
    if (!row.copy?.draft) return false;
    if (this.kept(row)) return true;
    return row.fold ?? (this.rows().length > 2 && !this.lacks(row));
  }
  /** How many things about it are worth a look. */
  protected looks(row: Row) {
    return row.copy!.doubts.length + row.copy!.says.length + (this.from(row)?.[0] ? 1 : 0) + (this.keys(row)?.[0] ? 1 : 0);
  }
  protected changes(row: Row) {
    return SIDES.some((s) => row.copy!.lines[s]?.length);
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
    const { [text]: _, ...others } = this.chosen().find((r) => same(r, row))?.texts ?? {};
    this.set(row, { texts: instead === null ? others : { ...others, [text]: instead } });
    this.later(row);
  }
  /** Where the address comes from, and whether someone should look at it. */
  protected from(row: Row): [boolean, string] | null {
    const { comes, name, url } = row.copy!;
    if (row.url !== undefined && row.url !== url) return null;
    if (comes.url === 'sibling') return [false, `This is where ${comes.flow} calls the partner.`];
    if (comes.url === 'changed') return [true, `The country was changed in it. Check that this address exists.`];
    return comes.url === 'same' ? [false, `The same as in ${this.desk.country(this.work().opco)}. Change it if the partner has another one in ${name}.`] : null;
  }
  /** Whose keys are sent. They are never shown here. */
  protected keys(row: Row): [boolean, string] | null {
    const { comes, name, headers, state } = row.copy!;
    const hidden = Object.keys(headers).filter((h) => headers[h] === HIDDEN);
    if (!hidden.length || state === 'there' || row.headers !== undefined) return null;
    const own = hidden.filter((h) => comes.headers?.includes(h));
    if (own.length === hidden.length) return [false, `${list(hidden)} ${hidden.length === 1 ? 'is' : 'are'} taken from ${comes.flow}.`];
    return [true, `${list(hidden.filter((h) => !own.includes(h)))}: the key of ${this.desk.country(this.work().opco)} is used. Put in another one under Headers if ${name} has its own.`];
  }
  private lacks(row: Row): string {
    const [copy, name] = [row.copy!, this.title(row)];
    if (row.headers !== undefined && !this.parsed(row.headers)) return `The headers for ${name} are not valid JSON.`;
    if (!(row.url ?? copy.url)) return `Add the address for ${name}.`;
    return copy.draft?.missing.find((m) => m !== 'Add url.') ?? '';
  }
  private parsed(text: string): Json | null {
    try {
      const value = JSON.parse(text.trim() || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
    } catch {
      return null;
    }
  }
  protected pretty(headers: Json) {
    return Object.keys(headers).length ? JSON.stringify(headers, null, 2) : '';
  }
  protected names(opcos: string[]) {
    return list(opcos.map((c) => this.desk.country(c)));
  }

  // ---------------------------------------------------------------- saving

  private draft(row: Row): Draft {
    const { draft } = row.copy!;
    const body = { ...draft!.body };
    if (row.url !== undefined) body['url'] = row.url;
    if (row.method !== undefined) body['httpMethod'] = row.method;
    if (row.headers !== undefined) body['headers'] = this.parsed(row.headers)!;
    if (row.off) body['status'] = 'DISABLED';
    return { ...draft!, body };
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
        this.set(row, { step: 'saving', problem: '' });
        try {
          const answer = await this.works.applyThere(this.draft(row));
          this.set(row, { step: 'saved', seen: false, problem: answer.unsaved?.length ? (answer.note ?? '') : '' });
        } catch (error) {
          this.set(row, { step: undefined, problem: (error as Error).message });
        }
      }
    };
    await Promise.all([next(), next(), next()]);
    this.saving.set(false);
    const rows = this.rows();
    if (rows.some((r) => r.problem || (r.step !== 'saved' && r.copy?.state !== 'same' && !this.kept(r)))) return;
    const saved = this.saved();
    const whose = this.work().whose;
    const then = saved.length === 1 ? { name: 'Open it', run: () => this.works.openLive(saved[0].opco, saved[0].copy!.flow, saved[0].copy!.tenant) } : whose ? { name: 'See them', run: () => this.nav.go('live', whose.id) } : undefined;
    this.desk.say(`Replicated ${this.where(saved)}.`, 'good', then);
    this.box().close();
  }
}
