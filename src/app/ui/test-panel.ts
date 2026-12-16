import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { TestInput, TestRun } from '../core/models';
import { inputText, pretty, sideNames } from '../core/payload';
import { explain, firstLine, Store } from '../core/store';
import { Code } from './code';
import { Icon } from './icon';

@Component({
  selector: 'app-test-panel',
  imports: [Code, Icon],
  template: `
    <label for="test-input">{{ names().source }}</label>
    <textarea id="test-input" spellcheck="false" [value]="text()" (input)="text.set($any($event.target).value)"></textarea>
    <div class="acts">
      <button class="chip strong" [disabled]="!!store.busy() || !text().trim()" (click)="run()"><app-icon name="play" />Run</button>
      <button class="chip" [disabled]="!!store.busy() || loading()" (click)="suggest()">{{ loading() ? 'Writing inputs' : 'Suggest test inputs' }}</button>
      @if (text() !== version().payloads.source) { <button class="quiet" (click)="text.set(version().payloads.source)">Reset input</button> }
    </div>
    @if (failed()) { <p class="bad">{{ failed() }}</p> }

    @if (inputs().length) {
      <div class="suggested">
        <div class="line"><b>Suggested inputs</b><button class="quiet" [disabled]="!!store.busy()" (click)="store.test(inputs())"><app-icon name="play" />Run all {{ inputs().length }}</button></div>
        <p class="note">Made-up values that try each branch of the template. {{ note() }}</p>
        @for (i of inputs(); track $index) { <button class="choice" (click)="text.set(show(i.input_payload))">{{ i.name }}</button> }
      </div>
    }

    @for (r of version().runs; track r.id) {
      <article [class.ok]="good(r)">
        <button class="head" [attr.aria-expanded]="isOpen(r)" (click)="toggle(r)">
          <app-icon [name]="good(r) ? 'check' : 'alert'" />
          <span><b>{{ r.name }}</b>{{ r.result.passed ? (good(r) ? 'Rendered' : 'Rendered, but the result is not what was expected') : good(r) ? 'Rejected, as it should be' : rejected(r) ? 'Rejected by a check' : r.result.stage === 'output' ? 'Output is not valid ' + version().payloads.targetFormat : r.result.stage === 'input' ? 'Input could not be read' : 'Template failed' }}</span>
          <app-icon name="chevron" [style.rotate]="isOpen(r) ? '180deg' : '0deg'" />
        </button>
        @if (isOpen(r)) {
          @if (r.result.error) { <p [class.bad]="!good(r)">{{ explain(r.result.error) }}</p> }
          @if (r.result.output) { <app-code [text]="output(r)" /> }
          @for (s of r.result.suggestions; track s.id) {
            <div class="fix"><p><b>{{ s.title }}</b> on line {{ s.line }}. {{ s.reason }}</p>
              <app-code [text]="s.before + '\\n' + s.after" />
              <button class="chip" [disabled]="!!store.busy() || !!r.result.corrected_template" (click)="store.fix(s)">Apply this fix</button></div>
          }
          @if (r.result.corrected_template; as c) { <button class="chip" (click)="store.saveTemplate(c, 'Saved the corrected references as a new version.')">Save corrected template</button> }
          @if (version().runs.length > 1 || r.name !== 'Your example') { <button class="quiet" (click)="text.set(show(r.input))">Load this input</button> }
        }
      </article>
    }
  `,
  styles: `
    :host { display: block; padding: 1rem 1.25rem 2rem; }
    label { font-weight: 650; color: var(--source); } textarea { display: block; width: 100%; min-height: 10rem; margin: .375rem 0 .625rem; font: var(--code); border-radius: .875rem; padding: .75rem; resize: vertical; }
    .acts { display: flex; flex-wrap: wrap; gap: .5rem; } .bad { color: var(--bad); margin: .625rem 0; overflow-wrap: anywhere; }
    .suggested { margin-top: 1rem; padding: .75rem .875rem; background: var(--side); border-radius: .875rem; } .line { display: flex; justify-content: space-between; align-items: center; } .note { margin: 0 0 .5rem; color: var(--muted); font-size: .8125rem; }
    .choice { display: block; width: 100%; text-align: left; padding: .3125rem .5rem; margin: 0 -.5rem; border-radius: .5rem; font-size: .875rem; overflow-wrap: anywhere; } .choice:hover { background: var(--active); }
    article { margin-top: 1rem; border: 1px solid var(--line); border-radius: .875rem; padding: .75rem .875rem; } .head { display: flex; align-items: center; gap: .625rem; width: 100%; text-align: left; color: var(--bad); } .ok .head { color: var(--good); } .head span { flex: 1; color: var(--soft); font-size: .875rem; overflow-wrap: anywhere; } .head b { display: block; color: var(--ink); font-size: .9375rem; font-weight: 600; }
    article app-code { background: var(--side); border-radius: .625rem; margin-top: .625rem; max-height: 22rem; overflow: auto; } .fix { margin-top: .75rem; } .fix p { margin: 0; color: var(--soft); } .fix b { color: var(--ink); } .fix .chip, article > .chip { margin-top: .5rem; }
  `,
})
export class TestPanel {
  protected readonly store = inject(Store);
  protected readonly version = computed(() => this.store.version()!);
  protected readonly names = computed(() => sideNames(this.version().payloads.direction));
  private readonly key = computed(() => this.store.activeId() + ':' + this.version().number);
  protected readonly text = linkedSignal({ source: this.key, computation: () => this.version().payloads.source });
  protected readonly inputs = linkedSignal<string, TestInput[]>({ source: this.key, computation: () => [] });
  protected readonly note = signal('');
  protected readonly loading = signal(false);
  protected readonly failed = linkedSignal({ source: this.key, computation: () => '' });
  private readonly toggled = signal<Record<string, boolean>>({});
  protected readonly show = inputText;
  protected readonly explain = explain;

  protected isOpen(run: TestRun) {
    return this.toggled()[run.id] ?? this.version().runs.length === 1;
  }
  protected good(run: TestRun) {
    return run.ok ?? run.result.passed;
  }
  protected toggle(run: TestRun) {
    const open = !this.isOpen(run);
    this.toggled.update((t) => ({ ...t, [run.id]: open }));
  }
  protected output(run: TestRun) {
    return pretty(run.result.output, this.version().payloads.targetFormat);
  }
  /** A rule stopping the payload is different from a broken template. */
  protected rejected(run: TestRun) {
    return run.result.stage === 'runtime' && this.version().template.includes('<#stop ' + JSON.stringify(firstLine(run.result.error)));
  }
  protected run() {
    const text = this.text();
    // A suggested input is a JSON envelope even when the source itself is XML or ISO.
    let input: unknown = text;
    try {
      const parsed = JSON.parse(text);
      if (parsed && typeof parsed === 'object' && 'inputRequest' in parsed) input = parsed;
    } catch {
      // Plain text: XML, ISO, or JSON the service will report on.
    }
    const name = this.inputs().find((i) => inputText(i.input_payload) === text)?.name ?? (text === this.version().payloads.source ? 'Your example' : 'Custom input');
    void this.store.test([{ name, input_payload: input }]);
  }
  protected async suggest() {
    this.loading.set(true);
    this.failed.set('');
    try {
      const { inputs, note } = await this.store.suggestInputs();
      this.inputs.set(inputs);
      this.note.set(note);
    } catch (error) {
      this.failed.set((error as Error).message);
    } finally {
      this.loading.set(false);
    }
  }
}
