import { Component, computed, inject, input, linkedSignal, output, signal } from '@angular/core';
import { Row, Side } from '../core/models';
import { leaf, spoken } from '../core/text';
import { Work, Works } from '../core/works';
import { Icon } from './icon';

const LINE = 34;
/** With more input fields than this, those that nothing reads are only shown on request. */
const MANY = 26;

/** The table as a picture: what goes in on the left, what comes out on the right, and a line for what fills what. One click on each side connects them. */
@Component({
  selector: 'app-wires',
  imports: [Icon],
  host: { '[style.--from]': "side() === 'request' ? 'var(--ours)' : 'var(--theirs)'", '[style.--to]': "side() === 'request' ? 'var(--theirs)' : 'var(--ours)'" },
  template: `
    <p class="lead" role="status">
      @if (from()) { Now click what <b class="mono in">{{ spoken(from()) }}</b> fills. }
      @else if (to()) { Click what fills <b class="mono out">{{ spoken(to()) }}</b>, or <button class="link" (click)="more.emit(to())">choose something else for it</button>. }
      @else { Click a field on each side to connect them. }
    </p>
    <div class="board" (mouseleave)="over.set('')">
      <div class="left">
        <h3>{{ side() === 'request' ? 'Our request' : 'Partner’s response' }}</h3>
        @for (s of sources(); track s.name) {
          <button class="end" [class.on]="from() === s.name" [class.used]="used().has('<' + s.name)" [class.lit]="lit().has('<' + s.name)" [attr.aria-pressed]="from() === s.name" [title]="spoken(s.name) + (s.value ? '\\n' + s.value : '')" (mouseenter)="over.set('<' + s.name)" (focus)="over.set('<' + s.name)" (click)="pick(s.name)"><span class="mono"><i>{{ around(s.name) }}</i>{{ leaf(s.name) }}</span></button>
        }
        @if (hidden(); as n) { <button class="btn plain" (click)="all.set(true)"><app-icon name="plus" />{{ n }} more that nothing reads</button> }
      </div>
      <svg [attr.viewBox]="'0 0 100 ' + height()" [style.height.px]="height()" preserveAspectRatio="none" aria-hidden="true">
        @for (w of wires(); track w.key) { <path [attr.d]="w.d" [class]="w.kind" [class.lit]="lit().size && (over() === w.from || over() === w.to || '>' + to() === w.to || '<' + from() === w.from)" [class.dim]="lit().size && !lit().has(w.key)" /> }
      </svg>
      <div class="right">
        <h3>{{ side() === 'request' ? 'What the partner gets' : 'What we get back' }}</h3>
        @for (r of rows(); track r.target_field) {
          <button class="end" [class.on]="to() === r.target_field" [class.used]="used().has('>' + r.target_field)" [class.check]="r.check" [class.lit]="lit().has('>' + r.target_field)" [attr.aria-pressed]="to() === r.target_field" [title]="spoken(r.target_field) + '\\n' + says(r)" [attr.aria-label]="spoken(r.target_field) + ', ' + says(r)" (mouseenter)="over.set('>' + r.target_field)" (focus)="over.set('>' + r.target_field)" (click)="fill(r.target_field)"><span class="mono"><i>{{ around(r.target_field) }}</i>{{ leaf(r.target_field) }}</span>@if (r.kind !== 'field') { <em>{{ says(r) }}</em> }</button>
        }
      </div>
    </div>
  `,
  styles: `
    :host { display: block; padding: .75rem 1rem 1.25rem; } .lead { min-height: 1.75rem; color: var(--soft); overflow-wrap: anywhere; } .in { color: var(--from); } .out { color: var(--to); }
    .board { display: grid; grid-template-columns: minmax(0, 1fr) minmax(2.5rem, 24%) minmax(0, 1fr); margin-top: .5rem; } .left, .right { min-width: 0; } h3 { height: 2rem; font-size: .875rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .left h3 { color: var(--from); } .right h3 { color: var(--to); }
    svg { display: block; width: 100%; margin-top: 2rem; overflow: visible; } path { fill: none; stroke: var(--from); stroke-width: 1.75; vector-effect: non-scaling-stroke; stroke-linecap: round; opacity: .7; transition: opacity var(--quick); } path.rule { stroke-dasharray: 5 4; } path.check { stroke: var(--warn); } path.dim { opacity: .1; } path.lit { opacity: 1; stroke-width: 2.5; }
    .end { position: relative; display: flex; align-items: center; gap: .5rem; width: 100%; height: 28px; margin: 3px 0; padding: 0 .75rem; border-radius: var(--round); background: var(--well); border: 1px solid transparent; text-align: left; font-size: .8125rem; } .end + .end { margin-top: 6px; } .end span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .end i { font-style: normal; color: var(--muted); } .end em { flex: none; max-width: 55%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-style: normal; font-size: .75rem; color: var(--muted); }
    .end::after { content: ''; position: absolute; top: 50%; width: .5rem; height: .5rem; border-radius: 50%; translate: 0 -50%; background: var(--card); border: 2px solid var(--line-strong); } .left .end::after { right: -.25rem; } .right .end::after { left: -.25rem; } .left .used::after { background: var(--from); border-color: var(--from); } .right .used::after { background: var(--to); border-color: var(--to); }
    .end:hover, .end.lit { background: var(--hover); } .left .on { border-color: var(--from); } .right .on { border-color: var(--to); } .check { background: var(--warn-soft); } .right .check::after { background: var(--warn); border-color: var(--warn); } .left .btn { margin-top: .25rem; font-size: .8125rem; }
    @media (max-width: 720px) { .board { grid-template-columns: minmax(0, 1fr) 2.75rem minmax(0, 1fr); } .end i, .end em { display: none; } .end { padding: 0 .625rem; } .left .btn { white-space: normal; text-align: left; } }
  `,
})
export class Wires {
  private readonly works = inject(Works);
  readonly work = input.required<Work>();
  readonly side = input.required<Side>();
  /** Someone wants to choose more than a field for this one. */
  readonly more = output<string>();
  protected readonly spoken = spoken;
  protected readonly leaf = leaf;
  private readonly view = computed(() => this.work().sides[this.side()]!.view);
  private readonly identity = computed(() => this.work().id + this.side());
  /** What was clicked and still needs its other end. */
  protected readonly from = linkedSignal<string, string>({ source: this.identity, computation: () => '' });
  protected readonly to = linkedSignal<string, string>({ source: this.identity, computation: () => '' });
  protected readonly over = signal('');
  protected readonly all = linkedSignal<string, boolean>({ source: this.identity, computation: () => false });

  protected readonly rows = computed(() => this.view().rows.filter((r) => r.kind !== 'empty'));
  private readonly read = computed(() => new Map(this.rows().map((r) => [r.target_field, reads(r)])));
  protected readonly sources = computed(() => {
    const [all, read] = [this.view().sources, new Set([...this.read().values()].flat())];
    // What the template reads and the sample does not have is shown too.
    const missing = [...read].filter((name) => !all.some((s) => s.name === name)).map((name) => ({ name, value: 'Not in the sample', used: 1 }));
    return [...(this.all() || all.length <= MANY ? all : all.filter((s) => read.has(s.name))), ...missing];
  });
  protected readonly hidden = computed(() => this.view().sources.filter((s) => !this.sources().some((one) => one.name === s.name)).length);
  protected readonly height = computed(() => Math.max(this.sources().length, this.rows().length) * LINE);
  protected readonly wires = computed(() => {
    const at = new Map(this.sources().map((s, i) => [s.name, i * LINE + LINE / 2]));
    return this.rows().flatMap((row, i) => {
      const end = i * LINE + LINE / 2;
      return this.read().get(row.target_field)!.flatMap((name) => {
        const begin = at.get(name);
        return begin === undefined ? [] : [{ key: `${name}>${row.target_field}`, from: '<' + name, to: '>' + row.target_field, kind: row.check ? 'check' : row.kind === 'field' ? '' : 'rule', d: `M0 ${begin} C45 ${begin} 55 ${end} 100 ${end}` }];
      });
    });
  });
  protected readonly used = computed(() => new Set(this.wires().flatMap((w) => [w.from, w.to])));
  /** What belongs together, with the field under the pointer or the one that was clicked. */
  protected readonly lit = computed(() => {
    const here = [this.over(), this.to() && '>' + this.to(), this.from() && '<' + this.from()].filter(Boolean);
    return new Set(this.wires().filter((w) => here.includes(w.from) || here.includes(w.to)).flatMap((w) => [w.from, w.to, w.key]));
  });

  protected around(name: string) {
    return spoken(name).slice(0, -leaf(name).length || undefined);
  }
  protected says(row: Row) {
    if (row.kind === 'field') return `from ${spoken(row.source_field)}` + (row.format_label ? `, ${row.format_label}` : '');
    return row.kind === 'fixed' ? (row.source_field.length > 1 ? `always ${row.source_field.slice(1)}` : 'left empty') : row.kind === 'now' ? 'the time it is sent' : row.kind === 'text' ? row.source_field.slice(6) : (row.rule_text ?? 'worked out in the code');
  }
  protected pick(name: string) {
    if (this.to()) return void this.connect(name, this.to());
    this.from.update((now) => (now === name ? '' : name));
  }
  protected fill(target: string) {
    if (this.from()) return void this.connect(this.from(), target);
    this.to.update((now) => (now === target ? '' : target));
  }
  private async connect(source: string, target: string) {
    this.from.set('');
    this.to.set('');
    if (this.rows().find((r) => r.target_field === target)?.source_field !== source) await this.works.change(this.work(), this.side(), [{ target, source }]);
  }
}

/** The input fields that this one is made of. */
function reads(row: Row): string[] {
  if (row.kind === 'field') return [row.source_field];
  if (row.kind === 'text') return [...new Set([...row.source_field.matchAll(/\{([^{}]+)\}/g)].map((m) => m[1]))];
  return row.kind === 'rule' && row.rule ? [...new Set(row.rule.branches.map((b) => b.field))] : (row.reads ?? []);
}
