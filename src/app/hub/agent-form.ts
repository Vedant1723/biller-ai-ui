import { Component, computed, inject, input, output, signal } from '@angular/core';
import { agentOf, Json, Kind } from './hub-models';
import { TemplateSearch } from './template-search';
import { HubStore } from './hub-store';

interface Input {
  key: string;
  name: string;
  hint: string;
  optional?: boolean;
}
const NEW: Record<Kind, Input[]> = {
  biller: [{ key: 'code', name: 'Code', hint: 'acme-tz' }, { key: 'name', name: 'Name', hint: 'Acme Power' }, { key: 'categoryCode', name: 'Category', hint: 'ELECTRICITY' }, { key: 'routeId', name: 'Route', hint: 'acme-tz' }],
  route: [{ key: 'routeId', name: 'Route ID', hint: 'acme-tz' }, { key: 'uri', name: 'Partner address', hint: 'https://api.partner.com' }],
  passthrough: [{ key: 'name', name: 'Name', hint: 'acme-pay' }, { key: 'routeId', name: 'Route', hint: 'acme-tz' }, { key: 'domain', name: 'Partner address', hint: 'https://api.partner.com' }, { key: 'apiUrl', name: 'Path', hint: '/v1/pay' }],
  template: [{ key: 'flowName', name: 'Flow name', hint: 'acme-tz-ProcessTxn' }, { key: 'tenantId', name: 'Tenant ID', hint: '', optional: true }, { key: 'url', name: 'Address to call', hint: 'https://api.partner.com/pay' }],
};

/** Find or create a record without writing a sentence. */
@Component({
  selector: 'app-agent-form',
  imports: [TemplateSearch],
  template: `
    <div class="seg" role="radiogroup" aria-label="What to do">
      <button role="radio" [attr.aria-checked]="!creating()" (click)="creating.set(false)">Find</button>
      <button role="radio" [attr.aria-checked]="creating()" (click)="creating.set(true)">Create</button>
    </div>
    @if (kind() === 'template' && !creating()) { <app-template-search /> } @else {
    <form (submit)="$event.preventDefault(); submit($any($event.target))">
      <div class="fields" [class.pair]="inputs().length === 2 && inputs()[1].optional">
        @for (f of inputs(); track f.key) {
          <label [class.small]="f.optional">{{ f.name }}
            <input [name]="f.key" [placeholder]="f.optional && !f.hint ? store.opco() + ', if empty' : f.hint" autocomplete="off" spellcheck="false" [attr.maxlength]="f.key === 'tenantId' ? 20 : 200" [required]="!f.optional" [attr.list]="f.key === 'id' || f.key === 'flowName' ? 'known-' + kind() : null" />
          </label>
        }
      </div>
      <datalist [id]="'known-' + kind()">@for (r of known(); track r) { <option [value]="r"></option> }</datalist>
      <button class="primary" [disabled]="!!store.busy()">{{ creating() ? 'Prepare ' + agent().noun : kind() === 'passthrough' ? 'List them' : 'Find ' + agent().noun }}</button>
    </form>
    }
    @if (kind() === 'biller' && !creating()) { <button class="link" [disabled]="!!store.busy()" (click)="ask('list categories in ' + store.opco())">Browse categories instead</button> }
  `,
  styles: `
    :host { display: block; padding: 1.125rem 0 0; border-top: 1px solid var(--line); } form { display: grid; gap: .625rem; margin-top: .875rem; } .fields { display: grid; gap: .625rem; } .fields.pair { grid-template-columns: minmax(0, 1fr) 8.5rem; } label { display: grid; gap: .1875rem; font-size: .875rem; color: var(--soft); align-content: start; } label span { color: var(--muted); font-size: .75rem; margin-left: .375rem; } input { color: var(--ink); } .primary { justify-self: start; margin-top: .25rem; } .link { margin-top: .75rem; }
  `,
})
export class AgentForm {
  protected readonly store = inject(HubStore);
  readonly kind = input.required<Kind>();
  readonly done = output<void>();
  protected readonly creating = signal(false);
  protected readonly agent = computed(() => agentOf(this.kind()));
  protected readonly inputs = computed<Input[]>(() => {
    if (this.creating()) return NEW[this.kind()];
    const find: Input[] = [this.kind() === 'passthrough' ? { key: 'id', name: 'Route ID', hint: 'acme-tz' } : { key: 'id', name: { biller: 'Code', route: 'Route ID', template: 'Flow name', passthrough: '' }[this.kind()], hint: NEW[this.kind()][0].hint }];
    // A template is found by its flow name and tenant. The tenant is the country unless it is given.
    return this.kind() === 'template' ? [...find, { key: 'tenantId', name: 'Tenant ID', hint: '', optional: true }] : find;
  });
  /** Names this person opened before, for autocomplete. */
  protected readonly known = computed(() => {
    const kind = this.kind() === 'passthrough' ? 'route' : this.kind();
    return [...new Set(this.store.recent().filter((r) => r.kind === kind || (this.kind() === 'passthrough' && r.kind === 'passthrough')).map((r) => (r.kind === 'passthrough' ? r.params.routeId || '' : r.params.id)).filter(Boolean))];
  });

  protected ask(text: string) {
    this.done.emit();
    void this.store.ask(text);
  }
  protected submit(form: HTMLFormElement) {
    // Optional fields left empty keep their defaults.
    const values = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()]).filter(([, v]) => v)) as Json;
    if (this.creating()) {
      this.done.emit();
      return void this.store.startNew(this.kind(), values);
    }
    if (this.kind() === 'template') {
      // Read directly, so the tenant is exactly what was typed.
      this.done.emit();
      return void this.store.findTemplate(this.store.opco(), { id: String(values['id']), ...(values['tenantId'] ? { tenantId: String(values['tenantId']).toUpperCase() } : {}) });
    }
    const noun = this.kind() === 'passthrough' ? 'show pass-throughs on route' : `show ${this.agent().noun}`;
    this.ask(`${noun} "${values['id']}" in ${this.store.opco()}`);
  }
}
