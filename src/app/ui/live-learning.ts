import { Component, computed, inject, OnDestroy, output, signal } from '@angular/core';
import { Api } from '../core/api';
import { CountryLearning, LearningStatus } from '../core/models';
import { Icon } from './icon';
import { LearningCheck } from './learning-check';

const BUSY = ['waiting', 'running', 'stopping'];
const POLL = 1500;

/** Learning from the templates that run in Sculpt: start it, watch it, and see per country what came of it. */
@Component({
  selector: 'app-live-learning',
  imports: [Icon, LearningCheck],
  template: `
    <h3>From live templates</h3>
    <p>It reads the templates that run in Sculpt and learns which of your fields each partner name means. Only field names are kept: no values, no keys and no template text.</p>
    @if (problem()) { <p class="bad" role="alert">{{ problem() }}</p> }
    @if (state(); as s) {
      @if (s.problem) { <p class="bad">{{ s.problem }}</p> }
      @if (s.learned; as l) {
        <p>It knows <b>{{ l.fields }} field {{ l.fields === 1 ? 'match' : 'matches' }}</b> from <b>{{ l.templates }} live {{ l.templates === 1 ? 'template' : 'templates' }}</b>.</p>
        @if (l.check; as c) { <app-learning-check [check]="c" of="field matches of partners" /> }
      }
      <div class="head">
        <p role="status">{{ line() }}</p>
        @if (reading()) {
          <button type="button" class="chip" [disabled]="busy()" (click)="stop()">Stop</button>
        } @else if (!s.running) {
          <button type="button" [class]="s.learned ? 'chip' : 'primary'" [disabled]="busy()" (click)="learn()">{{ s.learned ? 'Read all countries again' : 'Learn from all countries' }}</button>
        }
      </div>
      <ul class="countries">
        @for (c of countries(); track c.opco) {
          <li [class.settled]="c.state === 'done'">
            <b>{{ c.name }}</b>
            @if (c.state === 'done' && c.skipped.length) {
              <details>
                <summary [class.warn]="c.problem">{{ text(c) }}<app-icon name="chevron" /></summary>
                @for (group of groups(c); track group.title) {
                  <p>{{ group.title }}</p>
                  <ul>@for (r of group.reasons; track r.reason) { <li>{{ r.count }} × {{ r.reason }}, such as {{ r.examples }}</li> }</ul>
                }
              </details>
            } @else {
              <span [class.bad]="c.state === 'failed'" [class.warn]="c.state === 'done' && c.problem">{{ text(c) }}</span>
            }
            @if (!going(c)) { <button type="button" class="quiet" [disabled]="busy()" [attr.aria-label]="action(c) + ': ' + c.name" (click)="learn([c.opco])">{{ action(c) }}</button> }
          </li>
        }
      </ul>
    }
  `,
  styles: `
    h3 { font-size: 1.0625rem; margin: 2rem 0 .25rem; } p { color: var(--soft); font-size: 1.0625rem; line-height: 1.6; margin: 0; } p + p { margin-top: .5rem; } b { font-weight: 600; color: var(--ink); } .bad { color: var(--bad); } .warn { color: var(--warn); }
    .head { display: flex; gap: 1rem; align-items: center; justify-content: space-between; margin: 1.25rem 0 .5rem; } .head p { font-size: .9375rem; } .head button { flex: none; }
    ul { list-style: none; margin: 0; padding: 0; } .countries > li { display: grid; grid-template-columns: 11rem minmax(0, 1fr) auto; gap: 1rem; align-items: start; min-height: 2.75rem; padding: .5rem 0; border-top: 1px solid var(--line); } .countries > li > b { font-weight: 500; }
    span, summary { color: var(--soft); overflow-wrap: anywhere; } summary { display: inline-flex; align-items: center; gap: .25rem; cursor: pointer; list-style: none; border-radius: .25rem; } summary::-webkit-details-marker { display: none; } summary app-icon { width: 1rem; height: 1rem; color: var(--muted); transition: transform .15s; } [open] app-icon { transform: rotate(180deg); }
    details p, details li { color: var(--muted); font-size: .875rem; line-height: 1.5; overflow-wrap: anywhere; } details p { margin-top: .5rem; color: var(--soft); } details li { padding-left: 1rem; text-indent: -1rem; } .quiet { margin: -.1875rem 0; }
    /* Reading a finished country again is rarely needed, so it only shows for the row someone is at. */
    @media (hover: hover) { .settled .quiet:not(:focus-visible) { opacity: 0; } .settled:hover .quiet { opacity: 1; } }
    @media (max-width: 640px) { .head { align-items: flex-start; flex-direction: column; gap: .5rem; } .countries > li { grid-template-columns: minmax(0, 1fr) auto; row-gap: 0; } .countries > li > :is(span, details) { grid-column: 1 / -1; grid-row: 2; } }
    @media (prefers-reduced-motion: reduce) { summary app-icon { transition: none; } }
  `,
})
export class LiveLearning implements OnDestroy {
  /** A run ended, so the model is a different one now. */
  readonly learned = output();
  private readonly api = inject(Api);
  protected readonly state = signal<LearningStatus | null>(null);
  protected readonly problem = signal('');
  protected readonly busy = signal(false);
  private timer?: ReturnType<typeof setTimeout>;
  private gone = false;

  protected readonly countries = computed(() => [...(this.state()?.countries ?? [])].sort((a, b) => a.name.localeCompare(b.name)));
  protected readonly reading = computed(() => !!this.state()?.countries.some((c) => c.state === 'waiting' || c.state === 'running'));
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
    return (last ? `Last read ${when(last)}.` : 'No country has been read yet.') + again;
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
      default: return c.problem || (c.read ? `${c.learned} of ${c.read} ${c.read === 1 ? 'template' : 'templates'} used` : 'No templates');
    }
  }
}

const list = (names: string[]) => new Intl.ListFormat('en-GB').format(names);

function when(iso: string): string {
  const at = new Date(iso);
  const time = at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  return at.toDateString() === new Date().toDateString() ? `today at ${time}` : `on ${at.toLocaleDateString('en-GB', { day: 'numeric', month: 'long' })} at ${time}`;
}
