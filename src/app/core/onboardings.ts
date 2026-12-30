import { inject, Injectable, signal } from '@angular/core';
import { Api, partOf } from './api';
import { Desk } from './desk';
import { Json, Onboarding, OnboardedApi, OnboardingRecord, OnboardingRules, Operation, Part, Partner, Placed, Point, Side } from './models';
import { baseOf, Partners, tidy } from './partners';
import { Proofs } from './proofs';
import { SIDES, typedSecret, Work, Works } from './works';

const NEW: Onboarding = { answers: {}, works: {}, verified: {}, seen: [], changes: [] };
/** What a template is made of. A new test or a note changes none of it. */
const CORE: (keyof Part)[] = ['source_format', 'target_format', 'template', 'source', 'headers', 'properties', 'target', 'url'];
const core = (part?: Part) => JSON.stringify(CORE.map((key) => part?.[key] || null));
/** The kind of API behind a name: ProcessTxnPull and ProcessTxn1 answer in the same way as ProcessTxn. */
export const kindOf = (name: string) => name.replace(/\d+$/, '').replace(/Pull$/, '');
/** One point of the report, so that it is known again after everything is worked out once more. */
export const keyOf = (point: Point) => `${point.field}|${point.why}`;
/** Questions for the partner. They do not stand in the way. */
export const asksPartner = (point: Point) => point.field === 'contract';

/** What is still to do, in words. */
export function told(missing: number, confirm: number): string {
  const said = [missing && `${missing} ${missing === 1 ? 'value is' : 'values are'} missing`, confirm && `${confirm} ${confirm === 1 ? 'point has' : 'points have'} to be confirmed`].filter(Boolean).join(' and ');
  return said && said + '.';
}

export type Verified = 'yes' | 'changed' | 'no';

/** Onboarding a partner from its contract: every API is verified first, then everything else that was mapped, and all of it becomes one record. */
@Injectable({ providedIn: 'root' })
export class Onboardings {
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly partners = inject(Partners);
  private readonly proofs = inject(Proofs);
  private readonly works = inject(Works);
  /** The records by the id of the document, worked out from what is kept. */
  readonly made = signal<Record<string, OnboardingRecord | undefined>>({});
  readonly busy = signal(false);
  readonly problem = signal('');
  readonly rules = signal<OnboardingRules | null>(null);
  /** The API that is being tested. */
  readonly testing = signal('');
  private turn = 0;

  of(partner: Partner): Onboarding {
    return { ...NEW, ...partner.onboarding };
  }
  async start(id: string) {
    if (!this.rules()) void this.api.onboardingRules().then((rules) => this.rules.set(rules)).catch(() => undefined);
    const partner = this.partners.find(id);
    if (!partner) return;
    if (!partner.onboarding && !partner.placed) {
      const place = this.place(partner);
      if (place.opco !== partner.opco || place.placed) this.partners.settle(id, place);
    }
    if (!this.made()[id]) await this.refresh(id);
  }

  /** The country that the contract is for. When several fit, a person chooses. When it names none, it is the one that someone works in. */
  private place({ country, opco }: Partner): Partial<Partner> {
    const here = this.desk.opcos().map((one) => one.code);
    if (country?.code && (!here.length || here.includes(country.code))) return { opco: country.code, placed: 'contract' };
    if (country?.code || country?.candidates.length) return { opco: '' };
    return this.desk.opco() || opco ? { opco: this.desk.opco() || opco, placed: 'desk' } : { opco };
  }
  /** Work the record out again. false: the backend refused what someone entered. */
  async refresh(id: string): Promise<boolean> {
    const partner = this.partners.find(id);
    if (!partner?.opco) return true;
    const turn = ++this.turn;
    const { answers, verified, changes } = this.of(partner);
    this.busy.set(true);
    try {
      const templates = Object.fromEntries(Object.entries(verified).map(([api, { parts, settings }]) => [api, { ...parts, ...(settings ? { settings } : {}) }]));
      const made = await this.api.onboarding({ opco: partner.opco, document: documentOf(partner, verified), answers, templates, changes });
      // Something was entered meanwhile, and its answer is on the way.
      if (turn === this.turn) {
        this.made.update((all) => ({ ...all, [id]: made }));
        this.problem.set('');
      }
      return true;
    } catch (error) {
      if (turn === this.turn) this.problem.set((error as Error).message);
      return false;
    } finally {
      if (turn === this.turn) this.busy.set(false);
    }
  }
  /** Something was entered. When it cannot be used, it is as before, and the reason is said. */
  private async set(id: string, values: Partial<Onboarding>) {
    const before = this.of(this.partners.find(id)!);
    this.partners.onboard(id, { ...before, ...values });
    if (await this.refresh(id)) return true;
    const why = this.problem();
    if (!this.made()[id]) return false;
    this.partners.onboard(id, before);
    this.problem.set('');
    this.desk.say(why, 'bad');
    return false;
  }

  // ---------------------------------------------------------------- the partner

  async country(id: string, opco: string) {
    this.partners.settle(id, { opco, placed: 'you' });
    this.made.update((all) => ({ ...all, [id]: undefined }));
    await this.refresh(id);
  }
  async rename(id: string, name: string) {
    this.partners.rename(id, name);
    await this.answer(id, 'name', name);
  }
  async rebase(id: string, typed: string) {
    const [partner, base] = [this.partners.find(id)!, tidy(typed)];
    const before = baseOf(partner);
    if (!base) return this.desk.say('This is no domain. Write it like https://api.partner.com.', 'bad');
    if (!before || before === base) return;
    this.partners.rebase(id, base);
    const now = this.of(this.partners.find(id)!);
    for (const work of Object.values(now.works)) this.works.rebase(work, before, base);
    const verified = Object.fromEntries(Object.entries(now.verified).map(([api, one]) => [api, { ...one, parts: { ...one.parts, ...(one.parts.request ? { request: { ...one.parts.request, url: one.parts.request.url?.replace(before, base) } } : {}) }, ...(one.url ? { url: one.url.replace(before, base) } : {}) }]));
    await this.set(id, { verified });
  }

  // ---------------------------------------------------------------- the APIs

  /** The name that the platform has for an API. null: it is not onboarded. '': as it was worked out. */
  async name(id: string, api: string, name: string | null) {
    const now = this.of(this.partners.find(id)!);
    const { [`api:${api}`]: _, ...answers } = now.answers;
    const before = this.made()[id]?.apis.find((one) => one.id === api)?.name;
    // Another kind of API answers in another way, so its templates are made again.
    const same = name !== null && !!before && kindOf(before) === kindOf(name);
    const without = <T>(all: Record<string, T>) => Object.fromEntries(Object.entries(all).filter(([key]) => same || key !== api));
    await this.set(id, { answers: name === '' ? answers : { ...answers, [`api:${api}`]: name }, works: without(now.works), verified: without(now.verified) });
  }
  async method(id: string, api: string, method: string) {
    this.partners.change(id, api, { method });
    await this.refresh(id);
  }
  /** Its transformation, to open and change it. It is made from what the record has when someone wants it. */
  async work(id: string, one: OnboardedApi): Promise<Work | undefined> {
    const partner = this.partners.find(id)!;
    const now = this.of(partner);
    const known = this.works.all().find((w) => w.id === now.works[one.id]);
    const code = String(this.made()[id]?.record['code'] ?? '');
    const called = { name: `${one.name}, ${partner.partner}`, ...(code && (!known?.flow || MADE.test(known.flow)) ? { flow: `${code}-${code}-${one.name}-0` } : {}) };
    if (known) {
      this.works.patch(known.id, called, false);
      await this.works.wake(known.id);
      return this.works.all().find((w) => w.id === known.id);
    }
    const operation = partner.operations.find((o) => o.id === one.id);
    if (!operation) return undefined;
    const made = await this.desk.run(`Opening ${one.name}`, () => this.partners.toWork({ request: one.request, response: one.response, problems: one.problems, open: one.open }, operation, partner, kindOf(one.name)));
    if (!made) return undefined;
    this.works.patch(made, called, false);
    const latest = this.of(this.partners.find(id)!);
    this.partners.onboard(id, { ...latest, works: { ...latest.works, [one.id]: made } });
    return this.works.all().find((w) => w.id === made);
  }
  /** The partner that a transformation is onboarded for. */
  whose(work: Work): Partner | undefined {
    return this.partners.all().find((p) => p.id === work.partner && Object.values(p.onboarding?.works ?? {}).includes(work.id));
  }
  opened(partner: Partner, api: string): Work | undefined {
    return this.works.all().find((w) => w.id === this.of(partner).works[api]);
  }
  state(partner: Partner, api: string): Verified {
    const verified = this.of(partner).verified[api];
    if (!verified) return 'no';
    const work = this.opened(partner, api);
    if (!work || this.works.asleep(work.id)) return 'yes';
    const same = SIDES.every((s) => core(work.sides[s] && partOf(work.sides[s]!.view)) === core(verified.parts[s])) && JSON.stringify(settingsOf(work)) === JSON.stringify(verified.settings ?? {}) && (addressAlone(work) ?? '') === (verified.url ?? '');
    return same ? 'yes' : 'changed';
  }
  /** Test both sides. When they pass, the API is verified and its templates go into the record. Otherwise: the side that is wrong, and why. */
  async verify(id: string, one: OnboardedApi): Promise<{ side: Side; why: string } | null> {
    this.testing.set(one.id);
    try {
      let work = await this.work(id, one);
      if (!work) return null;
      if (!work.sides.response) return { side: 'response', why: 'It has no response template yet. Paste what the partner answers.' };
      for (const side of SIDES) {
        if (!work.sides[side]) continue;
        const done = await this.proofs.run(work, side);
        const wrong = done?.proof.checks.find((c) => c.ok === false);
        if (!done?.proof.ok) return { side, why: wrong ? `${wrong.name}: ${wrong.said || 'it goes wrong'}` : 'It was not tested.' };
        work = this.works.all().find((w) => w.id === work!.id) ?? work;
      }
      const parts: Partial<Record<Side, Part>> = {};
      for (const side of SIDES) if (work.sides[side]) parts[side] = partOf(work.sides[side]!.view);
      if (typedSecret({ ...work.settings, headers: work.headers })) this.desk.say('The flow template has a secret in it. It is not kept here, so it is not in the JSON. Enter it where the template is created.', 'info');
      const now = this.of(this.partners.find(id)!);
      await this.set(id, { verified: { ...now.verified, [one.id]: { at: Date.now(), parts, settings: settingsOf(work), ...(addressAlone(work) ? { url: addressAlone(work) } : {}) } } });
      return null;
    } finally {
      this.testing.set('');
    }
  }
  async unverify(id: string, api: string) {
    const { [api]: _, ...verified } = this.of(this.partners.find(id)!).verified;
    await this.set(id, { verified });
  }

  // ---------------------------------------------------------------- the details

  /** A field of the biller. undefined: as it was worked out. */
  async answer(id: string, field: string, value: unknown) {
    const { [field]: _, ...answers } = this.of(this.partners.find(id)!).answers;
    await this.set(id, { answers: value === undefined ? answers : { ...answers, [field]: value } });
  }
  /** Values in the record that no answer stands for. undefined: as it was worked out. */
  async change(id: string, placed: Placed[]) {
    const gone = new Set(placed.map((one) => one.path.join('\n')));
    const kept = this.of(this.partners.find(id)!).changes.filter((one) => !gone.has(one.path.join('\n')));
    await this.set(id, { changes: [...kept, ...placed.filter((one) => one.value !== undefined)] });
  }
  changed(partner: Partner, path: string[]) {
    return this.of(partner).changes.some((one) => one.path.join('\n') === path.join('\n'));
  }
  see(id: string, points: Point[], seen: boolean) {
    const [now, keys] = [this.of(this.partners.find(id)!), points.map(keyOf)];
    this.partners.onboard(id, { ...now, seen: seen ? [...new Set([...now.seen, ...keys])] : now.seen.filter((key) => !keys.includes(key)) });
  }
  /** The points that still wait for someone. */
  open(partner: Partner, made: OnboardingRecord): { missing: Point[]; confirm: Point[] } {
    const seen = new Set(this.of(partner).seen);
    const left = (points: Point[]) => points.filter((point) => !asksPartner(point) && !seen.has(keyOf(point)));
    return { missing: left(made.report.missing), confirm: left(made.report.confirm) };
  }
}

/** A flow name that was made here: code-code-API-0. It follows the code and the name of the API. */
const MADE = /^(.+)-\1-\w+-\d+$/;

/** The fields of the flow template besides its two sides, as someone set them. One with a secret in it is left out. */
function settingsOf(work: Work): Json {
  const all: Json = { ...work.settings, ...(work.method ? { httpMethod: work.method } : {}), ...(work.headers && Object.keys(work.headers).length ? { headers: work.headers } : {}), ...(work.flow && !MADE.test(work.flow) ? { flowName: work.flow } : {}) };
  return Object.fromEntries(Object.entries(all).filter(([key, value]) => !typedSecret(value, key)).sort(([a], [b]) => a.localeCompare(b)));
}
/** The address of a call without a message. With one, the request has it. */
const addressAlone = (work: Work) => (work.sides.request ? undefined : work.url || undefined);

/** What the backend needs of a document. The rest of it stays here. */
function documentOf(partner: Partner, verified: Onboarding['verified']) {
  const operation = ({ id, name, method, url, templateUrl, preset, parameters, headers, request, response, errorResponse, plan, skipped, ...more }: Operation) => ({ id, name, method: method || null, url: verified[id]?.url ?? url, templateUrl, preset, parameters, headers, request, response, errorResponse, plan, skipped, standard: (more as { standard?: unknown }).standard });
  const { settings, questions } = partner as Partner & { settings?: unknown };
  return { partner: partner.partner, settings, questions, operations: partner.operations.map(operation) };
}

/** What is not the same in two records, as places and values. null: a field was added or removed at the top, which is no change of a value. */
export function differences(before: unknown, now: unknown, path: string[] = []): Placed[] | null {
  if (JSON.stringify(before) === JSON.stringify(now)) return [];
  const whole = path.length ? [{ path, value: now }] : null;
  if (Array.isArray(before) && Array.isArray(now)) {
    if (before.length !== now.length) return whole;
    return before.flatMap((one, i) => differences(one, now[i], [...path, String(i)]) ?? []);
  }
  if (!before || !now || typeof before !== 'object' || typeof now !== 'object' || Array.isArray(before) || Array.isArray(now)) return whole;
  const [a, b] = [before as Json, now as Json];
  if (Object.keys(a).length !== Object.keys(b).length || Object.keys(a).some((key) => !(key in b))) return whole;
  return Object.keys(a).flatMap((key) => differences(a[key], b[key], [...path, key]) ?? []);
}
