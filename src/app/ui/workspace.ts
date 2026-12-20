import { Component, inject } from '@angular/core';
import { Store, Tab } from '../core/store';
import { Icon } from './icon';
import { RulesPanel } from './rules-panel';
import { TemplatePanel } from './template-panel';
import { TestPanel } from './test-panel';
import { MappingPanel } from './mapping-panel';

@Component({
  selector: 'app-workspace',
  imports: [Icon, MappingPanel, RulesPanel, TemplatePanel, TestPanel],
  template: `
    <header>
      <select aria-label="Version" (change)="store.select(+$any($event.target).value)">
        @for (v of store.chat()!.versions; track v.number) { <option [value]="v.number" [selected]="v.number === store.version()!.number">Version {{ v.number }}{{ v.approved ? ', approved' : v.fromSculpt ? ', live in Sculpt' : v.edited ? ', edited' : '' }}</option> }
      </select>
      <span class="grow"></span>
      @if (store.version()!.approved) { <span class="done"><app-icon name="check" />Approved</span> }
      @else { <button class="primary" [disabled]="!!store.busy() || store.changes() > 0" [title]="store.changes() ? 'Update the template first' : ''" (click)="store.approving.set(true)">Approve</button> }
      <button class="icon" aria-label="Close workspace" (click)="store.panelOpen.set(false)"><app-icon name="close" /></button>
    </header>
    <div class="tabs" role="tablist" aria-label="Workspace" (keydown)="move($event)">
      @for (t of tabs; track t.id) {
        <button role="tab" [id]="'tab-' + t.id" [attr.aria-selected]="store.tab() === t.id" [tabindex]="store.tab() === t.id ? 0 : -1" aria-controls="panel" (click)="store.tab.set(t.id)">{{ t.name }}
          @if (count(t.id); as n) { <span [class.need]="t.id === 'mapping'">{{ n }}</span> }</button>
      }
    </div>
    <div class="body" id="panel" role="tabpanel" [attr.aria-labelledby]="'tab-' + store.tab()">
      @switch (store.tab()) {
        @case ('mapping') { <app-mapping-panel /> }
        @case ('rules') { <app-rules-panel /> }
        @case ('template') { <app-template-panel /> }
        @case ('test') { <app-test-panel /> }
      }
    </div>
    @if (store.changes(); as n) {
      <div class="apply" role="status">
        <span>{{ n }} {{ n === 1 ? 'change' : 'changes' }} not in the template yet</span>
        <button class="quiet" (click)="store.draft.set(null)">Discard</button>
        <button class="primary" [disabled]="!!store.busy()" (click)="store.apply()">Update template</button>
      </div>
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--paper); }
    header { display: flex; align-items: center; gap: .5rem; padding: .625rem .75rem .375rem 1rem; } header select { border-color: transparent; font-weight: 600; background: transparent; } header select:hover { background: var(--hover); }
    .done { display: flex; align-items: center; gap: .375rem; color: var(--good); font-weight: 600; padding: .4375rem .5rem; }
    .tabs { display: flex; gap: .25rem; padding: 0 1rem; border-bottom: 1px solid var(--line); overflow-x: auto; scrollbar-width: none; }
    .tabs button { padding: .5rem .75rem .625rem; color: var(--muted); border-bottom: 2px solid transparent; margin-bottom: -1px; font-weight: 500; white-space: nowrap; } .tabs button:hover { color: var(--ink); } .tabs [aria-selected='true'] { color: var(--ink); border-color: var(--ink); }
    .tabs span { font-size: .75rem; padding: 0 .375rem; border-radius: .5rem; background: var(--active); margin-left: .25rem; } .tabs .need { background: var(--warn-soft); color: var(--warn); font-weight: 650; }
    .body { flex: 1; overflow-y: auto; min-height: 0; }
    .apply { display: flex; align-items: center; gap: .5rem; padding: .625rem 1rem; border-top: 1px solid var(--line); background: var(--side); flex-wrap: wrap; } .apply span { flex: 1; min-width: 10rem; }
  `,
})
export class Workspace {
  protected readonly store = inject(Store);
  protected readonly tabs: { id: Tab; name: string }[] = [
    { id: 'mapping', name: 'Mapping' },
    { id: 'rules', name: 'Rules' },
    { id: 'template', name: 'Template' },
    { id: 'test', name: 'Test' },
  ];
  protected count(tab: Tab) {
    const rules = this.store.rules();
    if (tab === 'mapping') return this.store.unmapped().length;
    return tab === 'rules' ? rules.validations.length + rules.conditions.length + rules.filters.length : 0;
  }
  protected move(event: KeyboardEvent) {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const at = this.tabs.findIndex((t) => t.id === this.store.tab());
    const next = this.tabs[(at + step + this.tabs.length) % this.tabs.length].id;
    this.store.tab.set(next);
    document.getElementById('tab-' + next)?.focus();
  }
}
