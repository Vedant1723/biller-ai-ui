import { Component, computed, inject, signal } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Guess, Knowledge, Side } from '../core/models';
import { Nav } from '../core/nav';
import { leaf, parent } from '../core/text';
import { Learning } from '../ui/learning';
import { Standards } from '../ui/standards';
import { WorthALook } from '../ui/worth';

/** What it has learned, where from, and how sure it is. */
@Component({
  selector: 'app-knowledge-page',
  imports: [Learning, Standards, WorthALook],
  template: `
    <div class="page">
      <h1>What it knows</h1>
      <div class="tabs" role="tablist" aria-label="Knowledge">@for (t of tabs; track t[0]) { <button role="tab" [attr.aria-selected]="tab() === t[0]" (click)="nav.replace('knowledge', t[0])">{{ t[1] }}</button> }</div>
      @switch (tab()) {
        @case ('templates') { <app-learning (learned)="load()" /> }
        @case ('look') { <app-worth /> }
        @case ('ours') { <app-standards /> }
        @default {
          @if (known(); as k) {
            <p class="sum">
              @if (k.learned && !k.glossary.length) { It is putting together what was read. Look again in a moment. }
              @else if (k.learned; as l) {
                It knows <b>{{ k.names }} names</b> that partners use for {{ k.glossary.length }} of our fields, from <b>{{ l.templates }} live templates</b>@if (k.approved) { and {{ k.approved }} saved or approved {{ k.approved === 1 ? 'mapping' : 'mappings' }}}.
                @if (l.held_back) { On partner names it had never seen, that did worse than the names alone. So it goes by the names until that changes. }
                @else if (l.check; as c) { Tested on {{ c.tested }} partner names it had never seen, it chose the right field {{ c.correct }} times. By name alone it would have been {{ c.correct_by_name_only }}. }
                @if (l.results; as n) { From the response templates it also knows what {{ n }} result {{ n === 1 ? 'code means' : 'codes mean' }}. }
              } @else { It has not read the live templates yet. <button class="link" (click)="nav.replace('knowledge', 'templates')">Let it learn from them</button> and it knows what every partner calls our fields. }
              @if (k.lessons; as n) { People have taught it what {{ n }} {{ n === 1 ? 'description' : 'descriptions' }} in documents {{ n === 1 ? 'means' : 'mean' }}. }
            </p>
          }
          <form class="card try" (submit)="$event.preventDefault()">
            <div class="ask"><label for="try">What would it do with</label><input #name id="try" [class.mono]="!sentence()" class="theirs" autocomplete="off" spellcheck="false" maxlength="500" placeholder="custMobNo, or: Phone number of the payer" [value]="said()" (input)="ask(name.value)" />
              <span>in the partner's</span><select aria-label="Side" (change)="side.set($any($event.target).value); ask(said())"><option value="request" [selected]="side() === 'request'">request</option><option value="response" [selected]="side() === 'response'">response</option></select></div>
            @if (guess(); as g) {
              <p class="guess" role="status">
                @if (g.field) { <span>It is filled from <b class="mono ours">{{ g.field }}</b>.</span> <span class="muted">{{ g.reason }}, {{ percent(g.confidence) }} sure.</span> } @else { <span>{{ g.reason }}{{ g.words?.length ? '.' : '' }}</span> }
                @if (g.words?.length) { <span class="muted">It goes by “{{ g.words!.join('”, “') }}”.</span> }
                @for (v of values(g); track v) { <span class="mono theirs">{{ v }}</span> }
                @if (g.others.length) { <span class="muted">{{ g.field ? 'It would also offer' : 'It would offer' }}@for (o of g.others.slice(0, 3); track o) { <b class="mono ours">{{ o }}</b> }</span> }
              </p>
            }
          </form>
          @if (known()?.glossary?.length) {
            <div class="find"><h2>What partners call our fields</h2><span class="grow"></span><input type="text" placeholder="Find a name" aria-label="Find a name" (input)="query.set($any($event.target).value)" /></div>
            <ul class="card words">
              @for (e of shown(); track e.field + e.side) {
                <li><div><b class="mono ours">{{ leaf(e.field) }}</b><span class="muted mono">{{ parent(e.field) }}</span></div>
                  <p>@for (n of open() === e.field + e.side ? e.names : e.names.slice(0, 14); track n.name) { <span class="mono theirs" [title]="n.uses + ' templates, ' + n.partners + ' partners'">{{ called(n.name) }}@if (n.uses > 1) { <i>{{ n.uses }}</i> }</span> }@if (e.names.length > 14 && open() !== e.field + e.side) { <button class="link" (click)="open.set(e.field + e.side)">{{ e.names.length - 14 }} more</button> }</p></li>
              } @empty { <li class="muted">No name matches “{{ query() }}”.</li> }
            </ul>
          }
        }
      }
    </div>
  `,
  styles: `
    .page { display: grid; gap: 1.125rem; align-content: start; } .tabs { justify-self: start; } .sum { max-width: 52rem; font-size: 1.0625rem; color: var(--soft); } .sum b { color: var(--ink); font-weight: 600; }
    .try { padding: 1rem 1.25rem; display: grid; gap: .75rem; } .ask { display: flex; flex-wrap: wrap; align-items: center; gap: .625rem; } .ask label { font-weight: 600; } .ask input { flex: 1 1 18rem; max-width: 34rem; } .guess { display: flex; flex-wrap: wrap; gap: .25rem .75rem; align-items: baseline; } .guess .muted b { margin-left: .625rem; } .guess b { overflow-wrap: anywhere; }
    .find { display: flex; align-items: center; flex-wrap: wrap; gap: .75rem; margin-top: .5rem; } .words > li { display: grid; grid-template-columns: minmax(9rem, 14rem) minmax(0, 1fr); gap: .5rem 1.25rem; padding: .625rem 1.25rem; } .words > li + li { border-top: 1px solid var(--line); } .words div { display: grid; overflow-wrap: anywhere; } .words p { display: flex; flex-wrap: wrap; gap: .25rem 1rem; align-content: start; } .words i { font-style: normal; color: var(--muted); font-size: .6875rem; margin-left: .25rem; vertical-align: .125rem; }
    @media (max-width: 720px) { .words > li { grid-template-columns: 1fr; } }
  `,
})
export class KnowledgePage {
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  protected readonly nav = inject(Nav);
  protected readonly leaf = leaf;
  protected readonly parent = parent;
  /** Card messages number their fields: 37 is the reference. */
  protected readonly called = (name: string) => (/^\d+$/.test(name) ? 'field ' + name : name);
  protected readonly tabs = [['names', 'Names'], ['templates', 'Live templates'], ['look', 'Worth a look'], ['ours', 'Our APIs']];
  protected readonly tab = computed(() => this.nav.parts()[0] || 'names');
  protected readonly known = signal<Knowledge | null>(null);
  protected readonly said = signal('');
  /** What a document says about a field, and not its name. */
  protected readonly sentence = computed(() => /\s/.test(this.said().trim()));
  protected readonly side = signal<Side>('request');
  protected readonly guess = signal<Guess | null>(null);
  protected readonly query = signal('');
  protected readonly open = signal('');
  private clock?: ReturnType<typeof setTimeout>;

  protected readonly shown = computed(() => {
    const words = this.query().trim().toLowerCase();
    const all = [...(this.known()?.glossary ?? [])].filter((e) => e.side === this.side()).sort((a, b) => b.uses - a.uses);
    return words ? all.map((e) => (e.field.toLowerCase().includes(words) ? e : { ...e, names: e.names.filter((n) => this.called(n.name).toLowerCase().includes(words)) })).filter((e) => e.names.length) : all;
  });

  constructor() {
    void this.load();
  }
  protected async load() {
    const known = await this.desk.run('Reading what it knows', () => this.api.knowledge());
    if (known) this.known.set(known);
  }
  protected ask(name: string) {
    this.said.set(name);
    clearTimeout(this.clock);
    if (!name.trim()) return this.guess.set(null);
    this.clock = setTimeout(async () => {
      const guess = await this.api.tryName(name.trim(), this.side()).catch(() => null);
      if (this.said() === name) this.guess.set(guess);
    }, 180);
  }
  protected values(guess: Guess) {
    return Object.entries(guess.values ?? {}).slice(0, 6).map(([value, said]) => (said ? `${value} ${said}` : value));
  }
  protected percent(confidence: number) {
    return Math.round(confidence * 100) + '%';
  }
}
