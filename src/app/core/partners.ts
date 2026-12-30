import { computed, inject, Injectable, signal } from '@angular/core';
import { Api, OWN } from './api';
import { Desk } from './desk';
import { Built, MappingRow, Note, Onboarded, Onboarding, Operation, Partner, Sample, Side } from './models';
import { Nav } from './nav';
import { Session } from './session';
import { leaf, pretty, prettyXml } from './text';
import { Step } from './upload';
import { SIDES, Works } from './works';

const KEY = 'biller-ai.partners.2';
const text = (payload: unknown) => (typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2));
/** APIs that are built by themselves. A document can have hundreds, and each one takes the backend a second or so. */
export const BY_ITSELF = 10;
/** What a file dialog offers. The backend looks at what is in a file, so the list only helps to find it. */
export const DOCUMENTS = '.pdf,.docx,.docm,.doc,.rtf,.odt,.xlsx,.xlsm,.xls,.ods,.csv,.tsv,.pptx,.html,.htm,.txt,.md,.json,.yaml,.yml,.xml,.wsdl,.raml,.apib,.har,.http,.eml,.msg,.zip,.png,.jpg,.jpeg,.tif,.tiff,.postman_collection';

/** Documents of partners. Every API in one becomes a transformation by itself, as soon as it is read. */
@Injectable({ providedIn: 'root' })
export class Partners {
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly nav = inject(Nav);
  private readonly session = inject(Session);
  private readonly works = inject(Works);
  readonly all = signal<Partner[]>([]);
  /** What is going on with a file: percent sent, null while the backend reads, or how far it is with a long one. Undefined: nothing. */
  readonly sending = signal<Step | undefined>(undefined);
  /** The same in words. */
  readonly step = computed(() => inWords(this.sending()));
  readonly building = signal('');
  /** How many are waiting to be built. */
  readonly waiting = signal(0);

  start() {
    try {
      this.all.set(JSON.parse(this.session.read(KEY) ?? '[]'));
    } catch {
      this.all.set([]);
    }
  }
  find(id: string) {
    return this.all().find((p) => p.id === id);
  }

  /** Read a file and build everything in it that can be built. */
  async read(file: File, onboard = false) {
    this.sending.set(0);
    const document = await this.desk.run(`Reading ${file.name}`, () => this.api.document(file, (step) => this.sending.set(step)));
    this.sending.set(undefined);
    if (!document) return;
    if (!document.operations.length) {
      this.desk.say(`No API was found in ${file.name}. Paste one of its samples instead.`, 'info');
      return;
    }
    // Of a document with one API, that one is what people want to see.
    const single = document.operations.length === 1;
    const partner: Partner = { ...document, id: Date.now().toString(36), opco: this.desk.opco(), updated: Date.now(), operations: document.operations.map((o) => ({ ...o, planPreset: o.preset, ...(o.facts ? { facts: o.facts.filter((f) => f.status === 'STATED') } : {}) })) };
    this.keep([partner, ...this.all()]);
    if (onboard) return void this.nav.go('onboard', partner.id);
    this.nav.go('partner', partner.id);
    await this.buildMany(partner.id, open(partner).slice(0, BY_ITSELF));
    const work = single && this.find(partner.id)?.operations[0].work;
    if (work && this.nav.page() === 'partner' && this.nav.parts()[0] === partner.id) this.nav.go('t', work);
  }
  /** Several documents, one after the other. */
  async readAll(files: Iterable<File>) {
    for (const file of files) await this.read(file);
  }
  /** Everything in a document that fits one of our standard APIs and is not built yet. */
  buildRest(partnerId: string) {
    const partner = this.find(partnerId);
    return this.buildMany(partnerId, partner ? open(partner) : []);
  }
  /** Templates for the APIs that none of ours fits, with a format of ours that is proposed for each. */
  async buildOwn(partnerId: string) {
    const partner = this.find(partnerId);
    const operations = partner ? own(partner) : [];
    this.waiting.set(operations.length);
    for (const { id } of operations) {
      if (!this.waiting()) break;
      await this.build(partnerId, id, OWN);
      this.waiting.update((n) => Math.max(0, n - 1));
    }
    this.waiting.set(0);
  }
  private async buildMany(partnerId: string, operations: Operation[]) {
    this.waiting.set(operations.length);
    // Someone may stop it, remove the document, or build one of them before its turn.
    for (const { id } of operations) {
      if (!this.waiting()) break;
      const now = this.find(partnerId)?.operations.find((o) => o.id === id);
      if (now && !now.work && !now.skipped) await this.build(partnerId, id);
      this.waiting.update((n) => Math.max(0, n - 1));
    }
    this.waiting.set(0);
  }

  /** What a person says an API is. The backend remembers it for the next version of the document. */
  async choose(partnerId: string, operationId: string, preset: string | null) {
    const operation = this.find(partnerId)?.operations.find((o) => o.id === operationId);
    if (!operation) return;
    void this.api.choose(operation, preset).catch(() => undefined);
    if (preset) return this.build(partnerId, operationId, preset);
    this.change(partnerId, operationId, { preset: null, work: undefined, problem: undefined, skipped: { category: 'OTHER', reason: 'You use the partner’s own request and response for this one.' } });
  }

  /** One API of a document, as a transformation. */
  async build(partnerId: string, operationId: string, preset?: string) {
    const operation = this.find(partnerId)?.operations.find((o) => o.id === operationId);
    const chosen = preset ?? operation?.preset;
    if (!operation || !chosen) return;
    this.building.set(operationId);
    if (operation.skipped) this.change(partnerId, operationId, { preset: chosen, skipped: null });
    try {
      const built = await this.api.onboard(operation, chosen, this.find(partnerId)?.opco || this.desk.opco());
      const work = await this.toWork(built, operation, this.find(partnerId)!, chosen, operation.work);
      const problem = Object.entries(built.problems).map(([side, said]) => `The ${side}: ${said}`).join(' ');
      this.change(partnerId, operationId, { preset: chosen, open: built.open, work: work ?? undefined, missing: built.problems, problem: work ? problem : problem || 'The document has no sample or field table for this API. Paste a sample to build it.' });
      // Someone who builds it again from the page of its template goes on with the new one.
      if (work && operation.work && location.hash === `#/t/${operation.work}`) location.hash = `#/t/${work}`;
    } catch (error) {
      this.change(partnerId, operationId, { preset: chosen, problem: (error as Error).message });
    } finally {
      this.building.set('');
    }
  }
  /** Templates that were made, as something to work on. before: the one that it takes the place of. */
  async toWork(built: Onboarded, operation: Operation, partner: Partner, api: string, before?: string) {
    const sides: Built['sides'] = {};
    for (const side of SIDES) {
      const made = built[side];
      if (!made) continue;
      const questions = (operation.review ?? []).filter((r) => r.field && (!built.open || built.open.includes(r.field))).map((r) => r.field!);
      sides[side] = await this.api.open({
        direction: side === 'request' ? 'REQUEST' : 'RESPONSE', source_format: made.source_format, target_format: made.target_format, template: made.result.template,
        source: text(made.source), headers: {}, properties: {}, target: text(made.target), notes: notesOf(made.result.mappings, questions), auto: true,
        ...(side === 'request' ? { url: made.result.url ?? addressOf(operation), names: made.result.names ?? [] } : {}),
      });
      if (side === 'response' && operation.errorResponse) sides[side]!.failure = text(operation.errorResponse.payload);
    }
    if (!Object.keys(sides).length) return null;
    if (before) this.works.all.update((all) => all.filter((w) => w.id !== before));
    return this.works.add(this.works.from({ kind: 'built', sides, url: addressOf(operation), method: operation.method }, { partner: partner.id, api, opco: partner.opco || this.desk.opco() || (this.desk.opcos().some((o) => o.code === operation.plan?.about?.country) ? operation.plan!.about!.country! : ''), title: operation.name, says: (operation.plan?.evidence ?? '').slice(0, 400), ...(operation.dummyUrl ? { dummy: addressOf(operation) } : {}), name: `${operation.name}, ${partner.partner}`, who: partner.partner }));
  }

  /** Where someone is with onboarding it. */
  onboard(id: string, onboarding: Onboarding) {
    this.keep(this.all().map((p) => (p.id === id ? { ...p, updated: Date.now(), onboarding } : p)));
  }
  settle(id: string, values: Partial<Partner>) {
    this.keep(this.all().map((p) => (p.id === id ? { ...p, ...values } : p)));
  }
  change(partnerId: string, operationId: string, values: Partial<Operation>) {
    this.keep(this.all().map((p) => (p.id === partnerId ? { ...p, updated: Date.now(), operations: p.operations.map((o) => (o.id === operationId ? { ...o, ...values } : o)) } : p)));
  }
  /** The domain of the partner, for every API of the document and for what was built from it and is not live yet. */
  rebase(id: string, given: string) {
    const partner = this.find(id);
    const before = partner && baseOf(partner);
    const base = tidy(given);
    if (!partner || !before || !base || base === before) return;
    const moved = new Map<string, string>();
    const operations = partner.operations.map((o) => {
      const url = under(o.url, before);
      if (url === null) return o;
      const kept = o.templateUrl === undefined ? {} : { templateUrl: base + (under(o.templateUrl, before) ?? '') };
      moved.set(o.id, addressOf({ url: base + url, ...kept }));
      return { ...o, ...kept, url: base + url, dummyUrl: false, addressNote: o.dummyUrl && !o.path ? 'The document has no path for this API, so check the end of the address.' : o.addressNote && !o.dummyUrl ? o.addressNote : '' };
    });
    this.keep(this.all().map((p) => (p.id === id ? { ...p, base, updated: Date.now(), operations } : p)));
    for (const o of partner.operations) {
      const work = this.works.all().find((w) => w.id === o.work);
      if (work && !work.live && moved.has(o.id)) this.works.rebase(work.id, before, base);
    }
  }
  rename(id: string, partner: string) {
    // What was built from it and is not live yet is named after the partner too.
    const before = this.find(id)?.partner;
    for (const w of this.works.all()) if (w.partner === id && !w.live && w.who === before) this.works.patch(w.id, { who: partner, name: w.name.endsWith(', ' + before) ? w.name.slice(0, -before!.length) + partner : w.name }, false);
    this.keep(this.all().map((p) => (p.id === id ? { ...p, partner } : p)));
  }
  remove(id: string) {
    const before = this.all();
    this.keep(before.filter((p) => p.id !== id));
    this.nav.go();
    this.desk.say('The document is removed from your list. What was built from it stays.', 'info', { name: 'Undo', run: () => this.keep(before) });
  }
  private keep(all: Partner[]) {
    this.all.set(all.slice(0, 20));
    for (let list = this.all(); list.length; list = list.slice(0, -1)) {
      try {
        this.session.write(KEY, JSON.stringify(list));
        return;
      } catch {
        // No room left: the oldest document goes.
      }
    }
    if (!all.length) this.session.write(KEY, '[]');
  }
}

/** A sample the way a person reads it: laid out, and a message of numbered fields with one field on each line. */
export function said(sample?: Sample | null): string {
  if (!sample) return '';
  if (sample.format === 'ISO' && sample.payload && typeof sample.payload === 'object') return Object.entries(sample.payload).map(([field, value]) => `${field}=${value}`).join('\n');
  if (typeof sample.payload !== 'string') return JSON.stringify(sample.payload, null, 2);
  return sample.format === 'XML' ? prettyXml(sample.payload) : pretty(sample.payload);
}
/** The types of a partner's messages: "XML", or "XML request, JSON response" when they are not the same. */
export function kinds(o: Operation): string {
  const name = (sample: Sample | null) => (sample?.format === 'ISO' ? 'ISO 8583' : (sample?.format ?? ''));
  const [asked, answered] = [name(o.request), name(o.response ?? o.errorResponse)];
  return !asked || !answered || asked === answered ? asked || answered : `${asked} request, ${answered} response`;
}
/** What is left to ask the partner. Much of what a document does not say is settled when the template is built. */
/** How the answer of an API says whether it worked, as a sentence: "Success when STATUS is 200, else failed. Its text is in MESSAGE." */
export function outcomeOf(o: Pick<Operation, 'outcome'>) {
  const now = o.outcome;
  if (!now) return '';
  const some = (values: string[]) => (values.length > 5 ? `${values.slice(0, 4).join(', ')} or ${values.length - 4} more` : values.length > 1 ? `${values.slice(0, -1).join(', ')} or ${values.at(-1)}` : (values[0] ?? ''));
  const waits = now.pending.length ? `pending when it is ${some(now.pending)}` : '';
  const text = now.message ? ` Its text is in ${leaf(now.message)}.` : '';
  if (!now.success.length && !now.present) return `${leaf(now.field)} says how it went${waits ? `, ${waits}` : ''}. The document does not say which value means success.${text}`;
  return `Success when ${leaf(now.field)} is ${now.present ? 'there' : some(now.success)}, ${waits ? `${waits}, ` : ''}else failed.${text}`;
}

export const questionsOf = (o: Operation) => (o.review ?? []).filter((r) => !r.field || !o.open || o.open.includes(r.field));
/** Those that none of ours fits, and that have no template yet. */
export const own = (partner: Partner) => partner.operations.filter((o) => !fits(o) && !o.problem && (!!o.request || !!o.response));
/** Does it go through one of our standard APIs? The others keep the request and the response of the partner. */
export const fits = (o: Operation) => !!o.work || (!!o.preset && !o.skipped);
/** The address of an API as its flow template keeps it. */
export const addressOf = (o: Pick<Operation, 'url' | 'templateUrl'>) => o.templateUrl ?? o.url;
/** The domain that the APIs of a document are at. */
export function baseOf(partner: Partner): string {
  const dummy = partner.operations.find((o) => o.dummyUrl)?.url;
  return partner.base ?? (dummy ? (dummy.match(/^https?:\/\/[^/]+/)?.[0] ?? '') : (partner.domains?.[0]?.url ?? '')).replace(/\/+$/, '');
}
const under = (url: string, base: string) => (url === base || (url.startsWith(base) && /^[/?]/.test(url.slice(base.length))) ? url.slice(base.length) : null);
/** What someone typed as a domain: https:// can be left out. */
export function tidy(given: string): string {
  const text = given.trim().replace(/\/+$/, '');
  const url = /^https?:\/\//i.test(text) ? text : text && 'https://' + text;
  return /^https?:\/\/[\w.-]+(?::\d+)?(?:\/[^\s?#]*)?$/i.test(url) ? url : '';
}
/** How far a file is, in words. */
export function inWords(step: Step | undefined): string {
  if (step === undefined) return '';
  if (step === null) return 'Reading the document';
  if (typeof step === 'number') return `Sending, ${step}%`;
  if (step.state === 'waiting') return 'Another large document is being read. This one is next.';
  if (step.state === 'sorting') return `Read ${step.pages ? `all ${step.pages} pages` : 'the document'}. Working out what each API does.`;
  return step.pages ? `Reading page ${Math.max(step.page, 1)} of ${step.pages}` : 'Reading the document';
}
const open = (partner: Partner) => partner.operations.filter((o) => fits(o) && !o.work && !o.problem);

/** What generation said about each field, for the table. What the document leaves open is for a person to look at. */
export function notesOf(rows: MappingRow[], questions: string[]): Record<string, Note> {
  return Object.fromEntries(rows.map((r) => {
    const asked = questions.some((q) => r.target_field === q || r.target_field.endsWith('.' + q));
    return [r.target_field, { confidence: r.confidence, reason: asked ? 'The document does not say what goes here' : r.reason, check: asked || !!r.check, ...(r.suggestions?.length ? { suggestions: r.suggestions } : {}), ...(r.ideas?.length ? { ideas: r.ideas } : {}) }];
  }));
}
export const sidesOf = (o: Operation): Side[] => SIDES.filter((s) => (s === 'request' ? o.request : o.response));
