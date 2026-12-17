import { Component, computed, inject, input, output, signal } from '@angular/core';
import { agentOf, Json, Kind } from './hub-models';
import { HubStore } from './hub-store';

interface Input {
  key: string;
  name: string;
  hint: string;
}
const NEW: Record<Kind, Input[]> = {
  biller: [{ key: 'code', name: 'Code', hint: 'acme-tz' }, { key: 'name', name: 'Name', hint: 'Acme Power' }, { key: 'categoryCode', name: 'Category', hint: 'ELECTRICITY' }, { key: 'routeId', name: 'Route', hint: 'acme-tz' }],
  route: [{ key: 'routeId', name: 'Route ID', hint: 'acme-tz' }, { key: 'uri', name: 'Partner address', hint: 'https://api.partner.com' }],
  passthrough: [{ key: 'name', name: 'Name', hint: 'acme-pay' }, { key: 'routeId', name: 'Route', hint: 'acme-tz' }, { key: 'domain', name: 'Partner address', hint: 'https://api.partner.com' }, { key: 'apiUrl', name: 'Path', hint: '/v1/pay' }],
  template: [{ key: 'flowName', name: 'Flow name', hint: 'acme-tz-ProcessTxn' }, { key: 'url', name: 'Address to call', hint: 'https://api.partner.com/pay' }],
};

/** Find or create a record without writing a sentence. */
@Component({
  selector: 'app-agent-form',
  template: `
    <div class="seg" role="radiogroup" aria-label="What to do">
      <button role="radio" [attr.aria-checked]="!creating()" (click)="creating.set(false)">Find</button>
      <button role="radio" [attr.aria-checked]="creating()" (click)="creating.set(true)">Create</button>
    </div>
    <form (submit)="$event.preventDefault(); submit($any($event.target))">
      @for (f of inputs(); track f.key) {
        <label>{{ f.name }}<input [name]="f.key" [placeholder]="f.hint" autocomplete="off" spellcheck="false" maxlength="200" required /></label>
      }
      <button class="primary" [disabled]="!!store.busy()">{{ creating() ? 'Prepare ' + agent().noun : kind() === 'passthrough' ? 'List them' : 'Find ' + agent().noun }}</button>
    </form>
    @if (kind() === 'biller' && !creating()) { <button class="link" [disabled]="!!store.busy()" (click)="ask('list categories in ' + store.opco())">Browse categories instead</button> }
  `,
  styles: `
    :host { display: block; padding: 1rem; border-radius: 1rem; background: var(--side); } form { display: grid; gap: .625rem; margin-top: .875rem; } label { display: grid; gap: .1875rem; font-size: .875rem; color: var(--soft); } input { color: var(--ink); } .primary { justify-self: start; margin-top: .25rem; } .link { margin-top: .75rem; }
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
    return [this.kind() === 'passthrough' ? { key: 'id', name: 'Route ID', hint: 'acme-tz' } : { key: 'id', name: { biller: 'Code', route: 'Route ID', template: 'Flow name', passthrough: '' }[this.kind()], hint: NEW[this.kind()][0].hint }];
  });

  protected ask(text: string) {
    this.done.emit();
    void this.store.ask(text);
  }
  protected submit(form: HTMLFormElement) {
    const values = Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v).trim()])) as Json;
    if (this.creating()) {
      this.done.emit();
      return void this.store.startNew(this.kind(), values);
    }
    const noun = this.kind() === 'passthrough' ? 'show pass-throughs on route' : `show ${this.agent().noun}`;
    this.ask(`${noun} "${values['id']}" in ${this.store.opco()}`);
  }
}
