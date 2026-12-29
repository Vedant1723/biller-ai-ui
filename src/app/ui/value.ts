import { Component, computed, ElementRef, inject, input, output, signal, viewChild } from '@angular/core';
import { View } from '../core/models';
import { bare, nearness, spoken } from '../core/text';
import { Icon } from './icon';

export interface Written {
  /** A fixed text. */
  text: string;
  /** Or a field of the input. */
  from: string;
}
let made = 0;

/** One place for a field of the input or a text of your own. Typing finds the fields, and what no field is called stays the text. */
@Component({
  selector: 'app-value',
  imports: [Icon],
  template: `
    @if (value().from) {
      <button type="button" class="token mono" [attr.aria-label]="label() + ': ' + spoken(value().from) + '. Change it'" [title]="bare(value().from)" (click)="reopen()"><span>{{ spoken(value().from) }}</span>@if (sample(value().from); as s) { <i>{{ s }}</i> }<app-icon name="chevron" /></button>
    } @else {
      <input #box class="mono" type="text" autocomplete="off" spellcheck="false" role="combobox" aria-autocomplete="list" [attr.aria-label]="label()" [attr.aria-expanded]="listed()" [attr.aria-controls]="id" [attr.aria-activedescendant]="listed() && at() >= 0 ? id + '-' + at() : null"
        [placeholder]="hint()" [value]="only() ? typed() : value().text" (focus)="show()" (blur)="leave()" (input)="type(box.value)" (keydown)="key($event)" />
    }
    @if (listed()) {
      <div class="list" role="listbox" [id]="id" [attr.aria-label]="label()">
        @if (!only()) { <button type="button" class="opt" role="option" tabindex="-1" [id]="id + '-0'" [class.on]="at() === 0" [attr.aria-selected]="at() === 0" (mousedown)="$event.preventDefault()" (click)="asText()"><app-icon name="pin" /><span class="grow">{{ typed().trim() ? 'The text “' + typed().trim() + '”' : 'Empty' }}</span></button> }
        @for (f of found(); track f.name; let i = $index) {
          <button type="button" class="opt" role="option" tabindex="-1" [id]="id + '-' + (i + first())" [class.on]="at() === i + first()" [attr.aria-selected]="at() === i + first()" (mousedown)="$event.preventDefault()" (click)="pick(f.name)"><span class="mono from grow">{{ spoken(f.name) }}</span><span class="mono value">{{ f.value }}</span></button>
        } @empty { @if (only()) { <p>No field is called like this.</p> } }
      </div>
    }
  `,
  styles: `
    :host { position: relative; display: block; min-width: 0; flex: 1 1 10rem; } input { width: 100%; padding: .375rem .625rem !important; }
    .token { display: flex; align-items: center; gap: .5rem; width: 100%; min-height: 2.1875rem; padding: .25rem .5rem .25rem .625rem; border: 1px solid var(--line-strong); border-radius: var(--round); background: var(--card); text-align: left; } .token:hover { border-color: var(--from); } .token span { color: var(--from); font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .token i { flex: 1; min-width: 0; font-style: normal; font-size: .8125rem; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .token app-icon { margin-left: auto; width: 1rem; height: 1rem; color: var(--muted); }
    .list { position: absolute; z-index: 30; left: 0; right: 0; top: calc(100% + .1875rem); min-width: 17rem; max-height: 15rem; overflow-y: auto; padding: .25rem; border: 1px solid var(--line-strong); border-radius: var(--round); background: var(--card); box-shadow: var(--float); } .opt { min-height: 2rem; } .opt app-icon { width: 1rem; height: 1rem; color: var(--muted); } .from { color: var(--from); font-weight: 500; } .value { max-width: 45%; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } p { padding: .5rem .625rem; color: var(--muted); }
    @media (max-width: 720px) { .opt { min-height: 2.75rem; } .token, input { min-height: 2.75rem; } }
  `,
})
export class ValueBox {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly view = input.required<View>();
  readonly value = input.required<Written>();
  readonly label = input.required<string>();
  readonly hint = input('empty');
  /** Only a field makes sense here. */
  readonly only = input(false);
  readonly changed = output<Written>();
  protected readonly spoken = spoken;
  protected readonly bare = bare;
  protected readonly id = `value-${++made}`;
  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
  protected readonly typed = signal('');
  protected readonly open = signal(false);
  protected readonly at = signal(-1);
  /** A text that is no field needs no list. */
  protected readonly listed = computed(() => this.open() && (this.only() || !this.typed().trim() || this.found().length > 0));
  /** The field that stood here before someone opened the box to choose another one. */
  private before = '';
  /** The text itself is the first choice, where one is possible. */
  protected readonly first = computed(() => (this.only() ? 0 : 1));
  protected readonly found = computed(() => {
    // One letter or a number is a text, and a list over the next line would be in the way.
    if (!this.only() && /^\s*(?:\S|[\d.,-]+)\s*$/.test(this.typed())) return [];
    const words = this.typed().toLowerCase().split(/[\s._]+/).filter(Boolean);
    const all = this.view().sources.filter((s) => words.every((w) => `${bare(s.name)} ${spoken(s.name)}`.toLowerCase().includes(w)));
    // The HTTP status is no field of the answer, so it has to be seen.
    const near = this.typed().trim() ? [...all].sort((a, b) => nearness(a.name, this.typed()) - nearness(b.name, this.typed())) : all;
    return [...near.filter((s) => s.http), ...near.filter((s) => !s.http)].slice(0, 40);
  });

  protected sample(name: string) {
    return this.view().sources.find((s) => s.name === name)?.value ?? '';
  }
  protected show() {
    this.typed.set(this.only() ? '' : this.value().text);
    this.at.set(this.only() ? 0 : -1);
    this.open.set(true);
  }
  protected shut() {
    this.open.set(false);
  }
  protected leave() {
    this.open.set(false);
    // Nothing else was chosen, so it stays what it was.
    if (this.before && (this.only() || !this.typed().trim())) this.changed.emit({ text: '', from: this.before });
    this.before = '';
    if (this.only()) this.typed.set('');
  }
  protected asText() {
    this.before = '';
    this.shut();
  }
  protected type(text: string) {
    this.typed.set(text);
    this.open.set(true);
    // The whole name of a field means the field. Anything else is a text first.
    const named = this.found().findIndex((f) => spoken(f.name).toLowerCase() === text.trim().toLowerCase());
    this.at.set(named < 0 ? 0 : named + this.first());
    if (!this.only()) this.changed.emit({ text, from: '' });
  }
  protected pick(name: string) {
    this.before = '';
    this.open.set(false);
    this.changed.emit({ text: '', from: name });
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>('.token')?.focus());
  }
  /** Another field, or a text instead. */
  protected reopen() {
    this.before = this.value().from;
    this.changed.emit({ text: '', from: '' });
    setTimeout(() => this.box()?.nativeElement.focus());
  }
  protected key(event: KeyboardEvent) {
    const count = this.found().length + this.first();
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      this.open.set(true);
      if (count) this.at.update((i) => (i + (event.key === 'ArrowDown' ? 1 : count - 1) + count) % count);
      document.getElementById(`${this.id}-${this.at()}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && this.listed()) {
      const chosen = this.found()[this.at() - this.first()];
      if (this.at() < 0 && !this.typed().trim()) return;
      event.preventDefault();
      if (chosen) this.pick(chosen.name);
      else this.asText();
    } else if (event.key === 'Escape' && this.listed()) {
      event.stopPropagation();
      this.shut();
    }
  }
}
