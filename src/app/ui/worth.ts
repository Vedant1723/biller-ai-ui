import { Component, computed, effect, inject, signal } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Worth } from '../core/models';
import { bare } from '../core/text';
import { Works } from '../core/works';
import { Icon } from './icon';
import { Teach } from './teach';

type Item = Worth['kinds'][number]['items'][number];

/** What was found in the live templates while they were read: they work, and may still be wrong. A click opens the template with the way to put it right. */
@Component({
  selector: 'app-worth',
  imports: [Icon, Teach],
  template: `
    @if (found(); as f) {
      <app-teach [found]="f" />
      @if (!f.kinds.length) { @if (f.read && !f.before && !f.running) { <p class="muted">Nothing stands out in the live templates{{ place() }}.</p> } }
      @else {
        <p class="sum">@if (f.first) { <b>{{ f.first }} of {{ f.live?.templates ?? 'the' }} live templates</b>{{ place() }} {{ f.first === 1 ? 'has' : 'have' }} a mistake that is worth fixing first. } @else { No live template{{ place() }} has a mistake. }@if (f.better) { {{ f.better }} {{ f.first ? 'more' : '' }} {{ f.better === 1 ? 'works and could be safer' : 'work and could be safer' }}. } Open one to see it and put it right. Nothing is saved until you save it.</p>
        @for (k of f.kinds; track k.kind) {
          @if (!k.serious && $index && f.kinds[$index - 1].serious) { <h2 class="part">These work, and could be safer</h2> }
          <section>
            <h2>{{ k.title }} <small>{{ k.count }}</small></h2>
            <p class="muted">{{ k.why }}</p>
            <ul class="card">
              @for (i of open() === k.kind ? k.items : k.items.slice(0, 5); track i.opco + i.tenant + i.flow + i.side + i.field) {
                <li><button (click)="works.openLive(i.opco, i.flow, i.tenant)"><b class="mono">{{ i.flow }}</b><span class="grow">{{ what(i) }}</span><span class="muted">{{ desk.country(i.opco) }}</span><app-icon name="right" /></button></li>
              }
            </ul>
            @if (k.items.length > 5) { <button class="btn plain" (click)="open.set(open() === k.kind ? '' : k.kind)">{{ open() === k.kind ? 'Show fewer' : 'Show ' + (k.items.length < k.count ? 'the first ' + k.items.length : 'all ' + k.count) }}</button> }
          </section>
        }
      }
    }
  `,
  styles: `
    :host { display: grid; gap: 1.5rem; } .sum { max-width: 52rem; color: var(--soft); font-size: 1.0625rem; } .sum b { color: var(--ink); font-weight: 600; } .part { margin-top: .75rem; padding-top: 1.75rem; border-top: 1px solid var(--line); font-size: 1.1875rem; } section { display: grid; gap: .375rem; justify-items: start; } h2 { display: flex; align-items: baseline; gap: .625rem; } h2 small { color: var(--muted); font-weight: 500; font-size: .9375rem; } section > .muted { max-width: 46rem; }
    .card { width: 100%; margin-top: .375rem; overflow: hidden; } li + li { border-top: 1px solid var(--line); } li button { display: flex; align-items: baseline; gap: 1rem; width: 100%; padding: .625rem .75rem .625rem 1rem; text-align: left; } li button:hover { background: var(--hover); } li button:focus-visible { outline-offset: -2px; } li b { font-weight: 560; overflow-wrap: anywhere; } .grow { color: var(--soft); min-width: 0; overflow-wrap: anywhere; } li app-icon { width: 1.0625rem; height: 1.0625rem; color: var(--muted); align-self: center; } section > .btn { margin-left: -.375rem; }
    @media (max-width: 720px) { li button { flex-wrap: wrap; gap: .125rem .75rem; } li b { flex-basis: 100%; } li app-icon { display: none; } }
  `,
})
export class WorthALook {
  private readonly api = inject(Api);
  protected readonly desk = inject(Desk);
  protected readonly works = inject(Works);
  protected readonly found = signal<Worth | null>(null);
  protected readonly open = signal('');
  protected readonly place = computed(() => (this.desk.opco() ? ` of ${this.desk.country(this.desk.opco())}` : ''));

  constructor() {
    effect(() => {
      const opco = this.desk.opco();
      void this.api.worth(opco).then((found) => (this.desk.opco() === opco ? this.found.set(found) : undefined), (error) => this.desk.say((error as Error).message, 'bad'));
    });
  }
  protected what(item: Item) {
    if (item.line) return `Line ${item.line} of the ${item.side} template`;
    if (item.like) return `${item.field}, probably ${item.like}`;
    return item.field ? `${bare(item.field).split('.').at(-1)} in the ${item.side}` : '';
  }
}
