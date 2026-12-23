import { Component, computed, ElementRef, inject, linkedSignal, OnDestroy, signal, viewChild } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Room } from '../core/models';
import { Nav } from '../core/nav';
import { Records } from '../core/records';
import { ago } from '../core/text';
import { Icon } from '../ui/icon';
import { Teach } from '../ui/teach';

const list = (names: string[]) => new Intl.ListFormat('en-GB').format(names);
const STATE: Record<string, string> = { '0': 'off', '1': 'on', '2': 'look' };
const STEP = 60;

/** Every partner in every country at a glance. Each lamp is one API, always in the same place. A click goes to the partner, or to putting it where it is missing. */
@Component({
  selector: 'app-room',
  imports: [Icon, Teach],
  template: `
    @if (room(); as r) {
      <div class="page">
        <header>
          <h1>Control room</h1>
          @if (r.templates) {
            <p><b>{{ number(r.templates) }} live {{ r.templates === 1 ? 'template' : 'templates' }}</b> of <b>{{ number(r.rows.length) }} {{ r.rows.length === 1 ? 'partner' : 'partners' }}</b> in {{ r.countries.length }} {{ r.countries.length === 1 ? 'country' : 'countries' }}@if (r.look) {, <a class="link" href="#/knowledge/look">{{ number(r.look) }} worth a look</a>}.@if (r.read_at) { &ngsp;<span class="muted">Read {{ ago(r.read_at) }}.</span> }</p>
          }
        </header>
        <app-teach [found]="r" />
        @if (r.rows.length) {
          <div class="tools">
            <input #find type="text" autocomplete="off" spellcheck="false" placeholder="Find a partner" aria-label="Find a partner" [value]="query()" (input)="query.set(find.value)" />
            <ul class="legend" aria-label="What the lamps mean">
              @for (a of r.apis; track a.id; let at = $index) { <li><span class="lamps" aria-hidden="true">@for (o of r.apis; track o.id; let i = $index) { <i [class.on]="i === at"></i> }</span>{{ a.name }}</li> }
              <li><span class="lamps" aria-hidden="true"><i class="look"></i></span>Worth a look</li>
              <li><span class="lamps" aria-hidden="true"><i class="off"></i></span>Switched off</li>
            </ul>
          </div>
          <div class="card map" role="region" aria-label="Partners by country" tabindex="0">
            <table (click)="open($event)">
              <thead><tr><th scope="col">Partner</th>@for (c of r.countries; track c.opco) { <th scope="col" [class.here]="c.opco === desk.opco()"><button [title]="c.opco === desk.opco() ? 'Show all countries' : 'Only partners in ' + desk.country(c.opco)" (click)="desk.choose(c.opco === desk.opco() ? '' : c.opco)">{{ desk.country(c.opco) }}<small>{{ number(c.templates) }}</small></button></th> }</tr></thead>
              <tbody>
                @for (row of shown(); track row.id) {
                  <tr>
                    <th scope="row"><a [href]="'#/live/' + encode(row.id)">{{ row.name }}</a></th>
                    @for (c of r.countries; track c.opco) {
                      <td [class.here]="c.opco === desk.opco()" [class.none]="!row.at[c.opco]" [attr.data-to]="row.id + '/' + c.opco">@if (row.at[c.opco]; as states) { <span class="lamps" aria-hidden="true">@for (s of states; track $index) { <i [class]="look[s] ?? ''"></i> }</span> }<span class="tip">{{ tip(row.name, c.opco, row.at[c.opco]) }}</span></td>
                    }
                  </tr>
                } @empty { <tr><td class="nobody" [attr.colspan]="r.countries.length + 1">No partner is called “{{ query().trim() }}”{{ desk.opco() ? ' in ' + desk.country(desk.opco()) : '' }}.</td></tr> }
              </tbody>
            </table>
          </div>
          @if (found().length > shown().length) { <button #more class="btn plain" (click)="grow()">{{ number(found().length - shown().length) }} more partners</button> }
          @if (r.nameless) { <p class="muted small">{{ number(r.nameless) }} more {{ r.nameless === 1 ? 'template has' : 'templates have' }} a name that does not say whose {{ r.nameless === 1 ? 'it is' : 'they are' }}. Search for {{ r.nameless === 1 ? 'it' : 'them' }} at the top.</p> }
        }
        @if (r.changes.length) {
          <section>
            <h2>Changed last</h2>
            <ul class="card changes">
              @for (c of r.changes; track c.id) { <li><button (click)="records.go(c.kind, c.opco, c.params)"><app-icon [name]="c.kind" /><span class="grow">{{ c.summary }}</span><span class="mono who">{{ c.by }}</span><time [attr.datetime]="c.at">{{ ago(c.at) }}</time></button></li> }
            </ul>
          </section>
        }
      </div>
    } @else if (problem()) { <div class="page"><h1>Control room</h1><div class="say bad"><app-icon name="alert" /><p>{{ problem() }}</p></div></div> }
  `,
  styles: `
    .page { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1rem; align-content: start; max-width: 92rem; } header p { margin-top: .25rem; font-size: 1.0625rem; color: var(--soft); } header b { color: var(--ink); font-weight: 600; }
    .tools { display: flex; flex-wrap: wrap; align-items: center; gap: .625rem 1.5rem; margin-top: .25rem; } .tools input { width: min(100%, 17rem); } .legend { display: flex; flex-wrap: wrap; gap: .25rem 1.25rem; color: var(--soft); font-size: .875rem; } .legend li { display: inline-flex; align-items: center; gap: .5rem; }
    /* One lamp per API. Its place says which one, its shape and colour how it is. */
    .lamps { display: inline-flex; align-items: end; gap: .1875rem; height: 1.125rem; vertical-align: middle; } .lamps i { width: .4375rem; height: .8125rem; border-radius: .125rem; background: var(--line); transition: background var(--quick); } .lamps .on { background: var(--good); } .lamps .look { height: 1.125rem; background: var(--warn-lamp); } .lamps .off { background: none; box-shadow: inset 0 0 0 1.5px var(--muted); }
    .map { max-height: calc(100dvh - var(--bar) - 13.5rem); min-height: 16rem; overflow: auto; overscroll-behavior: contain; } table { width: 100%; border-collapse: separate; border-spacing: 0; }
    thead th { position: sticky; top: 0; z-index: 3; background: var(--card); border-bottom: 1px solid var(--line); vertical-align: bottom; padding: 0; text-align: center; } thead th:first-child { left: 0; z-index: 4; text-align: left; padding: .625rem 1.125rem; color: var(--muted); font-weight: 560; } thead button { display: grid; justify-items: center; gap: .125rem; width: 100%; padding: .625rem .25rem; text-align: center; font-size: .8125rem; font-weight: 560; line-height: 1.2; color: var(--soft); } thead button:hover { color: var(--ink); background: var(--hover); } small { color: var(--muted); font-weight: 400; font-size: .75rem; } .here { background: var(--ours-soft) !important; } .here button { color: var(--ours); }
    tbody th { position: sticky; left: 0; z-index: 2; background: var(--card); text-align: left; padding: 0; font-weight: 600; } tbody th a { display: block; padding: .4375rem 1.125rem; color: inherit; text-decoration: none; white-space: nowrap; max-width: 18rem; overflow: hidden; text-overflow: ellipsis; } tbody th a:hover { text-decoration: underline; text-underline-offset: .16em; } tbody tr + tr :is(th, td) { border-top: 1px solid var(--line); } tbody tr:hover :is(th, td) { background: var(--hover); }
    td { position: relative; text-align: center; padding: .375rem .25rem; min-width: 4.375rem; height: 2.375rem; cursor: pointer; } td:hover { background: var(--well) !important; } td.none:hover::before { content: '+'; color: var(--ours); font-weight: 600; font-size: 1.125rem; line-height: 1; } td.nobody { cursor: default; text-align: left; padding: 1rem 1.125rem; color: var(--muted); }
    .tip { position: absolute; z-index: 5; left: 50%; bottom: calc(100% - .25rem); translate: -50%; width: max-content; max-width: 18rem; padding: .4375rem .75rem; border-radius: .5rem; background: var(--ink); color: var(--card); font-size: .8125rem; line-height: 1.4; text-align: left; pointer-events: none; opacity: 0; clip-path: inset(50%); } td:hover .tip { opacity: 1; clip-path: none; } tr:nth-child(-n + 2) .tip { bottom: auto; top: calc(100% - .25rem); } td:nth-last-child(-n + 3) .tip { left: auto; right: .25rem; translate: none; } td:nth-child(-n + 3) .tip { left: .25rem; translate: none; }
    section { display: grid; gap: .625rem; margin-top: 1rem; } h2 { margin-left: .25rem; } .changes { overflow: hidden; } .changes li + li { border-top: 1px solid var(--line); } .changes button { display: flex; align-items: center; gap: .875rem; width: 100%; padding: .625rem 1rem; text-align: left; } .changes button:hover { background: var(--hover); } .changes button:focus-visible { outline-offset: -2px; } .changes app-icon { width: 1.125rem; height: 1.125rem; color: var(--muted); } .changes .grow { min-width: 0; overflow-wrap: anywhere; } .who { color: var(--soft); } time { color: var(--muted); font-size: .875rem; white-space: nowrap; min-width: 6.5rem; text-align: right; }
    .page > .btn { justify-self: start; }
    @media (max-width: 720px) { .map { max-height: none; } tbody th a { max-width: 9.5rem; } td { min-width: 3.75rem; } .who { display: none; } time { min-width: 0; } .tip { display: none; } }
  `,
})
export class RoomPage implements OnDestroy {
  private readonly api = inject(Api);
  protected readonly desk = inject(Desk);
  private readonly nav = inject(Nav);
  protected readonly records = inject(Records);
  protected readonly ago = ago;
  protected readonly look = STATE;
  protected readonly encode = encodeURIComponent;
  protected readonly room = signal<Room | null>(null);
  protected readonly problem = signal('');
  protected readonly query = signal('');
  private readonly more = viewChild<ElementRef<HTMLElement>>('more');
  private clock?: ReturnType<typeof setTimeout>;

  protected readonly found = computed(() => {
    const [words, opco] = [this.query().toLowerCase().split(/\s+/).filter(Boolean), this.desk.opco()];
    return (this.room()?.rows ?? []).filter((r) => (!opco || r.at[opco]) && words.every((w) => r.name.toLowerCase().includes(w) || r.id.includes(w)));
  });
  /** With hundreds of partners, not all of them at once. */
  private readonly most = linkedSignal<unknown, number>({ source: () => [this.query(), this.desk.opco()], computation: () => STEP });
  protected readonly shown = computed(() => this.found().slice(0, this.most()));

  constructor() {
    void this.read();
  }
  ngOnDestroy() {
    clearTimeout(this.clock);
  }
  private async read() {
    try {
      this.room.set(await this.api.room());
      this.problem.set('');
      // While the live templates are being read, the map fills by itself.
      if (this.room()!.running) this.clock = setTimeout(() => void this.read(), 4000);
    } catch (error) {
      if (!this.room()) this.problem.set((error as Error).message);
    }
  }
  protected grow() {
    this.most.update((n) => n + 4 * STEP);
  }
  /** Where the partner is live, its page. Where it is not, the same page with that country, to put it there. */
  protected open(event: Event) {
    const to = (event.target as HTMLElement).closest<HTMLElement>('td[data-to]')?.dataset['to'];
    if (!to) return;
    const [id, opco] = to.split('/');
    const there = this.room()!.rows.find((r) => r.id === id)?.at[opco];
    this.nav.go('live', id, ...(there ? [] : [opco]));
  }
  protected number(n: number) {
    return n.toLocaleString('en-GB');
  }
  protected tip(name: string, opco: string, states?: string) {
    if (!states) return `${name} is not live in ${this.desk.country(opco)}. Click to put it there`;
    const [apis, of] = [this.room()!.apis, (state: string) => [...states].map((s, i) => (s === state ? apis[i].name : '')).filter(Boolean)];
    const [fine, look, off] = [of('1'), of('2'), of('0')];
    return `${name} in ${this.desk.country(opco)}: ` + [fine.length ? list(fine) : '', look.length ? `${list(look)}, worth a look` : '', off.length ? `${list(off)}, switched off` : ''].filter(Boolean).join('. ');
  }
}
