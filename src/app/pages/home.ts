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
    <section class="ask">
      <h1>Connect a partner, or change what is live</h1>
      <app-box [big]="true" />
      <p>Paste what the partner sent you: JSON, XML, ISO lines, cURL or a template. Or drop its document: PDF, Word, Excel, Postman, OpenAPI, WSDL, or a ZIP of several.</p>
      @if (!items().length) { <button class="btn" (click)="example()">Try it with an example</button> }
      @if (partners.sending() !== undefined) {
        <div class="sending" role="status"><span class="spin"></span>{{ partners.step() }}</div>
      }
      @if (desk.status(); as s) {
        @if (!desk.connected()) {
          <div class="say warn"><app-icon name="alert" /><p>The organisation's systems are not connected, so billers and live templates cannot be opened. Building from samples works. @if (s.missing?.length) { Missing on the backend: <span class="mono">{{ s.missing!.join(', ') }}</span> }</p></div>
        } @else {
          @if (worth()?.live?.templates) { <a class="room" href="#/room"><app-icon name="room" /><span><b>{{ number(worth()!.live!.templates) }}</b> live {{ worth()!.live!.templates === 1 ? 'template' : 'templates' }} of <b>{{ number(worth()!.live!.partners) }}</b> partners in {{ desk.opco() ? desk.country(desk.opco()) : worth()!.live!.countries + ' countries' }}</span><app-icon name="right" /></a> }
          @if (s.simulated) { <p class="demo">Practice data on this computer. Nothing here is a real biller.</p> }
        }
      }
    </section>
    @if (items().length) {
      <section class="list">
        <h2>Continue</h2>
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
    @if (serious().length) {
      <section class="list">
        <div class="head"><h2>Worth a look in what is live</h2><a class="link" href="#/knowledge/look">See all</a></div>
        <ul class="card">
          @for (i of serious(); track i.opco + i.tenant + i.flow + i.side + i.title) {
            <li><button (click)="works.openLive(i.opco, i.flow, i.tenant)"><app-icon name="alert" /><span class="name">{{ i.flow }}</span><span class="what wide">{{ desk.country(i.opco) }}</span><span class="state warn">{{ i.title }}</span><span class="when"></span></button></li>
          }
        </ul>
      </section>
    }
  `,
  styles: `
    :host { display: block; padding: clamp(2rem, 11vh, 7.5rem) 1rem 4rem; }
    .ask { max-width: 46rem; margin: 0 auto; display: grid; gap: 1.125rem; justify-items: center; text-align: center; } .ask > app-box { text-align: left; }
    h1 { font-size: clamp(1.625rem, 1.1rem + 2.2vw, 2.375rem); font-weight: 660; font-stretch: 118%; letter-spacing: -.03em; margin-bottom: .25rem; } .ask > p { color: var(--muted); max-width: 40rem; text-wrap: balance; } .ask .say { text-align: left; } .demo { font-size: .875rem; } .room { display: inline-flex; align-items: center; gap: .625rem; margin-top: .25rem; padding: .4375rem .625rem .4375rem .875rem; border-radius: 2rem; color: var(--soft); text-decoration: none; background: var(--card); border: 1px solid var(--line); transition: border-color var(--quick), color var(--quick); } .room:hover { border-color: var(--muted); color: var(--ink); } .room b { color: var(--ink); font-weight: 600; } .room app-icon { width: 1.0625rem; height: 1.0625rem; color: var(--muted); }
    .sending { display: flex; align-items: center; gap: .625rem; font-weight: 560; }
    .list { max-width: 58rem; margin: clamp(2rem, 7vh, 4.5rem) auto 0; } .list + .list { margin-top: 2.25rem; } .list h2 { margin: 0 0 .625rem .25rem; } .head { display: flex; align-items: baseline; justify-content: space-between; } .head .link { font-size: .9375rem; margin-right: .25rem; } .card { overflow: hidden; }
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
  /** The most serious things that were found in the live templates, one of each template. */
  protected readonly serious = computed(() => {
    const seen = new Set<string>();
    // The first of every kind, then the second of every kind, so that many of one kind do not hide the others.
    const ranked = (this.worth()?.kinds ?? []).filter((k) => k.serious).flatMap((k) => k.items.slice(0, 4).map((item, at) => ({ ...item, title: k.title, at }))).sort((a, b) => a.at - b.at);
    return ranked.filter((i) => !seen.has(i.opco + i.flow) && seen.add(i.opco + i.flow)).slice(0, 4);
  });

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
  protected number(n: number) {
    return n.toLocaleString('en-GB');
  }

  protected readonly items = computed(() => {
    const works = this.works.recent().map((w) => ({ id: w.id, at: w.updated, href: '#/t/' + encodeURIComponent(w.id), icon: 'template' as const, name: titled(w), what: [this.desk.country(w.opco), w.live ? 'live template' : w.name ? (w.preset?.name ?? '') : w.about].filter(Boolean).join(', '), ...this.state(w), when: ago(w.updated), remove: () => this.works.remove(w.id) }));
    const documents = this.partners.all().map((p) => ({ id: p.id, at: p.updated, href: (p.onboarding ? '#/onboard/' : '#/partner/') + p.id, icon: (p.onboarding ? 'contract' : 'file') as 'contract' | 'file', name: p.partner, what: p.onboarding ? `Onboarding, ${p.filename}` : p.filename, tone: 'off', state: p.operations.length === 1 ? '1 API' : `${p.operations.length} APIs`, when: ago(p.updated), remove: () => this.partners.remove(p.id) }));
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
