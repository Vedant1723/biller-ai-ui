import { Component, computed, ElementRef, inject, input, linkedSignal, signal } from '@angular/core';
import { Asked, Change, Row, Side } from '../core/models';
import { bare, grouped, leaf } from '../core/text';
import { Work, Works } from '../core/works';
import { FieldEditor } from './field';
import { Icon } from './icon';

const CHECKS: [string, string, string][] = [['required', 'is required', ''], ['max_length', 'has at most … characters', '20'], ['min', 'is at least', '1'], ['max', 'is at most', '1000000'], ['enum', 'is one of', 'A, B'], ['regex', 'looks like', '[0-9]{6,15}']];

/** One side as a list: every field that is sent, what is in it, and where it comes from. A click on a line changes it. */
@Component({
  selector: 'app-table',
  imports: [FieldEditor, Icon],
  host: { '[style.--to]': "sent() ? 'var(--theirs)' : 'var(--ours)'", '[style.--from]': "sent() ? 'var(--ours)' : 'var(--theirs)'" },
  template: `
    <form class="say-it" (submit)="$event.preventDefault(); tell(words.value)">
      <app-icon name="search" />
      <input #words type="text" autocomplete="off" spellcheck="false" aria-label="Find a field, or say what to change" placeholder="Find a field, or say what to change: send the date as 22/12/2026" [value]="said()" (input)="said.set(words.value); question.set(undefined)" (keydown.escape)="clear()" />
      @if (said()) { @if (!finding()) { <button class="btn">Change it</button> } <button type="button" class="ico s" aria-label="Clear" (click)="clear()"><app-icon name="close" /></button> }
    </form>
    @if (question(); as q) {
      <div class="ask" role="alert"><p>{{ q.text }}</p>@for (o of q.options; track o) { <button class="btn mono" (click)="tell(q.sentence.replace('{}', o))">{{ bare(o) }}</button> }</div>
    }
    @if (proposed().length > 1 && !finding()) {
      <div class="all"><span>{{ proposed().length }} fields to look at</span><button class="btn" (click)="takeAll()">Take the first suggestion for all</button></div>
    }
    @for (g of groups(); track g.name + $index) {
      @if (g.name) { <h3 class="mono">{{ g.name }}</h3> }
      <ul>
        @for (r of g.rows; track r.target_field) {
          <li [class.check]="r.check" [class.open]="editing() === r.target_field" [class.shut]="!r.line && r.kind === 'code'">
            <button class="line" [attr.aria-expanded]="editing() === r.target_field" [attr.title]="tip(r)" (click)="open(r)">
              <span class="name mono">{{ leaf(r.target_field) }}</span>
              <span class="value mono" [class.none]="!r.value">@if (r.same && !r.check) { <app-icon name="check"aria-label="Same as in the sample" /> }{{ r.value || (r.value === '' || r.value === null ? 'empty' : r.value) }}</span>
              <span class="source">
                @switch (r.kind) {
                  @case ('field') { <span class="mono from" [class.lost]="r.missing">{{ bare(r.source_field) }}</span>@if (r.format_label) { &ngsp;<small>{{ r.format_label }}</small> }@if (r.missing) { &ngsp;<small class="lost">not in the sample</small> } }
                  @case ('fixed') { <span class="quiet">{{ r.check ? 'Not decided yet' : r.source_field.length > 1 ? 'Always the same' : 'Left empty' }}</span> }
                  @case ('now') { <span class="quiet">The time it is sent</span> }
                  @case ('text') { <span class="mono from">{{ r.source_field.slice(6) }}</span> }
                  @case ('rule') { <span class="rule">{{ r.rule_text }}</span> }
                  @default { <span class="quiet">Worked out in the code</span>@if (r.reads?.length) { &ngsp;<small class="mono">{{ reads(r) }}</small> } }
                }
              </span>
            </button>
            @if (r.check) {
              <div class="look">
                <span>{{ r.reason }}</span>
                @if (r.kind === 'field') { <button class="chip" (click)="apply({ target: r.target_field, source: r.source_field })"><app-icon name="check" />Keep it</button> }
                @if (r.kind === 'rule') { <button class="chip" (click)="apply({ target: r.target_field, rule: r.rule })"><app-icon name="check" />Keep it</button> }
                @if (r.ask) { <button class="chip" [title]="r.ask.startsWith('addProps') ? 'It is passed to the template with every call, and does not stand in it' : 'It becomes one more field of our own request, for what only the customer knows'" (click)="apply({ target: r.target_field, ask: r.ask })"><app-icon name="plus" />{{ r.ask.startsWith('addProps') ? 'Pass it as' : 'Ask for it as' }} <span class="mono from">{{ r.ask }}</span></button> }
                @for (s of others(r); track s.name) { <button class="chip mono from" [title]="s.name" (click)="apply({ target: r.target_field, source: s.name })">{{ bare(s.name) }}@if (s.value) { <i>{{ s.value }}</i> }</button> }
                @if (r.kind === 'fixed') { <button class="chip" (click)="apply({ target: r.target_field, source: r.source_field || '=' })">{{ r.source_field.length > 1 ? 'Always “' + r.source_field.slice(1) + '”' : 'Leave it empty' }}</button> }
              </div>
            }
            @if (editing() === r.target_field) { <app-field [row]="r" [view]="desked().view" (done)="finish($event)" /> }
          </li>
        }
      </ul>
    } @empty { <p class="nothing">{{ said().trim() ? 'No field is called like this.' : sent() ? 'It sends no body, as a lookup in the address often does.' : 'It returns nothing.' }}</p> }
    @if (view().not_sent.length && !finding()) {
      <div class="left"><span>In the sample, but not sent:</span>@for (f of view().not_sent.slice(0, 12); track f) { <button class="chip mono to" [title]="'Add ' + f" (click)="add(f)"><app-icon name="plus" />{{ bare(f) }}</button> }</div>
    }
    <div class="foot">
      @if (adding()) {
        <form (submit)="$event.preventDefault(); add(fresh.value)"><input #fresh class="mono" aria-label="Name of the new field" [placeholder]="example()" /><button class="btn">Add</button><button type="button" class="btn plain" (click)="adding.set(false)">Cancel</button></form>
      } @else { <button class="btn plain" (click)="start($event)"><app-icon name="plus" />Add a field</button> }
      @if (!guarding() && !view().checks.length) { <button class="btn plain" (click)="guarding.set(true)"><app-icon name="check" />Add a check</button> }
    </div>
    @if (view().checks.length || guarding()) {
      <section>
        <h3>Stops before sending when</h3>
        <ul class="checks">@for (c of view().checks; track $index) { <li><span class="grow" [title]="c.condition">{{ c.message }}</span><button class="ico s" [attr.aria-label]="'Remove: ' + c.message" (click)="apply({ drop_check: $index })"><app-icon name="close" /></button></li> }</ul>
        @if (guarding()) {
          <form class="guard" (submit)="$event.preventDefault(); guard(field.value, type.value, limit.value)">
            <select #field class="mono" aria-label="Field">@for (s of view().sources; track s.name) { <option [value]="s.name">{{ bare(s.name) }}</option> }</select>
            <select #type aria-label="Check" (change)="kind.set(type.value)">@for (c of checks; track c[0]) { <option [value]="c[0]">{{ c[1] }}</option> }</select>
            <input #limit class="mono" aria-label="Limit" [hidden]="kind() === 'required'" [value]="limitOf()" />
            <button class="btn">Add</button><button type="button" class="btn plain" (click)="guarding.set(false)">Cancel</button>
          </form>
        } @else { <button class="btn plain" (click)="guarding.set(true)"><app-icon name="plus" />Another one</button> }
      </section>
    }
  `,
  styles: `
    :host { display: block; }
    .say-it { position: sticky; top: 0; z-index: 5; display: flex; align-items: center; gap: .5rem; padding: .375rem .5rem .375rem 1rem; min-height: 3.125rem; background: var(--card); border-bottom: 1px solid var(--line); border-radius: .875rem .875rem 0 0; } .say-it > app-icon { color: var(--muted); width: 1.0625rem; height: 1.0625rem; } .say-it input { flex: 1; border: 0 !important; box-shadow: none !important; background: none; padding: .375rem 0 !important; }
    .ask { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; padding: .625rem 1rem; background: var(--ours-soft); } .ask p { font-weight: 560; margin-right: .25rem; } .ask .btn { min-height: 1.875rem; padding: .125rem .625rem; }
    .all { display: flex; align-items: center; gap: .75rem; padding: .5rem .5rem .5rem 1rem; border-bottom: 1px solid var(--line); color: var(--warn); font-weight: 560; } .all span { flex: 1; } .all .btn { min-height: 2rem; color: var(--ink); }
    h3.mono { padding: .875rem 1rem .25rem; color: var(--muted); font-weight: 500; } section h3 { padding: 0 0 .25rem; }
    li { position: relative; } .line { display: grid; grid-template-columns: minmax(7rem, 1fr) minmax(6rem, 1.15fr) minmax(8rem, 1.3fr); gap: .875rem; align-items: baseline; width: 100%; padding: .4375rem 1rem; text-align: left; } .line:hover, li.open > .line { background: var(--hover); } .line:focus-visible { outline-offset: -2px; border-radius: .5rem; }
    .name { color: var(--to); font-weight: 600; overflow-wrap: anywhere; } .value { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .value app-icon { width: .9375rem; height: .9375rem; margin-right: .3125rem; vertical-align: -.15rem; color: var(--good); } .none { color: var(--muted); font-style: italic; }
    .source { display: flex; flex-wrap: wrap; align-items: baseline; column-gap: .75rem; min-width: 0; overflow-wrap: anywhere; } .source > * { min-width: 0; } .from { color: var(--from); font-weight: 560; } .to { color: var(--to); } .quiet { color: var(--muted); } .rule { color: var(--soft); font-size: .875rem; } small { font-size: .8125rem; color: var(--muted); } .lost { color: var(--bad); }
    li.check { background: var(--warn-soft); border-radius: .625rem; margin: .125rem .375rem; } li.check .line { padding-inline: .625rem; } li.check .line:hover { background: none; }
    .look { display: flex; flex-wrap: wrap; align-items: center; gap: .375rem; padding: 0 .625rem .5rem; } .look > span { color: var(--warn); font-size: .875rem; margin-right: .25rem; }
    .chip { display: inline-flex; align-items: center; gap: .375rem; max-width: 20rem; min-height: 1.75rem; padding: .125rem .625rem; border: 1px solid var(--line-strong); border-radius: 1rem; background: var(--card); font-size: .8125rem; font-weight: 560; } .chip:hover { border-color: var(--ink); } .chip .mono { font-size: .8125rem; } .chip i { font-style: normal; font-weight: 400; color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .chip app-icon { width: .875rem; height: .875rem; }
    .left { display: flex; flex-wrap: wrap; align-items: center; gap: .375rem; padding: .75rem 1rem .25rem; } .left > span { color: var(--soft); font-size: .875rem; }
    .foot { display: flex; flex-wrap: wrap; gap: .25rem; padding: .5rem; } .foot form, .guard { display: flex; flex-wrap: wrap; gap: .375rem; padding: .25rem .5rem; } .foot input { width: 15rem; } .guard { padding: .375rem 0; } .guard input { width: 9rem; } .guard select.mono { max-width: 14rem; }
    section { margin: 0 1rem; padding: .875rem 0 1rem; border-top: 1px solid var(--line); } .checks li { display: flex; align-items: center; min-height: 2rem; } section > .btn { margin-left: -.875rem; } .nothing { padding: 1rem; color: var(--muted); }
    @media (max-width: 720px) { .line { grid-template-columns: minmax(0, 1fr) minmax(0, 1.2fr); gap: .125rem .75rem; padding-block: .625rem; } .source { grid-column: 1 / -1; } h3.mono { padding-top: 1rem; } .say-it input::placeholder { font-size: .875rem; } }
  `,
})
export class FieldTable {
  private readonly works = inject(Works);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly work = input.required<Work>();
  readonly side = input.required<Side>();
  protected readonly bare = bare;
  protected readonly leaf = leaf;
  protected readonly checks = CHECKS;
  protected readonly sent = computed(() => this.side() === 'request');
  protected readonly desked = computed(() => this.work().sides[this.side()]!);
  protected readonly view = computed(() => this.desked().view);
  /** What is open or typed belongs to one side of one work, and stays while its values change. */
  private readonly identity = computed(() => this.work().id + this.side());
  protected readonly editing = linkedSignal<string, string>({ source: this.identity, computation: () => '' });
  protected readonly said = linkedSignal<string, string>({ source: this.identity, computation: () => '' });
  protected readonly question = signal<Asked['question']>(undefined);
  protected readonly adding = signal(false);
  protected readonly guarding = signal(false);
  protected readonly kind = signal('required');
  protected readonly limitOf = computed(() => CHECKS.find((c) => c[0] === this.kind())?.[2] ?? '');

  /** While the words fit a field, they are looked for. Otherwise they are something to do. */
  private readonly hits = computed(() => {
    const words = this.said().trim().toLowerCase();
    return words ? this.view().rows.filter((r) => [bare(r.target_field), bare(r.source_field), r.value ?? ''].some((t) => t.toLowerCase().includes(words))) : [];
  });
  protected readonly finding = computed(() => !!this.hits().length || (!!this.said().trim() && !this.said().trim().includes(' ')));
  protected readonly groups = computed(() => grouped(this.finding() ? this.hits() : this.view().rows, this.view().target_format));

  protected clear() {
    this.said.set('');
    this.question.set(undefined);
  }
  /** What the first button of each open field does. */
  protected readonly proposed = computed(() => this.view().rows.filter((r) => r.check).map((r) => this.first(r)).filter((c) => !!c));
  private first(row: Row): Change | null {
    const target = row.target_field;
    if (row.kind === 'field') return { target, source: row.source_field };
    if (row.kind === 'rule') return { target, rule: row.rule };
    if (row.ask) return { target, ask: row.ask };
    const other = this.others(row)[0];
    return other ? { target, source: other.name } : row.kind === 'fixed' ? { target, source: row.source_field || '=' } : null;
  }
  protected takeAll() {
    return this.works.change(this.work(), this.side(), this.proposed());
  }
  protected others(row: Row) {
    return (row.suggestions ?? []).filter((n) => n !== row.source_field).slice(0, 4).map((name) => ({ name, value: this.view().sources.find((s) => s.name === name)?.value ?? '' }));
  }
  protected reads(row: Row) {
    return row.reads!.slice(0, 3).map(bare).join(', ') + (row.reads!.length > 3 ? ' and more' : '');
  }
  protected tip(row: Row) {
    return [bare(row.target_field), row.sample !== null && row.same === false ? `The partner's sample has ${row.sample || 'nothing'}` : '', row.reason].filter(Boolean).join('\n');
  }
  protected example() {
    const near = this.view().rows.find((r) => r.target_field.includes('.'))?.target_field;
    return near ? bare(near).replace(/[^.]+$/, 'newField') : 'newField';
  }

  protected open(row: Row) {
    this.editing.update((now) => (now === row.target_field ? '' : row.target_field));
  }
  protected async finish(change: Change | null) {
    const inside = !!document.activeElement?.closest('app-field');
    const line = this.host.nativeElement.querySelector<HTMLElement>('li.open > .line');
    if (change) await this.apply(change);
    // Back to the line before the box goes, so that the next one is an arrow or a Tab away.
    if (inside) line?.focus({ preventScroll: true });
    this.editing.set('');
  }
  protected async apply(change: Change) {
    return (await this.works.change(this.work(), this.side(), [change])) === 'done';
  }
  protected async tell(words: string) {
    if (!words.trim() || (this.finding() && !words.trim().includes(' '))) return;
    this.question.set(undefined);
    const answer = await this.works.change(this.work(), this.side(), [], words.trim());
    if (answer === 'done') this.clear();
    else this.question.set(answer);
  }
  protected start(event: Event) {
    const here = (event.target as HTMLElement).closest('.foot')!;
    this.adding.set(true);
    setTimeout(() => here.querySelector('input')?.focus());
  }
  /** The new field is filled by itself when something fits, and opened to change it. */
  protected async add(name: string) {
    if (!name.trim()) return;
    const before = new Set(this.view().rows.map((r) => r.target_field));
    if (!(await this.apply({ add: name.trim() }))) return;
    this.adding.set(false);
    this.editing.set(this.view().rows.find((r) => !before.has(r.target_field))?.target_field ?? '');
  }
  protected async guard(field: string, type: string, limit: string) {
    if (await this.apply({ check: { field, type, ...(type === 'required' ? {} : { value: limit }) } })) this.guarding.set(false);
  }
}
