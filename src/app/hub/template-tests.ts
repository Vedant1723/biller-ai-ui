import { Component, input } from '@angular/core';
import { Code } from '../ui/code';
import { Icon } from '../ui/icon';
import { TemplateTest } from './hub-models';

const SAID: Record<TemplateTest['status'], string> = { passed: 'Works', different: 'Not as expected', failed: 'Fails', untested: 'Not tested' };

/** How each side of a Sculpt template rendered with its own samples. */
@Component({
  selector: 'app-template-tests',
  imports: [Code, Icon],
  template: `
    @for (t of tests(); track t.side) {
      <details [class]="t.status" [open]="t.status === 'failed' || t.status === 'different'">
        <summary><app-icon [name]="t.status === 'passed' ? 'check' : t.status === 'untested' ? 'clock' : 'alert'" /><b>{{ t.side === 'request' ? 'Request' : 'Response' }}</b> {{ said[t.status] }}<span>{{ t.type }}</span></summary>
        @if (t.error) { <p class="error">{{ t.error }}</p> }
        @if (t.differences.length) { <p>Different from the expected output: {{ t.differences.join(', ') }}</p> }
        @if (t.note) { <p>{{ t.note }}</p> }
        @if (t.input) { <h4>Sample input</h4><app-code [text]="t.input" /> }
        @if (t.output) { <h4>Output</h4><app-code [text]="t.output" /> }
        @if (t.expected && t.status === 'different') { <h4>Expected</h4><app-code [text]="t.expected" /> }
      </details>
    } @empty {
      <p class="none">No request or response template to test.</p>
    }
  `,
  styles: `
    :host { display: grid; gap: .5rem; margin-bottom: 1rem; }
    details { border-radius: .5rem; padding: .625rem .75rem; border: 1px solid var(--line); border-left: 2px solid var(--muted); } .passed { border-color: var(--good, #3fb68b); } .different { border-color: var(--warn); } .failed { border-color: var(--bad); }
    summary { display: flex; align-items: center; gap: .375rem; cursor: pointer; } summary span { margin-left: auto; color: var(--muted); font-size: .8125rem; } summary app-icon { width: 1rem; height: 1rem; } .failed summary app-icon { color: var(--bad); } .different summary app-icon { color: var(--warn); }
    p { margin: .5rem 0 0; font-size: .875rem; color: var(--soft); overflow-wrap: anywhere; } .error { color: var(--bad); white-space: pre-wrap; } .none { margin: 0; }
    h4 { margin: .75rem 0 .25rem; font-size: .8125rem; font-weight: 600; color: var(--soft); } app-code { max-height: 14rem; overflow: auto; border-radius: .5rem; }
  `,
})
export class TemplateTests {
  readonly tests = input.required<TemplateTest[]>();
  protected readonly said = SAID;
}
