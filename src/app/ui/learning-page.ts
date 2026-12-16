import { Component, inject, signal } from '@angular/core';
import { Api } from '../core/api';
import { ModelStatus } from '../core/models';

@Component({
  selector: 'app-learning-page',
  template: `
    <div class="inner">
      <h2>What the model has learned</h2>
      @if (problem()) { <p class="bad">{{ problem() }}</p> }
      @if (loaded() && !status()?.learned_mappings) {
        <p>Nothing yet. Approve a transformation, and the model learns which of your fields each partner name means.</p>
      }
      @if (status(); as s) {
        @if (s.learned_mappings) {
          <p>It has learned <b>{{ s.learned_mappings }} field matches</b> from <b>{{ s.approved_payloads }} approved {{ s.approved_payloads === 1 ? 'payload' : 'payloads' }}</b>, and uses them to match fields in documents it has not seen before.</p>
          <h3>How well it works</h3>
          @if (s.check; as c) {
            <p>On {{ c.tested }} approved matches it was not shown, it chose the right field {{ c.correct }} times. Matching by name alone got {{ c.correct_by_name_only }}.</p>
            <div class="bars" aria-hidden="true">
              <span>With learning</span><i [style.--w]="c.correct / c.tested"></i><b>{{ percent(c.correct, c.tested) }}</b>
              <span>Names only</span><i class="plain" [style.--w]="c.correct_by_name_only / c.tested"></i><b>{{ percent(c.correct_by_name_only, c.tested) }}</b>
            </div>
          } @else {
            <p>After five approved payloads, it starts testing itself on approvals it was not shown.</p>
          }
        }
        <h3>How it learns</h3>
        <p>This is your own model. It retrains on every approval, inside your backend, with no outside AI service. Replacing an approval also replaces what it taught. It matches fields; the template itself is written by fixed rules, so the same mapping always gives the same template.</p>
      }
    </div>
  `,
  styles: `
    :host { flex: 1; overflow-y: auto; } .inner { max-width: 46rem; margin: 0 auto; padding: .5rem 1.25rem 3rem; } h2 { font-size: 1.75rem; font-weight: 600; letter-spacing: -.025em; margin: 0 0 1rem; } h3 { font-size: 1.0625rem; margin: 2rem 0 .25rem; } p { color: var(--soft); font-size: 1.0625rem; line-height: 1.6; margin: 0; } p b { color: var(--ink); font-weight: 600; } .bad { color: var(--bad); }
    .bars { display: grid; grid-template-columns: auto 1fr auto; gap: .5rem .875rem; align-items: center; margin-top: 1rem; } i { height: .75rem; border-radius: .375rem; background: linear-gradient(var(--source), var(--source)) no-repeat 0 / calc(var(--w) * 100%) 100%, var(--active); } .plain { background-image: linear-gradient(var(--muted), var(--muted)); }
  `,
})
export class LearningPage {
  protected readonly status = signal<ModelStatus | null>(null);
  protected readonly loaded = signal(false);
  protected readonly problem = signal('');

  constructor() {
    inject(Api)
      .model()
      .then((s) => this.status.set(s))
      .catch((e: Error) => this.problem.set(e.message))
      .finally(() => this.loaded.set(!this.problem()));
  }
  protected percent(part: number, whole: number) {
    return Math.round((part / whole) * 100) + '%';
  }
}
