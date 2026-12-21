import { Component, computed, input, model, signal } from '@angular/core';
import { Format, Payloads } from '../core/models';
import { detect, extraProblem, pretty, problem, progress, sideNames } from '../core/payload';
import { ContractBar } from './contract-bar';
import { Icon } from './icon';

type Pane = 'source' | 'target';
type Extra = 'headers' | 'properties' | 'failure';

/** Everything one side of a transformation needs: the request or the response, never both. */
@Component({
  selector: 'app-side-form',
  imports: [ContractBar, Icon],
  template: `
    <div class="panes">
      @for (pane of panes(); track pane.key) {
        <div class="pane" [class]="pane.key" [class.drag]="dragging() === pane.key" (dragover)="$event.preventDefault(); dragging.set(pane.key)" (dragleave)="dragging.set('')" (drop)="drop($event, pane.key)">
          <div class="bar">
            <label [attr.for]="id(pane.key)">{{ pane.name }}</label>
            <select [attr.aria-label]="pane.name + ' format'" (change)="format(pane.key, $any($event.target).value)">
              @for (f of formats; track f) { <option [value]="f" [selected]="f === fmt(pane.key)">{{ f }}</option> }
            </select>
            <button type="button" class="icon small" title="Tidy up" [attr.aria-label]="'Tidy up ' + pane.name" [disabled]="!p()[pane.key].trim()" (click)="tidy(pane.key)"><app-icon name="tidy" /></button>
            <button type="button" class="icon small" title="Open a file" [attr.aria-label]="'Open a file for ' + pane.name" (click)="file.click()"><app-icon name="upload" /></button>
            <input #file type="file" hidden accept=".json,.xml,.txt" (change)="read($any($event.target).files?.[0], pane.key); file.value = ''" />
          </div>
          <textarea [id]="id(pane.key)" spellcheck="false" autocomplete="off" [placeholder]="pane.hint" [value]="p()[pane.key]" (input)="type(pane.key, $any($event.target).value)" [attr.aria-invalid]="!!error(pane.key)" [attr.aria-describedby]="id(pane.key) + '-error'"></textarea>
          <p class="error" [id]="id(pane.key) + '-error'" aria-live="polite">{{ error(pane.key) }}</p>
        </div>
      }
    </div>
    <app-contract-bar [(p)]="p" />
    <div class="extras">
      @for (x of extras(); track x.key) {
        <div>
          <label [attr.for]="id(x.key)">{{ x.name }} <span>optional</span></label>
          <textarea [id]="id(x.key)" rows="4" spellcheck="false" [placeholder]="x.hint" [value]="p()[x.key] ?? ''" (input)="extra(x.key, $any($event.target).value)"></textarea>
          <p class="error" aria-live="polite">{{ extraError(x.key) }}</p>
        </div>
      }
    </div>
  `,
  styles: `
    :host { display: block; }
    .panes { display: grid; grid-template-columns: 1fr 1fr; gap: .625rem; }
    .pane { display: flex; flex-direction: column; min-width: 0; border-radius: .875rem; background: var(--side); border: 1px solid transparent; border-top: 3px solid var(--tone); --tone: var(--source); }
    .pane.target { --tone: var(--target); }
    .pane:focus-within { border-color: var(--tone); } .pane.drag { background: var(--active); border-color: var(--tone); }
    .bar { display: flex; align-items: center; gap: .125rem; padding: .375rem .375rem 0 .75rem; }
    .bar label { flex: 1; font-weight: 600; color: var(--tone); }
    .bar select { border: 0; background: transparent; color: var(--soft); padding: .25rem; }
    textarea { width: 100%; font: var(--code); }
    .pane textarea { flex: 1; min-height: 11rem; border: 0; background: transparent; resize: vertical; padding: .5rem .75rem; outline: none; }
    .error { margin: 0; color: var(--bad); font-size: .8125rem; overflow-wrap: anywhere; } .error:empty { display: none; } .pane .error { padding: 0 .75rem .5rem; }
    .extras { display: grid; grid-template-columns: repeat(auto-fit, minmax(13rem, 1fr)); gap: .625rem; margin-top: .75rem; }
    .extras label { font-weight: 600; display: block; margin: 0 0 .25rem .125rem; } .extras span { color: var(--muted); font-weight: 400; font-size: .8125rem; }
    .extras textarea { resize: vertical; }
    @media (max-width: 640px) { .panes { grid-template-columns: 1fr; } .pane textarea { min-height: 9rem; } }
  `,
})
export class SideForm {
  readonly p = model.required<Payloads>();
  /** Show problems in fields nobody has typed in yet, after a failed attempt to generate. */
  readonly strict = input(false);

  protected readonly formats: Format[] = ['JSON', 'XML', 'ISO'];
  protected readonly dragging = signal('');
  private readonly touched = signal<Record<string, boolean>>({});

  protected readonly panes = computed(() => {
    const request = this.p().direction === 'REQUEST';
    const names = sideNames(this.p().direction);
    return [
      { key: 'source' as Pane, name: names.source, hint: request ? 'The request your system sends.\nJSON, XML, or ISO lines such as 4=1250' : 'The response the partner sends back.\nJSON, XML, or ISO lines such as 39=00' },
      { key: 'target' as Pane, name: names.target, hint: request ? 'The request the partner expects.\nField names matter; values can be empty.' : 'The response your system expects.\nField names matter; values can be empty.' },
    ];
  });
  protected readonly extras = computed<{ key: Extra; name: string; hint: string }[]>(() => {
    return this.p().direction === 'REQUEST'
      ? [
          { key: 'headers', name: 'Headers', hint: '{ "channel": "USSD" }' },
          { key: 'properties', name: 'Additional properties', hint: '{ "partner": "ACME" }' },
        ]
      : [
          { key: 'failure', name: 'Failed response', hint: 'What the partner sends when it fails.\nUsed as an extra test.' },
        ];
  });

  protected id(key: string) {
    return this.p().direction.toLowerCase() + '-' + key;
  }
  protected fmt(pane: Pane) {
    return pane === 'source' ? this.p().sourceFormat : this.p().targetFormat;
  }
  protected set(change: Partial<Payloads>) {
    this.p.update((p) => ({ ...p, ...change }));
  }
  protected extra(key: Extra, value: string) {
    this.set({ [key]: value });
  }
  protected format(pane: Pane, value: Format) {
    this.set(pane === 'source' ? { sourceFormat: value } : { targetFormat: value });
  }
  protected type(pane: Pane, text: string) {
    this.set({ [pane]: text });
    const found = detect(text);
    // Numeric-key JSON can be ISO, so an explicit ISO choice stands.
    if (found && !(found === 'JSON' && this.fmt(pane) === 'ISO' && /^\s*\{\s*"\d/.test(text))) this.format(pane, found);
    this.touched.update((t) => ({ ...t, [pane]: text.trim().length > 3 }));
  }
  protected error(pane: Pane) {
    const missing = this.strict() && progress(this.p()) === 'incomplete' && !this.p()[pane].trim();
    if (missing) return `Add the ${sideNames(this.p().direction)[pane].toLowerCase()}.`;
    return this.strict() || this.touched()[pane] ? problem(this.p()[pane], this.fmt(pane)) : null;
  }
  protected extraError(key: Extra) {
    return extraProblem(this.p(), key);
  }
  protected tidy(pane: Pane) {
    this.set({ [pane]: pretty(this.p()[pane], this.fmt(pane)) });
  }
  protected drop(event: DragEvent, pane: Pane) {
    this.dragging.set('');
    const file = event.dataTransfer?.files[0];
    if (!file) return;
    event.preventDefault();
    void this.read(file, pane);
  }
  protected async read(file: File | undefined, pane: Pane) {
    if (!file) return;
    if (file.size > 250_000) {
      alert('That file is larger than 250 KB. Use a smaller sample with one or two list items.');
      return;
    }
    this.type(pane, await file.text());
  }
}
