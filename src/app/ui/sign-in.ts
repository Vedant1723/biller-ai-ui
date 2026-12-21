import { afterNextRender, Component, ElementRef, inject, signal, viewChild } from '@angular/core';
import { Session } from '../core/session';
import { Stage } from '../hub/stage';
import { Theme } from '../core/theme';
import { Icon } from './icon';

@Component({
  selector: 'app-sign-in',
  imports: [Stage, Icon],
  template: `
    <app-stage inert />
    <form novalidate (submit)="$event.preventDefault(); enter(box.value)">
      <button type="button" class="quiet theme" [attr.aria-label]="'Switch to ' + (theme.name() === 'dark' ? 'light' : 'dark') + ' theme'" (click)="theme.toggle()"><app-icon [name]="theme.name() === 'dark' ? 'sun' : 'moon'" />{{ theme.name() === 'dark' ? 'Light theme' : 'Dark theme' }}</button>
      <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 3 28 10v12L16 29 4 22V10z" /><path class="in" d="M16 10.5 21.5 13.7v6.1L16 23l-5.5-3.2v-6.1z" /></svg>
      <h1>Sign in to Biller AI</h1>
      <label for="auuid">AUUID</label>
      <input #box id="auuid" name="auuid" type="text" autocomplete="username" autocapitalize="characters" spellcheck="false" maxlength="40" [attr.aria-invalid]="!!problem()" aria-describedby="auuid-note" (input)="problem.set('')" />
      <p id="auuid-note" [class.bad]="problem()" [attr.role]="problem() ? 'alert' : null">{{ problem() || 'It is recorded with every change you save.' }}</p>
      <button class="primary">Sign in</button>
    </form>
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(20rem, 32rem) minmax(0, 1fr); height: 100%; } app-stage { grid-area: 1 / 2; }
    form { position: relative; grid-area: 1 / 1; display: flex; flex-direction: column; justify-content: center; padding: 2rem clamp(1.5rem, 5vw, 4rem); background: var(--paper); border-right: 1px solid var(--line); z-index: 1; }
    .theme { position: absolute; top: 1rem; right: 1rem; }
    svg { width: 3.5rem; height: 3.5rem; margin-bottom: 1.5rem; fill: none; stroke: var(--ink); stroke-width: 2; stroke-linejoin: round; } .in { fill: var(--biller); stroke: none; }
    h1 { margin: 0 0 2rem; font-size: clamp(2rem, 1.5rem + 1.6vw, 2.75rem); font-weight: 620; font-stretch: 116%; letter-spacing: -.025em; line-height: 1.08; text-wrap: balance; }
    label { font-weight: 600; margin-bottom: .375rem; } input { font-size: 1.125rem; padding: .75rem .875rem; background: var(--side); text-transform: uppercase; } input[aria-invalid='true'] { border-color: var(--bad); }
    p { margin: .5rem 0 1.5rem; color: var(--soft); font-size: .875rem; min-height: 1.5em; } p.bad { color: var(--bad); } .primary { padding: .75rem 1rem; font-size: 1rem; }
    @media (max-width: 860px) { :host { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(9rem, 1fr) auto; } app-stage { grid-area: 1 / 1; } form { grid-area: 2 / 1; padding: 1.5rem 1.25rem 2rem; border-right: 0; border-top: 1px solid var(--line); } svg { display: none; } h1 { margin-bottom: 1.25rem; } }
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
