import { Injectable, signal } from '@angular/core';

const KEY = 'biller-ai.auuid';

/** The same spelling and rule as the backend. Empty when this is not an AUUID. */
export function cleanAuuid(value: string): string {
  const auuid = value.trim().toUpperCase();
  return /^[A-Z0-9][A-Z0-9._-]{2,31}$/.test(auuid) ? auuid : '';
}

/** Who is using this browser. There is no password, so this is a name for the history and not proof of identity. */
@Injectable({ providedIn: 'root' })
export class Session {
  readonly auuid = signal(this.saved());

  signIn(value: string): boolean {
    const auuid = cleanAuuid(value);
    if (!auuid) return false;
    try {
      localStorage.setItem(KEY, auuid);
    } catch {
      // They will be asked again next time.
    }
    this.auuid.set(auuid);
    return true;
  }

  /** Browser storage for this person only, so that people who share a browser do not see each other's work. */
  read(key: string): string | null {
    try {
      const mine = localStorage.getItem(this.own(key));
      const old = localStorage.getItem(key);
      if (mine !== null || old === null || !this.auuid()) return mine;
      // Work saved before sign-in existed goes to the first person who signs in.
      localStorage.setItem(this.own(key), old);
      localStorage.removeItem(key);
      return old;
    } catch {
      return null;
    }
  }
  /** Throws when the browser has no room left. */
  write(key: string, value: string) {
    localStorage.setItem(this.own(key), value);
  }
  private own(key: string) {
    return `${key}.${this.auuid()}`;
  }

  /** Reloading drops everything that was open. */
  signOut() {
    try {
      localStorage.removeItem(KEY);
    } catch {
      // Nothing was saved.
    }
    location.reload();
  }

  private saved() {
    try {
      return cleanAuuid(localStorage.getItem(KEY) ?? '');
    } catch {
      return '';
    }
  }
}
