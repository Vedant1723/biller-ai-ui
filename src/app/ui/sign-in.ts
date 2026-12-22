import { afterNextRender, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Session } from '../core/session';
import { Theme } from '../core/theme';
import { Icon } from './icon';

@Component({
  selector: 'app-sign-in',
  imports: [Icon],
  template: `
    <button type="button" class="ico theme" [attr.aria-label]="'Switch to ' + (theme.name() === 'dark' ? 'light' : 'dark') + ' theme'" (click)="theme.toggle()"><app-icon [name]="theme.name() === 'dark' ? 'sun' : 'moon'" /></button>
    <form novalidate (submit)="$event.preventDefault(); enter(box.value)">
      <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 11h20l-5.5-5.5" /><path class="in" d="M29 21H9l5.5 5.5" /></svg>
      <h1>Biller AI</h1>
      <p class="lead">Billers, routes and Sculpt templates of every country, in one place.</p>
      <label for="auuid">Your AUUID</label>
      <input #box id="auuid" name="auuid" type="text" autocomplete="username" autocapitalize="characters" spellcheck="false" maxlength="40" [attr.aria-invalid]="!!problem()" aria-describedby="auuid-note" (input)="problem.set('')" />
      <p id="auuid-note" [class.bad]="problem()" [attr.role]="problem() ? 'alert' : null">{{ problem() || 'It is recorded with every change you save.' }}</p>
      <button class="btn main">Sign in</button>
    </form>
  `,
  styles: `
    :host { flex: 1; display: grid; place-items: center; padding: 1.5rem; } .theme { position: absolute; top: 1rem; right: 1rem; }
    form { display: flex; flex-direction: column; width: 100%; max-width: 23rem; }
    svg { width: 3.25rem; height: 3.25rem; margin-bottom: 1.25rem; fill: none; stroke: var(--ours); stroke-width: 3.25; stroke-linecap: round; stroke-linejoin: round; } .in { stroke: var(--theirs); }
    h1 { font-size: 2.25rem; font-weight: 680; font-stretch: 120%; letter-spacing: -.035em; } .lead { margin: .5rem 0 2.25rem; color: var(--soft); font-size: 1.0625rem; }
    label { font-weight: 600; margin-bottom: .375rem; } input { font-size: 1.125rem; padding: .6875rem .875rem !important; text-transform: uppercase; } input[aria-invalid='true'] { border-color: var(--bad) !important; }
    #auuid-note { margin: .5rem 0 1.25rem; color: var(--muted); font-size: .875rem; min-height: 1.5em; } #auuid-note.bad { color: var(--bad); } .btn { min-height: 2.875rem; font-size: 1rem; }
  `,
})
export class SignIn {
  private readonly session = inject(Session);
  protected readonly theme = inject(Theme);
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
  protected readonly problem = signal('');

  constructor() {
    afterNextRender(() => this.box().nativeElement.focus());
  }

  protected enter(value: string) {
    if (this.session.signIn(value)) return;
    this.problem.set(value.trim() ? 'Use 3 to 32 letters and numbers, without spaces.' : 'Enter your AUUID.');
    this.box().nativeElement.focus();
  }
}
