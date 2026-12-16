import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { Api } from '../core/api';
import { Preset, Scalar } from '../core/models';
import { asText, detect, pretty, problem } from '../core/payload';
import { Store } from '../core/store';
import { Icon } from './icon';

interface Form { id: string; name: string; keywords: string; request: string; response: string; field: string; success: string; failure: string }
const BLANK: Form = { id: '', name: '', keywords: '', request: '', response: '', field: '', success: 'SUCCESS', failure: 'FAILED' };

@Component({
  selector: 'app-presets-page',
  imports: [Icon],
  template: `
    <div class="inner">
      <h2>Your standard APIs</h2>
      <p>Save each format once. Every partner document is then matched to these automatically.</p>
      <div class="layout">
        <nav aria-label="Standard APIs">
          @for (p of store.presets(); track p.id) {
            <button [class.on]="p.id === id()" [attr.aria-current]="p.id === id() || null" (click)="id.set(p.id)">{{ p.name }}<small>{{ p.custom ? 'Your format' : 'Example format' }}</small></button>
          }
          <button [class.on]="id() === ''" (click)="id.set('')"><span class="add"><app-icon name="plus" />Add an API</span></button>
        </nav>
        <form (submit)="$event.preventDefault(); save()">
          @if (current(); as c) { @if (!c.custom) { <p class="tip"><app-icon name="alert" />This is a made-up example. Replace both samples with your real ones.</p> } }
          <div class="two">
            <label>Name<input maxlength="80" [value]="form().name" (input)="set({ name: $any($event.target).value })" placeholder="Process transaction" /></label>
            <label>Words partners use for it<input maxlength="500" [value]="form().keywords.split('|').join(', ')" (input)="set({ keywords: $any($event.target).value })" placeholder="payment, pay bill, vend" /></label>
          </div>
          <div class="two">
            @for (side of sides; track side.key) {
              <div><label [attr.for]="side.key">{{ side.name }}</label>
                <textarea [id]="side.key" spellcheck="false" [placeholder]="side.hint" [value]="form()[side.key]" (input)="change(side.key, $any($event.target).value)" (blur)="tidy(side.key)"></textarea>
                <p class="bad" aria-live="polite">{{ error(side.key) }}</p></div>
            }
          </div>
          <fieldset><legend>How your response reports the result</legend>
            <p>When set, the partner’s result code is turned into your own values.</p>
            <div class="three">
              <label>Field<select (change)="set({ field: $any($event.target).value })"><option value="" [selected]="!form().field">None</option>@for (f of fields(); track f) { <option [value]="f" [selected]="f === form().field">{{ f }}</option> }</select></label>
              @if (form().field) {
                <label>Success<input [value]="form().success" (input)="set({ success: $any($event.target).value })" /></label>
                <label>Failure<input [value]="form().failure" (input)="set({ failure: $any($event.target).value })" /></label>
              }
            </div>
          </fieldset>
          @if (message()) { <p [class.bad]="failed()" role="status">{{ message() }}</p> }
          <footer>
            @if (current()?.custom) { <button type="button" class="quiet" (click)="remove()"><app-icon name="trash" />{{ builtIn() ? 'Go back to the example' : 'Delete' }}</button> }
            <span class="grow"></span><button class="primary" [disabled]="!ok() || saving()">Save format</button>
          </footer>
        </form>
      </div>
    </div>
  `,
  styles: `
    :host { flex: 1; overflow-y: auto; } .inner { max-width: 66rem; margin: 0 auto; padding: .5rem 1.25rem 3rem; } h2 { font-size: 1.75rem; font-weight: 600; letter-spacing: -.025em; margin: 0; } .inner > p { color: var(--soft); margin: .25rem 0 1.5rem; }
    .layout { display: grid; grid-template-columns: 13rem minmax(0, 1fr); gap: 2rem; align-items: start; } nav { display: grid; gap: .125rem; } nav button { text-align: left; padding: .5rem .75rem; border-radius: .625rem; } nav button:hover { background: var(--hover); } nav .on { background: var(--active); font-weight: 600; } small { display: block; color: var(--muted); font-weight: 400; font-size: .8125rem; } .add { display: flex; gap: .375rem; align-items: center; }
    form { display: grid; gap: 1rem; min-width: 0; } .tip { display: flex; gap: .5rem; margin: 0; color: var(--soft); } .tip app-icon { color: var(--warn); }
    .two, .three { display: grid; grid-template-columns: 1fr 1fr; gap: 1rem; } .three { grid-template-columns: repeat(3, 1fr); } .two > *, .three > * { min-width: 0; } label { font-weight: 600; } label input, label select { display: block; width: 100%; margin-top: .25rem; font-weight: 400; }
    textarea { width: 100%; min-height: 17rem; margin-top: .25rem; font: var(--code); border-radius: .75rem; padding: .75rem; resize: vertical; } .bad { color: var(--bad); margin: 0; font-size: .875rem; min-height: 1.25rem; }
    fieldset { border: 0; margin: 0; padding: 0; } legend { font-weight: 600; padding: 0; } fieldset p { margin: 0 0 .5rem; color: var(--muted); font-size: .875rem; } footer { display: flex; }
    @media (max-width: 760px) { .layout, .two, .three { grid-template-columns: minmax(0, 1fr); } nav { display: flex; overflow-x: auto; } nav button { flex: none; } textarea { min-height: 11rem; } }
  `,
})
export class PresetsPage {
  protected readonly store = inject(Store);
  private readonly api = inject(Api);
  protected readonly sides = [
    { key: 'request' as const, name: 'Your request sample', hint: 'Paste a real request with made-up values' },
    { key: 'response' as const, name: 'Your response sample', hint: 'Paste a real response with made-up values' },
  ];
  protected readonly id = signal(this.store.presets()[0]?.id ?? '');
  protected readonly current = computed<Preset | null>(() => this.store.presets().find((p) => p.id === this.id()) ?? null);
  protected readonly form = linkedSignal<Form>(() => {
    const p = this.current();
    return p ? { id: p.id, name: p.name, keywords: p.keywords, request: asText(p.request), response: asText(p.response), field: p.status?.field ?? '', success: String(p.status?.success ?? 'SUCCESS'), failure: String(p.status?.failure ?? 'FAILED') } : { ...BLANK };
  });
  protected readonly message = linkedSignal({ source: this.id, computation: () => '' });
  protected readonly failed = signal(false);
  protected readonly saving = signal(false);

  protected readonly values = computed<Record<string, Scalar>>(() => {
    const found: Record<string, Scalar> = {};
    const walk = (value: unknown, path: string[]) => {
      if (value && typeof value === 'object') Object.entries(value).forEach(([k, v]) => walk(v, [...path, k]));
      else found[path.join('.')] = value as Scalar;
    };
    try {
      walk(JSON.parse(this.form().response), []);
    } catch {
      // XML or unfinished JSON: no field list yet.
    }
    return found;
  });
  protected readonly fields = computed(() => Object.keys(this.values()).filter((k) => !/\.\d+(\.|$)/.test(k)));
  protected readonly ok = computed(() => !!this.form().name.trim() && !!this.form().request.trim() && !!this.form().response.trim() && !this.error('request') && !this.error('response'));

  protected builtIn() {
    return ['LookupDetails', 'ProcessTxn', 'TxnStatus', 'CreateAccount', 'AccountStatus'].includes(this.id());
  }
  protected set(change: Partial<Form>) {
    this.form.update((f) => ({ ...f, ...change }));
    this.message.set('');
  }
  protected change(side: 'request' | 'response', text: string) {
    this.set({ [side]: text });
  }
  protected tidy(side: 'request' | 'response') {
    const text = this.form()[side];
    this.form.update((f) => ({ ...f, [side]: pretty(text, detect(text) === 'XML' ? 'XML' : 'JSON') }));
  }
  protected error(side: 'request' | 'response') {
    const text = this.form()[side];
    return problem(text, detect(text) === 'XML' ? 'XML' : 'JSON') ?? '';
  }
  protected async save() {
    if (!this.ok() || this.saving()) return;
    const f = this.form();
    const example = this.values()[f.field];
    const value = (text: string): Scalar => (typeof example === 'boolean' ? text === 'true' : typeof example === 'number' && Number.isFinite(Number(text)) ? Number(text) : text);
    await this.run(async () => {
      const before = new Set(this.store.presets().map((p) => p.id));
      const { presets } = await this.api.savePreset({ ...(f.id ? { id: f.id } : {}), name: f.name.trim(), keywords: f.keywords.split(/[,|]/).map((w) => w.trim().toLowerCase()).filter(Boolean).join('|'), request: f.request, response: f.response, status: f.field ? { field: f.field, success: value(f.success), failure: value(f.failure) } : null });
      this.store.presets.set(presets);
      this.id.set(f.id || (presets.find((p) => !before.has(p.id))?.id ?? ''));
      return 'Format saved. New partner documents will use it.';
    });
  }
  protected async remove() {
    if (!confirm(this.builtIn() ? 'Replace your saved format with the example?' : `Delete ${this.form().name}?`)) return;
    await this.run(async () => {
      const keep = this.builtIn();
      this.store.presets.set((await this.api.savePreset({ action: 'delete', id: this.id() })).presets);
      if (!keep) this.id.set(this.store.presets()[0]?.id ?? '');
      return keep ? 'The example format is back.' : 'Deleted.';
    });
  }
  private async run(task: () => Promise<string>) {
    this.saving.set(true);
    try {
      const text = await task();
      this.failed.set(false);
      this.message.set(text);
    } catch (error) {
      this.failed.set(true);
      this.message.set((error as Error).message);
    } finally {
      this.saving.set(false);
    }
  }
}
