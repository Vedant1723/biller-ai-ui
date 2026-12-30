import { Component, computed, inject, input, output, signal } from '@angular/core';
import { Side } from '../core/models';
import { verdict } from '../core/text';
import { Desked, Works } from '../core/works';
import { Dialog } from './dialog';
import { Pane } from './pane';
import { FieldTable } from './table';

const MADE_OF = ['template', 'url', 'source', 'target'] as const;

/** One template of an API in a window: its fields, or its FreeMarker, with what it writes beside it. */
@Component({
  selector: 'app-onboard-template',
  imports: [Dialog, FieldTable, Pane],
  template: `
    @if (work(); as w) {
      <app-dialog [heading]="heading()" width="86rem" (closed)="closed.emit()">
        <div class="bar">
          <div class="tabs" role="group" aria-label="How it is shown">@for (h of ways; track h[0]) { <button type="button" [attr.aria-pressed]="how() === h[0]" [title]="h[2]" (click)="how.set(h[0])">{{ h[1] }}</button> }</div>
          @if (state(); as v) { <span class="state" [class]="v.tone">{{ v.text }}</span> }
        </div>
        <div class="two" [class.code]="how() === 'code'">
          <section [attr.aria-label]="how() === 'code' ? 'FreeMarker editor' : 'Fields'">@if (how() === 'code') { <app-pane [work]="w" [side]="side()" first="template" [alone]="true" /> } @else { <app-table [work]="w" [side]="side()" /> }</section>
          <section aria-label="Output"><app-pane [work]="w" [side]="side()" [beside]="true" first="output" /></section>
        </div>
        <ng-container foot>
          <button type="button" class="btn plain full" title="With its tests and every other field of the flow template" (click)="page.emit()">Open on its own page</button><span class="grow"></span>
          @if (changed()) { <button type="button" class="btn" (click)="back()">Undo my changes</button> }
          <button type="button" class="btn main" (click)="closed.emit()">Done</button>
        </ng-container>
      </app-dialog>
    }
  `,
  styles: `
    .bar { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem 1rem; } .full { margin-right: auto; }
    .two { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr); gap: .75rem; height: calc(100dvh - 15.5rem); min-height: 20rem; } .two section { min-width: 0; min-height: 0; border: 1px solid var(--line); border-radius: .625rem; overflow: hidden; display: flex; } .two:not(.code) section:first-child { display: block; overflow-y: auto; } .two app-pane { flex: 1; }
    @media (max-width: 1000px) { .two { grid-template-columns: minmax(0, 1fr); height: auto; } .two section { max-height: 60dvh; } .two.code section { height: 50dvh; } }
  `,
})
export class OnboardTemplate {
  private readonly works = inject(Works);
  readonly id = input.required<string>();
  readonly side = input.required<Side>();
  readonly heading = input.required<string>();
  readonly closed = output<void>();
  /** It is wanted on the page where every transformation is changed. */
  readonly page = output<void>();
  protected readonly how = signal<'list' | 'code'>('list');
  protected readonly ways: ['list' | 'code', string, string][] = [['list', 'Fields', 'Every field, and what fills it'], ['code', 'FreeMarker', 'The template itself']];
  protected readonly work = computed(() => this.works.all().find((w) => w.id === this.id()));
  private readonly now = computed(() => this.work()?.sides[this.side()]);
  protected readonly state = computed(() => (this.how() === 'list' && this.now() ? verdict(this.now()!.view) : null));
  /** As it was when the window was opened. */
  private before?: { url: string; side: Desked };
  protected readonly changed = computed(() => !!this.before && MADE_OF.some((key) => this.now()?.view[key] !== this.before!.side.view[key]));

  ngOnInit() {
    if (this.now()) this.before = { url: this.work()!.url, side: this.now()! };
  }
  protected back() {
    const work = this.work();
    if (work && this.before) this.works.patch(work.id, { url: this.before.url, sides: { ...work.sides, [this.side()]: this.before.side } });
  }
}
