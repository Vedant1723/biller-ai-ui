import { Component, computed, inject, OnDestroy, output, signal } from '@angular/core';
import { Api } from '../core/api';
import { CountryLearning, LearningStatus } from '../core/models';
import { ago } from '../core/text';
import { Icon } from './icon';

const BUSY = ['waiting', 'running', 'stopping'];
const POLL = 1500;
const list = (names: string[]) => new Intl.ListFormat('en-GB').format(names);

/** Learning from the templates that run in Sculpt: start it, watch it, and see per country what came of it. */
@Component({
  selector: 'app-learning',
  imports: [Icon],
  template: `
    @if (problem()) { <div class="say bad" role="alert"><app-icon name="alert" /><p>{{ problem() }}</p></div> }
    @if (state(); as s) {
      @if (s.problem) { <div class="say bad"><app-icon name="alert" /><p>{{ s.problem }}</p></div> }
      <div class="head">
        <p role="status">{{ line() }}</p>
        @if (reading()) { <button class="btn" [disabled]="busy()" (click)="stop()">Stop</button> }
        @else if (!s.running) { <button class="btn" [class.main]="!s.learned || better()" [disabled]="busy()" (click)="learn()">{{ s.learned ? 'Read all again' : 'Learn from all countries' }}</button> }
      </div>
      @if (reading()) { <div class="progress" aria-hidden="true"><i [style.width.%]="percent()"></i></div> }
      <ul class="card">
        @for (c of countries(); track c.opco) {
          <li>
            <b>{{ c.name }}</b>
            @if (c.state === 'done' && c.skipped.length) {
              <details><summary [class.look]="c.problem">{{ text(c) }}<app-icon name="chevron" /></summary>
                @for (g of groups(c); track g.title) { <p>{{ g.title }}</p><ul>@for (r of g.reasons; track r.reason) { <li>{{ r.count }} × {{ r.reason }}, such as {{ r.examples }}</li> }</ul> }
              </details>
            } @else { <span [class.lost]="c.state === 'failed'" [class.look]="c.state === 'done' && c.problem">{{ text(c) }}</span> }
            @if (!going(c)) { <button class="btn plain" [disabled]="busy()" [attr.aria-label]="action(c) + ': ' + c.name" (click)="learn([c.opco])">{{ action(c) }}</button> } @else if (c.state === 'running') { <span class="spin"></span> }
          </li>
        }
      </ul>
      <p class="muted small">It reads the request and response templates that run in Sculpt, fills them with their sample or a made-up one, and sees which of our fields every partner name gets. Only names and formats are kept: no values, no keys and no template text. Between two readings it learns from every template that is opened, found or saved here, without a call of its own.</p>
    } @else if (!problem()) { <p class="wait"><span class="spin"></span>Looking</p> }
  `,
  styles: `
    :host { display: grid; gap: .875rem; } .head { display: flex; align-items: center; gap: 1rem; } .head p { flex: 1; color: var(--soft); } .progress { height: .375rem; border-radius: var(--round); background: var(--well); overflow: hidden; } .progress i { display: block; height: 100%; border-radius: var(--round); background: linear-gradient(90deg, var(--ours), var(--theirs)); transition: width .5s; }
    .card > li { display: grid; grid-template-columns: minmax(7rem, 12rem) minmax(0, 1fr) auto; gap: 1rem; align-items: start; padding: .5rem .75rem .5rem 1rem; min-height: 3rem; } .card > li + li { border-top: 1px solid var(--line); } b { font-weight: 500; padding: .3125rem 0; } .card > li > span, details { padding: .3125rem 0; color: var(--soft); min-width: 0; overflow-wrap: anywhere; } .card .btn { min-height: 2rem; } .card .spin { padding: 0; margin: .5rem; }
    summary { display: inline-flex; align-items: center; gap: .25rem; cursor: pointer; list-style: none; border-radius: .25rem; } summary::-webkit-details-marker { display: none; } summary app-icon { width: 1rem; height: 1rem; color: var(--muted); transition: rotate var(--quick); } details[open] summary app-icon { rotate: 180deg; } details p { margin-top: .5rem; font-size: .875rem; } details li { color: var(--muted); font-size: .875rem; padding-left: 1rem; text-indent: -1rem; overflow-wrap: anywhere; }
    .look { color: var(--warn); } .card > li > .lost { color: var(--bad); } .wait { display: flex; gap: .5rem; align-items: center; color: var(--muted); }
    @media (max-width: 720px) { .card > li { grid-template-columns: minmax(0, 1fr) auto; row-gap: 0; } .card > li > :is(span:not(.spin), details) { grid-column: 1 / -1; grid-row: 2; padding-top: 0; } }
  `,
})
export class Learning implements OnDestroy {
  /** A run ended, so more is known now. */
  readonly learned = output<void>();
  private readonly api = inject(Api);
  protected readonly state = signal<LearningStatus | null>(null);
  protected readonly problem = signal('');
  protected readonly busy = signal(false);
  private timer?: ReturnType<typeof setTimeout>;
  private gone = false;

  protected readonly countries = computed(() => [...(this.state()?.countries ?? [])].sort((a, b) => a.name.localeCompare(b.name)));
  protected readonly reading = computed(() => !!this.state()?.countries.some((c) => c.state === 'waiting' || c.state === 'running'));
  protected readonly percent = computed(() => {
    const all = this.state()!.countries;
    const share = (c: CountryLearning) => (c.state === 'waiting' ? 0 : c.state === 'running' ? (c.total ? c.read / c.total : 0.05) : 1);
    return (all.reduce((sum, c) => sum + share(c), 0) / all.length) * 100;
  });
  protected readonly better = computed(() => !!this.state()?.countries.some((c) => c.before && c.state === 'done'));
  protected readonly line = computed(() => {
    const s = this.state()!;
    const names = s.countries.filter((c) => c.state === 'running').map((c) => c.name);
    const waiting = s.countries.filter((c) => c.state === 'waiting').length;
    if (names.length) return `Reading ${list(names)}.` + (waiting ? ` ${waiting} more ${waiting === 1 ? 'is' : 'are'} waiting.` : '');
    if (waiting) return `${waiting} ${waiting === 1 ? 'country is' : 'countries are'} waiting.`;
    if (s.countries.some((c) => c.state === 'stopping')) return 'Stopping after the current page.';
    if (s.running) return 'Putting together what was read.';
    const last = s.countries.map((c) => c.finished_at ?? '').sort().at(-1);
    const again = s.every_hours ? ` It reads them again every ${s.every_hours === 1 ? 'hour' : s.every_hours + ' hours'}.` : '';
    return (last ? `Last read ${ago(last)}.` : 'No country has been read yet.') + (this.better() ? ' This version learns more from them, so read them again.' : again);
  });

  constructor() {
    void this.run(() => this.api.learning());
  }
  ngOnDestroy() {
    this.gone = true;
    clearTimeout(this.timer);
  }

  protected learn(opcos: string[] = []) {
    return this.run(() => this.api.learn(opcos));
  }
  protected stop() {
    return this.run(() => this.api.stopLearning());
  }
  private async run(ask: () => Promise<LearningStatus>) {
    this.busy.set(true);
    this.problem.set('');
    try {
      this.show(await ask());
    } catch (e) {
      this.problem.set((e as Error).message);
    } finally {
      this.busy.set(false);
    }
  }
  private show(next: LearningStatus) {
    const before = this.state();
    this.state.set(next);
    clearTimeout(this.timer);
    if (before?.running && !next.running) this.learned.emit();
    if (next.running && !this.gone) this.timer = setTimeout(() => void this.look(), POLL);
  }
  private async look() {
    try {
      this.show(await this.api.learning());
    } catch {
      // The run goes on without this page. Ask again.
      if (!this.gone) this.timer = setTimeout(() => void this.look(), POLL * 4);
    }
  }

  /** Why templates were not used: most have nothing to learn from, and only the others are worth a look. */
  protected groups(c: CountryLearning) {
    const unread = 'Could not be read';
    const reasons = c.skipped.map((s) => ({ ...s, unread: s.unread ?? s.reason.startsWith(unread), examples: list(s.examples?.length ? s.examples : [s.example]) }));
    const total = (group: typeof reasons) => group.reduce((sum, r) => sum + r.count, 0);
    const [nothing, failed] = [reasons.filter((r) => !r.unread), reasons.filter((r) => r.unread)];
    return [
      { title: `${total(nothing)} ${total(nothing) === 1 ? 'has' : 'have'} nothing to learn from:`, reasons: nothing },
      { title: `${total(failed)} could not be read:`, reasons: failed.map((r) => ({ ...r, reason: r.reason.replace(/^Could not be read: (.)/, (_, first: string) => first.toUpperCase()) })) },
    ].filter((group) => group.reasons.length);
  }
  protected going(c: CountryLearning) {
    return BUSY.includes(c.state);
  }
  protected action(c: CountryLearning) {
    return c.state === 'never' ? 'Learn' : c.state === 'failed' ? 'Try again' : c.state === 'stopped' ? 'Go on' : 'Read again';
  }
  protected text(c: CountryLearning) {
    const read = c.total > c.read ? `${c.read} of ${c.total}` : `${c.read}`;
    switch (c.state) {
      case 'never': return 'Not read yet';
      case 'waiting': return 'Waiting';
      case 'running': return c.read ? `Reading, ${read}` : 'Reading';
      case 'stopping': return 'Stopping';
      case 'failed': return c.problem;
      case 'stopped': return c.read ? `Stopped after ${read}` : 'Stopped';
      default: return c.problem || (c.read ? `Learned from ${c.learned} of ${c.read} ${c.read === 1 ? 'template' : 'templates'}` : 'No templates');
    }
  }
}
