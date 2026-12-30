import { Component, computed, input } from '@angular/core';

export type Source = 'contract' | 'derived' | 'usual' | 'desk' | 'you' | 'seen' | 'missing';
const NAMES: Record<Source, [string, string]> = {
  contract: ['Contract', 'The contract says it'], derived: ['Worked out', 'Not in the contract as it stands here. It follows from what is there'], usual: ['Usual', 'The contract says nothing about it. Every biller has it like this'],
  desk: ['Your country', 'The contract names no country. This is the one you work in'], you: ['You', 'You entered it'], seen: ['Confirmed', 'You looked at it, and it is right'], missing: ['Missing', 'The contract does not say it'],
};

/** Where a value comes from, beside its name. What nobody said for sure looks different from what the contract or a person said. */
@Component({
  selector: 'app-origin',
  template: `{{ names()[0] }}`,
  host: { '[class]': 'from()', '[title]': 'why() || names()[1]' },
  styles: `
    :host { flex: none; padding: 0 .4375rem; border: 1px solid transparent; border-radius: .3125rem; font-size: .75rem; line-height: 1.25rem; font-weight: 500; white-space: nowrap; }
    :host(.contract) { background: var(--theirs-soft); color: var(--theirs); } :host(.you) { background: var(--ours-soft); color: var(--ours); } :host(.seen) { background: var(--good-soft); color: var(--good); } :host(.missing) { background: var(--bad-soft); color: var(--bad); }
    :host(.derived), :host(.desk) { border: 1px dashed var(--line-strong); color: var(--soft); } :host(.usual) { background: var(--well); color: var(--muted); }
  `,
})
export class Origin {
  readonly from = input.required<Source>();
  /** What says so, in the words of the contract or of the rule. */
  readonly why = input('');
  protected readonly names = computed(() => NAMES[this.from()]);
}
