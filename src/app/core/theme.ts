import { Injectable, signal } from '@angular/core';

export type ThemeName = 'light' | 'dark';

/** Kept on the device, not per person: the sign-in page uses it too. public/theme.js reads the same key before the page draws. */
export const THEME_KEY = 'biller-ai.theme';

/** The single place the colour theme is chosen, saved and applied. The colours themselves are in styles.css. */
@Injectable({ providedIn: 'root' })
export class Theme {
  readonly name = signal<ThemeName>(Theme.saved());

  constructor() {
    this.apply(this.name(), false);
  }

  toggle() {
    this.set(this.name() === 'dark' ? 'light' : 'dark');
  }

  set(name: ThemeName) {
    this.name.set(name);
    try {
      localStorage.setItem(THEME_KEY, name);
    } catch {
      // Private browsing: the choice lasts until the page is closed.
    }
    this.apply(name, true);
  }

  /** Dark stays the default, so nothing changes for people who never switch. */
  private static saved(): ThemeName {
    try {
      return localStorage.getItem(THEME_KEY) === 'light' ? 'light' : 'dark';
    } catch {
      return 'dark';
    }
  }

  private apply(name: ThemeName, fade: boolean) {
    const root = document.documentElement;
    if (fade) {
      root.classList.add('theme-change');
      setTimeout(() => root.classList.remove('theme-change'), 250);
    }
    root.dataset['theme'] = name;
    // Browser chrome on phones follows the page.
    let meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (!meta) {
      meta = document.createElement('meta');
      meta.name = 'theme-color';
      document.head.append(meta);
    }
    meta.content = name === 'light' ? '#ffffff' : '#0b161c';
  }
}
