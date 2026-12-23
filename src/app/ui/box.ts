import { Component, computed, ElementRef, HostListener, inject, input, signal, viewChild } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Found, Search, Sought } from '../core/models';
import { Nav } from '../core/nav';
import { DOCUMENTS, Partners } from '../core/partners';
import { Records } from '../core/records';
import { ago, isPaste, isRequest } from '../core/text';
import { titled, Works } from '../core/works';
import { Icon, IconName } from './icon';

/** What can be looked for, in the plural for the choice and in the singular for a sentence. */
const KINDS: [Sought, string, string][] = [['template', 'Templates', 'template'], ['partner', 'Partners', 'partner'], ['biller', 'Billers', 'biller'], ['route', 'Routes', 'route'], ['passthrough', 'Pass-throughs', 'route']];

interface Option {
  id: string;
  icon: IconName;
  name: string;
  detail: string;
  side?: string;
  run: () => unknown;
}

/** The one box: it searches one kind of record, takes anything that is pasted or dropped, and does what is asked in words. */
@Component({
  selector: 'app-box',
  imports: [Icon],
  host: { '[class.big]': 'big()' },
  template: `
    <div class="field" [class.open]="open()">
      <label class="kind" title="What to search">
        <app-icon [name]="desk.kind()" /><span>{{ plural() }}</span><app-icon name="chevron" />
        <select #what aria-label="What to search" (change)="seek($any(what.value))">@for (k of kinds; track k[0]) { <option [value]="k[0]" [selected]="k[0] === desk.kind()">{{ k[1] }}</option> }</select>
      </label>
      <textarea #box rows="1" role="combobox" aria-autocomplete="list" aria-controls="box-list" [attr.aria-expanded]="open()" [attr.aria-activedescendant]="open() && options().length ? 'box-' + at() : null" [attr.aria-label]="'Search ' + plural().toLowerCase() + ', paste a sample, or say what you need'"
        [placeholder]="'Search ' + plural().toLowerCase() + (big() ? ', or paste a sample of the partner' : ', or paste')" autocomplete="off" spellcheck="false"
        (input)="type(box.value)" (focus)="open.set(true)" (blur)="leave()" (paste)="paste($event)" (keydown)="key($event)"></textarea>
      @if (reading()) { <span class="spin"></span> }
      @if (text()) { <button class="ico s" aria-label="Clear" (mousedown)="$event.preventDefault()" (click)="clear()"><app-icon name="close" /></button> }
      @else if (!big()) { <kbd class="wide">Ctrl K</kbd> }
      <button class="ico s up" aria-label="Read a document of a partner" title="Read a document: PDF, Word, Excel, Postman, OpenAPI, WSDL, a ZIP of several" (mousedown)="$event.preventDefault()" (click)="file.click()"><app-icon name="upload" /></button>
      <input #file type="file" class="sr" tabindex="-1" aria-hidden="true" multiple [accept]="accepts" (change)="files(file.files); file.value = ''" />
    </div>
    @if (open()) {
      <div class="pop" id="box-list" role="listbox" aria-label="Suggestions" (mousedown)="$event.preventDefault()">
        @if (works.ours()) { <p class="hint"><app-icon name="info" />Your own request is ready. Now paste the partner's sample. <button class="link" (click)="works.ours.set('')">Forget it</button></p> }
        @for (o of options(); track o.id; let i = $index) {
          <button class="opt" role="option" tabindex="-1" [id]="'box-' + i" [class.on]="i === at()" [attr.aria-selected]="i === at()" (mousemove)="at.set(i)" (click)="pick(o)">
            <app-icon [name]="o.icon" /><span class="grow"><b>{{ o.name }}</b>@if (o.detail) { <span>{{ o.detail }}</span> }</span>@if (o.side) { <span class="side">{{ o.side }}</span> }
          </button>
        }
        @if (note(); as n) { <p class="hint">@if (searching()) { <span class="spin"></span> }<span>{{ n }}</span></p> }
        @if (choose()) { <div class="places">@for (o of desk.opcos(); track o.code) { <button class="btn" (click)="there(o.code)">{{ o.name }}</button> }</div> }
        @if (listed(); as l) { <p class="hint"><span>{{ l }}</span> <button class="link" [disabled]="searching()" (click)="again()">Read it again</button></p> }
      </div>
    }
  `,
  styles: `
    :host { display: block; position: relative; width: 100%; }
    .field { display: flex; align-items: center; gap: .5rem; min-height: 2.5rem; padding: 0 .375rem; background: var(--well); border: 1px solid transparent; border-radius: .75rem; transition: background var(--quick), border-color var(--quick), box-shadow var(--quick); }
    .kind { position: relative; display: flex; align-items: center; gap: .4375rem; height: 1.875rem; padding: 0 .375rem 0 .5rem; border-radius: .5rem; font-weight: 560; color: var(--soft); white-space: nowrap; } .kind:hover { background: var(--hover); color: var(--ink); } .kind:has(select:focus-visible) { outline: 2px solid var(--ours); } .kind app-icon { width: 1.0625rem; height: 1.0625rem; color: var(--muted); } .kind app-icon:last-of-type { width: .9375rem; height: .9375rem; } .kind select { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; font-size: 1rem; } .kind::after { content: ''; position: absolute; right: -.25rem; top: .375rem; bottom: .375rem; width: 1px; background: var(--line-strong); } .kind + textarea { margin-left: .25rem; }
    .field:hover { border-color: var(--line-strong); } .field.open { background: var(--card); border-color: var(--line-strong); box-shadow: var(--lift); }
    textarea { flex: 1; min-width: 0; height: 1.5rem; padding: 0 !important; border: 0 !important; box-shadow: none !important; background: none; resize: none; overflow: hidden; white-space: nowrap; line-height: 1.5rem; }
    kbd { font: 500 .75rem/1 'Archivo Variable', sans-serif; color: var(--muted); border: 1px solid var(--line-strong); border-radius: .375rem; padding: .25rem .4375rem; white-space: nowrap; }
    :host(.big) .field { min-height: 4rem; padding: 0 .75rem; gap: .625rem; border-radius: 1.125rem; background: var(--card); border-color: var(--line-strong); box-shadow: var(--lift); } :host(.big) .field.open { border-color: var(--ours); box-shadow: 0 0 0 4px var(--ours-soft), var(--lift); } :host(.big) textarea { font-size: 1.125rem; } :host(.big) .kind { height: 2.625rem; padding: 0 .625rem 0 .75rem; font-size: 1rem; } :host(.big) .kind app-icon:first-child { width: 1.25rem; height: 1.25rem; } :host(.big) .ico { width: 2.5rem; height: 2.5rem; } :host(.big) .ico app-icon { width: 1.25rem; height: 1.25rem; }
    .pop { top: calc(100% + .375rem); left: 0; right: 0; max-height: min(27rem, 70dvh); overflow-y: auto; padding: .375rem; } :host(.big) .pop { top: calc(100% + .625rem); border-radius: 1rem; padding: .5rem; }
    .opt { min-height: 2.5rem; text-align: left; } .opt app-icon { color: var(--muted); } .opt b { font-weight: 560; } .opt .grow > span { margin-left: .625rem; color: var(--muted); font-size: .875rem; } .side { color: var(--soft); font-size: .875rem; white-space: nowrap; }
    .hint { display: flex; align-items: center; gap: .5rem; padding: .5rem .75rem; color: var(--muted); font-size: .875rem; } .hint app-icon { width: 1rem; height: 1rem; }
    .places { display: flex; flex-wrap: wrap; gap: .375rem; padding: .125rem .75rem .625rem; } .places .btn { min-height: 2rem; }
    @media (max-width: 720px) { :host(.big) .field { min-height: 3.5rem; padding: 0 .5rem; } :host(.big) textarea { font-size: 1rem; } .kind span { display: none; } .kind { padding: 0 .25rem; gap: .125rem; } :host(.big) .kind { padding: 0 .375rem; } }
  `,
})
export class Box {
  private readonly api = inject(Api);
  private readonly nav = inject(Nav);
  private readonly partners = inject(Partners);
  private readonly records = inject(Records);
  protected readonly desk = inject(Desk);
  protected readonly works = inject(Works);
  readonly big = input(false);
  protected readonly box = viewChild.required<ElementRef<HTMLTextAreaElement>>('box');
  protected readonly text = signal('');
  protected readonly open = signal(false);
  protected readonly at = signal(0);
  protected readonly searching = signal(false);
  private readonly found = signal<Found[]>([]);
  private readonly problem = signal('');
  private readonly meant = signal('');
  /** Countries that were searched, those that were not, and when the list was read. */
  private readonly where = signal<string[]>([]);
  private readonly unread = signal<string[]>([]);
  private readonly read = signal('');
  /** The billers of this country are being listed for the first time. */
  protected readonly first = signal(false);
  private clock?: ReturnType<typeof setTimeout>;
  private turn = 0;
  protected readonly reading = computed(() => !!this.desk.busy());

  protected readonly kinds = KINDS;
  protected readonly accepts = DOCUMENTS + ',.ftl';
  protected readonly plural = computed(() => KINDS.find((k) => k[0] === this.desk.kind())![1]);
  private readonly noun = computed(() => KINDS.find((k) => k[0] === this.desk.kind())![2]);

  protected readonly options = computed<Option[]>(() => {
    const [said, kind] = [this.text().trim(), this.desk.kind()];
    const low = said.toLowerCase();
    // What someone works on is only of use to someone who looks for a template.
    const mine = said && kind !== 'template' ? [] : this.works.recent().filter((w) => !low || low.split(/\s+/).every((word) => `${w.name} ${w.about ?? ''}`.toLowerCase().includes(word)));
    const works: Option[] = mine.slice(0, low ? 3 : 6).map((w) => ({ id: 'w' + w.id, icon: 'clock', name: titled(w), detail: [w.name ? '' : w.about, ago(w.updated)].filter(Boolean).join(', '), side: this.desk.country(w.opco), run: () => this.nav.go('t', w.id) }));
    if (!said) return works;
    const known = new Set(mine.filter((w) => w.live).map((w) => w.live!.id + w.opco));
    const found: Option[] = this.found().map((f) => ({
      id: f.kind + f.id + (f.routeId ?? '') + f.opco + f.tenantId, icon: f.kind, name: f.name, detail: [f.off ? 'Disabled' : '', f.detail, f.kind === 'biller' && f.id !== f.name ? f.id : ''].filter(Boolean).join(', '), side: f.kind === 'partner' ? '' : this.desk.country(f.opco),
      run: () => this.records.go(f.kind, f.opco, { id: f.id, ...(f.tenantId ? { tenantId: f.tenantId } : {}), ...(f.routeId ? { routeId: f.routeId } : {}) }),
    }));
    const list = [...works.filter((w) => !found.some((f) => known.has(f.name) && f.name === w.name)), ...found];
    const ask: Option = { id: 'ask', icon: 'right', name: isRequest(said) ? said : `Ask: ${said}`, detail: '', run: () => this.records.ask(said) };
    // A sentence such as “disable biller x” is something to do. A name is something to find.
    if (isRequest(said)) return [ask, ...list];
    // The whole name, as someone knows it, needs no list. It is opened with one call.
    const place = this.place();
    const direct: Option[] = place && kind !== 'partner' && /^[\w.\-]{3,}$/.test(said) && !this.searching() && !this.found().some((f) => [f.id, f.routeId].some((id) => id?.toLowerCase() === low)) ? [{ id: 'direct', icon: 'right', name: `Open the ${this.noun()} ${said}`, detail: `in ${this.desk.country(place)}`, run: () => this.records.go(kind, place, kind === 'passthrough' ? { id: '', routeId: said } : { id: said }) }] : [];
    return [...list, ...direct, ...(said.includes(' ') ? [ask] : [])];
  });
  /** The country that is searched: the one that was named, or the one at the top. */
  private readonly place = computed(() => (this.where().length === 1 ? this.where()[0] : '') || this.desk.opco());
  protected readonly note = computed(() => {
    const said = this.text().trim();
    if (!said || isRequest(said)) return '';
    if (this.searching()) return this.first() ? `Listing the billers of ${this.desk.country(this.place())} for the first time` : 'Looking';
    if (this.problem()) return this.problem();
    if (this.meant()) return `Nothing is called “${said}”. This is what was found for “${this.meant()}”.`;
    const [kind, unread] = [this.desk.kind(), this.unread()];
    // Billers can only be listed by country, and all countries at once would be many calls.
    if (this.choose()) return `${this.plural()} are searched in one country at a time. Which one?`;
    if (unread.length) return `${this.found().length ? 'Not searched' : `No ${this.noun()} is called “${said}” where it was searched, but it was not searched`} in ${unread.length} countries. Name one to look there, such as “${said} ${this.desk.country(unread[0])}”.`;
    if (this.found().length) return '';
    const there = this.place() ? ` in ${this.desk.country(this.place())}` : '';
    return `No ${this.noun()}${there} is called “${said}”.${there && kind !== 'partner' ? ' Name another country to look there.' : ''}`;
  });
  /** No country is chosen, and none was listed before. */
  protected readonly choose = computed(() => !!this.text().trim() && !this.searching() && this.unread().length > 0 && this.unread().length === this.desk.opcos().length);
  /** How old the list is that was searched. */
  protected readonly listed = computed(() => {
    const read = this.read();
    return this.text().trim() && read && this.place() && !this.first() ? `The billers of ${this.desk.country(this.place())} were listed ${ago(new Date(read + (/Z|[+-]\d\d:?\d\d$/.test(read) ? '' : 'Z')).getTime())}.` : '';
  });

  @HostListener('document:keydown', ['$event']) protected shortcut(event: KeyboardEvent) {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.box().nativeElement.focus();
      this.box().nativeElement.select();
    }
  }
  focus() {
    this.box().nativeElement.focus();
  }

  protected type(text: string) {
    this.text.set(text);
    this.at.set(0);
    this.open.set(true);
    clearTimeout(this.clock);
    if (!text.trim() || text.trim().length < 2) {
      this.turn++;
      this.found.set([]);
      this.searching.set(false);
      this.problem.set('');
      this.meant.set('');
      this.unread.set([]);
      this.read.set('');
      this.first.set(false);
      return;
    }
    this.searching.set(true);
    this.clock = setTimeout(() => void this.look(text.trim()), 110);
  }
  protected seek(kind: Sought) {
    this.desk.seek(kind);
    this.found.set([]);
    this.type(this.text());
    this.focus();
  }
  protected there(opco: string) {
    this.desk.choose(opco);
    this.type(this.text());
  }
  private async look(text: string, turnOf = 0) {
    const [turn, kind] = [++this.turn, this.desk.kind()];
    try {
      // Nothing outside is asked while someone types.
      let answer = await this.api.find(text, this.desk.opco(), kind);
      if (turn !== this.turn) return;
      this.show(answer);
      if (answer.loading && turnOf < 40) {
        this.first.set(true);
        this.clock = setTimeout(() => void this.look(text, turnOf + 1), 700);
        return;
      }
      this.first.set(false);
      if (kind === 'template' && !answer.items.length && answer.countries.length && !isRequest(text)) {
        // It may be new in Sculpt. After a pause, that is asked once.
        await new Promise((done) => setTimeout(done, 450));
        if (turn !== this.turn) return;
        answer = await this.api.find(text, this.desk.opco(), kind, true);
        if (turn !== this.turn) return;
        this.show(answer);
      }
      this.searching.set(false);
    } catch (error) {
      if (turn !== this.turn) return;
      this.searching.set(false);
      this.found.set([]);
      this.problem.set((error as Error).message);
    }
  }
  private show(answer: Search) {
    this.found.set(answer.items);
    this.meant.set(answer.meant ?? '');
    this.where.set(answer.countries);
    this.unread.set(answer.unread ?? []);
    this.read.set(answer.read_at ?? '');
    this.problem.set(answer.items.length ? '' : answer.problem);
  }
  /** The list of billers is up to 12 hours old. Someone who just made one elsewhere can have it read again. */
  protected async again() {
    this.searching.set(true);
    const answer = await this.api.listBillers(this.place()).catch((error) => (this.desk.say((error as Error).message, 'bad'), null));
    if (answer?.problem) this.desk.say(answer.problem, 'bad');
    this.type(this.text());
  }

  protected key(event: KeyboardEvent) {
    const count = this.options().length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.open.set(true);
      if (count) this.at.update((i) => (i + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
      document.getElementById('box-' + this.at())?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Escape') {
      if (this.text()) this.clear();
      else this.box().nativeElement.blur();
    } else if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      if (isPaste(this.text())) void this.take(this.text());
      else if (this.options()[this.at()] && this.text().trim()) this.pick(this.options()[this.at()]);
      else if (this.options()[this.at()] && this.at() > 0) this.pick(this.options()[this.at()]);
    }
  }
  protected pick(option: Option) {
    this.done();
    option.run();
  }
  private done() {
    this.clear();
    this.open.set(false);
    this.box().nativeElement.blur();
  }
  protected clear() {
    this.box().nativeElement.value = '';
    this.type('');
  }
  protected leave() {
    // A click on a suggestion comes first.
    setTimeout(() => this.open.set(document.activeElement === this.box().nativeElement), 120);
  }

  /** A sample, a template or a cURL command needs no Enter: it is read as soon as it is pasted. */
  protected paste(event: ClipboardEvent) {
    const files = event.clipboardData?.files;
    if (files?.length) {
      event.preventDefault();
      return this.files(files);
    }
    const text = event.clipboardData?.getData('text') ?? '';
    if (!isPaste(text)) return;
    event.preventDefault();
    void this.take(text);
  }
  async take(text: string, name = '') {
    this.done();
    const built = await this.works.begin(text);
    if (built?.kind === 'ours') {
      this.desk.say("This is your own request. Now paste the partner's sample, and it is filled from this one.", 'info');
      this.focus();
    } else if (built?.kind === 'document') await this.partners.read(new File([text], name || built.name || 'pasted.txt', { type: 'text/plain' }));
    else if (built?.kind === 'words') await this.records.ask(text.slice(0, 1900));
  }
  /** Small text files are read like a paste, everything else as a document. */
  files(files: FileList | null | undefined) {
    const file = files?.[0];
    if (!file) return;
    this.done();
    if (files.length > 1) return void this.partners.readAll(Array.from(files));
    if (/\.(?:json|xml|ftl|txt)$/i.test(file.name) && file.size < 900_000)
      void file.text().then((text) => (isPaste(text) ? this.take(text, file.name) : this.partners.read(file)));
    else void this.partners.read(file);
  }
}
