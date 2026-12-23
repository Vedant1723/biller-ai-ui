import { effect, Injectable, signal } from '@angular/core';

/** The logo of the organisation, when config.json names a file for it. */
@Injectable({ providedIn: 'root' })
export class Brand {
  /** Its address. Empty: there is none, so our own mark is shown. null: not known yet, so nothing is shown that would be replaced at once. */
  readonly logo = signal<string | null>(null);

  constructor() {
    const named = async () => (await (await fetch('config.json', { cache: 'no-store' })).json()).logo;
    named().then((logo) => this.logo.set(typeof logo === 'string' ? logo.trim() : ''), () => this.logo.set(''));
    // The tab of the browser shows the same.
    const icon = document.querySelector<HTMLLinkElement>('link[rel=icon]');
    const ours = icon?.getAttribute('href') ?? '';
    effect(() => {
      const logo = this.logo();
      if (!icon || logo === null) return;
      icon.removeAttribute('type');
      icon.setAttribute('href', logo || ours);
    });
  }
}
