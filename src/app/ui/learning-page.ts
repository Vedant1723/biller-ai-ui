import { Component, inject, signal } from '@angular/core';
import { Api } from '../core/api';
import { ModelStatus } from '../core/models';
import { Store } from '../core/store';
import { LearningCheck } from './learning-check';
import { LiveLearning } from './live-learning';

@Component({
  selector: 'app-learning-page',
  imports: [LearningCheck, LiveLearning],
  template: `
    <div class="inner">
      <h2>What it has learned</h2>
      <app-live-learning (learned)="refresh()" />
      <h3>From your approvals</h3>
      @if (problem()) { <p class="bad">{{ problem() }}</p> }
      @if (status(); as s) {
        @if (s.learned_mappings) {
          <p>It learned <b>{{ s.learned_mappings }} field {{ s.learned_mappings === 1 ? 'match' : 'matches' }}</b> from <b>{{ s.approved_payloads }} {{ s.approved_payloads === 1 ? 'payload' : 'payloads' }}</b> you approved. They come before what live templates say.</p>
          @if (s.check; as c) { <app-learning-check [check]="c" of="approved matches" /> } @else { <p>After five approved payloads, it starts testing itself on approvals it was not shown.</p> }
        } @else {
          <p>Nothing yet. When you approve a transformation, its field matches are learned too, and come before what live templates say.</p>
        }
      }
      <h3>How it learns</h3>
      <p>The model runs inside your own backend, with no outside AI service. It retrains after every approval and after live templates were read. It only matches fields; the template itself is written by fixed rules, so the same mapping always gives the same template.</p>
    </div>
  `,
  styles: `
    :host { flex: 1; overflow-y: auto; } .inner { max-width: 46rem; margin: 0 auto; padding: .5rem 1.25rem 3rem; } h2 { font-size: 1.75rem; font-weight: 600; letter-spacing: -.025em; margin: 0; } h3 { font-size: 1.0625rem; margin: 2rem 0 .25rem; } app-live-learning { display: block; } p { color: var(--soft); font-size: 1.0625rem; line-height: 1.6; margin: 0; } p b { color: var(--ink); font-weight: 600; } .bad { color: var(--bad); }
  `,
})
export class LearningPage {
  private readonly api = inject(Api);
  private readonly store = inject(Store);
  protected readonly status = signal<ModelStatus | null>(null);
  protected readonly problem = signal('');

  constructor() {
    void this.load();
  }
  protected refresh() {
    void this.load();
    // Live templates also show which fields are used together.
    void this.store.loadFieldPresets().catch(() => undefined);
  }
  private async load() {
    try {
      this.status.set(await this.api.model());
      this.problem.set('');
    } catch (e) {
      this.problem.set((e as Error).message);
    }
  }
}
