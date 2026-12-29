import { computed, inject, Injectable, signal } from '@angular/core';
import { Api, partOf } from './api';
import { Cases } from './cases';
import { HIDDEN } from './fields';
import { Desk } from './desk';
import { Answer, Asked, Built, Change, Draft, Json, Naming, Params, Part, Remark, Side, Source, Twin, View } from './models';
import { nice } from './labels';
import { Nav } from './nav';
import type { Proof } from './proofs';
import { Session } from './session';
import { asks, leaf, pretty, unwrap, wrap } from './text';

export const SIDES: Side[] = ['request', 'response'];
export type Ours = Partial<Record<Side, string>>;
/** Which text of a side is ours: what we send, and what we return. */
const OUR = { request: 'source', response: 'target' } as const;
const said = (ours: Ours = {}): Ours => Object.fromEntries(Object.entries(ours).filter(([, text]) => text?.trim()));
/** One side in work: how it is now, and the steps back and forward. */
export interface Desked {
  view: View;
  /** The template when it was opened or last saved. */
  first: string;
  /** The address then, as Sculpt keeps it and as people read it. Only a request has one. */
  address?: string;
  shown?: string;
  past: View[];
  future: View[];
}
/** A transformation someone works on: a new one, or a live Sculpt template. */
export interface Work {
  id: string;
  /** What it is called in the list: the partner, or the name of a live template. Empty: nobody has said yet. */
  name: string;
  /** The partner, when it is known. A new template gets its name from it. */
  who?: string;
  /** The name that someone gave it for Sculpt, or that it had there when a whole record was pasted. */
  flow?: string;
  /** The name that was made for it, as long as nobody gave it one. for: what it was made from. */
  suggested?: Naming & { for: string };
  /** What the document calls this API, and what it says about it. */
  title?: string;
  says?: string;
  /** What came of its tests, by side. */
  tested?: Partial<Record<Side, Proof>>;
  /** Its first fields, to tell one without a name from another. */
  about?: string;
  opco: string;
  /** A live template, by the values it is found with. */
  live?: Params;
  /** Its other settings, such as headers and status. Read again when it is opened. */
  record?: Json;
  url: string;
  /** The address is as the template keeps it. Older ones still have the values of an example behind the question mark. */
  exact?: true;
  /** The dummy address it got because the document has none. As long as it stands there, it is asked for when saving. */
  dummy?: string;
  method: string;
  /** Headers of a cURL command. The value of a secret one was left out. */
  headers?: Json;
  preset?: { id: string; name: string } | null;
  /** The one of our APIs that an API of a document is. A new template gets its name from it. */
  api?: string;
  /** Our own request and response, as someone entered or changed them. Without them, one of our APIs stands for our side. */
  ours?: Ours;
  sides: Partial<Record<Side, Desked>>;
  side: Side;
  updated: number;
  savedAt?: number;
  /** The document it came from. */
  partner?: string;
  /** What is worth a look in it, as it was when it was opened. */
  found?: Remark[];
  /** Where else it is live, and whose it is. */
  also?: Twin[];
  whose?: { id: string; name: string; templates: number };
  /** Put braces around references that are live without them. */
  complete?: boolean;
  /** Other fields of the flow template that someone changed, by their name in Sculpt. */
  settings?: Json;
  /** Someone changed a sample of this live template. */
  sampled?: boolean;
}
type Kept = Omit<Work, 'sides' | 'record'> & { sides: Partial<Record<Side, { part: Part; first: string; address?: string; shown?: string; failure?: string }>> };

/** The fields of a template record that hold a side: its template, sample, expected output and type. */
export const RECORD: Record<Side, [string, string, string, string]> = {
  request: ['requestTemplate', 'requestInput', 'idealRequestOutput', 'requestTransformationType'],
  response: ['responseTemplate', 'responsePayload', 'responseIdealResponse', 'responseTransformationType'],
};
const TEXT_KEYS = Object.values(RECORD).flat();
/** Set by Sculpt itself. */
export const MANAGED = /^(?:id|_id|opt[lL]ock|created|updated|lastModified)/;
const text = (value: unknown) => (typeof value === 'string' ? value : value === null || value === undefined ? '' : JSON.stringify(value, null, 2));
/** The same sample, however it is laid out. */
function alike(a: string, b: string): boolean {
  const [one, two] = [a, b].map((t) => (/^\{\s*\}$/.test(t.trim()) ? '' : t.trim()));
  if (one === two || !one || !two) return one === two;
  try {
    return pretty(one) === pretty(two) || (!/\d{16}/.test(one + two) && JSON.stringify(JSON.parse(one)) === JSON.stringify(JSON.parse(two)));
  } catch {
    return false;
  }
}
/** JSONTOXML as Sculpt writes it. Nothing, or something unknown, is JSON to JSON. */
const typeOf = (kind: unknown) => /^(?:JSON|XML|ISO)TO(?:JSON|XML|ISO)$/.exec(text(kind).toUpperCase())?.[0] ?? 'JSONTOJSON';

/** A live template by its country, tenant and name: KE/acme-ke-Pay, or KE@OTHER/acme-ke-Pay. */
const placeOf = (source: Source) => source.opco + (source.tenant && source.tenant !== source.opco ? '@' + source.tenant : '');
export const idOf = (source: Source) => `${placeOf(source)}/${source.flow}`;
export function sourceOf(id: string): Source {
  const at = id.indexOf('/');
  const [opco, tenant] = id.slice(0, at).split('@');
  return { opco, tenant: tenant || opco, flow: id.slice(at + 1) };
}
/** Templates in the address of a page, and back: two parts for each. */
export const pathOf = (sources: Source[]) => sources.flatMap((s) => [placeOf(s), s.flow]);
export const sourcesIn = (parts: string[]) => parts.flatMap((part, i) => (i % 2 === 0 && parts[i + 1] ? [sourceOf(`${part}/${parts[i + 1]}`)] : []));

const KEY = 'biller-ai.works';
const MOST = 40;
const STEPS = 60;

const other = (a: unknown, b: unknown) => JSON.stringify(a ?? null) !== JSON.stringify(b ?? null);
/** The fields of a record that are neither a template, a sample nor kept by Sculpt itself. */
const OWN = /^(?:(?:request|response)Template|requestInput|responsePayload|idealRequestOutput|responseIdealResponse|(?:request|response)TransformationType|flowName|tenantId|reason|_?id|opt[lL]ock|version|(?:created|updated|lastModified)\w*)$/;
const SECRET = /authori[sz]ation|api-?_?key|secret|token|password|passwd|credential|subscription-?key/i;
/** A key or a password that someone typed. It is never kept in this browser. */
export const typedSecret = (value: unknown, key = ''): boolean => (value && typeof value === 'object' ? Object.entries(value).some(([name, inner]) => typedSecret(inner, Array.isArray(value) ? key : name)) : SECRET.test(key) && typeof value === 'string' && value !== '' && value !== HIDDEN);
/** Without a field that has one: an empty value in its place would be saved over the live one. */
const discreet = (settings: Json) => Object.fromEntries(Object.entries(settings).filter(([key, value]) => !typedSecret(value, key)));

/** The partner, as far as its address says: api.kilima-power.example is Kilima power. */
export function partnerOf(built: Built): string {
  if (built.kind !== 'built') return '';
  const host = built.url?.match(/^https?:\/\/(?:(?:api|apis|www|uat|test|sandbox|gateway|gw|dev|staging|prod|services?|payments?|pay)\d*\.)*([\w-]+)\./)?.[1] ?? '';
  return /^\d+$/.test(host) ? '' : nice(host);
}
/** The first fields of it, which tell one without a name from another. */
export function about(built: Built): string {
  return (built.sides?.request ?? built.sides?.response)?.rows.slice(0, 3).map((r) => leaf(r.target_field)).join(', ') ?? '';
}
export const titled = (work: Work) => work.name || 'New partner';
/** The address as people read it: https://partner.example/customers/{accountNumber}. */
export const shownUrl = (work: Work) => work.sides.request?.view.pattern || (/<#|\$\{/.test(work.url) ? '' : work.url);
/** Is the address another one than when the template was opened or last saved? */
const moved = ({ view, address }: Desked) => !!view.url && view.url !== (address ?? view.url);
/** One side as it begins: this is what Sculpt has, or what was built. */
const begun = (view: View): Desked => ({ view, first: view.template, ...(view.direction === 'REQUEST' ? { address: view.url ?? '', shown: view.pattern ?? '' } : {}), past: [], future: [] });

/** What someone filled in for a new template, in the places where a work keeps it. */
export function apart({ url, httpMethod, headers, flowName, ...rest }: Json): Partial<Work> {
  return {
    ...(url === undefined ? {} : { url: String(url ?? '') }), ...(httpMethod === undefined ? {} : { method: String(httpMethod) }), ...(headers === undefined ? {} : { headers: headers as Json }),
    ...(flowName === undefined ? {} : { flow: String(flowName ?? '') || undefined }), ...(Object.keys(rest).length ? { settings: rest } : {}),
  };
}

/** Everything someone works on, kept in this browser under their AUUID. */
@Injectable({ providedIn: 'root' })
export class Works {
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly nav = inject(Nav);
  private readonly session = inject(Session);
  private readonly cases = inject(Cases);
  readonly all = signal<Work[]>([]);
  readonly recent = computed(() => [...this.all()].sort((a, b) => b.updated - a.updated));
  readonly current = computed(() => (this.nav.page() === 't' ? this.all().find((w) => w.id === this.nav.parts()[0]) : undefined));
  /** Our own request that was pasted on its own, waiting for the partner's sample. */
  readonly ours = signal('');
  /** The countries that someone named already, on the way to the page for replicating. */
  readonly copying = signal<string[] | null>(null);
  /** Sides whose table and output still have to be read again after a reload. */
  private readonly kept = new Map<string, Kept>();

  /** What someone calls it. Without a document or a record of its own, that is the partner. */
  rename(work: Work, name: string) {
    this.patch(work.id, { name, ...(work.flow && work.flow === work.name ? { flow: name || work.flow } : work.partner ? {} : { who: name }) });
  }

  start() {
    try {
      const kept: Kept[] = JSON.parse(this.session.read(KEY) ?? '[]');
      this.all.set(kept.map((k) => (this.kept.set(k.id, k), { ...k, sides: {} })));
    } catch {
      this.all.set([]);
    }
  }

  // ---------------------------------------------------------------- starting

  /** From anything pasted or typed to something to work on. Returns what it was. */
  async begin(text: string): Promise<Built | undefined> {
    const [ours, began] = [this.ours(), performance.now()];
    const built = await this.desk.run('Reading what you pasted', () => this.api.build({ text, country: this.desk.opco(), ...(ours ? { ours: { request: ours } } : {}) }));
    if (!built) return undefined;
    if (built.kind === 'ours') this.ours.set(built.ours ?? '');
    if (built.sides) {
      this.ours.set('');
      this.show(this.from(built, ours ? { ours: { request: ours } } : {}));
      this.finished(built, began);
    }
    return built;
  }
  /** What was done, and how long it took. */
  private finished(built: Built, began: number) {
    const sides = SIDES.filter((s) => built.sides?.[s]);
    if (built.kind !== 'built' || !sides.every((s) => built.sides![s]!.test.status === 'passed')) return;
    const seconds = (performance.now() - began) / 1000;
    this.desk.say(`${sides.length > 1 ? 'Both templates are' : `The ${sides[0]} template is`} built and tested. That took ${seconds < 10 ? Math.max(seconds, .1).toFixed(1) : Math.round(seconds)} seconds.`, 'good');
  }
  /** From the form for a new template: the partner and the country are known already, and whatever else was filled in there. */
  async make(request: Parameters<Api['build']>[0], partner: string, opco: string, settings: Json = {}, dummy?: string) {
    const [began, ours] = [performance.now(), said(request.ours)];
    const [url, method] = [String(settings['url'] ?? ''), String(settings['httpMethod'] ?? '')];
    const built = await this.desk.run('Building', () => this.api.build({ ...request, ours, ...(url ? { url, ...(method ? { method } : {}) } : {}) }));
    if (!built?.sides) return void (built && this.desk.say('There is no sample in it that could be read.', 'bad'));
    this.show(this.from(built, { opco, ...(partner ? { name: partner, who: partner } : {}), ...(Object.keys(ours).length ? { ours } : {}), ...apart(settings), ...(built.sides.request?.url ? { url: built.sides.request.url } : {}), ...(dummy ? { dummy } : {}) }));
    this.finished(built, began);
    const wrong = Object.entries(built.problems ?? {}).map(([side, why]) => `The ${side} is not built. ${why}`);
    if (wrong.length) this.desk.say(wrong.join(' '), 'bad');
  }
  /** A template from nothing. Its fields, groups and lists are added on the page, and filled from our own request when it is there. */
  async blank(partner = '', opco = this.desk.opco(), settings: Json = {}, ours: Ours = {}, format: 'JSON' | 'XML' = 'JSON') {
    const { source: own, headers, properties } = unwrap(said(ours).request ?? '');
    const from = own.trimStart().startsWith('<') ? 'XML' : 'JSON';
    const template = `<#assign body = ${from === 'XML' ? "xml['child::node()']" : 'JsonUtils.getJsonAsMap(input)'}>\n${format === 'JSON' ? '{\n}' : ''}`;
    const view = await this.desk.run('Starting a template', () => this.api.open({ direction: 'REQUEST', source_format: from, target_format: format, template, source: own, headers, properties, target: '', url: String(settings['url'] ?? ''), notes: {} }));
    if (view) this.show(this.from({ kind: 'opened', sides: { request: view } }, { opco, ...(partner ? { name: partner, who: partner } : {}), ...(Object.keys(said(ours)).length ? { ours: said(ours) } : {}), ...apart(settings) }));
  }
  /** What is known of a new template already, for the form: samples of an API in a document, for example. */
  readonly seed = signal<{ partner: string; opco: string; request: string; response: string; failure: string; url?: string; dummy?: string; method?: string } | null>(null);
  /** How the record of a new template begins: every field that Sculpt knows, with what it usually has. */
  readonly beginning = signal<Json | null>(null);
  async begins() {
    const opco = this.desk.opco() || this.desk.opcos()[0]?.code;
    if (this.beginning() || !opco) return;
    const draft = await this.api.create('template', opco, {}).catch(() => null);
    if (draft) this.beginning.set({ ...draft.body, tenantId: '' });
  }
  /** Another value for a field of the flow template. The address, the method, the headers and the name of a new one have a place of their own. */
  set(work: Work, key: string, value: unknown): void | Promise<unknown> {
    const request = work.sides.request;
    if (key === 'url' && request?.view.url) {
      // The request fills it, so it is changed there: as a step that can be undone.
      const typed = String(value ?? '').trim();
      return typed && typed !== request.view.pattern && typed !== request.view.url ? this.change(work, 'request', [{ address: typed === request.shown ? request.address : typed }]) : undefined;
    }
    if (!work.live) {
      const { settings, ...own } = apart({ [key]: value });
      if (!settings) return this.patch(work.id, own);
    }
    const settings = { ...work.settings, [key]: value };
    if (!other(value, (work.live ? work.record : this.beginning())?.[key])) delete settings[key];
    this.patch(work.id, { settings: Object.keys(settings).length ? settings : undefined });
  }

  from(built: Built, extra: Partial<Work> = {}): Work {
    const sides: Work['sides'] = {};
    for (const side of SIDES) if (built.sides?.[side]) sides[side] = begun(built.sides[side]!);
    return {
      id: crypto.getRandomValues(new Uint32Array(2)).join('').slice(0, 14), name: built.kind === 'built' ? partnerOf(built) : (built.name ?? ''), who: partnerOf(built), headers: built.headers, ...(built.kind === 'opened' && built.name ? { flow: built.name } : {}), ...(built.kind === 'built' && built.name ? { title: built.name } : {}), about: about(built), opco: this.desk.opco(), url: built.sides?.request?.url || built.url || '', exact: true, method: built.method || 'POST',
      preset: built.preset, sides, side: SIDES.find((s) => sides[s]?.view.rows.length || sides[s]?.view.unreadable) ?? (sides.request ? 'request' : 'response'), updated: Date.now(), ...extra,
    };
  }
  private show(work: Work) {
    this.put(work);
    this.nav.go('t', work.id);
  }
  add(work: Work) {
    this.put(work);
    return work.id;
  }

  /** The name it gets in Sculpt: the one that someone gave it, or the one that was made for it. */
  called(work: Work): string {
    return work.live ? work.live.id : (work.flow ?? work.suggested?.name ?? '');
  }
  /** Make a name for a new template from the partner, the country and what the API does. One that someone wrote stays. */
  async suggest(work: Work) {
    if (work.live || work.flow || !work.opco || !work.who) return;
    const about = { partner: work.who, opco: work.opco, api: work.preset?.id ?? work.api ?? '', title: work.title ?? '', about: work.says ?? '', url: shownUrl(work) };
    const known = JSON.stringify(about);
    if (work.suggested?.for === known || this.naming.has(work.id + known)) return;
    this.naming.add(work.id + known);
    const taken = this.all().filter((w) => w.id !== work.id && !w.live && w.opco === work.opco).map((w) => this.called(w)).filter(Boolean);
    const found = await this.api.name({ ...about, taken }).catch(() => null);
    this.naming.delete(work.id + known);
    if (found) this.patch(work.id, { suggested: { ...found, for: known } }, false);
  }
  private readonly naming = new Set<string>();

  /** A live template by name. Unsaved changes that someone made to it before are still there. */
  async openLive(opco: string, flow: string, tenant = '', fresh = false) {
    const id = `${opco}-${tenant || opco}-${flow}`;
    const known = this.all().find((w) => w.id === id);
    if (known && !fresh && (known.sides.request || known.sides.response ? this.dirty(known) : this.wasChanged(id))) {
      this.nav.go('t', id);
      return;
    }
    const built = await this.desk.run(`Opening ${flow}`, () => this.api.live(opco, flow, tenant));
    if (!built) return;
    if (!built.sides || !Object.keys(built.sides).length) {
      this.desk.say(`${flow} has no request or response template yet. Paste a sample to build one.`, 'info');
    }
    this.kept.delete(id);
    const work = this.from(built, { id, name: built.name || flow, opco, live: built.params, record: built.record, found: built.found ?? [], also: built.also, whose: built.partner ?? undefined, updated: Date.now() });
    // It opens on the side where something is wrong.
    const first = work.found!.find((r) => ['number', 'always', 'typo'].includes(r.kind) && work.sides[r.side]);
    this.show({ ...work, side: first?.side ?? work.side });
  }
  /** To the page for replicating, with these templates chosen, as in “copy template x to Uganda”. */
  replicate(from: Source[] = [], to: string[] = []) {
    this.copying.set(to);
    this.nav.go('replicate', ...pathOf(from));
  }
  /** The open work for a live template, when it has changes that are not saved. */
  async changed(source: Source): Promise<Work | undefined> {
    const same = (w: Work) => w.opco === source.opco && w.live?.id === source.flow && (w.live.tenantId || w.opco) === source.tenant;
    const work = this.all().find(same);
    // After a reload only its texts are there.
    if (work && this.wasChanged(work.id)) await this.wake(work.id);
    const now = this.all().find(same);
    return now && this.dirty(now) ? now : undefined;
  }
  private wasChanged(id: string) {
    const kept = this.kept.get(id);
    return !!kept && SIDES.some((s) => kept.sides[s] && (kept.sides[s]!.part.template !== kept.sides[s]!.first || (!!kept.sides[s]!.part.url && kept.sides[s]!.part.url !== (kept.sides[s]!.address ?? kept.sides[s]!.part.url))));
  }

  /** After a reload only the texts are there. The table and the output are read again. */
  async wake(id: string) {
    const kept = this.kept.get(id);
    if (!kept) return;
    this.kept.delete(id);
    const work = this.all().find((w) => w.id === id);
    if (!work) return;
    // What was kept by an earlier version has its address beside the sides only.
    const whole = (s: Side) => ({ ...kept.sides[s]!.part, ...(s === 'request' && !kept.sides[s]!.part.url ? { url: kept.exact || /<#|\$\{/.test(kept.url) ? kept.url : kept.url.replace(/[?#].*$/, '') } : {}) });
    const opened = await this.desk.run('Opening', () => Promise.all(SIDES.filter((s) => kept.sides[s]).map(async (s) => [s, { ...(await this.api.open(whole(s))), failure: kept.sides[s]!.failure }] as const)));
    if (!opened) {
      this.kept.set(id, kept);
      return;
    }
    const sides = Object.fromEntries(opened.map(([s, view]) => [s, { ...begun(view), first: kept.sides[s]!.first, ...(kept.sides[s]!.address === undefined ? {} : { address: kept.sides[s]!.address, shown: kept.sides[s]!.shown }) }]));
    this.put({ ...work, sides }, false);
  }
  /** Live templates whose other fields could not be read. */
  readonly unread = signal<string[]>([]);
  private readonly reading = new Set<string>();
  /** The other fields of a live template. They are not kept in the browser, so after a reload they are read again. */
  async refill(work: Work) {
    if (!work.live || work.record || this.reading.has(work.id)) return;
    this.reading.add(work.id);
    this.unread.update((all) => all.filter((id) => id !== work.id));
    const answer = await this.api.read('template', work.opco, work.live).catch(() => null);
    this.reading.delete(work.id);
    if (answer?.record) this.patch(work.id, { record: answer.record }, false);
    else this.unread.update((all) => [...all, work.id]);
  }

  // ---------------------------------------------------------------- changing

  side(work: Work): Desked | undefined {
    return work.sides[work.side] ?? work.sides.request ?? work.sides.response;
  }
  /** Change what was asked for and nothing else. What is not clear comes back as a question. */
  async change(work: Work, side: Side, changes: Change[], text = ''): Promise<Asked | 'done' | undefined> {
    const now = work.sides[side];
    if (!now) return undefined;
    const answer = await this.desk.run(text && asks(text) ? 'Looking' : 'Changing', () => this.api.change(now.view, changes, text));
    if (!answer) return undefined;
    if (answer.question || answer.answer) return { question: answer.question, answer: answer.answer };
    this.step(work.id, side, { ...answer, failure: now.view.failure });
    // A field that was added to our own request is ours from now on.
    if (side === 'request' && !answer.made && answer.source !== now.view.source) this.patch(work.id, { ours: { ...work.ours, request: answer.source } });
    const said = answer.said.length > 2 ? `${answer.said.length} fields are changed` : answer.said.join('. ');
    if (said) this.desk.say(said + '.', 'good', { name: 'Undo', run: () => this.undo(work.id, side) });
    return 'done';
  }
  /** What is still worth a look on this side. A remark goes when its field is filled in another way. */
  remarks(work: Work, side: Side): Remark[] {
    const view = work.sides[side]?.view;
    return (work.found ?? []).filter((r) => {
      if (r.side !== side || !view) return false;
      if (r.kind === 'bare') return !work.complete;
      if (r.kind === 'number') return view.rows.some((row) => row.target_field === r.field && row.format?.startsWith('phone:'));
      if (r.kind === 'typo') return view.rows.some((row) => (side === 'request' ? row.source_field : row.target_field) === r.field);
      if (r.kind === 'beside') return view.rows.some((row) => row.target_field === r.field && !!row.rule);
      return r.kind === 'reference' || view.rows.some((row) => row.target_field === r.field && row.kind === 'fixed');
    });
  }
  async fix(work: Work, remark: Remark) {
    if (remark.fix?.changes.length) await this.change(work, remark.side, remark.fix.changes);
    if (!remark.fix?.complete) return;
    this.patch(work.id, { complete: true });
    this.desk.say('The braces are added when you save.', 'good', { name: 'Undo', run: () => this.patch(work.id, { complete: false }) });
  }
  /** Someone looked at it and leaves it as it is. */
  leave(work: Work, remark: Remark) {
    this.patch(work.id, { found: work.found?.filter((r) => r !== remark) }, false);
  }
  /** A live template as it was before a change, as a step that can be undone. It is live again once it is saved. */
  async putBack(work: Work, record: Json) {
    const text = (side: Side) => String(record[side === 'request' ? 'requestTemplate' : 'responseTemplate'] ?? '');
    const sides = SIDES.filter((s) => work.sides[s] && text(s));
    const url = work.sides.request?.view.url ? String(record['url'] ?? '') : '';
    const views = await this.desk.run('Bringing it back', () => Promise.all(sides.map((s) => this.api.open({ ...work.sides[s]!.view, template: text(s), ...(s === 'request' && url ? { url, names: [] } : {}) }))));
    if (!views) return;
    // References without braces are completed for the page, so the texts are compared as the page shows them.
    sides.forEach((s, i) => (views[i].template === work.sides[s]!.view.template && (views[i].url ?? '') === (work.sides[s]!.view.url ?? '') ? undefined : this.step(work.id, s, { ...views[i], failure: work.sides[s]!.view.failure })));
    const settings = Object.fromEntries(Object.entries(record).filter(([key, value]) => !OWN.test(key) && !(key === 'url' && url) && other(value, work.record?.[key])));
    this.patch(work.id, { settings: Object.keys(settings).length ? settings : undefined });
    const back = this.all().find((w) => w.id === work.id)!;
    this.patch(work.id, { side: sides.find((s) => back.sides[s]!.view.template !== back.sides[s]!.first || moved(back.sides[s]!)) ?? work.side });
    this.desk.say(this.dirty(back) ? 'This is how it was. It is live again once you save it.' : 'It is the same as what is live now.', this.dirty(back) ? 'good' : 'info');
  }
  /** The code or a sample was edited by hand. The table and the output follow. */
  async edit(work: Work, side: Side, part: Partial<Part>): Promise<boolean> {
    const now = work.sides[side];
    if (!now) return false;
    // A sample that someone wrote is a real one.
    const own = part.source === undefined ? {} : { made: false };
    const view = await this.desk.run('Reading', () => this.api.open({ ...now.view, ...part, ...own }));
    if (!view) return false;
    this.step(work.id, side, { ...view, failure: now.view.failure });
    // From now on this is our side, also when the template is built again.
    const ours = part[OUR[side]];
    if (ours !== undefined) this.patch(work.id, { ours: said({ ...this.all().find((w) => w.id === work.id)?.ours, [side]: ours }) });
    if (work.live && (part.source ?? part.headers ?? part.properties ?? part.target) !== undefined) this.patch(work.id, { sampled: true });
    return true;
  }
  /** The partner is somewhere else: what was built keeps its path and what fills it. One whose address was changed by hand stays as it is. */
  rebase(id: string, before: string, base: string) {
    const other = (url?: string) => (url?.includes(before) ? url.replace(before, base) : url);
    const kept = this.kept.get(id);
    if (kept?.sides.request) this.kept.set(id, { ...kept, sides: { ...kept.sides, request: { ...kept.sides.request, part: { ...kept.sides.request.part, url: other(kept.sides.request.part.url) } } } });
    this.update(id, (work) => {
      const now = work.sides.request;
      const view = now && { ...now.view, url: other(now.view.url), pattern: other(now.view.pattern), test: { ...now.view.test, url: other(now.view.test.url) } };
      return { ...work, url: other(work.url)!, ...(other(work.url) === work.url ? {} : { dummy: undefined }), sides: now ? { ...work.sides, request: { ...now, view: view! } } : work.sides };
    });
  }
  /** A request with another address, to look at. take() makes it a step of the work. */
  async readdress(view: View, typed: string): Promise<View> {
    return { ...(await this.api.change(view, [{ address: typed }])), failure: view.failure };
  }
  /** An address that is a template, changed as people read it. */
  async address(url: string, typed: string): Promise<string> {
    const part: Part = { direction: 'REQUEST', source_format: 'JSON', target_format: 'JSON', template: '', source: '', headers: {}, properties: {}, target: '', url, names: [], notes: {} };
    return (await this.api.change(part, [{ address: typed }])).url!;
  }
  take(work: Work, side: Side, view: View) {
    if (this.all().find((w) => w.id === work.id)?.sides[side]?.view !== view) this.step(work.id, side, view);
  }
  /** The whole record as it would be saved now, the way Sculpt keeps it. What nobody changed is exactly as it is live. */
  raw(work: Work): Json {
    const live = work.record ?? {};
    const body: Json = { ...(work.live ? live : this.beginning() ?? {}), ...(work.live ? {} : { url: work.url, httpMethod: work.method, headers: work.headers ?? {}, flowName: this.called(work), tenantId: work.opco }), ...work.settings };
    if (work.live && work.sides.request && moved(work.sides.request)) body['url'] = work.sides.request.view.url;
    for (const side of SIDES) {
      const [now, [template, input, ideal, type]] = [work.sides[side], RECORD[side]];
      if (!now) continue;
      const { view, first } = now;
      const kind = `${view.source_format}TO${view.target_format}`;
      if (!work.live || view.template !== first) body[template] = view.template;
      if (!work.live || this.resampled(work, side)) body[input] = side === 'request' ? wrap(view.source, view.headers, view.properties) : view.source;
      if (!work.live || (view.target.trim() && !alike(view.target, text(live[ideal])))) body[ideal] = view.target;
      if (!work.live || typeOf(live[type]) !== kind) body[type] = kind;
    }
    return body;
  }
  /** Is the sample another one than the live record has? One that was made up for the page is none. */
  private resampled(work: Work, side: Side): boolean {
    const { view } = work.sides[side]!;
    const known = this.compared.get(view);
    if (known && known.record === work.record) return known.other;
    const live = text(work.record?.[RECORD[side][1]]);
    const was = side === 'request' ? unwrap(live) : { source: live, headers: {}, properties: {} };
    const now = { record: work.record, other: !view.made && (!alike(view.source, was.source) || other(view.headers, was.headers) || other(view.properties, was.properties)) };
    this.compared.set(view, now);
    return now.other;
  }
  /** The page asks this all the time, and a sample can be long. */
  private readonly compared = new WeakMap<View, { record?: Json; other: boolean }>();
  /** The record as someone wrote it as JSON. Its templates and samples are read again, and the other fields wait to be saved like any change. fixed: what cannot be changed here. */
  async rewrite(work: Work, value: Json): Promise<{ fixed: string[]; failed: boolean }> {
    const [now, fixed] = [this.raw(work), [] as string[]];
    const current = () => this.all().find((w) => w.id === work.id) ?? work;
    const changed = (key: string) => other(value[key], now[key]);
    for (const side of SIDES) {
      const [template, input, ideal, type] = RECORD[side];
      if (![template, input, ideal, type].some(changed)) continue;
      const [source_format, target_format] = typeOf(value[type]).split('TO') as [Part['source_format'], Part['target_format']];
      const part: Partial<Part> = {
        ...(changed(template) ? { template: text(value[template]) } : {}), ...(changed(ideal) ? { target: text(value[ideal]) } : {}), ...(changed(type) ? { source_format, target_format } : {}),
        ...(!changed(input) ? {} : side === 'request' ? unwrap(text(value[input])) : { source: text(value[input]) }),
      };
      if (current().sides[side]) {
        if (!(await this.edit(current(), side, part))) return { fixed, failed: true };
      } else if (text(value[template]).trim()) {
        const view = await this.desk.run('Reading', () => this.api.open({ direction: side === 'request' ? 'REQUEST' : 'RESPONSE', source_format, target_format, template: '', source: '', headers: {}, properties: {}, target: '', notes: {}, ...part }));
        if (!view) return { fixed, failed: true };
        this.step(work.id, side, view);
      }
    }
    for (const key of new Set([...Object.keys(now), ...Object.keys(value)])) {
      if (TEXT_KEYS.includes(key) || !changed(key)) continue;
      if (MANAGED.test(key) || (work.live && (key === 'flowName' || key === 'tenantId'))) fixed.push(key);
      else await this.set(current(), key, value[key] ?? null);
    }
    return { fixed, failed: false };
  }
  /** Something that is only kept with a side and changes nothing in it. */
  patchView(id: string, side: Side, values: Partial<View>) {
    this.update(id, (work) => {
      const now = work.sides[side];
      return now ? { ...work, sides: { ...work.sides, [side]: { ...now, view: { ...now.view, ...values } } } } : work;
    });
  }
  /** Not read again since the page was loaded. */
  asleep(id: string) {
    return this.kept.has(id);
  }
  private step(id: string, side: Side, view: View) {
    this.update(id, (work) => {
      const now = work.sides[side];
      const past = now ? [...now.past, now.view].slice(-STEPS) : [];
      return { ...work, ...(side === 'request' && view.url ? { url: view.url } : {}), sides: { ...work.sides, [side]: { ...(now ?? { ...begun(view), first: '', ...(work.live ? { address: work.url } : {}) }), view, past, future: [] } } };
    });
  }
  undo(id: string, side: Side) {
    this.travel(id, side, 'past', 'future');
  }
  redo(id: string, side: Side) {
    this.travel(id, side, 'future', 'past');
  }
  private travel(id: string, side: Side, from: 'past' | 'future', to: 'past' | 'future') {
    this.update(id, (work) => {
      const now = work.sides[side];
      const view = now?.[from].at(-1);
      if (!now || !view) return work;
      return { ...work, ...(side === 'request' && view.url ? { url: view.url } : {}), sides: { ...work.sides, [side]: { ...now, view, [from]: now[from].slice(0, -1), [to]: [...now[to], now.view] } } };
    });
  }

  /** Samples of the partner, as they are now: what its request looks like, what it answers, and its address with a name for what changes in it. */
  private samples(work: Work) {
    const { request, response } = work.sides;
    return { request: request?.view.target ?? '', response: response?.view.source ?? '', failure: response?.view.failure ?? '', url: shownUrl(work), method: work.method };
  }
  /** Our side as it is now: what someone entered, or what a live template has. */
  private own(work: Work): Ours {
    const [request, response] = [work.sides.request?.view, work.sides.response?.view];
    const more = request && Object.keys({ ...request.headers, ...request.properties }).length > 0;
    return said({
      ...work.ours,
      // Headers and extra properties go along, the way Sculpt keeps them.
      ...(request && (work.live || work.ours?.request) ? { request: more ? JSON.stringify({ inputRequest: request.source, inputHeaders: request.headers, additionalProperties: request.properties }) : request.source } : {}),
      ...(response && (work.live || work.ours?.response) ? { response: response.target || response.test.output } : {}),
    });
  }
  /** Build again from the partner's samples, after a sample changed. preset: from now on for this one of our APIs. */
  async rebuild(work: Work, preset?: string) {
    const ours = preset ? {} : this.own(work);
    const built = await this.desk.run('Building', () => this.api.build({ ...this.samples(work), preset: preset ?? work.preset?.id ?? '', ours, country: work.opco }));
    if (!built?.sides) return false;
    // A sample that was made up stays one, so that nobody saves it.
    for (const side of SIDES) if (built.sides[side]) this.step(work.id, side, { ...built.sides[side]!, ...(side === 'request' && work.sides[side]?.view.made && !work.ours?.request && !preset ? { made: true } : {}) });
    this.patch(work.id, { preset: built.preset, ...(preset ? { ours: undefined } : {}), side: built.sides[work.side] ? work.side : built.sides.request ? 'request' : 'response' });
    return true;
  }
  /** The other side, from a sample that was pasted into it. ours: our own side of it, when it is none of our APIs. */
  async addSide(work: Work, side: Side, text: string, ours = '') {
    const own = said({ ...this.own(work), ...(ours.trim() ? { [side]: ours } : {}) });
    const built = await this.desk.run('Building', () => this.api.build({ [side]: text, preset: work.preset?.id ?? '', ...(own[side] ? { ours: { [side]: own[side] } } : {}), country: work.opco, ...(side === 'request' ? { url: shownUrl(work), method: work.method } : {}) }));
    if (!built?.sides?.[side]) return;
    this.step(work.id, side, built.sides[side]!);
    this.patch(work.id, { side, preset: work.preset ?? built.preset, ...(ours.trim() ? { ours: { ...work.ours, [side]: ours } } : {}) });
  }

  // ---------------------------------------------------------------- saving

  /** Is this side of a live template another one than Sculpt has: its code, its address or its sample? */
  altered(work: Work, side: Side): boolean {
    const now = work.sides[side];
    return !!now && (now.view.template !== now.first || (moved(now) && /<#|\$\{/.test((now.view.url ?? '') + (now.address ?? ''))) || (!!work.sampled && !!work.record && this.resampled(work, side)) || !!work.complete);
  }
  /** Is there anything that Sculpt does not have? */
  dirty(work: Work): boolean {
    return !!work.complete || !!Object.keys(work.settings ?? {}).length || SIDES.some((s) => work.sides[s] && (work.sides[s]!.view.template !== work.sides[s]!.first || moved(work.sides[s]!))) || this.sampled(work);
  }
  /** Someone changed a sample of a live template, and it is not back to what it was. */
  private sampled(work: Work): boolean {
    if (!work.live || !work.sampled) return false;
    return !work.record || SIDES.some((s) => work.sides[s] && (this.resampled(work, s) || (!!work.sides[s]!.view.target.trim() && !alike(work.sides[s]!.view.target, text(work.record![RECORD[s][2]])))));
  }
  parts(work: Work): Part[] {
    return SIDES.filter((s) => work.sides[s]).map((s) => partOf(work.sides[s]!.view));
  }
  /** A new template is named after the partner, unless it has a name of its own. */
  draft(work: Work, values: Json, { name = '', partner = '', complete = false } = {}) {
    return this.api.draftTemplate({ opco: work.opco, parts: this.parts(work), ...(work.live ? { params: work.live, was: { ...Object.fromEntries(SIDES.filter((s) => work.sides[s]).map((s) => [s, work.sides[s]!.first])), ...(work.sides.request?.address ? { url: work.sides.request.address } : {}) } } : { name, partner, api: work.preset?.id ?? work.api ?? '' }), values, complete });
  }
  elsewhere(work: Work) {
    return this.api.elsewhere(work.opco, this.parts(work), work.live!);
  }
  /** A live template in other countries, a draft for each. Without countries: where it and its partner are live. work: with what was changed in it here. */
  copies(source: Source, to: { opco: string; name?: string; tenant?: string; texts?: Record<string, string> }[] = [], work?: Work) {
    return this.api.replicate(source.opco, { id: source.flow, tenantId: source.tenant }, work ? this.parts(work) : [], to, work?.settings ?? {});
  }
  /** Save the same change in another country. If that template is open here too, it is read again when someone opens it. */
  async applyThere(draft: Draft) {
    const answer = await this.api.apply(draft);
    const id = `${draft.opco}-${draft.params.tenantId || draft.opco}-${draft.params.id}`;
    const open = this.all().find((w) => w.id === id);
    if (open && !this.dirty(open) && !this.wasChanged(id)) {
      this.kept.delete(id);
      this.all.update((all) => all.filter((w) => w.id !== id));
      this.save();
    }
    return answer;
  }
  /** Save a draft that someone looked at. From then on it is a live template. */
  async apply(work: Work, draft: Draft): Promise<Answer> {
    const answer = await this.api.apply(draft);
    const params: Params = { ...draft.params, tenantId: String(draft.body['tenantId'] ?? work.opco) };
    const id = `${draft.opco}-${params.tenantId}-${params.id}`;
    const now = this.all().find((w) => w.id === work.id) ?? work;
    const sides = Object.fromEntries(SIDES.filter((s) => now.sides[s]).map((s) => [s, { ...now.sides[s]!, first: now.sides[s]!.view.template, address: now.sides[s]!.view.url, shown: now.sides[s]!.view.pattern }]));
    this.all.update((all) => all.filter((w) => w.id !== work.id && w.id !== id));
    this.put({ ...now, id, sides, complete: false, settings: undefined, sampled: undefined, found: now.found?.filter((r) => r.kind !== 'bare' || !now.complete), live: params, name: params.id, suggested: undefined, opco: draft.opco, record: answer.record ?? draft.body, url: String(draft.body['url'] ?? now.url), savedAt: Date.now(), updated: Date.now() });
    this.cases.move(work, { ...now, id, live: params, opco: draft.opco });
    if (this.nav.page() === 't') this.nav.replace('t', id);
    return answer;
  }
  async approve(work: Work) {
    const done = await this.desk.run('Remembering', () => this.api.approve(this.parts(work)));
    if (!done) return;
    this.desk.say(done.saved.length ? 'Remembered. The next partner with names like these is filled the same way.' : 'There is nothing in it to remember yet.', done.saved.length ? 'good' : 'info');
  }

  // ---------------------------------------------------------------- keeping

  patch(id: string, values: Partial<Work>, touch = true) {
    this.update(id, (work) => ({ ...work, ...values }), touch);
  }
  /** A work as it was before, with its steps. */
  restore(before: Work) {
    this.update(before.id, () => before, false);
  }
  remove(id: string) {
    const gone = this.all().find((w) => w.id === id);
    const kept = this.kept.get(id);
    this.all.update((all) => all.filter((w) => w.id !== id));
    this.save();
    if (this.nav.parts()[0] === id) this.nav.go();
    if (gone)
      this.desk.say(`${titled(gone)} is removed from your list.${gone.live ? ' The live template is not touched.' : ''}`, 'info', {
        name: 'Undo',
        run: () => {
          if (kept) this.kept.set(id, kept);
          this.put(gone, false);
        },
      });
  }
  private update(id: string, change: (work: Work) => Work, touch = true) {
    this.all.update((all) => all.map((w) => (w.id === id ? { ...change(w), ...(touch ? { updated: Date.now() } : {}) } : w)));
    this.save();
  }
  private put(work: Work, touch = true) {
    this.all.update((all) => [{ ...work, updated: touch ? Date.now() : work.updated }, ...all.filter((w) => w.id !== work.id)]);
    this.save();
  }
  private save() {
    let list = this.recent();
    // The oldest make room, those with changes that nobody saved last.
    if (list.length > MOST) list = list.slice(0, MOST);
    const flat = (w: Work): Kept => {
      const { record, sides, ...all } = w;
      const rest = { ...all, ...(w.settings ? { settings: discreet(w.settings) } : {}), ...(w.headers ? { headers: Object.fromEntries(Object.entries(w.headers).map(([key, value]) => [key, typedSecret(value, key) ? '' : value])) } : {}) };
      const kept = this.kept.get(w.id);
      return kept ? { ...kept, ...rest, sides: kept.sides } : { ...rest, sides: Object.fromEntries(SIDES.filter((s) => sides[s]).map((s) => [s, { part: partOf(sides[s]!.view), first: sides[s]!.first, address: sides[s]!.address, shown: sides[s]!.shown, failure: sides[s]!.view.failure }])) };
    };
    while (list.length) {
      try {
        this.session.write(KEY, JSON.stringify(list.map(flat)));
        return;
      } catch {
        // No room left in this browser: the oldest one goes.
        list = list.slice(0, -1);
      }
    }
  }
}
