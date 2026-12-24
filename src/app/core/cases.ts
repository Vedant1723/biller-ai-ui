import { inject, Injectable, signal } from '@angular/core';
import { Session } from './session';
import { Side, TestInput } from './models';
import type { Work } from './works';

const KEY = 'biller-ai.cases.1';
/** What a test case of someone expects: that it works with these values in the output, or that it stops. */
export interface Expected { kind: 'own'; stops?: boolean; text?: string; checks: Check[] }
export interface Check { field: string; operator: string; value: string }
export type Case = Omit<TestInput, 'expect'> & { expect: Expected };
type Kept = Record<string, Partial<Record<Side, Case[]>>>;
export const MOST_CASES = 40;

/** Test cases that a person wrote. They stay with the template, also when it is opened again another day. */
@Injectable({ providedIn: 'root' })
export class Cases {
  private readonly session = inject(Session);
  private readonly all = signal<Kept>({});

  start() {
    try {
      this.all.set(JSON.parse(this.session.read(KEY) ?? '{}'));
    } catch {
      this.all.set({});
    }
  }
  /** A live template is the same one whenever it is opened. */
  private key(work: Work) {
    return work.live ? `live:${work.opco}:${work.live.tenantId ?? ''}:${work.live.id}` : work.id;
  }
  of(work: Work, side: Side): Case[] {
    return this.all()[this.key(work)]?.[side] ?? [];
  }
  /** Returns false when the browser has no room for it. */
  set(work: Work, side: Side, cases: Case[]): boolean {
    const key = this.key(work);
    return this.keep({ ...this.all(), [key]: { ...this.all()[key], [side]: cases } });
  }
  /** A new template was saved: its test cases go along to the live one. */
  move(before: Work, after: Work) {
    const [from, to] = [this.key(before), this.key(after)];
    const { [from]: cases, ...rest } = this.all();
    if (cases && from !== to) this.keep({ ...rest, [to]: { ...cases, ...rest[to] } });
  }
  private keep(all: Kept): boolean {
    const kept: Kept = Object.fromEntries(Object.entries(all).filter(([, sides]) => Object.values(sides).some((list) => list?.length)));
    this.all.set(kept);
    try {
      this.session.write(KEY, JSON.stringify(kept));
      return true;
    } catch {
      return false;
    }
  }
}
