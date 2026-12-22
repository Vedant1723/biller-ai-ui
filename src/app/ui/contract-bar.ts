import { Component, computed, effect, inject, model, signal } from '@angular/core';
import { Api } from '../core/api';
import { Contract, ContractKind, FieldPreset, Payloads } from '../core/models';
import { Store } from '../core/store';
import { Icon } from './icon';

type Kind = Exclude<ContractKind, 'other'>;
const BAG: Record<Kind, string> = { lookup: 'customerParameters', payment: 'orderDetails' };
const LABEL: Record<Kind, string> = { lookup: 'Lookup', payment: 'Process transaction' };

/**
 * Says which organisation contract the payload is, and adds preset fields into its
 * customerParameters (lookup) or orderDetails (process transaction).
 */
@Component({
  selector: 'app-contract-bar',
  imports: [Icon],
  template: `
    @if (shown()) {
      <div class="bar">
        <span class="kind" [class.none]="!found()">{{ found() ? found()!.label : checking() ? 'Checking contract' : 'Contract not recognised' }}</span>
        @if (found(); as c) {
          <span class="bag" [title]="'Recognised from ' + c.signals.join(', ')">
            <code>{{ c.bag?.path }}</code>
            {{ !c.bag?.present ? 'is missing' : c.bag!.fields.length ? c.bag!.fields.join(', ') : 'is empty' }}
          </span>
        } @else if (!checking()) {
          <span class="pick">Add fields as
            @for (k of kinds; track k) { <button type="button" class="link" [class.on]="chosen() === k" (click)="chosen.set(k); toggle(true)">{{ label[k] }}</button> }
          </span>
        }
        <span class="grow"></span>
        @if (kind()) {
          <button type="button" class="chip" [attr.aria-expanded]="open()" (click)="toggle()"><app-icon name="plus" />Add {{ bag() }} fields</button>
        }
      </div>

      @if (open() && kind()) {
        <div class="panel">
          <input type="search" placeholder="Find a preset or field" aria-label="Find a preset or field" [value]="query()" (input)="query.set($any($event.target).value)" />
          @for (group of groups(); track group.name) {
            <h3>{{ group.name }}</h3>
            @for (p of group.items; track p.id) {
              <div class="row">
                <button type="button" class="use" [disabled]="busy()" (click)="add(p)">
                  <b>{{ p.name }}</b>
                  <span>{{ p.learned ? 'Used together in ' + p.uses + (p.live ? ' live template' : ' transformation') + (p.uses === 1 ? '' : 's') : names(p) }}</span>
                </button>
                @if (p.custom) { <button type="button" class="icon small" [attr.aria-label]="'Delete preset ' + p.name" (click)="remove(p)"><app-icon name="trash" /></button> }
              </div>
            }
          }
          @if (!groups().length) { <p class="muted">No preset matches “{{ query() }}”.</p> }

          @if (making()) {
            <form class="make" (submit)="$event.preventDefault(); save()">
              <label>Name <input [value]="name()" (input)="name.set($any($event.target).value)" maxlength="60" placeholder="Water account" /></label>
              <label>Fields <textarea rows="4" spellcheck="false" [value]="fields()" (input)="fields.set($any($event.target).value)"></textarea></label>
              <div class="acts"><button class="chip strong" [disabled]="busy() || !name().trim()">Save preset</button><button type="button" class="quiet" (click)="making.set(false)">Cancel</button></div>
            </form>
          } @else {
            <div class="acts">
              <button type="button" class="quiet" (click)="start()"><app-icon name="plus" />New preset{{ found()?.bag?.fields?.length ? ' from these ' + bag() : '' }}</button>
            </div>
          }
        </div>
      }
      @if (note()) { <p class="note" [class.bad]="failed()" aria-live="polite">{{ note() }}</p> }
    }
  `,
  styles: `
    :host { display: block; }
    .bar { display: flex; align-items: center; flex-wrap: wrap; gap: .5rem .75rem; margin-top: .625rem; padding: .5rem .75rem; border-radius: .75rem; background: var(--side); font-size: .875rem; }
    .kind { font-weight: 650; } .kind.none { font-weight: 500; color: var(--muted); }
    .bag { color: var(--soft); overflow-wrap: anywhere; } .bag code { font: var(--code); font-size: .8125rem; color: var(--ink); }
    .pick { color: var(--muted); display: inline-flex; gap: .5rem; flex-wrap: wrap; align-items: center; }
    .link { color: var(--accent, var(--ink)); text-decoration: underline; text-underline-offset: 2px; } .link.on { font-weight: 650; }
    .grow { flex: 1; }
    .panel { margin-top: .375rem; padding: .75rem; border: 1px solid var(--line); border-radius: .875rem; background: var(--paper); max-height: 24rem; overflow-y: auto; }
    .panel input[type=search] { width: 100%; }
    h3 { margin: .75rem 0 .25rem; font-size: .8125rem; font-weight: 500; color: var(--muted); }
    .row { display: flex; align-items: center; border-radius: .5rem; } .row:hover { background: var(--hover); }
    .use { flex: 1; min-width: 0; text-align: left; padding: .375rem .5rem; display: flex; flex-direction: column; }
    .use b { font-weight: 600; font-size: .875rem; } .use span { color: var(--muted); font-size: .8125rem; overflow-wrap: anywhere; }
    .make { display: grid; gap: .5rem; margin-top: .75rem; } .make label { display: grid; gap: .25rem; font-size: .875rem; font-weight: 600; }
    .make textarea { font: var(--code); }
    .acts { display: flex; gap: .5rem; align-items: center; margin-top: .5rem; }
    .muted { color: var(--muted); font-size: .875rem; margin: .5rem 0 0; }
    .note { margin: .375rem .25rem 0; font-size: .8125rem; color: var(--soft); } .note.bad { color: var(--bad); }
  `,
})
export class ContractBar {
  private readonly api = inject(Api);
  protected readonly store = inject(Store);
  readonly p = model.required<Payloads>();

  protected readonly kinds: Kind[] = ['lookup', 'payment'];
  protected readonly label = LABEL;
  protected readonly found = signal<Contract | null>(null);
  protected readonly checking = signal(false);
  protected readonly chosen = signal<Kind | null>(null);
  protected readonly open = signal(false);
  protected readonly query = signal('');
  protected readonly busy = signal(false);
  protected readonly note = signal('');
  protected readonly failed = signal(false);
  protected readonly making = signal(false);
  protected readonly name = signal('');
  protected readonly fields = signal('');

  /** The organisation's side: what a request starts from, what a response must become. */
  private readonly ours = computed(() => {
    const p = this.p();
    return p.direction === 'REQUEST' ? { pane: 'source' as const, text: p.source, format: p.sourceFormat } : { pane: 'target' as const, text: p.target, format: p.targetFormat };
  });
  protected readonly shown = computed(() => this.ours().format !== 'ISO' && this.ours().text.trim().length > 1);
  protected readonly kind = computed<Kind | null>(() => {
    const kind = this.found()?.kind;
    return kind && kind !== 'other' ? kind : this.chosen();
  });
  protected readonly bag = computed(() => (this.kind() ? BAG[this.kind()!] : ''));
  protected readonly groups = computed(() => {
    const kind = this.kind();
    const words = this.query().trim().toLowerCase();
    const mine = this.store.fieldPresets().filter((p) => p.kind === kind && (!words || (p.name + ' ' + Object.keys(p.fields).join(' ')).toLowerCase().includes(words)));
    return [
      { name: 'From your transformations', items: mine.filter((p) => p.learned && !p.live) },
      { name: 'From live templates', items: mine.filter((p) => p.live) },
      { name: 'Saved', items: mine.filter((p) => p.custom) },
      { name: 'Common', items: mine.filter((p) => !p.learned && !p.custom) },
    ].filter((g) => g.items.length);
  });

  constructor() {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let ticket = 0;
    effect(() => {
      const { text, format } = this.ours();
      clearTimeout(timer);
      if (format === 'ISO' || text.trim().length < 2) {
        this.found.set(null);
        return;
      }
      const mine = ++ticket;
      this.checking.set(true);
      timer = setTimeout(async () => {
        try {
          const [result] = (await this.api.classify([{ id: 'one', payload: text, format }])).items;
          if (mine !== ticket) return;
          this.found.set(result.kind === 'other' ? null : result);
          if (result.kind !== 'other') this.chosen.set(null);
        } catch {
          if (mine === ticket) this.found.set(null);
        } finally {
          if (mine === ticket) this.checking.set(false);
        }
      }, 450);
    });
  }

  protected toggle(open = !this.open()) {
    this.open.set(open);
    // What was learned changes with every transformation, so look again each time the list opens.
    if (open) void this.store.loadFieldPresets().catch(() => undefined);
  }

  protected names(p: FieldPreset) {
    return Object.keys(p.fields).join(', ');
  }

  protected async add(preset: FieldPreset) {
    const { pane, text, format } = this.ours();
    this.busy.set(true);
    this.failed.set(false);
    try {
      const done = await this.api.appendPreset(text, format, preset.kind, preset.fields);
      this.p.update((p) => ({ ...p, [pane]: done.payload }));
      const kept = done.kept.length ? ` ${done.kept.join(', ')} ${done.kept.length === 1 ? 'was' : 'were'} already there, so ${done.kept.length === 1 ? 'it keeps its value' : 'they keep their values'}.` : '';
      this.note.set(done.added.length ? `Added ${done.added.join(', ')} to ${done.path}.${kept}` : `Nothing to add: ${done.path} already has ${done.kept.join(', ')}.`);
      this.open.set(false);
    } catch (error) {
      this.failed.set(true);
      this.note.set((error as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  /** A new preset, started from the fields the payload already has in its bag. */
  protected start() {
    const bag = this.found()?.bag;
    let fields: Record<string, unknown> = { fieldName: 'example value' };
    if (bag?.fields.length && this.ours().format === 'JSON') {
      try {
        const root = JSON.parse(this.ours().text);
        const at = bag.path.split('.').reduce<unknown>((node, key) => (node && typeof node === 'object' ? (node as Record<string, unknown>)[key] : undefined), root.inputRequest ?? root);
        if (at && typeof at === 'object' && !Array.isArray(at)) fields = at as Record<string, unknown>;
      } catch {
        // Start from the example instead.
      }
    }
    this.fields.set(JSON.stringify(fields, null, 2));
    this.name.set('');
    this.making.set(true);
  }

  protected async save() {
    let fields: unknown;
    try {
      fields = JSON.parse(this.fields());
    } catch {
      this.failed.set(true);
      this.note.set('Fields must be a JSON object, such as { "user_id": "0788000000" }.');
      return;
    }
    this.busy.set(true);
    try {
      await this.store.saveFieldPreset({ name: this.name().trim(), kind: this.kind()!, fields: fields as Record<string, unknown> });
      this.failed.set(false);
      this.note.set(`Saved “${this.name().trim()}”. It is listed under Saved, for everyone using this service.`);
      this.making.set(false);
    } catch (error) {
      this.failed.set(true);
      this.note.set((error as Error).message);
    } finally {
      this.busy.set(false);
    }
  }

  protected async remove(preset: FieldPreset) {
    if (!confirm(`Delete the preset “${preset.name}”?`)) return;
    try {
      await this.store.saveFieldPreset({ action: 'delete', id: preset.id });
      this.note.set(`Deleted “${preset.name}”.`);
      this.failed.set(false);
    } catch (error) {
      this.failed.set(true);
      this.note.set((error as Error).message);
    }
  }
}
