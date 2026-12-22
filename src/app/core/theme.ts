import { Injectable, signal } from '@angular/core';

export type ThemeName = 'light' | 'dark';

/** Kept on the device, not per person: the sign-in page uses it too. public/theme.js reads the same key before the page draws. */
export const THEME_KEY = 'biller-ai.theme';

/** The single place the colour theme is chosen, saved and applied. The colours themselves are in styles.css. */
@Injectable({ providedIn: 'root' })
export class Theme {
  readonly name = signal<ThemeName>(Theme.first());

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

  /** What the person chose before, or else what the computer is set to. */
  private static first(): ThemeName {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Fall through to the computer's setting.
    }
    return typeof matchMedia === 'function' && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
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
    meta.content = name === 'light' ? '#ffffff' : '#181e25';
  }
}
