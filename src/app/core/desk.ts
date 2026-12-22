import { computed, inject, Injectable, signal } from '@angular/core';
import { Api, NEEDS_API_LEVEL } from './api';
import { Sought, Status } from './models';
import { Session } from './session';

export interface Toast {
  at: number;
  text: string;
  tone: 'good' | 'bad' | 'info';
  action?: { name: string; run: () => void };
}

/** What every page shares: the country in use, whether the backend is there, and short messages. */
@Injectable({ providedIn: 'root' })
export class Desk {
  private readonly api = inject(Api);
  private readonly session = inject(Session);
  readonly status = signal<Status | null>(null);
  readonly online = signal<boolean | null>(null);
  readonly outdated = signal(false);
  readonly opco = signal('');
  /** What the search looks for. */
  readonly kind = signal<Sought>('template');
  readonly toast = signal<Toast | null>(null);
  /** What is going on, in words. Empty: nothing. */
  readonly busy = signal('');
  readonly opcos = computed(() => this.status()?.opcos ?? []);
  /** The organisation's systems can be read. */
  readonly connected = computed(() => !!this.status()?.connected && !this.status()?.missing?.length);
  /** They can be read, but nothing can be saved there. */
  readonly locked = computed(() => this.connected() && !this.status()!.writes);
  private clock?: ReturnType<typeof setTimeout>;

  async start() {
    this.opco.set(this.session.read('biller-ai.country') ?? '');
    this.kind.set((this.session.read('biller-ai.kind') as Sought | null) ?? 'template');
    await this.api.configure();
    await this.look();
    setInterval(() => void this.look(), 60_000);
  }

  private async look() {
    const { online, level } = await this.api.ready();
    this.online.set(online);
    if (level !== null) this.outdated.set(level < NEEDS_API_LEVEL);
    const before = this.status();
    // What is switched off or not connected may be there after the next deployment.
    if (!online || (before && this.connected() && !this.locked()) || !this.session.auuid()) return;
    try {
      const status = await this.api.status();
      if (JSON.stringify(status) !== JSON.stringify(before)) this.status.set(status);
      if (!status.opcos.some((o) => o.code === this.opco())) this.opco.set('');
    } catch {
      // Asked again with the next look.
    }
  }
  /** After signing in, without waiting for the next look. */
  refresh() {
    return this.look();
  }

  country(code: string | undefined) {
    return this.opcos().find((o) => o.code === code)?.name ?? code ?? '';
  }
  choose(code: string) {
    this.opco.set(code);
    this.keep('country', code);
  }
  seek(kind: Sought) {
    this.kind.set(kind);
    this.keep('kind', kind);
  }
  private keep(name: string, value: string) {
    try {
      this.session.write('biller-ai.' + name, value);
    } catch {
      // It is asked for again next time.
    }
  }

  say(text: string, tone: Toast['tone'] = 'good', action?: Toast['action']) {
    clearTimeout(this.clock);
    this.toast.set({ at: Date.now(), text, tone, action });
    this.clock = setTimeout(() => this.toast.set(null), tone === 'bad' ? 12_000 : action ? 8000 : 5000);
  }
  /** Do something that takes a moment. A failure is said, and undefined comes back. */
  async run<T>(what: string, work: () => Promise<T>): Promise<T | undefined> {
    this.busy.set(what);
    try {
      return await work();
    } catch (error) {
      this.say((error as Error).message, 'bad');
      return undefined;
    } finally {
      this.busy.set('');
    }
  }
}
