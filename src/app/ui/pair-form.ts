import { Component, computed, inject, signal } from '@angular/core';
import { Payloads } from '../core/models';
import { emptyPayloads, Example, EXAMPLES, progress } from '../core/payload';
import { Store } from '../core/store';
import { SideForm } from './side-form';

/** A new transformation: the request and the response, each with its own samples and options. */
@Component({
  selector: 'app-pair-form',
  imports: [SideForm],
  template: `
    <form (submit)="$event.preventDefault(); submit()" (keydown.control.enter)="submit()" (keydown.meta.enter)="submit()">
      <label class="name">Name <input maxlength="60" placeholder="Bill payment" [value]="name()" (input)="name.set($any($event.target).value)" /></label>

      <section aria-labelledby="request-title">
        <h3 id="request-title">Request</h3>
        <p>Your system’s request becomes the partner’s request. Fields are matched for you.</p>
        <app-side-form [(p)]="request" [strict]="strict()" />
      </section>
      <section aria-labelledby="response-title">
        <h3 id="response-title">Response</h3>
        <p>The partner’s response becomes your system’s response. Fields are matched for you.</p>
        <app-side-form [(p)]="response" [strict]="strict()" />
      </section>

      <div class="bottom">
        <label class="toggle" title="Start from mappings you approved for payloads like these"><input type="checkbox" [checked]="learned()" (change)="learned.set($any($event.target).checked)" />Reuse approved mappings</label>
        <span class="grow" role="status">{{ note() }}</span>
        <button class="primary" [disabled]="!!store.busy()" title="Ctrl + Enter">{{ label() }}</button>
      </div>
    </form>

    <div class="examples">
      <span>Or start from an example</span>
      <div>
        @for (e of examples; track e.name) { <button (click)="use(e)"><b>{{ e.name }}</b>{{ e.hint }}</button> }
      </div>
    </div>
  `,
  styles: `
    :host { display: block; }
    .name { display: flex; align-items: center; gap: .75rem; font-weight: 600; } .name input { flex: 1; max-width: 24rem; font-weight: 400; }
    section { margin-top: 1.5rem; padding-top: 1.25rem; border-top: 1px solid var(--line); }
    h3 { margin: 0; font-size: 1.25rem; font-weight: 650; letter-spacing: -.01em; } section > p { margin: .125rem 0 .875rem; color: var(--soft); }
    .bottom { position: sticky; bottom: -3rem; display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; margin-top: 1.25rem; padding: .75rem 0; background: var(--paper); border-top: 1px solid var(--line); }
    .grow { color: var(--muted); font-size: .875rem; text-align: right; } .primary { padding: .625rem 1.25rem; }
    .examples { margin-top: 1.25rem; color: var(--muted); }
    .examples > div { display: grid; grid-template-columns: repeat(3, 1fr); gap: .625rem; margin-top: .5rem; }
    .examples button { text-align: left; padding: .625rem .875rem; border-radius: .875rem; border: 1px solid var(--line); color: var(--muted); font-size: .875rem; line-height: 1.4; }
    .examples button:hover { background: var(--hover); } .examples b { display: block; color: var(--ink); font-weight: 600; font-size: .9375rem; }
    @media (max-width: 640px) { .examples > div { grid-template-columns: 1fr; } .grow { flex-basis: 100%; order: -1; text-align: left; } .grow:empty { display: none; } .primary { flex: 1; } }
  `,
})
export class PairForm {
  protected readonly store = inject(Store);
  protected readonly examples = EXAMPLES;
  protected readonly name = signal('');
  protected readonly learned = signal(true);
  protected readonly strict = signal(false);
  protected readonly request = signal<Payloads>(emptyPayloads('REQUEST'));
  protected readonly response = signal<Payloads>(emptyPayloads('RESPONSE'));

  private readonly states = computed(() => [progress(this.request()), progress(this.response())]);
  protected readonly label = computed(() => {
    const [request, response] = this.states();
    return request === 'empty' && response !== 'empty' ? 'Generate response' : response === 'empty' && request !== 'empty' ? 'Generate request' : 'Generate both';
  });
  protected readonly note = computed(() => {
    const [request, response] = this.states();
    if (request === 'empty' && response === 'empty') return this.strict() ? 'Add a source and a target for the request, the response, or both.' : '';
    if (this.strict() && this.states().includes('incomplete')) return 'Fix the marked fields first.';
    return request === 'empty' ? 'You can add the request later.' : response === 'empty' ? 'You can add the response later.' : '';
  });

  protected use(example: Example) {
    this.name.set(example.name);
    this.request.set(structuredClone(example.request));
    this.response.set(structuredClone(example.response));
    this.strict.set(false);
  }
  protected submit() {
    this.strict.set(true);
    const sides = [this.request(), this.response()].filter((p) => progress(p) !== 'empty');
    if (!sides.length || sides.some((p) => progress(p) !== 'ready') || this.store.busy()) return;
    void this.store.create(this.name(), sides.map((p) => ({ ...structuredClone(p), useLearned: this.learned() })));
  }
}
