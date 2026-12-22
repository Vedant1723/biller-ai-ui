import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { leaves } from '../core/fields';
import { Preset, Scalar } from '../core/models';
import { prettyJson } from '../core/text';
import { Code } from './code';
import { Icon } from './icon';

interface Form { id: string; name: string; keywords: string; request: string; response: string; field: string; success: string; failure: string }
const BLANK: Form = { id: '', name: '', keywords: '', request: '', response: '', field: '', success: 'SUCCESS', failure: 'FAILED' };
const BUILT_IN = ['LookupDetails', 'ProcessTxn', 'TxnStatus', 'CreateAccount', 'AccountStatus'];
const text = (payload: unknown) => (typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2));

/** What we send and get back ourselves, per API. Every partner is filled from these. */
@Component({
  selector: 'app-standards',
  imports: [Code, Icon],
  template: `
    <div class="tabs" role="tablist" aria-label="Our APIs">
      @for (p of presets(); track p.id) { <button role="tab" [attr.aria-selected]="p.id === id()" (click)="id.set(p.id)">{{ p.name }}</button> }
      <button role="tab" [attr.aria-selected]="!id()" (click)="id.set('')"><app-icon name="plus" />Add one</button>
    </div>
    <form (submit)="$event.preventDefault(); save()">
      <div class="row">
        <label>Name<input maxlength="80" [value]="form().name" placeholder="Process transaction" (input)="set({ name: $any($event.target).value })" /></label>
        <label class="grow">Words partners use for it<input maxlength="500" [value]="form().keywords.split('|').join(', ')" placeholder="payment, pay bill, vend" (input)="set({ keywords: $any($event.target).value })" /></label>
      </div>
      <div class="two">
        <div><h3>Our request</h3><app-code class="card" [text]="form().request" [editable]="true" direction="RESPONSE" label="Our request" (typed)="set({ request: $event })" />@if (fault(form().request)) { <p class="bad">{{ fault(form().request) }}</p> }</div>
        <div><h3>Our response</h3><app-code class="card" [text]="form().response" [editable]="true" direction="RESPONSE" label="Our response" (typed)="set({ response: $event })" />@if (fault(form().response)) { <p class="bad">{{ fault(form().response) }}</p> }</div>
      </div>
      <div class="row result">
        <label>The result is in<select (change)="set({ field: $any($event.target).value })"><option value="">no field</option>@for (f of fields(); track f) { <option [value]="f" [selected]="f === form().field">{{ f }}</option> }</select></label>
        @if (form().field) { <label>When it worked<input class="mono" [value]="form().success" (input)="set({ success: $any($event.target).value })" /></label><label>When it did not<input class="mono" [value]="form().failure" (input)="set({ failure: $any($event.target).value })" /></label> }
        <span class="grow"></span>
        @if (current()?.custom) { <button type="button" class="btn plain" (click)="remove()">{{ builtIn() ? 'Go back to the original' : 'Delete' }}</button> }
        <button class="btn main" [disabled]="!ok()">Save</button>
      </div>
    </form>
  `,
  styles: `
    :host { display: grid; gap: 1rem; } .tabs { justify-self: start; flex-wrap: wrap; } .tabs app-icon { width: 1rem; height: 1rem; } form { display: grid; gap: 1rem; } .row { display: flex; flex-wrap: wrap; gap: 1rem; align-items: end; } label { display: grid; gap: .25rem; font-weight: 560; } label :is(input, select) { font-weight: 400; } .result input { width: 9rem; }
    .two { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; } .two > div { min-width: 0; } h3 { margin-bottom: .375rem; } app-code { height: 24rem; } .bad { color: var(--bad); font-size: .875rem; margin-top: .375rem; }
    @media (max-width: 720px) { .two { grid-template-columns: 1fr; } app-code { height: 16rem; } }
  `,
})
export class Standards {
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  protected readonly presets = signal<Preset[]>([]);
  protected readonly id = linkedSignal(() => this.presets()[0]?.id ?? '');
  protected readonly current = computed(() => this.presets().find((p) => p.id === this.id()) ?? null);
  protected readonly form = linkedSignal<Form>(() => {
    const p = this.current();
    return p ? { id: p.id, name: p.name, keywords: p.keywords, request: text(p.request), response: text(p.response), field: p.status?.field ?? '', success: String(p.status?.success ?? 'SUCCESS'), failure: String(p.status?.failure ?? 'FAILED') } : { ...BLANK };
  });
  private readonly values = computed<Record<string, Scalar>>(() => {
    try {
      return Object.fromEntries(leaves(JSON.parse(this.form().response)).map((l) => [l.path.join('.'), l.value as Scalar]));
    } catch {
      return {};
    }
  });
  protected readonly fields = computed(() => Object.keys(this.values()).filter((k) => !/\.\d+(\.|$)/.test(k)));
  protected readonly ok = computed(() => !!this.form().name.trim() && !!this.form().request.trim() && !!this.form().response.trim() && !this.fault(this.form().request) && !this.fault(this.form().response) && !this.desk.busy());

  constructor() {
    void this.desk.run('Reading our APIs', () => this.api.presets()).then((all) => all && this.presets.set(all));
  }
  protected builtIn() {
    return BUILT_IN.includes(this.id());
  }
  protected set(change: Partial<Form>) {
    this.form.update((f) => ({ ...f, ...change }));
  }
  protected fault(said: string) {
    if (!said.trim() || said.trimStart().startsWith('<')) return '';
    try {
      JSON.parse(said);
      return '';
    } catch {
      return 'This is not valid JSON yet.';
    }
  }
  protected async save() {
    if (!this.ok()) return;
    const f = this.form();
    const example = this.values()[f.field];
    const value = (said: string): Scalar => (typeof example === 'boolean' ? said === 'true' : typeof example === 'number' && Number.isFinite(Number(said)) ? Number(said) : said);
    const tidy = (said: string) => (said.trimStart().startsWith('<') ? said : prettyJson(said));
    const before = new Set(this.presets().map((p) => p.id));
    const all = await this.desk.run('Saving', () => this.api.savePreset({ ...(f.id ? { id: f.id } : {}), name: f.name.trim(), keywords: f.keywords.split(/[,|]/).map((w) => w.trim().toLowerCase()).filter(Boolean).join('|'), request: tidy(f.request), response: tidy(f.response), status: f.field ? { field: f.field, success: value(f.success), failure: value(f.failure) } : null }));
    if (!all) return;
    this.presets.set(all);
    this.id.set(f.id || (all.find((p) => !before.has(p.id))?.id ?? all[0].id));
    this.desk.say(`${f.name.trim()} is saved. New partners are filled from it.`);
  }
  protected async remove() {
    const id = this.id();
    const was = this.current()!;
    const all = await this.desk.run('Changing', () => this.api.savePreset({ action: 'delete', id }));
    if (!all) return;
    this.presets.set(all);
    this.id.set(all.some((p) => p.id === id) ? id : (all[0]?.id ?? ''));
    this.desk.say(BUILT_IN.includes(id) ? 'The original is back.' : `${was.name} is deleted.`, 'info', {
      name: 'Undo',
      run: () => void this.desk.run('Bringing it back', () => this.api.savePreset({ ...(BUILT_IN.includes(id) ? { id } : {}), name: was.name, keywords: was.keywords, request: was.request, response: was.response, status: was.status })).then((back) => back && this.presets.set(back)),
    });
  }
}
