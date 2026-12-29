import { afterNextRender, Component, computed, ElementRef, HostListener, inject, input, output, signal, viewChild } from '@angular/core';
import { Change, Row, Rule, View } from '../core/models';
import { bare, leaf, nearness, spoken } from '../core/text';
import { Icon, IconName } from './icon';
import { RuleForm } from './rule';

interface Choice {
  key: string;
  icon?: IconName;
  /** An input field, shown in its colour. */
  field?: string;
  name: string;
  detail: string;
  change: Change;
}

/** Everything about one field in one place: what fills it, how it is written, its name. One click on it is a finished change. */
@Component({
  selector: 'app-field',
  imports: [Icon, RuleForm],
  host: { class: 'pop', '[class.free]': "mode() === 'rule'", role: 'dialog', '[attr.aria-label]': '"Change " + row().target_field', '[style.--from]': "view().direction === 'REQUEST' ? 'var(--ours)' : 'var(--theirs)'" },
  template: `
    @if (mode() !== 'name') {
      <header class="tabs" role="tablist" aria-label="What fills it"><button role="tab" [attr.aria-selected]="mode() === 'pick'" (click)="mode.set('pick')">One value</button><button role="tab" [attr.aria-selected]="mode() === 'rule'" (click)="mode.set('rule')"><app-icon name="rule" />Depends on a condition</button></header>
    }
    @if (mode() === 'rule') {
      <div class="body"><app-rule [view]="view()" [rule]="row().rule" [target]="row().target_field" [now]="row().kind === 'field' ? row().source_field : ''" (made)="rule($event)" (idea)="done.emit($event.changes)" /></div>
    } @else if (mode() === 'name') {
      <form class="body name" (submit)="$event.preventDefault(); rename(called.value)">
        <label for="field-name">New name</label><input #called id="field-name" class="mono" [value]="leaf(row().target_field)" /><button class="btn main">Rename</button><button type="button" class="btn plain" (click)="mode.set('pick')">Cancel</button>
      </form>
    } @else {
      <div class="search"><app-icon name="search" /><input #box type="text" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="true" aria-controls="field-list" [attr.aria-activedescendant]="'field-' + at()" [placeholder]="fixed() ? 'Type the value that is always sent' : 'Find a field, or type a fixed value'" aria-label="A field of the input, or a fixed value" (input)="typed.set(box.value); at.set(0)" (keydown)="key($event)" /></div>
      @if (!typed() && why()) { <p class="why"><b>Why</b> {{ why() }}</p> }
      @if (!typed()) {
        <div class="ways" role="group" aria-label="Something else"><span>Or</span>
          <button (click)="write('')">a fixed value</button><button (click)="done.emit({ target: row().target_field, source: '@now' })">the time it is sent</button><button (click)="mode.set('rule')">a condition</button>@if (view().sources.length) { <button (click)="write('Bill {' + (row().source_field && row().kind === 'field' ? row().source_field : view().sources[0].name) + '}')">a text with fields</button> }<button (click)="done.emit({ target: row().target_field, source: '=' })">nothing</button>
          @if (row().ask) { <button (click)="done.emit({ target: row().target_field, ask: row().ask })">a new field, {{ row().ask }}</button> }
        </div>
      }
      <div class="list" id="field-list" role="listbox" aria-label="What fills it">
        @for (c of choices(); track c.key; let i = $index) {
          <button class="opt" role="option" tabindex="-1" [id]="'field-' + i" [class.on]="i === at()" [attr.aria-selected]="i === at()" (mousemove)="at.set(i)" (click)="pick(c)">
            @if (c.field) { <span class="mono from grow">{{ spoken(c.field) }}</span> } @else { @if (c.icon) { <app-icon [name]="c.icon" /> }<span class="grow">{{ c.name }}</span> }
            @if (c.field === row().source_field) { <app-icon class="now" name="check" /> }
            <span class="value mono">{{ c.detail }}</span>
          </button>
        } @empty { <p class="none">The input has no field like this. Paste a longer sample under Input.</p> }
      </div>
      @if (row().kind === 'field' && row().choices?.length) {
        <div class="ways" role="group" aria-label="How it is written"><span>Written</span>
          <button [attr.aria-pressed]="!row().format" (click)="format('')">as it is</button>
          @for (c of row().choices!; track c.value) { <button [attr.aria-pressed]="row().format === c.value" (click)="format(c.value)">{{ short(c.label) }}</button> }
        </div>
      }
      @if (row().kind === 'field' && row().absent !== undefined) {
        <div class="ways" role="group" aria-label="When the input does not have it"><span>When it is missing</span>
          <button [attr.aria-pressed]="row().absent === null" (click)="absent(null)">{{ view().direction === 'REQUEST' ? 'send nothing at all' : 'stop with an error' }}</button><button [attr.aria-pressed]="row().absent === ''" (click)="absent('')">{{ row().where === 'query' ? 'leave it out' : 'leave it empty' }}</button>
          <input #other class="mono" autocomplete="off" spellcheck="false" aria-label="What is sent when it is missing" placeholder="or send this" [class.on]="!!row().absent" [value]="row().absent || ''" (change)="absent(other.value.trim())" />
        </div>
      }
      @if (row().where !== 'path' && row().where !== 'site') { <footer><button class="btn plain" (click)="mode.set('name')"><app-icon name="edit" />Rename</button><button class="btn plain danger" (click)="done.emit({ target: row().target_field, remove: true })"><app-icon name="trash" />Remove</button></footer> }
    }
  `,
  styles: `
    :host { left: .5rem; right: .5rem; top: calc(100% - .25rem); max-width: 40rem; overflow: hidden; } :host(.free) { max-width: 46rem; overflow: visible; }
    .search { display: flex; align-items: center; gap: .5rem; padding: .25rem .875rem; border-bottom: 1px solid var(--line); } .search app-icon { width: 1.0625rem; height: 1.0625rem; color: var(--muted); } .search input { flex: 1; border: 0 !important; box-shadow: none !important; padding: .5rem 0 !important; background: none; }
    .why { display: flex; gap: .625rem; padding: .5rem .875rem 0; color: var(--soft); font-size: .875rem; } .why b { font-weight: 600; color: var(--ink); } .why + .ways { border-top: 0; border-bottom: 1px solid var(--line); padding-block: .5rem; }
    .list { max-height: 17rem; overflow-y: auto; padding: .375rem; } .opt { min-height: 2.125rem; } .opt > app-icon { width: 1.0625rem; height: 1.0625rem; color: var(--muted); } .from { color: var(--from); font-weight: 500; } .opt .value { color: var(--muted); max-width: 45%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .opt .now { color: var(--good); } .none { padding: .5rem .75rem; color: var(--muted); }
    .ways { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .375rem; padding: .625rem .875rem; border-top: 1px solid var(--line); } .search + .ways { border-top: 0; border-bottom: 1px solid var(--line); padding-block: .5rem; } .ways span { color: var(--muted); margin-right: .25rem; } .ways button { padding: .1875rem .625rem; border-radius: var(--round); border: 1px solid var(--line-strong); font-size: .875rem; } .ways button:hover { background: var(--hover); } .ways input { width: 9rem; padding: .125rem .625rem !important; border-radius: var(--round); font-size: .875rem; } .ways input.on { border-color: var(--ink); } .ways [aria-pressed='true'] { background: var(--ink); border-color: var(--ink); color: var(--card); }
    footer { display: flex; gap: .25rem; padding: .375rem; border-top: 1px solid var(--line); background: var(--paper); } footer .btn { min-height: 2rem; } header.tabs { margin: .5rem .5rem 0; width: max-content; } header app-icon { width: 1rem; height: 1rem; } .body { padding: .75rem; } .name { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; } .name input { flex: 1; min-width: 8rem; } .name label { font-weight: 500; }
    @media (max-width: 720px) { :host { position: fixed; left: 0; right: 0; top: auto; bottom: 0; max-width: none; border-radius: var(--round) 1rem 0 0; z-index: 50; padding-bottom: env(safe-area-inset-bottom); } .list { max-height: 45dvh; } .opt { min-height: 2.75rem; } }
  `,
})
export class FieldEditor {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly row = input.required<Row>();
  readonly view = input.required<View>();
  /** Open it at the condition, when that is what someone asked for. */
  readonly begin = input<'rule' | undefined>();
  /** A finished change, or null when it was closed. */
  readonly done = output<Change | Change[] | null>();
  protected readonly spoken = spoken;
  protected readonly leaf = leaf;
  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
  protected readonly typed = signal('');
  protected readonly at = signal(0);
  protected readonly fixed = signal(false);
  protected readonly chosen = signal<'pick' | 'rule' | 'name' | null>(null);
  protected readonly mode = Object.assign(computed(() => this.chosen() ?? this.begin() ?? (this.row().kind === 'rule' ? 'rule' : 'pick')), { set: (mode: 'pick' | 'rule' | 'name') => this.open(mode) });

  /** Why it is filled like this, when that was worked out and does not just stand in the template. */
  protected readonly why = computed(() => {
    const { reason, confidence, kind } = this.row();
    if (!reason || reason === 'In the template' || kind === 'fixed') return '';
    return reason + (confidence > 0 && confidence < .995 && !/^You /.test(reason) ? `, ${Math.round(confidence * 100)}% sure` : '') + '.';
  });
  protected readonly choices = computed<Choice[]>(() => {
    const [row, view, said] = [this.row(), this.view(), this.typed().trim()];
    const target = row.target_field;
    const words = said.toLowerCase().split(/[\s._]+/).filter(Boolean);
    const field = (name: string): Choice => ({ key: name, field: name, name, detail: view.sources.find((s) => s.name === name)?.value ?? '', change: { target, source: name } });
    const names = view.sources.map((s) => s.name);
    const first = said ? [] : [...new Set([row.source_field, ...(row.suggestions ?? [])])].filter((n) => names.includes(n));
    const named = view.sources.filter((s) => !first.includes(s.name) && words.every((w) => `${bare(s.name)} ${spoken(s.name)}`.toLowerCase().includes(w))).map((s) => s.name).sort((a, b) => (said ? nearness(a, said) - nearness(b, said) : 0));
    // Fields that only hold what was typed come last: someone who types 3.0 means the value.
    const holding = said ? view.sources.filter((s) => !named.includes(s.name) && (s.value ?? '').toLowerCase().includes(said.toLowerCase())).map((s) => s.name) : [];
    const inside = [...said.matchAll(/\{([^{}]+)\}/g)].map((m) => names.find((n) => n === m[1] || bare(n) === m[1] || spoken(n) === m[1] || bare(n).endsWith('.' + m[1])));
    const always: Choice = { key: '=', icon: 'pin', name: `Always “${said}”`, detail: '', change: { target, source: '=' + said } };
    const text = inside.length && inside.every(Boolean) ? said.replace(/\{([^{}]+)\}/g, () => `{${inside.shift()}}`) : '';
    return [
      ...(text ? [{ key: '@text', icon: 'text' as const, name: `The text “${said}”`, detail: '', change: { target, source: '@text:' + text } }] : []),
      ...(said && !text && this.fixed() ? [always] : []),
      ...[...first, ...named].map(field),
      ...(said && !text && !this.fixed() ? [always] : []),
      ...holding.map(field),
    ];
  });

  constructor() {
    afterNextRender(() => {
      if (matchMedia?.('(hover: hover)').matches ?? true) this.box()?.nativeElement.focus({ preventScroll: true });
      this.host.nativeElement.scrollIntoView?.({ block: 'nearest', behavior: 'smooth' });
    });
  }

  @HostListener('document:mousedown', ['$event']) protected outside(event: MouseEvent) {
    const [target, here] = [event.target as HTMLElement, this.host.nativeElement];
    if (!here.contains(target) && !here.parentElement?.contains(target)) this.done.emit(null);
  }
  @HostListener('document:keydown.escape', ['$event']) protected escape(event: Event) {
    event.preventDefault();
    this.done.emit(null);
  }
  private open(mode: 'pick' | 'rule' | 'name') {
    this.chosen.set(mode);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLInputElement>('input, select')?.focus());
  }
  /** Start with a text to finish, or with an empty field for a fixed value. */
  protected write(text: string) {
    const box = this.box()!.nativeElement;
    this.fixed.set(!text);
    box.value = text;
    this.typed.set(text);
    this.at.set(0);
    box.focus();
    if (text) box.setSelectionRange(0, text.indexOf('{'));
  }

  protected key(event: KeyboardEvent) {
    const count = this.choices().length;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      if (count) this.at.update((i) => (i + (event.key === 'ArrowDown' ? 1 : count - 1)) % count);
      document.getElementById('field-' + this.at())?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const choice = this.choices()[this.at()];
      if (choice) this.pick(choice);
    }
  }
  protected pick(choice: Choice) {
    this.done.emit(choice.change);
  }
  protected format(format: string) {
    this.done.emit((this.row().format ?? '') === format ? null : { target: this.row().target_field, format: format || 'none' });
  }
  /** What is written when the input does not have it. null: nothing is sent then. */
  protected absent(value: string | null) {
    this.done.emit(value === this.row().absent ? null : { target: this.row().target_field, absent: value });
  }
  protected rule(rule: Rule) {
    this.done.emit({ target: this.row().target_field, rule });
  }
  protected rename(name: string) {
    const now = name.trim();
    this.done.emit(!now || now === leaf(this.row().target_field) ? null : { target: this.row().target_field, rename: now });
  }
  /** “written as 22/12/2026” is said by the group already. */
  protected short(label: string) {
    return label.replace(/^written /, '');
  }
}
