import { Component, computed, HostListener, inject, linkedSignal, signal } from '@angular/core';
import { Icon } from '../ui/icon';
import { Changes } from './changes';
import { TemplateTests } from './template-tests';
import { changed, Field, getAt, groups, HIDDEN, parse, setAt, show } from './fields';
import { agentOf, Json } from './hub-models';
import { HubStore } from './hub-store';

const FIRST: Record<string, string[]> = {
  biller: ['name', 'code', 'status', 'categoryCode', 'routeId', 'defaultCurrency'],
  route: ['routeId', 'uri', 'active'],
  passthrough: ['name', 'routeId', 'method', 'domain', 'apiUrl', 'valid'],
  template: ['flowName', 'tenantId', 'status', 'httpMethod', 'url', 'requestTemplate', 'responseTemplate'],
};

/** One record: read it, change it, check the differences, save it. */
@Component({
  selector: 'app-record-panel',
  imports: [Icon, Changes, TemplateTests],
  host: { '[class]': 'panel().kind' },
  template: `
    <header>
      <div><p>{{ creating() ? 'New ' + agent().noun : agent().name }} in {{ store.name(panel().opco) }}</p><h2>{{ title() }}</h2></div>
      <button class="icon" aria-label="Close" (click)="close()"><app-icon name="close" /></button>
    </header>

    @if (panel().draft; as d) {
      <div class="body">
        @if (d.missing.length) {
          <div class="note bad" role="alert"><b>Before this can be saved</b><ul>@for (m of d.missing; track m) { <li>{{ m }}</li> }</ul></div>
        }
        @for (w of d.warnings; track w) { <p class="note"><app-icon name="alert" />{{ w }}</p> }
        @if (d.tests) { <h3>Tested with its samples</h3><app-template-tests [tests]="d.tests" /> }
        @if (d.action === 'update') {
          @if (d.changes.length) { <app-changes [changes]="d.changes" /> } @else { <p>Nothing is different from the live record.</p> }
        } @else {
          <p class="lead">This creates a new {{ agent().noun }} in {{ store.name(d.opco) }}. Check the values once more.</p>
          <app-changes [changes]="added()" left="" right="Value" />
        }
      </div>
      <footer>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <button class="chip" (click)="store.change(panel().body)">Keep editing</button>
        <button class="primary" [disabled]="!!store.busy() || !!d.missing.length || (d.action === 'update' && !d.changes.length) || !store.status()?.writes" (click)="confirm()">{{ store.busy() || 'Save to ' + store.name(d.opco) }}</button>
        @if (!store.status()?.writes) { <p class="error">Changes are switched off in this environment.</p> }
      </footer>
    } @else {
      <div class="tools">
        <div class="seg" role="radiogroup" aria-label="View">
          <button role="radio" [attr.aria-checked]="!json()" (click)="json.set(false)">Fields</button>
          <button role="radio" [attr.aria-checked]="json()" (click)="json.set(true)">JSON</button>
        </div>
        @if (!json() && count() > 12) { <input type="search" placeholder="Find a field" aria-label="Find a field" [value]="query()" (input)="query.set($any($event.target).value)" /> }
      </div>
      <div class="body">
        @if (panel().kind === 'template') {
          <div class="sculpt">
            @if (panel().tests; as tests) { <app-template-tests [tests]="tests" /> } @else if (!creating()) { <p class="hint">{{ edited() ? 'You changed it since the last test.' : 'Not tested yet.' }}</p> }
            <div class="acts">
              <button class="chip" [disabled]="!!store.busy()" (click)="retest()"><app-icon name="check" />{{ panel().tests ? 'Test again' : 'Test it' }}</button>
              <button class="chip" [disabled]="!!store.busy()" (click)="studio()"><app-icon name="transform" />{{ creating() ? 'Build it in Transform' : 'Review or change in Transform' }}</button>
            </div>
          </div>
        }
        @if (json()) {
          <textarea class="raw" aria-label="Record as JSON" spellcheck="false" [value]="text()" (change)="raw($any($event.target).value)"></textarea>
          @if (problems()['json']) { <p class="error" role="alert">{{ problems()['json'] }}</p> }
        } @else {
          @for (g of shown(); track g.name + $index) {
            <details [open]="g.open">
              <summary>{{ g.name }} <span>{{ g.fields.length }}</span></summary>
              @for (f of g.fields; track f.key) {
                <div class="field" [class.edited]="isEdited(f)">
                  <label [attr.for]="f.key">{{ f.label }}</label>
                  @if (locked(f)) {
                    <output [id]="f.key">{{ display(f) }}</output>
                  } @else if (isBoolean(f.value)) {
                    <button type="button" role="switch" [id]="f.key" [attr.aria-checked]="f.value" [attr.aria-label]="f.label" (click)="set(f, !f.value)"><i></i>{{ f.value ? 'On' : 'Off' }}</button>
                  } @else if (f.value === hidden) {
                    <input [id]="f.key" type="password" autocomplete="off" placeholder="Hidden. Type to replace it" (change)="type(f, $any($event.target).value)" />
                  } @else if (isLong(f.value)) {
                    <textarea [id]="f.key" rows="6" spellcheck="false" [value]="display(f)" (change)="type(f, $any($event.target).value)"></textarea>
                  } @else {
                    <input [id]="f.key" [value]="display(f)" [placeholder]="f.value === null ? 'not set' : ''" autocomplete="off" spellcheck="false" (change)="type(f, $any($event.target).value)" />
                  }
                  @if (problems()[f.key]) { <p class="error" role="alert">{{ problems()[f.key] }}</p> }
                </div>
              }
            </details>
          } @empty { <p>No field matches “{{ query() }}”.</p> }
        }
      </div>
      <footer>
        @if (error()) { <p class="error" role="alert">{{ error() }}</p> }
        <p>{{ creating() ? 'Nothing is saved yet.' : edited() ? edited() + (edited() === 1 ? ' value changed' : ' values changed') : 'Change any value, then review it here.' }}</p>
        @if (!creating() && edited()) { <button class="chip" (click)="undo()">Undo all</button> }
        <button class="primary" [disabled]="!!store.busy() || hasProblems() || (!creating() && !edited())" (click)="review()">{{ store.busy() || (creating() ? 'Review' : 'Review changes') }}</button>
      </footer>
    }
  `,
  styles: `
    :host { --tone: var(--biller); display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--paper); border-left: 3px solid var(--tone); } :host(.route) { --tone: var(--route); } :host(.passthrough) { --tone: var(--passthrough); } :host(.template) { --tone: var(--template); }
    header { display: flex; align-items: start; gap: .75rem; padding: 1rem 1rem .75rem 1.25rem; } header div { flex: 1; min-width: 0; } header p { margin: 0; color: var(--tone); font-weight: 600; font-size: .875rem; } h2 { margin: .125rem 0 0; font-size: 1.375rem; font-weight: 650; font-stretch: 112%; letter-spacing: -.015em; line-height: 1.2; overflow-wrap: anywhere; }
    .tools { display: flex; gap: .75rem; align-items: center; padding: 0 1.25rem .75rem; } .tools input { flex: 1; }
    .body { flex: 1; overflow-y: auto; padding: 0 1.25rem 1.25rem; min-height: 0; display: flow-root; }
    details { border-top: 1px solid var(--line); } summary { padding: .625rem 0; font-weight: 600; cursor: pointer; overflow-wrap: anywhere; } summary span { color: var(--muted); font-weight: 400; }
    .field { display: grid; grid-template-columns: minmax(7rem, 2fr) 3fr; gap: .125rem .75rem; align-items: center; padding: .25rem 0 .25rem .625rem; border-left: 2px solid transparent; } .field.edited { border-color: var(--tone); } .field:last-child { margin-bottom: .75rem; } .field label { color: var(--soft); font-size: .875rem; overflow-wrap: anywhere; } .field input { width: 100%; } .field textarea { width: 100%; font: var(--code); resize: vertical; } .field .error { grid-column: 2; }
    output { padding: .4375rem 0; overflow-wrap: anywhere; color: var(--soft); }
    [role='switch'] { display: inline-flex; align-items: center; gap: .5rem; justify-self: start; padding: .3125rem 0; } [role='switch'] i { width: 2.25rem; height: 1.25rem; border-radius: 1rem; background: var(--active); position: relative; transition: background .15s; } [role='switch'] i::after { content: ''; position: absolute; width: .875rem; height: .875rem; border-radius: 50%; top: .1875rem; left: .1875rem; background: var(--soft); transition: translate .15s; } [role='switch'][aria-checked='true'] i { background: var(--tone); } [role='switch'][aria-checked='true'] i::after { translate: 1rem; background: var(--on-bright); }
    .raw { width: 100%; height: 100%; min-height: 20rem; font: var(--code); resize: none; }
    footer { display: flex; align-items: center; gap: .625rem; flex-wrap: wrap; padding: .75rem 1.25rem; border-top: 1px solid var(--line); } footer > p { flex: 1; margin: 0; color: var(--soft); font-size: .875rem; } footer .error { flex-basis: 100%; } .primary { margin-left: auto; }
    .sculpt { margin-bottom: .75rem; } .sculpt .acts { display: flex; gap: .5rem; flex-wrap: wrap; } .hint { margin: 0 0 .5rem; color: var(--soft); font-size: .875rem; } h3 { margin: 1rem 0 .5rem; font-size: .9375rem; }
    .error { margin: 0; color: var(--bad); font-size: .875rem; overflow-wrap: anywhere; }
    .note { display: flex; gap: .5rem; margin: 0 0 .75rem; padding: .625rem .75rem; border-radius: .625rem; background: var(--warn-soft); } .note app-icon { color: var(--warn); margin-top: .125rem; } .note.bad { display: block; background: var(--bad-soft); } .note ul { margin: .25rem 0 0; padding-left: 1.125rem; } .lead { margin: 0 0 1rem; color: var(--soft); }
    @media (max-width: 480px) { .field { grid-template-columns: minmax(0, 1fr); } .field .error { grid-column: 1; } }
  `,
})
export class RecordPanel {
  protected readonly store = inject(HubStore);
  protected readonly hidden = HIDDEN;
  protected readonly panel = computed(() => this.store.panel()!);
  protected readonly agent = computed(() => agentOf(this.panel().kind));
  protected readonly creating = computed(() => this.panel().mode === 'create');
  protected readonly edited = computed(() => this.store.edits());
  private readonly identity = computed(() => [this.panel().kind, this.panel().opco, this.panel().params.id, this.panel().mode].join());
  protected readonly json = linkedSignal({ source: this.identity, computation: () => false });
  protected readonly query = linkedSignal({ source: this.identity, computation: () => '' });
  protected readonly error = linkedSignal({ source: () => this.panel().body, computation: () => '' });
  protected readonly problems = linkedSignal<string, Record<string, string>>({ source: this.identity, computation: () => ({}) });
  protected readonly text = computed(() => JSON.stringify(this.panel().body, null, 2));
  protected readonly title = computed(() => {
    const { body, kind, params } = this.panel();
    return show(body['name'] && kind !== 'template' ? body['name'] : body[this.agent().key]) || params.id || 'Not named yet';
  });

  private readonly all = computed(() => {
    const first = FIRST[this.panel().kind];
    const order = (f: Field) => (first.includes(f.label) ? first.indexOf(f.label) : 99);
    return groups(this.panel().body).map((g, i) => (i || g.name !== 'Main' ? g : { ...g, fields: [...g.fields].sort((a, b) => order(a) - order(b)) })).sort((a, b) => Number(b.name === 'Main') - Number(a.name === 'Main'));
  });
  protected readonly count = computed(() => this.all().reduce((sum, g) => sum + g.fields.length, 0));
  protected readonly shown = computed(() => {
    const find = this.query().trim().toLowerCase();
    return this.all()
      .map((g) => ({ ...g, open: !!find || g.name === 'Main' || g.fields.some((f) => this.isEdited(f)), fields: g.fields.filter((f) => !find || `${g.name} ${f.label} ${show(f.value)}`.toLowerCase().includes(find)) }))
      .filter((g) => g.fields.length);
  });
  protected readonly added = computed(() => groups(this.panel().draft?.body ?? {}).flatMap((g) => g.fields.filter((f) => show(f.value) && show(f.value) !== '[]' && show(f.value) !== '{}').map((f) => ({ path: g.name === 'Main' ? f.label : `${g.name}, ${f.label}`, before: '', after: f.value }))));

  protected hasProblems() {
    return Object.values(this.problems()).some(Boolean);
  }
  protected isBoolean(value: unknown): value is boolean {
    return typeof value === 'boolean';
  }
  protected isLong(value: unknown) {
    const text = show(value);
    return text.includes('\n') || text.length > 70;
  }
  protected display(f: Field) {
    return Array.isArray(f.value) && f.value.every((v) => typeof v === 'string' && !v.includes(',')) ? f.value.join(', ') : show(f.value);
  }
  /** Names that identify a saved record, and values the organisation's systems manage. */
  protected locked(f: Field) {
    return !this.creating() && f.path.length === 1 && (f.label === this.agent().key || /^(id|opt[lL]ock|created|updated|lastModified)/.test(f.label));
  }
  protected isEdited(f: Field) {
    const { record, mode } = this.panel();
    return mode === 'view' && JSON.stringify(getAt(record, f.path)) !== JSON.stringify(f.value);
  }
  protected set(f: Field, value: unknown) {
    this.store.change(setAt(this.panel().body, f.path, value));
  }
  protected type(f: Field, text: string) {
    if (f.value === HIDDEN && !text) return;
    try {
      const original = getAt(this.panel().record, f.path);
      this.set(f, parse(text, original === undefined || original === HIDDEN ? f.value : original));
      this.problems.update((p) => ({ ...p, [f.key]: '' }));
    } catch (error) {
      this.problems.update((p) => ({ ...p, [f.key]: (error as Error).message }));
    }
  }
  protected raw(text: string) {
    try {
      const value: unknown = JSON.parse(text);
      if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error();
      this.store.change(value as Json);
      this.problems.update((p) => ({ ...p, json: '' }));
    } catch {
      this.problems.update((p) => ({ ...p, json: 'This is not a valid JSON object, so it was not applied.' }));
    }
  }
  protected undo() {
    this.problems.set({});
    this.store.change(this.panel().record);
  }
  protected async review() {
    this.error.set(await this.store.review());
  }
  protected async retest() {
    this.error.set(await this.store.retest());
  }
  protected async studio() {
    if (this.creating()) {
      // Nothing to open yet: build it from samples, then send it to this flow.
      this.store.panel.set(null);
      this.store.place.set('studio');
      return;
    }
    if (this.edited() && !confirm('Open the live template in Transform? Your changes here are not included.')) return;
    this.error.set(await this.store.toStudio());
  }
  protected async confirm() {
    this.error.set(await this.store.confirm(this.panel().draft!));
  }
  @HostListener('document:keydown.escape')
  protected escape() {
    if (!this.store.busy()) this.close();
  }
  protected close() {
    const { mode, record, body } = this.panel();
    if ((mode === 'create' || changed(record, body)) && !confirm(mode === 'create' ? 'Close without creating this?' : 'Close and lose these changes?')) return;
    this.store.panel.set(null);
  }
}
