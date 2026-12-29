import { Component, computed, inject, signal } from '@angular/core';
import { Desk } from '../core/desk';
import { show } from '../core/fields';
import { nice } from '../core/labels';
import { Json, Kind } from '../core/models';
import { Records } from '../core/records';
import { AnswerCard } from '../ui/answer';
import { Icon } from '../ui/icon';

/** What the backend also understands. Each one can be clicked and is then sent as it stands. */
const EXAMPLES = ['compare demo-power-tz with Kenya', 'list templates', 'change response timeout of route demo-power-ke to 20 seconds', 'disable biller demo-water-ke', 'create a route for acme with url https://api.acme.example'];

/** An answer that is no page of its own: a list, a comparison, or a question back. */
@Component({
  selector: 'app-answer-page',
  imports: [AnswerCard, Icon],
  template: `
    @if (records.said(); as s) {
      <div class="page">
        <p class="you">{{ s.you }}</p>
        <h1>{{ s.answer.reply }}</h1>
        @switch (s.answer.kind) {
          @case ('question') {
            <div class="options">@for (o of s.answer.options; track o) { <button class="btn" (click)="records.ask(o, s.answer.pending)">{{ o }}</button> }</div>
            @if (!s.answer.options?.length) { <form (submit)="$event.preventDefault(); records.ask(box.value, s.answer.pending)"><input #box aria-label="Your answer" autocomplete="off" /><button class="btn main">Answer</button></form> }
          }
          @case ('list') {
            <ul class="card">
              @for (i of items(); track $index) { <li><button (click)="open(i.item)"><b>{{ i.name }}</b><span class="grow mono">{{ i.detail }}</span>@if (i.off) { <span class="state off">Disabled</span> }<app-icon name="right" /></button></li> }
            </ul>
            @if ((s.answer.total ?? 0) > items().length) { <p class="muted">Type a part of the name at the top to find one of the others.</p> }
          }
          @case ('compare') {
            @if (rows().length) { <div class="card table"><table><thead><tr><th>Value</th>@for (o of s.answer.opcos; track o) { <th>{{ desk.country(o) }}</th> }</tr></thead><tbody>@for (c of rows(); track c.path) { <tr><th scope="row" [title]="c.path">{{ nice(c.path) }}</th><td>{{ text(c.before) }}</td><td>{{ text(c.after) }}</td></tr> }</tbody></table></div> }
            @if (s.answer.usual?.length) { <button class="link" (click)="all.set(!all())">{{ all() ? 'Leave out what is different in every country' : 'Show what is different in every country too' }}</button> }
          }
          @case ('note') { @if (s.answer.taught; as t) { <div class="card"><app-answer [answer]="t" [bare]="true" /></div> } }
          @case ('help') { <p class="muted">For example:</p><ul class="examples">@for (e of examples; track e) { <li><button class="link" (click)="records.ask(e)">{{ e }}</button></li> }</ul> }
        }
      </div>
    } @else { <div class="page"><h1>Nothing has been asked yet</h1><p class="muted">Say what you need in the box at the top.</p></div> }
  `,
  styles: `
    .page { display: grid; gap: 1rem; max-width: 60rem; align-content: start; } .you { justify-self: start; padding: .4375rem .875rem; border-radius: var(--round) 1rem 1rem .25rem; background: var(--ours-soft); overflow-wrap: anywhere; } h1 { font-size: 1.25rem; white-space: pre-line; overflow-wrap: anywhere; }
    .options { display: flex; flex-wrap: wrap; gap: .5rem; } form { display: flex; gap: .5rem; } form input { width: min(24rem, 100%); }
    .card { overflow: hidden; } li + li { border-top: 1px solid var(--line); } .examples li { border: 0; padding: .1875rem 0; } li > button:not(.link) { display: flex; align-items: center; gap: 1rem; width: 100%; padding: .75rem 1rem; } li > button:not(.link):hover { background: var(--hover); } li .mono { color: var(--muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } li app-icon { color: var(--muted); }
    .table { overflow-x: auto; } table { width: 100%; border-collapse: collapse; } th, td { text-align: left; vertical-align: top; padding: .5rem 1rem; border-top: 1px solid var(--line); overflow-wrap: anywhere; } thead th { border: 0; color: var(--muted); font-weight: 500; } tbody th { font-weight: 500; min-width: 9rem; }
  `,
})
export class AnswerPage {
  protected readonly desk = inject(Desk);
  protected readonly records = inject(Records);
  protected readonly nice = nice;
  protected readonly examples = EXAMPLES;
  protected readonly all = signal(false);
  protected readonly rows = computed(() => {
    const answer = this.records.said()!.answer;
    return [...(answer.changes ?? []), ...(this.all() ? (answer.usual ?? []) : [])];
  });
  protected readonly items = computed(() => {
    const answer = this.records.said()!.answer;
    return (answer.items ?? []).map((item) => ({
      item,
      name: show(item['name'] || item['flowName'] || item['routeId'] || item['code']),
      off: item['status'] === 'DISABLED' || item['active'] === false || item['valid'] === false,
      detail: answer.of === 'template' ? show(item['url']) : answer.of === 'passthrough' ? `${show(item['method'])} ${show(item['domain'])}${show(item['apiUrl'])}` : answer.of === 'route' ? show(item['uri']) : show(item['code']),
    }));
  });

  protected open(item: Json) {
    const answer = this.records.said()!.answer;
    if (answer.of === 'category') return void this.records.ask(`list billers in category ${show(item['code'])}`);
    const kind = answer.of as Kind;
    const id = show(item[{ biller: 'code', route: 'routeId', passthrough: 'id', template: 'flowName' }[kind]]);
    this.records.go(kind, answer.opco!, { id, ...(kind === 'passthrough' ? { routeId: show(item['routeId']) || answer.routeId || '' } : {}), ...(kind === 'template' ? { tenantId: show(item['tenantId']) } : {}) });
  }
  protected text(value: unknown) {
    const text = value === null || value === undefined ? 'not set' : show(value) || 'empty';
    return text.length > 200 ? text.slice(0, 200) + '…' : text;
  }
}
