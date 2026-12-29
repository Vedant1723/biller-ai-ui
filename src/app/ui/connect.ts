import { Component, computed, inject, input, linkedSignal, output } from '@angular/core';
import { show } from '../core/fields';
import { API_NAMES, apiOf } from '../core/labels';
import { Found, Json } from '../core/models';
import { Records } from '../core/records';

/** A new API of a biller: what it does, and what carries it, a template or a pass-through of its route. */
@Component({
  selector: 'app-connect',
  template: `
    <form (submit)="$event.preventDefault(); done()">
      <div><label for="c-api">What it does</label><select #api id="c-api" (change)="what.set(api.value)">@for (a of names; track a[0]) { <option [value]="a[0]" [selected]="a[0] === what()">{{ a[1] }}</option> }<option value="?" [selected]="what() === '?'">Something else</option></select></div>
      @if (what() === '?') { <div><label for="c-name">Name of the API</label><input #own id="c-name" class="mono" autocomplete="off" spellcheck="false" placeholder="MiniStatement" [value]="other()" (input)="other.set(own.value.trim())" /></div> }
      <div class="grow"><label for="c-by">Through</label><select #by id="c-by" (change)="through.set(by.value)">
        <option value="" [selected]="!through()">Choose one</option>
        @if (passes().length) { <optgroup label="Pass-throughs of its route">@for (p of passes(); track p.id) { <option [value]="'p' + p.id" [selected]="through() === 'p' + p.id">{{ p.name }}</option> }</optgroup> }
        @if (templates().length) { <optgroup label="Templates with its name">@for (t of templates(); track t.id) { <option [value]="'t' + t.id" [selected]="through() === 't' + t.id">{{ t.id }}</option> }</optgroup> }
        <option value="?" [selected]="through() === '?'">Another template</option>
        @if (routed()) { <option value="+" [selected]="through() === '+'">A new pass-through</option> }
      </select></div>
      @if (through() === '?') { <div class="grow"><label for="c-flow">Flow name of the template</label><input #flow id="c-flow" class="mono" autocomplete="off" spellcheck="false" [value]="named()" (input)="named.set(flow.value.trim())" /></div> }
      <div class="ends"><button class="btn main" [disabled]="!ready()">{{ through() === '+' ? 'Create it' : 'Connect it' }}</button><button type="button" class="btn plain" (click)="closed.emit()">Cancel</button></div>
    </form>
  `,
  styles: `
    form { display: flex; flex-wrap: wrap; align-items: end; gap: .75rem 1rem; padding: .875rem 1rem 1rem; border-radius: var(--round); background: var(--paper); } form > div { min-width: 12rem; } label { display: block; font-weight: 500; margin-bottom: .25rem; } select, input { width: 100%; } .ends { display: flex; gap: .25rem; min-width: 0; }
    @media (max-width: 720px) { form > div { width: 100%; } }
  `,
})
export class Connect {
  private readonly records = inject(Records);
  /** Templates of this country that have the code of the biller in their name. */
  readonly near = input.required<Found[]>();
  readonly closed = output<void>();
  protected readonly names = Object.entries(API_NAMES);
  private readonly rows = computed(() => (this.records.opened()!.sheets[0].body['apiMappings'] ?? []) as Json[]);
  /** What is not connected yet. */
  protected readonly passes = computed(() => this.records.opened()!.sheets.filter((s) => s.kind === 'passthrough' && !this.rows().some((m) => m['passthroughId'] === s.params.id)).map((s) => ({ id: s.params.id, name: show(s.body['name']) || s.params.id })));
  protected readonly templates = computed(() => this.near().filter((t) => !this.rows().some((m) => m['partnerFlowName'] === t.id)));
  protected readonly routed = computed(() => !!this.records.opened()!.sheets[0].body['routeId']);
  private readonly missing = computed(() => ['LookupDetails', 'ProcessTxn', 'TxnStatus'].find((api) => !this.rows().some((m) => m['apiName'] === api)) ?? 'ProcessTxn');
  protected readonly what = linkedSignal(() => this.missing());
  protected readonly other = linkedSignal({ source: this.what, computation: () => '' });
  /** The one whose name says that it does this. */
  protected readonly through = linkedSignal(() => {
    const what = this.what();
    const pass = this.passes().find((p) => apiOf(p.name) === what);
    const template = this.templates().find((t) => apiOf(t.id) === what);
    return pass ? 'p' + pass.id : template ? 't' + template.id : !this.passes().length && !this.templates().length && this.routed() ? '+' : '';
  });
  protected readonly named = linkedSignal({ source: this.through, computation: () => '' });
  protected readonly ready = computed(() => (this.what() !== '?' || !!this.other()) && !!this.through() && (this.through() !== '?' || !!this.named()));

  protected done() {
    if (!this.ready()) return;
    const [api, through] = [this.what() === '?' ? this.other() : this.what(), this.through()];
    this.closed.emit();
    if (through === '+') return void this.records.newPass(api);
    this.records.connect(api, through[0] === 'p' ? { passthroughId: through.slice(1) } : { partnerFlowName: through === '?' ? this.named() : through.slice(1) });
  }
}
