import { Component, computed, ElementRef, inject, input, OnDestroy, output, signal, viewChild } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Found, Source } from '../core/models';
import { idOf, Works } from '../core/works';
import { Icon } from './icon';

const MANY = 40;

/** Finding live templates by name in one country or in all of them, and taking one, several, or everything that was found. */
@Component({
  selector: 'app-pick',
  imports: [Icon],
  template: `
    <div class="find"><app-icon name="search" />
      <input #box type="text" id="pick" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" aria-controls="pick-list" [attr.aria-expanded]="open()" [attr.aria-activedescendant]="open() ? 'pick-' + at() : null" aria-label="Search the templates to replicate" placeholder="Search templates by name, such as dstv or dstv kenya" [value]="said()" (input)="type(box.value)" (focus)="near.set(true)" (keydown)="key($event)" />
      @if (busy()) { <span class="spin"></span> } @else if (said()) { <button type="button" class="ico s" aria-label="Clear" (click)="clear()"><app-icon name="close" /></button> }
      <select #place aria-label="Country of the templates" (change)="opco.set(place.value); look()"><option value="">All countries</option>@for (o of desk.opcos(); track o.code) { <option [value]="o.code" [selected]="o.code === opco()">{{ o.name }}</option> }</select>
    </div>
    @if (open()) {
      <div class="list" id="pick-list" role="listbox" aria-multiselectable="true" [attr.aria-label]="said().trim() ? 'Templates that were found' : 'Templates that you opened lately'">
        @if (!said().trim()) { <p class="about">You opened these lately</p> }
        @for (t of options(); track idOf(t); let i = $index) {
          <button type="button" class="opt" role="option" tabindex="-1" [id]="'pick-' + i" [class.on]="i === at()" [attr.aria-selected]="has(t)" (mousemove)="at.set(i)" (click)="toggle(t)"><i [class.taken]="has(t)">@if (has(t)) { <app-icon name="check" /> }</i><span class="mono grow">{{ t.flow }}</span>@if (t.off) { <span class="state off">Disabled</span> }<span class="muted">{{ desk.country(t.opco) }}</span></button>
        }
      </div>
      @if (said().trim() && fresh().length > 1) { <p class="foot"><button type="button" class="link" (click)="add.emit(fresh())">Take all {{ fresh().length }}</button>@if (total() > options().length) { <span class="muted">{{ total() - options().length }} more are not shown. Type more of the name, or choose a country.</span> }</p> }
    } @else if (note()) { <p class="foot muted">{{ note() }}</p> }
  `,
  styles: `
    :host { display: block; min-width: 0; } .find { display: flex; align-items: center; gap: .625rem; padding: 0 .375rem 0 .875rem; min-height: 2.75rem; border: 1px solid var(--line-strong); border-radius: var(--round); background: var(--card); } .find:focus-within { border-color: var(--ours); box-shadow: 0 0 0 3px var(--ours-soft); } .find > app-icon { width: 1.125rem; height: 1.125rem; color: var(--muted); } .find input { flex: 1; min-width: 0; border: 0 !important; box-shadow: none !important; background: none; padding: .5rem 0 !important; } .find select { border-color: transparent; background-color: transparent; font-weight: 500; color: var(--soft); max-width: 9.5rem; } .find select:hover { background-color: var(--hover); }
    .list { max-height: 17.5rem; overflow-y: auto; margin-top: .375rem; padding: .25rem; border: 1px solid var(--line); border-radius: var(--round); } .opt { min-height: 2.25rem; text-align: left; } .opt .mono { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .opt .muted { white-space: nowrap; } i { flex: none; display: grid; place-items: center; width: 1.125rem; height: 1.125rem; border: 1px solid var(--line-strong); border-radius: var(--round); } i.taken { background: var(--ink); border-color: var(--ink); color: var(--card); } i app-icon { width: .875rem; height: .875rem; }
    .about { padding: .375rem .75rem .25rem; color: var(--muted); font-size: .875rem; } .foot { display: flex; flex-wrap: wrap; gap: .25rem 1rem; padding: .5rem .25rem 0; font-size: .875rem; }
  `,
})
export class Pick implements OnDestroy {
  private readonly api = inject(Api);
  protected readonly desk = inject(Desk);
  private readonly works = inject(Works);
  readonly chosen = input.required<Source[]>();
  readonly add = output<Source[]>();
  readonly drop = output<Source>();
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
  protected readonly idOf = idOf;
  protected readonly said = signal('');
  protected readonly opco = signal(this.desk.opco());
  protected readonly at = signal(0);
  protected readonly near = signal(false);
  protected readonly busy = signal(false);
  protected readonly note = signal('');
  protected readonly total = signal(0);
  private readonly found = signal<(Source & { off?: boolean })[]>([]);
  private clock?: ReturnType<typeof setTimeout>;
  private turn = 0;

  private readonly lately = computed(() => this.works.recent().filter((w) => w.live && (!this.opco() || w.opco === this.opco())).slice(0, 6).map((w) => ({ opco: w.opco, flow: w.live!.id, tenant: w.live!.tenantId || w.opco, off: false })));
  protected readonly options = computed(() => (this.said().trim() ? this.found() : this.lately()));
  protected readonly open = computed(() => this.options().length > 0 && (!!this.said().trim() || (this.near() && !this.chosen().length)));
  private readonly ids = computed(() => new Set(this.chosen().map(idOf)));
  /** What was found and is not taken yet. One that is switched off is only taken when someone clicks it. */
  protected readonly fresh = computed(() => this.found().filter((t) => !t.off && !this.has(t)));

  ngOnDestroy() {
    clearTimeout(this.clock);
    this.turn++;
  }
  focus() {
    this.box().nativeElement.focus();
  }
  protected has(source: Source) {
    return this.ids().has(idOf(source));
  }
  protected toggle(source: Source) {
    if (this.has(source)) this.drop.emit(source);
    else this.add.emit([{ opco: source.opco, flow: source.flow, tenant: source.tenant }]);
  }
  protected type(said: string) {
    this.said.set(said);
    clearTimeout(this.clock);
    this.clock = setTimeout(() => void this.look(), 140);
  }
  protected clear() {
    this.type('');
    this.focus();
  }
  protected async look() {
    const [said, turn] = [this.said().trim(), ++this.turn];
    this.note.set('');
    if (!said) return void (this.found.set([]), this.busy.set(false));
    this.busy.set(true);
    const ask = (deep: boolean) => this.api.find(said, this.opco(), 'template', deep, MANY);
    try {
      let answer = await ask(false);
      if (turn !== this.turn) return;
      // One that was never read is asked for in Sculpt itself, and not with every letter.
      if (!answer.items.length) {
        await new Promise((done) => setTimeout(done, 450));
        if (turn !== this.turn) return;
        answer = await ask(true);
        if (turn !== this.turn) return;
      }
      this.found.set(answer.items.map((f: Found) => ({ opco: f.opco, flow: f.id, tenant: f.tenantId || f.opco, off: /^Disabled/.test(f.detail) })));
      this.total.set(answer.total);
      this.at.set(0);
      this.note.set(answer.items.length ? '' : answer.problem || `No template is called like this${this.opco() ? ` in ${this.desk.country(this.opco())}` : ''}.`);
    } catch (error) {
      if (turn === this.turn) (this.found.set([]), this.note.set((error as Error).message));
    } finally {
      if (turn === this.turn) this.busy.set(false);
    }
  }
  protected key(event: KeyboardEvent) {
    const count = this.options().length;
    if ((event.key === 'ArrowDown' || event.key === 'ArrowUp') && this.open()) {
      event.preventDefault();
      this.at.update((i) => (i + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
      document.getElementById('pick-' + this.at())?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      if (this.open()) this.toggle(this.options()[this.at()]);
    } else if (event.key === 'Escape' && this.said()) {
      event.stopPropagation();
      this.clear();
    }
  }
}
