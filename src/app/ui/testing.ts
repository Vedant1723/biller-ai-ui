import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { TestInput } from '../core/models';
import { Proofs } from '../core/proofs';
import { Works } from '../core/works';

/** What the backend says when a test does not care: every input works, nothing gets a name, and a new record is empty. */
export const ANSWERS = {
  test: async (_: unknown, inputs: TestInput[] = []) =>
    inputs.length ? { inputs: [], runs: inputs.map(({ id }) => ({ id, status: 'passed', ok: true, said: 'Works', error: '', output: '{}', fixes: [] })) }
      : { inputs: [{ id: '0', name: 'The sample', source: '{}', headers: {}, properties: {}, expect: { kind: 'works', sample: true }, required: true }], runs: [] },
  name: async () => ({ name: '', others: [], like: '', why: '' }),
  create: async () => ({ body: {} }),
};

/** A template opens with its details. Most tests are about its fields, and take for granted that it passed its own tests: those have a spec of their own. */
export async function toItsFields(root: HTMLElement, settle: () => Promise<void>) {
  vi.spyOn(TestBed.inject(Proofs), 'open').mockReturnValue([]);
  const side = TestBed.inject(Works).current()?.side;
  if (!side) return;
  [...root.querySelectorAll<HTMLElement>('.sides [role=tab]')].find((tab) => tab.textContent!.trim().startsWith(side === 'request' ? 'Request' : 'Response'))?.click();
  await settle();
}
