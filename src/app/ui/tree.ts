import { Component, computed, ElementRef, inject, input, output, signal } from '@angular/core';
import { HIDDEN, show } from '../core/fields';
import { Json } from '../core/models';
import { Icon } from './icon';

export type Branch = Json | unknown[];
type Kind = 'text' | 'number' | 'yes' | 'group' | 'list';
const KINDS: [Kind, string][] = [['text', 'Text'], ['number', 'Number'], ['yes', 'Yes or no'], ['group', 'Group'], ['list', 'List']];
const EMPTY: Record<Kind, () => unknown> = { text: () => '', number: () => 0, yes: () => false, group: () => ({}), list: () => [] };
let count = 0;

export const isBranch = (value: unknown): value is Branch => !!value && typeof value === 'object';
/** The same thing with nothing filled in, for one more item of a list. */
export function emptied(value: unknown): unknown {
  if (Array.isArray(value)) return [];
  if (isBranch(value)) return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, emptied(inner)]));
  return typeof value === 'number' ? 0 : typeof value === 'boolean' ? false : '';
}

/** An object or a list with everything in it, however deep. Things can be added and taken away at every level. */
@Component({
  selector: 'app-tree',
  imports: [Icon],
  host: { role: 'group', '[attr.aria-label]': 'name()' },
  template: `
    <ul>
      @for (e of entries(); track e.key) {
        <li [class.edited]="e.edited">
          <div class="line">
            @if (list()) { <span class="name muted" [id]="id + e.key + '-n'">{{ +e.key + 1 }}</span> } @else { <label class="name mono" [id]="id + e.key + '-n'" [attr.for]="id + e.key">{{ e.key }}</label> }
            @if (e.branch) { <span class="grow muted about">{{ e.about }}</span> }
            @else if (e.yes) { <button type="button" class="yes" role="switch" [id]="id + e.key" [attr.aria-labelledby]="id + e.key + '-n'" [attr.aria-checked]="!!e.value" (click)="put(e.key, !e.value)"><i></i>{{ e.value ? 'Yes' : 'No' }}</button> }
            @else if (e.value === hidden) { <input #secret type="password" class="grow" autocomplete="off" placeholder="Hidden. Type to replace it" [id]="id + e.key" [attr.aria-labelledby]="id + e.key + '-n'" (change)="secret.value && put(e.key, secret.value)" /> }
            @else if (e.long) { <textarea #long class="grow mono" rows="3" spellcheck="false" [id]="id + e.key" [attr.aria-labelledby]="id + e.key + '-n'" [value]="e.text" (change)="type(e.key, long.value)"></textarea> }
            @else { <input #box class="grow mono" autocomplete="off" spellcheck="false" placeholder="empty" [id]="id + e.key" [attr.aria-labelledby]="id + e.key + '-n'" [value]="e.text" (change)="type(e.key, box.value)" /> }
            <button type="button" class="ico s" [attr.aria-label]="'Remove ' + (list() ? 'item ' + (+e.key + 1) : e.key)" title="Remove" (click)="remove(e.key)"><app-icon name="trash" /></button>
          </div>
          @if (e.branch) { <app-tree [value]="$any(e.value)" [before]="e.before" [name]="list() ? name() + ' ' + (+e.key + 1) : e.key" (changed)="put(e.key, $event)" /> }
          @if (wrong() === e.key) { <p role="alert">Enter a number.</p> }
        </li>
      }
    </ul>
    @if (adding()) {
      <div class="adding" (keydown.escape)="$event.stopPropagation(); adding.set(false)">
        @if (!list()) { <input #called class="mono" autocomplete="off" spellcheck="false" aria-label="Name of the new field" placeholder="Name" (keydown.enter)="$event.preventDefault(); add(called.value, kind.value)" /> }
        <select #kind aria-label="What it holds" (keydown.enter)="$event.preventDefault(); add(list() ? '' : $any(kind.previousElementSibling).value, kind.value)">@for (k of kinds; track k[0]) { <option [value]="k[0]">{{ k[1] }}</option> }</select>
        <button type="button" class="btn" (click)="add(list() ? '' : $any(kind.previousElementSibling).value, kind.value)">Add</button>
        <button type="button" class="btn plain" (click)="adding.set(false)">Cancel</button>
        @if (taken()) { <p role="alert">There is a field {{ taken() }} already.</p> }
      </div>
    } @else {
      <button type="button" class="btn plain more" [attr.aria-label]="(list() ? 'Add an item to ' : 'Add a field to ') + name()" (click)="more()"><app-icon name="plus" />{{ list() ? (entries().length ? 'Add another' : 'Add an item') : 'Add a field' }}</button>
    }
  `,
  styles: `
    :host { display: block; padding-left: .875rem; border-left: 2px solid var(--line); } li { padding: .125rem 0; } .line { display: flex; align-items: center; gap: .5rem; min-height: 2.25rem; } .name { flex: 0 0 11rem; overflow-wrap: anywhere; color: var(--soft); } span.name { flex-basis: 1.5rem; } .grow { flex: 1; min-width: 0; } .about { font-size: .875rem; }
    input, textarea { background-color: transparent; border-color: var(--line); padding: .3125rem .625rem; } textarea { resize: vertical; } .line:hover :is(input, textarea) { border-color: var(--line-strong); } .ico { opacity: 0; } .line:hover .ico, .ico:focus-visible { opacity: 1; } li app-tree { margin: .125rem 0 .5rem .25rem; }
    .edited > .line > .name { color: var(--ink); font-weight: 700; } .edited > .line > :is(input, textarea) { background-color: var(--ours-soft); } p { color: var(--bad); font-size: .875rem; }
    .yes { display: inline-flex; align-items: center; gap: .625rem; flex: 1; } .yes i { position: relative; width: 2.25rem; height: 1.3125rem; border-radius: 1rem; background: var(--line-strong); transition: background var(--quick); } .yes i::after { content: ''; position: absolute; top: .1875rem; left: .1875rem; width: .9375rem; height: .9375rem; border-radius: 50%; background-color: var(--card); transition: translate var(--quick); } .yes[aria-checked='true'] i { background: var(--ours); } .yes[aria-checked='true'] i::after { translate: .9375rem; }
    .more { min-height: 1.875rem; padding: .125rem .625rem .125rem .375rem; margin-left: -.375rem; font-size: .875rem; } .more app-icon { width: .9375rem; height: .9375rem; } .adding { display: flex; flex-wrap: wrap; align-items: center; gap: .375rem; padding: .25rem 0; } .adding input { width: 11rem; } .adding .btn { min-height: 2rem; } .adding p { flex-basis: 100%; }
    @media (hover: none) { .ico { opacity: 1; } } @media (max-width: 720px) { :host { padding-left: .5rem; } .line { flex-wrap: wrap; } .name { flex-basis: calc(100% - 3rem); } .line .grow { flex-basis: 70%; } }
  `,
})
export class Tree {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly value = input.required<Branch>();
  /** As it is live, to show what changed. */
  readonly before = input<unknown>();
  readonly name = input('');
  readonly changed = output<Branch>();
  protected readonly id = `tree-${++count}-`;
  protected readonly hidden = HIDDEN;
  protected readonly kinds = KINDS;
  protected readonly adding = signal(false);
  protected readonly taken = signal('');
  protected readonly wrong = signal('');
  protected readonly list = computed(() => Array.isArray(this.value()));
  protected readonly entries = computed(() => {
    const before = this.before();
    return Object.entries(this.value()).map(([key, value]) => {
      const was = isBranch(before) ? (before as Json)[key] : undefined;
      const size = isBranch(value) ? Object.keys(value).length : 0;
      const text = show(value);
      const title = isBranch(value) && !Array.isArray(value) ? show(value['name'] ?? value['apiName'] ?? '') : '';
      return {
        key, value, text, branch: isBranch(value), yes: typeof value === 'boolean', long: text.length > 80 || text.includes('\n'), before: was,
        edited: before !== undefined && !isBranch(value) && JSON.stringify(was) !== JSON.stringify(value),
        about: title || (!size ? 'Nothing in it yet' : Array.isArray(value) ? `${size} ${size === 1 ? 'item' : 'items'}` : ''),
      };
    });
  });

  protected put(key: string, value: unknown) {
    const now = this.value();
    this.changed.emit(Array.isArray(now) ? now.map((item, i) => (i === Number(key) ? value : item)) : { ...now, [key]: value });
  }
  /** What is typed keeps the type that was there. */
  protected type(key: string, text: string) {
    const before = (this.value() as Json)[key];
    this.wrong.set('');
    if (typeof before !== 'number') return this.put(key, before === null && !text ? null : text);
    if (!text.trim() || Number.isNaN(Number(text))) return this.wrong.set(key);
    this.put(key, Number(text));
  }
  protected remove(key: string) {
    const now = this.value();
    this.changed.emit(Array.isArray(now) ? now.filter((_, i) => i !== Number(key)) : Object.fromEntries(Object.entries(now).filter(([name]) => name !== key)));
  }
  /** One more item looks like the last one. Anything else is asked. */
  protected more() {
    const now = this.value();
    if (Array.isArray(now) && now.length) return this.append(emptied(now.at(-1)));
    this.taken.set('');
    this.adding.set(true);
    setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(':scope > .adding :is(input, select)')?.focus());
  }
  protected add(called: string, kind: string) {
    const name = called.trim();
    if (this.list()) return this.append(EMPTY[kind as Kind]());
    if (!name) return;
    if (name in this.value()) return this.taken.set(name);
    this.put(name, EMPTY[kind as Kind]());
    this.adding.set(false);
    this.enter(name);
  }
  private append(value: unknown) {
    const now = this.value() as unknown[];
    this.changed.emit([...now, value]);
    this.adding.set(false);
    this.enter(String(now.length));
  }
  /** On to the value of what was just added. */
  private enter(key: string) {
    setTimeout(() => {
      const line = document.getElementById(`${this.id}${key}-n`)?.closest('li');
      line?.querySelector<HTMLElement>('input, textarea, [role=switch], .more')?.focus();
    }, 30);
  }
}
