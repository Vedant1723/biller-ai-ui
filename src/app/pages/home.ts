import { Component, computed, effect, inject, signal, viewChild } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { EXAMPLE } from '../core/example';
import { Worth } from '../core/models';
import { Partners } from '../core/partners';
import { ago, verdict } from '../core/text';
import { SIDES, titled, Work, Works } from '../core/works';
import { Box } from '../ui/box';
import { Icon } from '../ui/icon';
import { Teach } from '../ui/teach';

@Component({
  selector: 'app-home',
  imports: [Box, Icon, Teach],
  template: `
    <h1>Flow Templates</h1>
    <section class="card ask" aria-label="Begin">
      <app-box #all [big]="true" />
      <p>Search what is live, or paste what the partner sent you: JSON, XML, ISO lines, cURL or a template.</p>
      <div class="begin">
        <button class="btn main contract" [disabled]="partners.sending() !== undefined" title="PDF, Word, Excel, Postman, OpenAPI, WSDL, a scan, or a ZIP of several. It can also be dropped anywhere" (click)="all.browse()"><app-icon name="upload" />Upload API contracts</button>
        @if (!items().length) { <button class="btn" (click)="example()">Try it with an example</button> }
        @if (partners.sending() !== undefined) { <span class="sending" role="status"><span class="spin"></span>{{ partners.step() }}</span> }
      </div>
      @if (desk.status(); as s) {
        @if (!desk.connected()) {
          <div class="say warn"><app-icon name="alert" /><p>The organisation's systems are not connected, so billers and live templates cannot be opened. Building from samples works. @if (s.missing?.length) { Missing on the backend: <span class="mono">{{ s.missing!.join(', ') }}</span> }</p></div>
        } @else if (s.simulated) { <p>Practice data on this computer. Nothing here is a real biller.</p> }
      }
    </section>
    @if (items().length) {
      <section class="list">
        <h2>Your work</h2>
        <ul class="card">
          @for (i of items(); track i.id) {
            <li>
              <a [href]="i.href"><app-icon [name]="i.icon" /><span class="name">{{ i.name }}</span><span class="what wide">{{ i.what }}</span><span class="state" [class]="i.tone">{{ i.state }}</span><span class="when">{{ i.when }}</span></a>
              <button class="ico s" [attr.aria-label]="'Remove ' + i.name + ' from this list'" title="Remove from this list" (click)="i.remove()"><app-icon name="close" /></button>
            </li>
          }
        </ul>
      </section>
    }
    @if (worth(); as w) { <app-teach class="list" [found]="w" /> }
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(0, 1fr); align-content: start; gap: 1rem; padding: 1.25rem clamp(.75rem, 1.6vw, 1.5rem) 3rem; }
    .ask { display: grid; gap: .875rem; padding: 1.25rem; } .ask p { color: var(--muted); } .begin { display: flex; flex-wrap: wrap; align-items: center; gap: .625rem; } .sending { display: flex; align-items: center; gap: .625rem; font-weight: 500; }
    .list h2 { margin: .5rem 0 .625rem; } .list .card { overflow: hidden; }
    li { display: flex; align-items: center; padding-right: .5rem; } li + li { border-top: 1px solid var(--line); } li:hover { background: var(--hover); } li .ico { opacity: 0; } li:hover .ico, li .ico:focus-visible { opacity: 1; }
    li > a, li > button:not(.ico) { flex: 1; min-width: 0; text-align: left; display: grid; grid-template-columns: 1.25rem minmax(8rem, 2.2fr) minmax(0, 1.5fr) minmax(9rem, 1.3fr) 7rem; align-items: center; gap: .875rem; padding: .75rem .5rem .75rem 1rem; color: inherit; text-decoration: none; } li > button:not(.ico) { margin-right: 1.75rem; } li > :is(a, button) > app-icon { color: var(--muted); } .name { font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .what, .when { color: var(--muted); font-size: .875rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .when { text-align: right; } .state { font-size: .875rem; font-weight: 500; }
    @media (hover: none) { li .ico { opacity: 1; } }
    @media (max-width: 720px) { li > a, li > button:not(.ico) { grid-template-columns: 1.25rem minmax(0, 1fr) auto; } .when { display: none; } .state { font-size: .8125rem; } }
  `,
})
export class Home {
  protected readonly desk = inject(Desk);
  protected readonly partners = inject(Partners);
  private readonly api = inject(Api);
  protected readonly works = inject(Works);
  readonly box = viewChild(Box);
  protected readonly worth = signal<Worth | null>(null);
  constructor() {
    effect(() => {
      const [opco, connected] = [this.desk.opco(), this.desk.connected()];
      // It is a hint, so when it cannot be had the page is fine without it.
      if (connected) void this.api.worth(opco).then((found) => (this.desk.opco() === opco ? this.worth.set(found) : undefined), () => undefined);
    });
  }
  protected example() {
    return this.works.begin(EXAMPLE);
  }
  protected readonly items = computed(() => {
    const works = this.works.recent().map((w) => ({ id: w.id, at: w.updated, href: '#/t/' + encodeURIComponent(w.id), icon: 'template' as const, name: titled(w), what: [this.desk.country(w.opco), w.live ? 'live template' : w.name ? (w.preset?.name ?? '') : w.about].filter(Boolean).join(', '), ...this.state(w), when: ago(w.updated), remove: () => this.works.remove(w.id) }));
    const documents = this.partners.all().map((p) => ({ id: p.id, at: p.updated, href: '#/partner/' + p.id, icon: 'file' as const, name: p.partner, what: p.filename, tone: 'off', state: p.operations.length === 1 ? '1 API' : `${p.operations.length} APIs`, when: ago(p.updated), remove: () => this.partners.remove(p.id) }));
    return [...works, ...documents].sort((a, b) => b.at - a.at).slice(0, 14);
  });
  private state(work: Work): { tone: string; state: string } {
    const sides = SIDES.filter((s) => work.sides[s]).map((s) => verdict(work.sides[s]!.view));
    const worst = sides.find((v) => v.tone === 'bad') ?? sides.find((v) => v.tone === 'warn');
    if (worst) return { tone: worst.tone, state: worst.text };
    if (work.live) return this.works.dirty(work) ? { tone: 'warn', state: 'Not saved yet' } : { tone: 'good', state: work.savedAt ? 'Saved to Sculpt' : 'Live' };
    return { tone: 'off', state: sides.length ? 'Ready to save' : 'Not saved yet' };
  }
}
