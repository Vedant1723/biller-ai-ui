import { Component, computed, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Conversation, Operation, Side } from '../core/models';
import { asText, fieldLabel, shortLabels } from '../core/payload';
import { Store } from '../core/store';
import { save, zip } from '../core/zip';
import { Code } from './code';
import { Icon } from './icon';

type State = 'approved' | 'ready' | 'attention' | 'untested' | 'failed';
interface Row {
  side: Side;
  chat: Conversation;
  state: State;
  words: string;
  fields: number;
  checks: number;
  tests: string;
  unsure: { source: string; target: string }[];
}

@Component({
  selector: 'app-partner-page',
  imports: [Icon, Code],
  template: `
    <div class="inner">
      <header>
        <div>
          <input class="name" aria-label="Partner name" maxlength="60" [value]="partner().partner" (change)="rename($any($event.target).value)" />
          <p>{{ partner().operations.length }} {{ partner().operations.length === 1 ? 'API' : 'APIs' }} found in {{ partner().filename }}</p>
        </div>
        <button class="icon" [attr.aria-label]="'Delete ' + partner().partner" (click)="remove()"><app-icon name="trash" /></button>
      </header>
      @for (w of partner().warnings; track w) { <p class="warn"><app-icon name="alert" />{{ w }}</p> }
      @if (partner().leftOut?.length) {
        <p class="left">Not about the APIs, so left out: {{ partner().leftOut!.join(', ') }}.</p>
      }
      @if (questions(); as q) {
        <p class="tip"><app-icon name="alert" /><span>{{ q }} Nothing in the document answers {{ q.startsWith('1 ') ? 'it' : 'them' }}, so those fields are left for you to pick instead of being guessed.</span></p>
      }
      @if (examples()) {
        <p class="tip"><app-icon name="book" /><span>Your standard APIs still use example formats, so these results will not match your real payloads. <button class="link" (click)="store.go('presets')">Add your real formats</button> once, and every partner uses them.</span></p>
      }

      <ul>
        @for (o of partner().operations; track o.id) {
          <li [class.off]="!o.selected && !o.state">
            <div class="top">
              <input type="checkbox" [id]="o.id" [checked]="!!o.selected" [disabled]="!o.preset || !!store.busy()" (change)="set(o, { selected: $any($event.target).checked })" [attr.aria-label]="'Build ' + o.name" />
              <div class="what">
                <label [attr.for]="o.id">{{ o.name }}</label>
                <span>{{ describe(o) }}</span>
              </div>
              <div class="from">
                <label [attr.for]="o.id + '-preset'">Our API</label>
                <select [id]="o.id + '-preset'" [disabled]="!!store.busy()" (change)="choose(o, $any($event.target).value)">
                  <option value="" [selected]="!o.preset">Choose</option>
                  @for (p of store.presets(); track p.id) { <option [value]="p.id" [selected]="p.id === o.preset">{{ p.name }}</option> }
                </select>
              </div>
              <button class="icon small" [attr.aria-expanded]="open() === o.id" [attr.aria-label]="'Show samples of ' + o.name" (click)="open.set(open() === o.id ? '' : o.id)"><app-icon name="chevron" [style.rotate]="open() === o.id ? '180deg' : '0deg'" /></button>
            </div>

            @if (o.plan; as plan) {
              <p class="why"><span class="kind">{{ plan.category === 'LOOKUP' ? 'Lookup' : 'Process transaction' }}</span><q>{{ plan.evidence }}</q></p>
              @if (o.planPreset && o.preset !== o.planPreset) { <p class="note">You chose another standard API, so fields are matched again instead of following the plan.</p> }
            } @else if (o.skipped; as s) {
              <p class="why skipped"><span class="kind">{{ s.category === 'OTHER' ? 'Other' : 'Uncertain' }}</span>{{ s.reason }} Choose one of your APIs to build it anyway.</p>
            }
            @if (o.review?.length) {
              <ul class="questions" [attr.aria-label]="'Questions about ' + o.name">
                @for (r of o.review; track $index) { <li [class.must]="r.blocking">@if (r.blocking) {<b>Needs an answer</b>}{{ r.question }}</li> }
              </ul>
            }
            @if (o.state === 'working') { <p class="working" role="status"><i></i>Mapping, checking and testing</p> }
            @if (o.error) { <p class="bad">{{ o.error }}</p> }
            @for (r of rows(o); track r.side) {
              <button class="result" [class]="r.state" (click)="store.open(r.chat.id)">
                <app-icon [name]="r.state === 'approved' || r.state === 'ready' ? 'check' : 'alert'" />
                <span class="side">{{ r.side === 'request' ? 'Request' : 'Response' }}</span>
                <span class="state">{{ r.words }}</span>
                <span class="facts">{{ r.fields }} {{ r.fields === 1 ? 'field' : 'fields' }}, {{ r.checks }} {{ r.checks === 1 ? 'check' : 'checks' }}{{ r.tests }}</span>
                <span class="go">Open</span>
              </button>
            }
            @for (p of problems(o); track p) { <p class="bad">{{ p }}</p> }

            @if (open() === o.id) {
              <div class="detail">
                @for (w of o.warnings; track w) { <p class="warn"><app-icon name="alert" />{{ w }}</p> }
                @if (o.headers.length) { <p>Headers the partner expects: {{ headers(o) }}. Your connector sends these; they are not part of the template.</p> }
                @for (group of samples(o); track group.name) {
                  <h3>{{ group.name }}</h3>
                  <div class="samples">@for (s of group.items; track s.name) { <div><h4>{{ s.name }}</h4><app-code [text]="text(s.payload)" /></div> }</div>
                }
              </div>
            }
          </li>
        }
      </ul>
    </div>

    <div class="bar">
      <div class="inner">
        @if (store.busy(); as label) {
          <span role="status">{{ label }}</span>
        } @else if (chosen().length) {
          <span>{{ chosen().length }} {{ chosen().length === 1 ? 'API' : 'APIs' }} selected</span>
          <button class="primary big" (click)="store.build(partner().id)">Build {{ chosen().length > 1 ? 'all ' + chosen().length : 'it' }}</button>
        } @else if (all().length) {
          <span>{{ summary() }}</span>
          <button class="quiet" (click)="download()"><app-icon name="download" />Download templates</button>
          @if (ready().length) { <button class="primary big" (click)="review()">Review and approve {{ ready().length }}</button> }
        } @else {
          <span>Choose which of your APIs each one matches, then build.</span>
        }
      </div>
    </div>

    <dialog #dialog aria-labelledby="review-title">
      <form (submit)="$event.preventDefault(); approve()">
        <h2 id="review-title" tabindex="-1" autofocus>Approve {{ ready().length }} transformations</h2>
        <p>Each one rendered the document’s own sample correctly. Approving saves them and teaches the model these field names.</p>
        @if (examples()) { <p class="warn"><app-icon name="alert" />These use example formats, not your real APIs. Approving teaches the shared model field names that may not be yours. Add your real formats first, unless you are only trying it out.</p> }
        @if (unsure().length) {
          <h3>Check these matches</h3>
          <p class="small">The names differ, so make sure they mean the same thing.</p>
          <table>
            <thead><tr><th>Source</th><th>Target</th><th>Used in</th></tr></thead>
            <tbody>@for (u of unsure(); track $index) { <tr><td class="s">{{ u.source }}</td><td class="t">{{ u.target }}</td><td>{{ u.api }}</td></tr> }</tbody>
          </table>
        }
        <label><input type="checkbox" [checked]="clean()" (change)="clean.set($any($event.target).checked)" />{{ unsure().length ? 'I checked these matches, and the' : 'The' }} samples contain no real customer data</label>
        <footer><button type="button" class="quiet" (click)="dialog.close()">Cancel</button><button class="primary" [disabled]="!clean()">Approve {{ ready().length }}</button></footer>
      </form>
    </dialog>
  `,
  styles: `
    :host { flex: 1; display: flex; flex-direction: column; min-height: 0; } :host > .inner { flex: 1; overflow-y: auto; } .inner { width: 100%; max-width: 60rem; margin: 0 auto; padding: .5rem 1.25rem 2rem; }
    header { display: flex; align-items: flex-start; gap: .5rem; } header > div { flex: 1; min-width: 0; } header p { margin: 0; color: var(--soft); overflow-wrap: anywhere; }
    .name { border-color: transparent; background: none; font-size: 1.625rem; font-weight: 620; font-stretch: 112%; letter-spacing: -.025em; padding: 0 .5rem; margin-left: -.5rem; width: 100%; } .name:hover { border-color: var(--line); }
    .tip, .warn { display: flex; gap: .625rem; margin: 1rem 0 0; padding: .75rem .875rem; border-radius: .875rem; background: var(--side); color: var(--soft); } .tip app-icon { color: var(--source); } .warn app-icon { color: var(--warn); } .tip app-icon, .warn app-icon { margin-top: .125rem; }
    ul { list-style: none; margin: 1.25rem 0 0; padding: 0; } li { padding: 1rem 0; border-top: 1px solid var(--line); } li.off .what { opacity: .65; }
    .left { margin: 0 0 1rem; color: var(--muted); font-size: .875rem; overflow-wrap: anywhere; }
    .why { margin: .5rem 0 0 1.875rem; color: var(--soft); font-size: .9375rem; display: flex; gap: .625rem; align-items: baseline; flex-wrap: wrap; }
    .why q { font-style: italic; } .why q::before { content: '“'; } .why q::after { content: '”'; }
    .kind { flex: none; font-size: .75rem; font-weight: 600; padding: .0625rem .4375rem; border-radius: .375rem; background: var(--side); color: var(--ink); border: 1px solid var(--line); }
    .skipped { color: var(--muted); } .note { margin: .375rem 0 0 1.875rem; color: var(--muted); font-size: .875rem; }
    .questions { list-style: none; margin: .5rem 0 0 1.875rem; padding: 0; display: grid; gap: .25rem; }
    .questions li { border: 0; padding: .375rem .625rem; border-radius: .5rem; background: var(--side); color: var(--soft); font-size: .875rem; overflow-wrap: anywhere; }
    .questions li.must { background: var(--warn-soft); color: var(--ink); } .questions b { display: block; color: var(--warn); font-size: .75rem; font-weight: 650; }
    .top { display: flex; align-items: center; gap: .875rem; } .what { flex: 1; min-width: 0; } .what label { display: block; font-weight: 600; font-size: 1.0625rem; } .what span { color: var(--muted); font-size: .875rem; overflow-wrap: anywhere; }
    .from { display: flex; align-items: center; gap: .5rem; } .from label { color: var(--muted); font-size: .875rem; white-space: nowrap; } .from select { max-width: 13rem; }
    .result { display: flex; align-items: center; gap: .75rem; width: calc(100% - 1.875rem); margin: .625rem 0 0 1.875rem; padding: .625rem .875rem; border-radius: .75rem; background: var(--side); text-align: left; } .result:hover { background: var(--hover); } .result + .result { margin-top: .375rem; }
    .result app-icon { color: var(--warn); } .ready app-icon, .approved app-icon { color: var(--good); } .failed app-icon { color: var(--bad); }
    .side { font-weight: 600; width: 5rem; } .state { flex: 1; } .facts { color: var(--muted); font-size: .875rem; } .go { color: var(--source); font-weight: 600; }
    .working { display: flex; align-items: center; gap: .625rem; margin: .625rem 0 0 1.875rem; color: var(--soft); } .working i { width: .875rem; height: .875rem; border-radius: 50%; border: 2px solid var(--line); border-top-color: var(--source); animation: spin .8s linear infinite; } @keyframes spin { to { rotate: 1turn; } } @media (prefers-reduced-motion: reduce) { .working i { animation: none; } }
    .bad { color: var(--bad); margin: .5rem 0 0 1.875rem; overflow-wrap: anywhere; }
    .detail { margin: .75rem 0 0 1.875rem; color: var(--soft); } .samples { display: grid; grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr)); gap: .625rem; margin-top: .75rem; } .samples app-code { background: var(--side); border-radius: .75rem; max-height: 20rem; overflow: auto; } h3 { font-size: .9375rem; margin: 1rem 0 0; color: var(--ink); } h4 { font-size: .875rem; font-weight: 500; margin: 0 0 .375rem; }
    .bar { border-top: 1px solid var(--line); background: var(--paper); } .bar .inner { display: flex; align-items: center; gap: .5rem; padding-block: .75rem; min-height: 4rem; } .bar span { flex: 1; color: var(--soft); } .big { padding: .625rem 1.25rem; font-size: 1rem; }
    dialog { border: 1px solid var(--line); border-radius: 1.25rem; padding: 1.5rem; width: min(40rem, calc(100vw - 2rem)); max-height: calc(100dvh - 2rem); background: var(--paper); color: var(--ink); } dialog::backdrop { background: var(--backdrop); } h2 { margin: 0; font-size: 1.25rem; } dialog p { color: var(--soft); margin: .5rem 0 1rem; } dialog .small { margin: 0 0 .5rem; font-size: .875rem; }
    h2:focus { outline: none; } dialog .warn { margin: 0 0 1rem; }
    table { width: 100%; border-collapse: collapse; } th { text-align: left; font-weight: 500; color: var(--muted); font-size: .875rem; } th, td { padding: .375rem .75rem .375rem 0; border-bottom: 1px solid var(--line); overflow-wrap: anywhere; vertical-align: top; } .s { color: var(--source); } .t { color: var(--target); }
    dialog label { display: flex; gap: .625rem; align-items: flex-start; margin: 1.25rem 0; } dialog label input { margin-top: .25rem; } footer { display: flex; justify-content: flex-end; gap: .5rem; }
    @media (max-width: 640px) { th:last-child, td:last-child { display: none; } .top { flex-wrap: wrap; } .what { flex-basis: 60%; } .from { order: 4; width: 100%; padding-left: 1.875rem; } .from select { flex: 1; max-width: none; } .result { flex-wrap: wrap; gap: .25rem .625rem; margin-left: 0; width: 100%; } .side { width: auto; } .facts { flex-basis: 100%; padding-left: 1.75rem; } .go { display: none; } .detail, .bad, .working, .why, .questions, .note { margin-left: 0; } .bar .inner { flex-wrap: wrap; } .bar span { flex-basis: 100%; } .big { flex: 1; } }
  `,
})
export class PartnerPage {
  protected readonly store = inject(Store);
  protected readonly open = signal('');
  protected readonly clean = signal(false);
  protected readonly text = asText;
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  protected readonly partner = computed(() => this.store.partner()!);
  protected readonly questions = computed(() => {
    const count = this.partner().operations.reduce((n, o) => n + (o.review ?? []).filter((r) => r.blocking).length, 0);
    return count ? `${count} ${count === 1 ? 'question needs' : 'questions need'} an answer.` : '';
  });
  protected readonly chosen = computed(() => this.partner().operations.filter((o) => o.selected && o.preset));
  protected readonly examples = computed(() => this.partner().operations.filter((o) => o.preset && (o.selected || o.state === 'done')).some((o) => this.store.presets().find((p) => p.id === o.preset)?.custom === false));
  protected readonly all = computed(() => this.partner().operations.flatMap((o) => this.rows(o).map((r) => ({ ...r, api: o.name }))));
  protected readonly ready = computed(() => this.all().filter((r) => r.state === 'ready'));
  /** Each distinct match once, however many APIs use it. */
  protected readonly unsure = computed(() => {
    const found = new Map<string, { source: string; target: string; places: string[] }>();
    for (const row of this.ready())
      for (const u of row.unsure) {
        const key = u.source + '>' + u.target;
        const entry = found.get(key) ?? { ...u, places: [] };
        entry.places.push(`${row.api} ${row.side}`);
        found.set(key, entry);
      }
    return [...found.values()].map((u) => ({ ...u, api: u.places.length > 1 ? `${u.places.length} transformations` : u.places[0] }));
  });
  protected readonly summary = computed(() => {
    const count = (...states: State[]) => this.all().filter((r) => states.includes(r.state)).length;
    const parts = [
      [count('approved'), 'approved'],
      [count('ready'), 'ready to approve'],
      [count('attention', 'failed'), 'to fix'],
      [count('untested'), 'not tested'],
    ].filter(([n]) => n);
    return parts.map(([n, words]) => `${n} ${words}`).join(', ');
  });

  protected rows(operation: Operation): Row[] {
    return (['request', 'response'] as const).flatMap((side) => {
      const chat = this.store.chats().find((c) => c.id === operation.chats?.[side]);
      const version = chat?.versions.find((v) => v.number === chat.current);
      if (!chat || !version) return [];
      const ruled = new Set(version.rules.conditions.map((c) => c.target));
      const missing = version.rows.filter((r) => !r.source_field && !ruled.has(r.target_field)).map((r) => r.target_field);
      const names = new Map(shortLabels(version.targetFields, version.payloads.targetFormat).map((l, i) => [version.targetFields[i], l]));
      const good = version.runs.filter((r) => r.ok ?? r.result.passed).length;
      const total = version.runs.length;
      const state: State = version.approved ? 'approved' : missing.length ? 'attention' : !total ? 'untested' : good < total ? 'failed' : 'ready';
      const words = {
        approved: 'Approved',
        ready: 'Ready to approve',
        attention: `Decide ${missing.length === 1 ? names.get(missing[0]) : missing.length + ' fields'}`,
        untested: 'Not tested',
        failed: `${total - good} ${total - good === 1 ? 'test needs' : 'tests need'} a look`,
      }[state];
      const unsure = version.rows
        .filter((r) => r.source_field && r.confidence < 0.95 && !ruled.has(r.target_field))
        .map((r) => ({ source: fieldLabel(r.source_field), target: names.get(r.target_field) ?? r.target_field }));
      // Blank-when-missing safeguards are not checks the partner asked for.
      const checks = version.rules.validations.filter((v) => v.on_failure !== 'fallback').length + version.rules.conditions.length;
      return [{ side, chat, state, words, unsure, fields: version.targetFields.length, checks, tests: total ? `, ${good} of ${total} tests as expected` : '' }];
    });
  }

  protected describe(o: Operation) {
    const found = [o.request && 'request', o.response && 'response', o.errorResponse && 'failure'].filter(Boolean).join(', ');
    const rules = (o.request?.fields?.length ?? 0) + (o.response?.fields?.length ?? 0);
    return [o.method, `Found: ${found}`, rules && `${rules} field rules`, o.page && `page ${o.page}`, o.warnings.length && `${o.warnings.length} ${o.warnings.length === 1 ? 'note' : 'notes'}`].filter(Boolean).join(', ').replace(/^([A-Z]+), Found/, '$1, found');
  }
  /** The four payloads, with ours taken from the standard API chosen for this operation. */
  protected samples(o: Operation) {
    const ours = this.store.presets().find((p) => p.id === o.preset);
    return [
      { name: 'Request', items: [{ name: 'Source request', payload: ours?.request }, { name: 'Target request', payload: o.request?.payload }] },
      { name: 'Response', items: [{ name: 'Source response', payload: o.response?.payload }, { name: 'Target response', payload: ours?.response }, { name: 'Failed response', payload: o.errorResponse?.payload }] },
    ]
      .map((g) => ({ ...g, items: g.items.filter((s) => s.payload !== undefined && s.payload !== null) }))
      .filter((g) => g.items.length);
  }
  protected headers(o: Operation) {
    return o.headers.map((h) => h.name).join(', ');
  }
  protected problems(o: Operation) {
    return Object.entries(o.problems ?? {}).map(([side, text]) => `The ${side} was not built: ${text}`);
  }
  protected set(o: Operation, change: Partial<Operation>) {
    this.store.patchOperation(this.partner().id, o.id, change);
  }
  protected choose(o: Operation, preset: string) {
    this.set(o, { preset: preset || null, selected: !!preset });
  }
  protected rename(name: string) {
    if (name.trim()) this.store.patchPartner(this.partner().id, { partner: name.trim() });
  }
  protected remove() {
    if (confirm(`Delete ${this.partner().partner} and its transformations from this browser? Approved mappings stay in the service.`)) this.store.removePartner(this.partner().id);
  }
  protected review() {
    this.clean.set(false);
    this.dialog().nativeElement.showModal();
  }
  protected async approve() {
    const ids = this.ready().map((r) => r.chat.id);
    this.dialog().nativeElement.close();
    await this.store.approveAll(ids);
  }
  protected download() {
    const slug = (text: string) => text.replace(/[^\w-]+/g, '-').replace(/^-|-$/g, '').toLowerCase();
    const files = this.all().map((r) => ({ name: `${slug(r.api)}-${r.side}.ftl`, text: r.chat.versions.find((v) => v.number === r.chat.current)!.template }));
    const seen = new Set<string>();
    for (const file of files) {
      for (let n = 2; seen.has(file.name); n++) file.name = file.name.replace(/(-\d+)?\.ftl$/, `-${n}.ftl`);
      seen.add(file.name);
    }
    save(zip(files), `${slug(this.partner().partner)}-templates.zip`);
  }
}
