import { Component, computed, effect, ElementRef, inject, input, OnDestroy, signal, viewChild } from '@angular/core';
import { Node3D } from './graph';
import { HubStore } from './hub-store';
import { Theme } from '../core/theme';
import type { Placed, StageScene } from './scene';

/** Holds the 3D picture and its labels. The labels are real buttons, so everything also works with a keyboard. */
@Component({
  selector: 'app-stage',
  template: `
    <canvas #canvas aria-hidden="true"></canvas>
    @if (failed()) {
      <p class="flat">This browser cannot show the 3D view. Everything still works from the conversation.</p>
    } @else {
      <div class="labels" [class.ready]="ready()">
        @if (store.graph(); as graph) {
          @for (n of graph.nodes; track n.id) {
            <button class="node" [class]="n.kind + ' ' + n.state" [attr.data-id]="n.id" [disabled]="!n.open || !!store.busy()" (click)="open(n)"><b>{{ n.title }}</b><span>{{ n.detail }}</span></button>
          }
        } @else {
          @for (o of store.opcos(); track o.code) {
            <button class="place" [class.on]="o.code === store.opco()" [attr.data-id]="o.code" [attr.aria-pressed]="o.code === store.opco()" [attr.aria-label]="o.name" [title]="o.name" (click)="store.choose(o.code)">{{ o.code === store.opco() ? o.name : o.code }}</button>
          }
        }
      </div>
    }
    @if (store.graph()) {
      <div class="caption"><h2>{{ store.graphTitle() }}</h2><button class="chip" (click)="store.showMap()">Back to the map</button></div>
      <ul class="key" aria-label="Colours"><li class="biller">Biller</li><li class="passthrough">Pass-through</li><li class="template">Template</li><li class="route">Route</li></ul>
    }
  `,
  styles: `
    :host { display: block; position: relative; overflow: hidden; min-width: 0; min-height: 0; }
    canvas { position: absolute; inset: 0; width: 100%; height: 100%; touch-action: pan-y; cursor: grab; } canvas:active { cursor: grabbing; }
    .labels { position: absolute; inset: 0; pointer-events: none; opacity: 0; transition: opacity .5s; } .labels.ready { opacity: 1; }
    .labels button { position: absolute; left: 0; top: 0; pointer-events: auto; will-change: transform; }
    .place { font-size: .6875rem; font-weight: 650; padding: .0625rem .3125rem; border-radius: .3125rem; background: var(--scrim); color: var(--soft); }
    .place:hover { background: var(--active); } .place.on { font-size: .9375rem; padding: .1875rem .625rem; background: var(--biller); color: var(--on-bright); z-index: 2; }
    .node { display: grid; align-content: center; justify-items: center; width: 8.75rem; text-align: center; line-height: 1.2; color: var(--ink); } .node:disabled { opacity: 1; cursor: default; }
    .node b { font-size: .8125rem; font-weight: 650; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .node span { font-size: .6875rem; color: var(--soft); max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
    .node.biller, .node.route, .node.partner { width: 10rem; } .node.biller b, .node.route b, .node.partner b { font-size: 1rem; } .node.biller span, .node.route span, .node.partner span { font-size: .8125rem; }
    .node.off b { color: var(--muted); } .node.bad span { color: var(--bad); } .node:not(:disabled):hover b { text-decoration: underline; text-underline-offset: .2em; }
    .caption { position: absolute; top: 1rem; left: 1.5rem; right: 1.5rem; display: flex; align-items: center; gap: 1rem; pointer-events: none; } .caption > * { pointer-events: auto; } h2 { margin: 0; font-size: 1.0625rem; font-weight: 650; font-stretch: 110%; letter-spacing: -.01em; }
    .caption .chip { background: var(--scrim); }
    .key { position: absolute; left: 1.5rem; bottom: 1rem; display: flex; gap: 1rem; margin: 0; padding: 0; list-style: none; font-size: .8125rem; color: var(--soft); flex-wrap: wrap; } .key li::before { content: ''; display: inline-block; width: .625rem; height: .625rem; border-radius: .125rem; background: var(--tone); margin-right: .375rem; }
    .key .biller { --tone: var(--biller); } .key .route { --tone: var(--route); } .key .passthrough { --tone: var(--passthrough); } .key .template { --tone: var(--template); }
    .flat { position: absolute; inset: auto 0 45%; text-align: center; color: var(--soft); }
    @media (max-width: 860px) { .key { display: none; } .caption { top: .5rem; left: 1rem; right: 1rem; } h2 { font-size: 1rem; flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } }
  `,
})
export class Stage implements OnDestroy {
  protected readonly store = inject(HubStore);
  private readonly theme = inject(Theme);
  /** Width covered by the record panel. */
  readonly covered = input(0);
  /** True while something covers the whole picture. */
  readonly paused = input(false);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly scene = signal<StageScene | null>(null);
  protected readonly failed = signal(false);
  protected readonly ready = computed(() => !!this.scene());
  private observer?: ResizeObserver;
  private gone = false;

  constructor() {
    void this.load();
    effect(() => this.scene()?.setCountry(this.store.opco()));
    effect(() => this.scene()?.setTheme(this.theme.name()));
    effect(() => this.scene()?.setGraph(this.store.graph()));
    effect(() => this.scene() && this.fit(this.covered()));
    effect(() => {
      const scene = this.scene();
      if (scene) scene.paused = this.paused();
    });
  }

  private async load() {
    try {
      const { StageScene } = await import('./scene');
      if (this.gone) return;
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      this.scene.set(new StageScene(this.canvas().nativeElement, { country: (code) => this.store.choose(code), node: (node) => this.open(node), labels: (globe, flow) => this.place([...globe, ...flow]) }, still));
      this.observer = new ResizeObserver(() => this.fit(this.covered()));
      this.observer.observe(this.host);
    } catch {
      this.failed.set(true);
    }
  }

  private fit(covered: number) {
    this.scene()?.resize(this.host.clientWidth, this.host.clientHeight, covered);
  }

  private place(labels: Placed[]) {
    const all = new Map(labels.map((l) => [l.id, l]));
    for (const element of this.host.querySelectorAll<HTMLElement>('.labels [data-id]')) {
      const spot = all.get(element.dataset['id']!);
      element.style.visibility = !spot || spot.hidden ? 'hidden' : 'visible';
      if (spot) element.style.transform = `translate(${spot.x.toFixed(1)}px, ${spot.y.toFixed(1)}px) translate(-50%, -50%) scale(${element.classList.contains('node') ? Math.min(spot.scale, 1.4).toFixed(3) : 1})`;
    }
  }

  protected open(node: Node3D) {
    if (node.open) void this.store.open(node.open.kind, this.store.graphOpco(), { id: node.open.id, routeId: node.open.routeId });
  }

  ngOnDestroy() {
    this.gone = true;
    this.observer?.disconnect();
    this.scene()?.destroy();
  }
}
