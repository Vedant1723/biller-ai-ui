import { computed, Injectable, signal } from '@angular/core';

/** Where the person is, kept in the address after #, so that Back, a reload and a shared link all work. */
@Injectable({ providedIn: 'root' })
export class Nav {
  // The browser tells about every step that go() has made already. The same place twice is one step, or everything would be read twice.
  private readonly path = signal(this.read(), { equal: (a, b) => a.length === b.length && a.every((part, i) => part === b[i]) });
  readonly page = computed(() => this.path()[0] || 'home');
  readonly parts = computed(() => this.path().slice(1));

  constructor() {
    window.addEventListener('hashchange', () => this.path.set(this.read()));
  }

  go(...parts: string[]) {
    const next = '#/' + parts.map(encodeURIComponent).join('/');
    if (location.hash === next) return;
    location.hash = next;
    // At once, and not only when the browser gets round to telling.
    this.path.set(this.read());
    document.documentElement.scrollTop = 0;
  }
  /** The same, without a step that Back would return to. */
  replace(...parts: string[]) {
    history.replaceState(null, '', '#/' + parts.map(encodeURIComponent).join('/'));
    this.path.set(this.read());
  }

  private read(): string[] {
    return location.hash.replace(/^#\/?/, '').split('/').filter(Boolean).map((part) => {
      try {
        return decodeURIComponent(part);
      } catch {
        return part;
      }
    });
  }
}
