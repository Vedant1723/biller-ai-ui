import { Component, computed, HostListener, inject, linkedSignal, signal } from '@angular/core';
import { Icon } from '../ui/icon';
import { Changes } from './changes';
import { TEMPLATE_FIELDS, TemplateEditor } from './template-editor';
import { nice } from './labels';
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
  imports: [Icon, Changes, TemplateEditor],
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
          <button role="radio" [attr.aria-checked]="!json()" (click)="json.set(false)">{{ isTemplate() ? 'Editor' : 'Fields' }}</button>
          <button role="radio" [attr.aria-checked]="json()" (click)="json.set(true)">JSON</button>
        </div>
        @if (isTemplate() && !json()) { <span class="grow"></span><button class="chip" [disabled]="!!store.busy()" (click)="studio()"><app-icon name="transform" />{{ creating() ? 'Build it in Transform' : 'Open in Transform' }}</button> }
        @if (!json() && !isTemplate() && count() > 12) { <input type="search" placeholder="Find a field" aria-label="Find a field" [value]="query()" (input)="query.set($any($event.target).value)" /> }
      </div>
      <div class="body">
        @if (isTemplate() && !json()) { <app-template-editor /> }
        @if (json()) {
          <textarea class="raw" aria-label="Record as JSON" spellcheck="false" [value]="text()" (change)="raw($any($event.target).value)"></textarea>
          @if (problems()['json']) { <p class="error" role="alert">{{ problems()['json'] }}</p> }
        } @else {
          @if (isTemplate()) { <h3 class="more">More settings</h3> }
          @for (g of shown(); track g.name + $index) {
            <details [open]="g.open && !isTemplate()">
              <summary>{{ g.name === 'Main' ? 'Main' : nice(g.name) }} <span>{{ g.fields.length }}</span></summary>
              @for (f of g.fields; track f.key) {
                <div class="field" [class.edited]="isEdited(f)">
                  <label [attr.for]="f.key" [title]="f.label">{{ nice(f.label) }}</label>
                  @if (locked(f)) {
                    <output [id]="f.key">{{ display(f) }}</output>
                  } @else if (isBoolean(f.value)) {
                    <button type="button" role="switch" [id]="f.key" [attr.aria-checked]="f.value" [attr.aria-label]="nice(f.label)" (click)="set(f, !f.value)"><i></i>{{ f.value ? 'On' : 'Off' }}</button>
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
    :host { --tone: var(--biller); display: flex; flex-direction: column; height: 100%; min-height: 0; background: var(--paper); box-shadow: inset 0 2px 0 var(--tone); } :host(.route) { --tone: var(--route); } :host(.passthrough) { --tone: var(--passthrough); } :host(.template) { --tone: var(--template); }
    header { display: flex; align-items: start; gap: .75rem; padding: 1.25rem 1.25rem .75rem 1.5rem; } header div { flex: 1; min-width: 0; } header p { margin: 0; color: var(--tone); font-weight: 600; font-size: .8125rem; }
    h2 { margin: .25rem 0 0; font-size: 1.25rem; font-weight: 650; font-stretch: 110%; letter-spacing: -.01em; line-height: 1.25; overflow-wrap: anywhere; }
    .tools { display: flex; gap: .75rem; align-items: center; padding: 0 1.5rem .75rem; } .tools input { flex: 1; }
    .body { flex: 1; overflow-y: auto; padding: 0 1.5rem 1.5rem; min-height: 0; display: flow-root; scrollbar-gutter: stable; }
    details { border-top: 1px solid var(--line); } summary { display: flex; align-items: baseline; gap: .5rem; padding: .75rem 0; font-weight: 600; cursor: pointer; overflow-wrap: anywhere; list-style: none; } summary::-webkit-details-marker { display: none; } summary::before { content: ''; width: .4375rem; height: .4375rem; flex: none; border-right: 1.5px solid var(--muted); border-bottom: 1.5px solid var(--muted); rotate: -45deg; translate: 0 -.0625rem; transition: rotate .15s; } details[open] > summary::before { rotate: 45deg; translate: 0 -.1875rem; } summary span { color: var(--muted); font-weight: 400; margin-left: .25rem; }
    .field { display: grid; grid-template-columns: minmax(7rem, 2fr) 3fr; gap: .125rem 1rem; align-items: center; padding: .125rem 0 .125rem .75rem; border-left: 2px solid transparent; } .field.edited { border-color: var(--tone); } .field:last-child { margin-bottom: .75rem; }
    .field label { color: var(--muted); font-size: .875rem; overflow-wrap: anywhere; }
    /* Values read as text and turn into fields on hover or focus. */
    .field input, .field textarea { width: 100%; background: transparent; border-color: transparent; padding: .375rem .5rem; margin-left: -.5rem; width: calc(100% + .5rem); }
    .field input:hover, .field textarea:hover { border-color: var(--line); background: var(--rail); } .field input:focus, .field textarea:focus { border-color: var(--source); background: var(--rail); }
    .field textarea { font: var(--code); resize: vertical; border-color: var(--line); background: var(--rail); } .field .error { grid-column: 2; }
    output { padding: .375rem 0; overflow-wrap: anywhere; color: var(--muted); }
    [role='switch'] { display: inline-flex; align-items: center; gap: .5rem; justify-self: start; padding: .3125rem 0; } [role='switch'] i { width: 2.125rem; height: 1.25rem; border-radius: 1rem; background: var(--active); position: relative; transition: background .15s; } [role='switch'] i::after { content: ''; position: absolute; width: .875rem; height: .875rem; border-radius: 50%; top: .1875rem; left: .1875rem; background: var(--soft); transition: translate .15s; } [role='switch'][aria-checked='true'] i { background: var(--tone); } [role='switch'][aria-checked='true'] i::after { translate: .875rem; background: var(--on-bright); }
    .raw { width: 100%; height: 100%; min-height: 20rem; font: var(--code); resize: none; }
    footer { display: flex; align-items: center; gap: .625rem; flex-wrap: wrap; padding: .875rem 1.5rem; border-top: 1px solid var(--line); background: var(--paper); } footer > p { flex: 1; margin: 0; color: var(--muted); font-size: .875rem; } footer .error { flex-basis: 100%; } .primary { margin-left: auto; }
    .error { margin: 0; color: var(--bad); font-size: .875rem; overflow-wrap: anywhere; }
    .note { display: flex; gap: .5rem; margin: 0 0 .75rem; padding: .625rem .75rem; border-radius: .5rem; border: 1px solid var(--warn-line); color: var(--ink); font-size: .9375rem; } .note app-icon { color: var(--warn); margin-top: .125rem; flex: none; width: 1rem; height: 1rem; } .note.bad { display: block; border-color: var(--bad-line); background: var(--bad-soft); } .note ul { margin: .25rem 0 0; padding-left: 1.125rem; } .lead { margin: 0 0 1rem; color: var(--soft); }
    :host(.template) .body { display: flex; flex-direction: column; } :host(.template) app-template-editor { flex: 1 0 auto; min-height: 30rem; } .more { margin: 1.75rem 0 .25rem; } .grow { flex: 1; } h3 { margin: 1.25rem 0 .5rem; font-size: .875rem; font-weight: 600; color: var(--muted); }
    @media (max-width: 480px) { .field { grid-template-columns: minmax(0, 1fr); } .field .error { grid-column: 1; } }
  `,
})
export class RecordPanel {
  protected readonly store = inject(HubStore);
  protected readonly hidden = HIDDEN;
  protected readonly panel = computed(() => this.store.panel()!);
  protected readonly agent = computed(() => agentOf(this.panel().kind));
  protected readonly creating = computed(() => this.panel().mode === 'create');
  protected readonly nice = nice;
  protected readonly isTemplate = computed(() => this.panel().kind === 'template');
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
    // The template editor shows its own fields; the rest are settings.
    const all = groups(this.panel().body).map((g) => (this.isTemplate() && g.name === 'Main' ? { ...g, name: 'Settings', fields: g.fields.filter((f) => !(f.path.length === 1 && TEMPLATE_FIELDS.has(f.label))) } : g)).filter((g) => g.fields.length);
    return all.map((g, i) => (i || g.name !== 'Main' ? g : { ...g, fields: [...g.fields].sort((a, b) => order(a) - order(b)) })).sort((a, b) => Number(b.name === 'Main') - Number(a.name === 'Main'));
  });
  protected readonly count = computed(() => this.all().reduce((sum, g) => sum + g.fields.length, 0));
  protected readonly shown = computed(() => {
    const find = this.query().trim().toLowerCase();
    return this.all()
      .map((g) => ({ ...g, open: !!find || g.name === 'Main' || g.fields.some((f) => this.isEdited(f)), fields: g.fields.filter((f) => !find || `${g.name} ${nice(g.name)} ${f.label} ${nice(f.label)} ${show(f.value)}`.toLowerCase().includes(find)) }))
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
