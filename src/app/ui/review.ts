import { Component, computed, inject, signal } from '@angular/core';
import { Desk } from '../core/desk';
import { groups, relinked, show } from '../core/fields';
import { apiName, nice } from '../core/labels';
import { Draft, Json } from '../core/models';
import { NOUN, Records } from '../core/records';
import { typedSecret } from '../core/works';
import { Dialog } from './dialog';
import { Icon } from './icon';
import { Locked } from './locked';
import { FIRST } from './sheet';

/** One look at everything that is about to be saved, and one button. */
@Component({
  selector: 'app-review',
  imports: [Dialog, Icon, Locked],
  template: `
    <app-dialog #box [heading]="title()" (closed)="records.drafts.set(null)" (done)="ready() && records.save()">
      <app-locked />
      @for (d of drafts(); track d.kind + d.params.id) {
        <section>
          @if (drafts().length > 1) { <h3>{{ first(name(d)) }}</h3> }
          <dl>@for (c of rows(d); track $index) { <dt [title]="c.path">{{ c.label ?? nice(c.path) }}</dt><dd>@if (d.action === 'update' && c.before !== undefined) { <s>{{ text(c.before) }}</s> }<b>{{ text(c.after) }}</b></dd> } @empty { <p class="muted">Nothing is different from the live record.</p> }</dl>
          @for (m of d.missing; track m) { <div class="say bad"><app-icon name="alert" /><p>{{ m }}</p></div> }
          @for (w of d.warnings; track w) { <div class="say warn"><app-icon name="alert" /><p>{{ w }}</p></div> }
        </section>
      }
      @if (making() && !every()) { <button type="button" class="link" (click)="every.set(true)">Show all settings that are sent</button> }
      <ng-container ngProjectAs="[foot]"><button type="button" class="btn plain" (click)="box.close()">Keep editing</button><button class="btn main" [disabled]="!!desk.busy() || !ready()">{{ desk.busy() === 'Saving' ? 'Saving' : (making() ? 'Create in ' : 'Save to ') + desk.country(drafts()[0]?.opco) }}</button></ng-container>
    </app-dialog>
  `,
  styles: `
    section { display: grid; gap: .625rem; } section + section { margin-top: .5rem; }
    dl { display: grid; grid-template-columns: minmax(8rem, 12rem) minmax(0, 1fr); gap: .5rem 1rem; } dt { color: var(--soft); overflow-wrap: anywhere; } dd { overflow-wrap: anywhere; white-space: pre-wrap; } s { color: var(--muted); margin-right: .5rem; } b { font-weight: 600; }
    @media (max-width: 720px) { dl { grid-template-columns: 1fr; gap: 0; } dd { margin-bottom: .5rem; } }
  `,
})
export class Review {
  protected readonly desk = inject(Desk);
  protected readonly records = inject(Records);
  protected readonly nice = nice;
  protected readonly drafts = computed(() => this.records.drafts() ?? []);
  protected readonly ready = computed(() => !this.desk.locked() && this.drafts().length > 0 && this.drafts().every((d) => !d.missing.length && (d.action === 'create' || d.changes.length)));
  protected readonly title = computed(() => {
    const [first, ...more] = this.drafts();
    if (!first) return 'Saving';
    if (first.action === 'create') return more.length ? `Create the ${this.name(more[0])} and its route` : `Create the ${this.name(first)}`;
    const count = this.drafts().reduce((sum, d) => sum + this.rows(d).length, 0);
    return `${count} ${count === 1 ? 'change' : 'changes'} to ${more.length ? this.drafts().length + ' records' : this.name(first)}`;
  });

  protected readonly making = computed(() => this.drafts()[0]?.action === 'create');
  /** Everything that is sent, and not only what matters. */
  protected readonly every = signal(false);

  protected name(draft: Draft) {
    return `${NOUN[draft.kind]} ${draft.body['name'] || draft.params.id}`;
  }
  protected first(text: string) {
    return text[0].toUpperCase() + text.slice(1);
  }
  protected rows(draft: Draft): { path: string; label?: string; before: unknown; after: unknown }[] {
    if (draft.action === 'update') {
      const sheet = draft.kind === 'biller' ? this.records.opened()?.sheets[0] : null;
      const links = sheet ? relinked(sheet.record, sheet.body) : [];
      if (!links.length) return draft.changes;
      const said = (row: unknown) => (row ? `connected${(row as Json)['partnerFlowName'] ? ' through the template ' + (row as Json)['partnerFlowName'] : (row as Json)['passthroughId'] ? ' through ' + this.pass(String((row as Json)['passthroughId'])) : ''}` : 'not connected');
      return [
        ...draft.changes.filter((c) => !/^(?:apiMappings|flows)(?:\.|$)/.test(c.path)),
        ...links.map((l) => ({ path: 'apiMappings', label: apiName(show(l.row['apiName'])) + (l.key ? `, ${nice(l.key.replaceAll('\u0001', '.')).toLowerCase()}` : ''), before: l.key ? l.before : l.before ? said(l.before) : undefined, after: l.key ? l.after : said(l.after) })),
      ];
    }
    const wanted = FIRST[draft.kind];
    const all = groups(draft.body).flatMap((g) => g.fields.filter((f) => !['', '[]', '{}'].includes(show(f.value))).map((f) => ({ path: g.name === 'Main' || g.name === 'metadata' ? f.label : `${g.name}, ${f.label}`, at: f.path.join('.'), before: null, after: typedSecret(f.value, String(f.path.at(-1))) ? 'hidden' : f.value })));
    return this.every() || !wanted.length ? all : all.filter((f) => wanted.includes(f.at) && f.after !== false);
  }
  private pass(id: string) {
    return show(this.records.opened()?.sheets.find((s) => s.params.id === id)?.body['name']) || 'the pass-through ' + id;
  }
  protected text(value: unknown) {
    const text = value === null || value === undefined ? 'not set' : (Array.isArray(value) && value.every((v) => typeof v === 'string') ? value.join(', ') : show(value)) || 'empty';
    return text.length > 400 ? text.slice(0, 400) + '…' : text;
  }
}
