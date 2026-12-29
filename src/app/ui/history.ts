import { Component, inject, input, OnInit, output, signal, viewChild } from '@angular/core';
import { Api } from '../core/api';
import { show } from '../core/fields';
import { nice } from '../core/labels';
import { Kind, Params, Past } from '../core/models';
import { Records } from '../core/records';
import { ago } from '../core/text';
import { SIDES } from '../core/works';
import { Dialog } from './dialog';
import { Icon } from './icon';
import { Lines } from './lines';

/** Every change of one record that was saved from here: who made it, what it was, and the way back to how it was before. */
@Component({
  selector: 'app-history',
  imports: [Dialog, Icon, Lines],
  template: `
    <app-dialog #box width="50rem" [heading]="'Versions of ' + name()" (closed)="done.emit()">
      @if (items(); as all) {
        @for (p of all; track p.id) {
          <section>
            <div class="head"><b>{{ when(p.at) }}</b><span class="muted">{{ ago(p.at) }}</span><span class="mono who">{{ p.by }}</span>@if (!p.ok) { <span class="state bad">Not saved</span> }<span class="grow"></span>
              @if (p.back) { <button type="button" class="btn" title="It is shown first, and saved when you press Save" (click)="back(p)"><app-icon name="undo" />Go back to before this</button> }</div>
            @if (p.action === 'create') { <p class="muted">{{ p.ok ? 'It was created.' : p.summary }}</p> } @else if (!p.ok) { <p class="muted">{{ p.summary }}</p> }
            @for (s of sides; track s) { @if (p.lines?.[s]?.length) { <div><h3>{{ s === 'request' ? 'Request template' : 'Response template' }}</h3><app-lines [lines]="p.lines![s]!" /></div> } }
            @if (p.lines?.url?.length) { <div><h3>URL</h3><app-lines [lines]="p.lines!.url!" [wrap]="true" /></div> }
            @if (p.changes.length) { <dl>@for (c of p.changes.slice(0, 24); track c.path) { <dt [title]="c.path">{{ nice(c.path) }}</dt><dd><s>{{ text(c.before) }}</s> <b>{{ text(c.after) }}</b></dd> }</dl> }
          </section>
        } @empty { <p class="muted">Nothing was changed from here yet. From the first change on, everyone sees who made it, and how it was before can be brought back.</p> }
      } @else if (problem()) { <div class="say bad"><app-icon name="alert" /><p>{{ problem() }}</p></div> }
      @else { <p class="muted wait"><span class="spin"></span>Reading the history</p> }
      <ng-container ngProjectAs="[foot]"><span class="grow"></span><button type="button" class="btn" (click)="box.close()">Close</button></ng-container>
    </app-dialog>
  `,
  styles: `
    section { display: grid; grid-template-columns: minmax(0, 1fr); gap: .5rem; padding: .75rem .75rem .875rem 1rem; border: 1px solid var(--line); border-radius: var(--round); } .head { display: flex; flex-wrap: wrap; align-items: center; gap: .25rem .875rem; min-height: 2rem; } .head .btn { min-height: 2rem; } .who { color: var(--soft); } h3 { font-size: .875rem; font-weight: 500; color: var(--soft); margin-bottom: .25rem; }
    dl { display: grid; grid-template-columns: 11rem minmax(0, 1fr); gap: .25rem .75rem; } dt { color: var(--soft); } dd { overflow-wrap: anywhere; } s { color: var(--muted); margin-right: .375rem; } dd b { font-weight: 500; } .wait { display: flex; gap: .5rem; align-items: center; }
    @media (max-width: 720px) { dl { grid-template-columns: 1fr; } }
  `,
})
export class History implements OnInit {
  private readonly api = inject(Api);
  private readonly records = inject(Records);
  readonly kind = input.required<Kind>();
  readonly opco = input.required<string>();
  readonly params = input.required<Params>();
  readonly name = input.required<string>();
  readonly done = output<void>();
  private readonly box = viewChild.required(Dialog);
  protected readonly nice = nice;
  protected readonly ago = ago;
  protected readonly sides = SIDES;
  protected readonly items = signal<Past[] | null>(null);
  protected readonly problem = signal('');

  ngOnInit() {
    this.api.changes(this.kind(), this.opco(), this.params()).then((all) => this.items.set(all), (error) => this.problem.set((error as Error).message));
  }
  protected async back(past: Past) {
    if (await this.records.putBack(past)) this.box().close();
  }
  protected when(at: string) {
    return new Date(at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
  protected text(value: unknown) {
    const text = value === null || value === undefined ? 'not set' : show(value) || 'empty';
    return text.length > 160 ? text.slice(0, 157) + '…' : text;
  }
}
