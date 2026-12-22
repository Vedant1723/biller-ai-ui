import { Component, input } from '@angular/core';
import { ModelCheck } from '../core/models';

/** How often the model is right about mappings it was not shown. */
@Component({
  selector: 'app-learning-check',
  template: `
    @if (check(); as c) {
      <p>On {{ c.tested }} {{ of() }} it was not shown, it chose the right field {{ c.correct }} times. Matching by name alone got {{ c.correct_by_name_only }}.</p>
      <div class="bars" aria-hidden="true">
        <span>With learning</span><i [style.--w]="c.correct / c.tested"></i><b>{{ percent(c.correct, c.tested) }}</b>
        <span>Names only</span><i class="plain" [style.--w]="c.correct_by_name_only / c.tested"></i><b>{{ percent(c.correct_by_name_only, c.tested) }}</b>
      </div>
    }
  `,
  styles: `
    :host { display: block; margin-top: .5rem; } p { color: var(--soft); font-size: 1.0625rem; line-height: 1.6; margin: 0; } b { font-weight: 600; }
    .bars { display: grid; grid-template-columns: auto 1fr auto; gap: .5rem .875rem; align-items: center; margin-top: .75rem; } i { height: .625rem; border-radius: .3125rem; background: linear-gradient(var(--source), var(--source)) no-repeat 0 / calc(var(--w) * 100%) 100%, var(--active); } .plain { background-image: linear-gradient(var(--muted), var(--muted)); }
  `,
})
export class LearningCheck {
  readonly check = input.required<ModelCheck>();
  readonly of = input.required<string>();
  protected percent(part: number, whole: number) {
    return Math.round((part / whole) * 100) + '%';
  }
}
