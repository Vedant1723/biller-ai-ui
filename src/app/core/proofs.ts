import { inject, Injectable, signal } from '@angular/core';
import { Api, partOf } from './api';
import { Cases } from './cases';
import { Side, TestInput, TestRun, View } from './models';
import { SIDES, Work, Works } from './works';

/** As many inputs as the backend takes at once. */
export const AT_ONCE = 30;
/** One thing that was looked at. ok null: it does not stand in the way, and a person should have a look. */
export interface Check { name: string; ok: boolean | null; said: string; /** It could not be run, which says nothing about the template. */ untested?: boolean }
/** What came of the tests of one side. key: what was tested, so that every change of it asks for a new test. */
export interface Proof { key: string; ok: boolean; checks: Check[] }

/** Every run of the last whole test of a side, for the page that shows them one by one. */
export interface Whole { key: string; runs: TestRun[] }

/** A short name for a long text: two texts with the same one are the same (cyrb53). */
function mark(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const char = text.charCodeAt(i);
    a = Math.imul(a ^ char, 2654435761);
    b = Math.imul(b ^ char, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}
const coded = (url = '') => /<#|\$\{/.test(url);

/** The reply that the partner sends when it refuses, as an input: our status has to be another one then. */
export function refusal(view: View): TestInput | null {
  if (view.direction !== 'RESPONSE' || !view.failure?.trim()) return null;
  const status = view.rows.find((r) => /(?:^|\.)status$/i.test(r.target_field));
  return { id: 'failure', name: 'The failed reply', source: view.failure, headers: {}, properties: view.properties, expect: { kind: 'failure', ...(status ? { field: status.target_field, good: view.test.status === 'passed' ? status.value : '' } : {}) }, required: true };
}

/**
 * The tests that a template has to pass before it is saved: it works with its sample, what it writes can be read, a refusal of the partner is no success,
 * and the test cases that someone wrote come out as they should. Other inputs that are worth trying are run too. They only say what to look at.
 */
@Injectable({ providedIn: 'root' })
export class Proofs {
  private readonly api = inject(Api);
  private readonly cases = inject(Cases);
  private readonly works = inject(Works);
  /** The sides that are being tested, by work and side. */
  readonly running = signal<ReadonlySet<string>>(new Set());

  /** What came of each input, by work and side. */
  readonly whole = signal<Record<string, Whole | undefined>>({});

  /** Everything that a test depends on. */
  key(work: Work, side: Side): string {
    const { view } = work.sides[side]!;
    return mark(JSON.stringify([view.template, coded(view.url) ? view.url : '', view.source_format, view.target_format, view.made ? '' : view.source, view.headers, view.properties, view.failure ?? '', this.cases.of(work, side)]));
  }
  /** The last result, as long as nothing changed since. */
  of(work: Work, side: Side): Proof | undefined {
    const found = work.tested?.[side];
    return found && work.sides[side] && found.key === this.key(work, side) ? found : undefined;
  }
  /** It was tested, and changed after that. */
  stale(work: Work, side: Side): boolean {
    return !!work.tested?.[side] && !this.of(work, side);
  }
  /** The sides that have to pass: all of a new template, and of a live one those that are not as they are live. */
  needed(work: Work): Side[] {
    return SIDES.filter((s) => work.sides[s] && (!work.live || this.works.altered(work, s)));
  }
  /** Those that did not pass yet. */
  open(work: Work): Side[] {
    return this.needed(work).filter((s) => !this.of(work, s)?.ok);
  }
  busy(work: Work, side?: Side): boolean {
    return (side ? [side] : SIDES).some((s) => this.running().has(work.id + s));
  }

  /** Test one side on its own. */
  async run(work: Work, side: Side): Promise<{ inputs: TestInput[]; runs: TestRun[]; proof: Proof } | undefined> {
    const now = work.sides[side];
    if (!now) return undefined;
    const [name, part] = [work.id + side, partOf(now.view)];
    this.running.update((all) => new Set([...all, name]));
    try {
      const own = this.cases.of(work, side);
      const no = refusal(now.view);
      const found = (await this.api.test(part, [], work.opco)).inputs;
      const inputs = [...found, ...(no ? [no] : [])];
      const runs: TestRun[] = [];
      const every: TestInput[] = [...inputs, ...own.map((c) => ({ ...c, expect: { ...c.expect } }))];
      for (let at = 0; at < every.length; at += AT_ONCE) runs.push(...(await this.api.test(part, every.slice(at, at + AT_ONCE))).runs);
      return { inputs, runs, proof: this.take(work, side, inputs, runs) };
    } finally {
      this.running.update((all) => new Set([...all].filter((one) => one !== name)));
    }
  }
  /** Keep what came of a whole run. What was run belongs to the work as it was then, so its key does too. */
  take(work: Work, side: Side, inputs: TestInput[], runs: TestRun[]): Proof {
    const proof = { key: this.key(work, side), ...judged(work.sides[side]!.view, inputs, this.cases.of(work, side), runs) };
    this.whole.update((all) => ({ ...all, [work.id + side]: { key: proof.key, runs } }));
    const now = this.works.all().find((w) => w.id === work.id);
    if (now) this.works.patch(work.id, { tested: { ...now.tested, [side]: proof } }, false);
    return proof;
  }
}

/** What a whole run says, in the order in which people ask for it. */
function judged(view: View, inputs: TestInput[], own: { id: string; name: string }[], runs: TestRun[]): { ok: boolean; checks: Check[] } {
  const of = (id: string) => runs.find((r) => r.id === id);
  const checks: Check[] = [];
  const type = view.target_format === 'ISO' ? 'ISO lines' : view.target_format;
  const sample = inputs.find((i) => i.required && i.id !== 'failure');
  const run = sample && of(sample.id);
  if (!run) checks.push({ name: 'Works with the sample', ok: false, said: 'It was not run.' });
  else {
    const name = view.made ? 'Works with a made-up sample' : 'Works with the sample';
    const unread = run.ok === false && /not valid (?:JSON|XML)/.test(run.said + run.error) && !/^The input/.test(run.said);
    if (run.status === 'untested') checks.push({ name, ok: false, said: run.said, untested: true });
    else {
      checks.push({ name, ok: unread ? true : run.ok, said: unread || run.said === 'Works' ? '' : run.said.replace(/^Works\. /, '') });
      if (run.ok !== false || unread) checks.push({ name: `Writes valid ${type}`, ok: !unread, said: unread ? run.said : '' });
    }
  }
  const no = of('failure');
  if (no) checks.push({ name: 'A failed reply is no success', ok: no.status === 'untested' ? false : no.ok, said: no.ok === true ? '' : no.said });
  for (const one of own) {
    const r = of(one.id);
    checks.push({ name: one.name || 'Your test case', ok: r ? (r.status === 'untested' ? false : r.ok) : false, said: r?.ok === true ? '' : (r?.said ?? 'It was not run.') });
  }
  const ok = checks.every((c) => c.ok !== false);
  const open = view.rows.filter((r) => r.check).length;
  if (open) checks.push({ name: 'Every field is decided', ok: null, said: `${open} ${open === 1 ? 'field' : 'fields'} to look at` });
  const more = inputs.filter((i) => !i.required).map((i) => of(i.id)).filter((r) => !!r);
  const odd = more.filter((r) => r.ok !== true).length;
  if (more.length) checks.push({ name: `${more.length} other ${more.length === 1 ? 'input' : 'inputs'}, such as missing fields and quotes`, ok: odd ? null : true, said: odd ? `${odd} to look at` : '' });
  return { ok, checks };
}
