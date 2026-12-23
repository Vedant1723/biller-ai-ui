import { computed, inject, Injectable, signal } from '@angular/core';
import { Api } from './api';
import { Desk } from './desk';
import { changed, setAt, Path } from './fields';
import { Answer, Choices, Draft, Finding, Json, Kind, Params, Past, Sought } from './models';
import { Nav } from './nav';
import { Works } from './works';

export const NOUN: Record<Kind, string> = { biller: 'biller', route: 'route', passthrough: 'pass-through', template: 'template' };
export const KEY: Record<Kind, string> = { biller: 'code', route: 'routeId', passthrough: 'id', template: 'flowName' };

/** One live record that can be changed on the page. */
export interface Sheet {
  kind: Kind;
  params: Params;
  record: Json;
  body: Json;
}
/** What is open: one record, or a biller with everything that belongs to it. */
export interface Opened {
  kind: Kind;
  opco: string;
  params: Params;
  sheets: Sheet[];
  templates: Json[];
  findings: Finding[];
  problems: string[];
  /** Not saved yet: it is created with the first save. */
  fresh?: boolean;
  /** The partner as someone called it, and the values that were given from the start. */
  name?: string;
  given?: string[];
}
export interface Said {
  you: string;
  answer: Answer;
}

/** Billers, routes and pass-throughs: reading them, changing values in place, and one review before anything is saved. */
@Injectable({ providedIn: 'root' })
export class Records {
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly nav = inject(Nav);
  private readonly works = inject(Works);
  readonly opened = signal<Opened | null>(null);
  /** What is about to be saved, for a last look. */
  readonly drafts = signal<Draft[] | null>(null);
  /** The address of the partner, when a new biller gets a route of its own. */
  readonly route = signal('');
  /** What exists in a country, for the fields that take one of it. */
  readonly offers = signal<Record<string, Choices>>({});
  /** A biller that waits for its new pass-through, and what that is for. */
  private waiting: { opco: string; id: string; api: string } | null = null;
  /** The latest request in words that has no page of its own: a list, a comparison, a question. */
  readonly said = signal<Said | null>(null);
  readonly edits = computed(() => (this.opened()?.sheets ?? []).reduce((sum, s) => sum + (this.opened()!.fresh ? 0 : changed(s.record, s.body)), 0));

  // ---------------------------------------------------------------- opening

  go(kind: Sought, opco: string, params: Params) {
    if (kind === 'template') return void this.works.openLive(opco, params.id, params.tenantId);
    if (kind === 'partner') return this.nav.go('live', params.id);
    this.nav.go(kind, opco, ...(kind === 'passthrough' ? [params.routeId ?? '', params.id].filter(Boolean) : [params.id]));
  }
  /** Read what the address says. Values that were changed and not saved stay when it is the same record. */
  async load(kind: Kind, opco: string, params: Params, again = false) {
    const now = this.opened();
    if (!again && now && !now.fresh && now.kind === kind && now.opco === opco && now.params.id === params.id) return;
    this.opened.set(null);
    this.drafts.set(null);
    const answer = await this.desk.run('Opening', () => this.api.read(kind, opco, params));
    if (answer) this.take(answer, kind, opco, params);
  }
  private take(answer: Answer, kind: Kind, opco: string, params: Params) {
    const sheet = (k: Kind, record: Json): Sheet => ({ kind: k, params: { id: String(record[KEY[k]] ?? ''), ...(k === 'passthrough' ? { routeId: String(record['routeId'] ?? '') } : {}) }, record, body: record });
    const sheets =
      answer.kind === 'trace'
        ? [sheet('biller', answer.biller!), ...(answer.route ? [sheet('route', answer.route)] : []), ...(answer.passthroughs ?? []).map((p) => sheet('passthrough', p))]
        : answer.record ? [{ kind, params, record: answer.record, body: answer.record }] : [];
    this.opened.set({ kind, opco, params, sheets, templates: answer.templates ?? [], findings: answer.findings ?? [], problems: answer.problems ?? [] });
  }

  // ---------------------------------------------------------------- in words

  /** A request in plain words. It opens what was asked for, or shows the answer. */
  async ask(text: string, pending?: unknown) {
    const { said } = { said: this.said() };
    const context = this.context();
    const answer = await this.desk.run('Looking', () => this.api.ask(text, this.desk.opco(), context, pending ?? null));
    if (!answer) return;
    if (answer.replicate) return this.works.replicate([{ opco: answer.replicate.opco, flow: answer.replicate.params.id, tenant: answer.replicate.params.tenantId || answer.replicate.opco }], answer.replicate.to);
    if (answer.kind === 'trace' && answer.params) {
      this.take(answer, 'biller', answer.opco!, answer.params);
      return this.nav.go('biller', answer.opco!, answer.params.id);
    }
    if (answer.kind === 'record' && answer.params) {
      if (answer.agent === 'template') return void this.works.openLive(answer.opco!, answer.params.id, answer.params.tenantId);
      this.take(answer, answer.agent!, answer.opco!, answer.params);
      return this.go(answer.agent!, answer.opco!, answer.params);
    }
    if (answer.kind === 'draft' && answer.draft) return this.prepared(answer.draft, answer.record ?? null);
    this.said.set({ you: pending && said ? `${said.you}, ${text}` : text, answer });
    this.nav.go('answer');
  }
  private context() {
    const now = this.opened();
    if (now && ['biller', 'route', 'passthrough'].includes(this.nav.page())) {
      const route = now.sheets.find((s) => s.kind === 'route');
      return { kind: now.kind, opco: now.opco, id: now.params.id, routeId: now.params.routeId ?? route?.params.id ?? '' };
    }
    const work = this.works.current();
    return work?.live ? { kind: 'template', opco: work.opco, id: work.live.id, tenantId: work.live.tenantId ?? '' } : null;
  }
  /** A change or a new record that was put together from words. It is shown before anything is saved. */
  private async prepared(draft: Draft, record: Json | null) {
    if (draft.kind === 'template' && draft.action === 'create') {
      // A template is built from samples of the partner.
      const name = draft.name || draft.params.id;
      return this.nav.go('new', 'template', draft.opco, ...(name ? [name] : []));
    }
    if (draft.action === 'create') {
      // Only what was said. Everything else is made again with it, such as the paths of a route from its ID.
      const plain = (await this.desk.run('Preparing', () => this.api.create(draft.kind, draft.opco, {})))?.body;
      if (!plain) return;
      const values = Object.fromEntries(Object.entries(draft.body).filter(([key, value]) => !['filters', 'predicates'].includes(key) && JSON.stringify(value) !== JSON.stringify(plain[key])));
      await this.create(draft.kind, draft.opco, values, draft.name);
      if (draft.address) this.route.set(draft.address);
      // Someone who said everything goes straight to the last look.
      return draft.missing.length || draft.kind === 'biller' ? undefined : this.review();
    }
    this.opened.set({ kind: draft.kind, opco: draft.opco, params: draft.params, sheets: [{ kind: draft.kind, params: draft.params, record: record ?? draft.body, body: draft.body }], templates: [], findings: [], problems: [] });
    this.drafts.set([draft]);
    this.nav.go(draft.kind, draft.opco, ...(draft.kind === 'passthrough' ? [draft.params.routeId ?? '', draft.params.id] : [draft.params.id]));
  }
  /** A form for a new record. Without a country, that is the first thing it asks. */
  async create(kind: Kind, opco = this.desk.opco(), values: Json = {}, name = '') {
    this.drafts.set(null);
    this.route.set('');
    if (kind !== 'passthrough') this.waiting = null;
    if (!opco) {
      this.opened.set(null);
      return this.nav.go('new', kind);
    }
    const draft = await this.desk.run('Preparing', () => this.api.create(kind, opco, values));
    if (!draft) return;
    this.opened.set({ kind, opco, params: draft.params, sheets: [{ kind, params: draft.params, record: draft.body, body: draft.body }], templates: [], findings: [], problems: [], fresh: true, name, given: Object.keys(values) });
    this.nav.go('new', kind, opco);
  }
  /** A pass-through for the biller that is open. Once it is there, it is connected to the biller. */
  async newPass(api: string) {
    const now = this.opened();
    if (!now) return;
    if (this.edits()) return this.desk.say('Save the changes of this biller first.', 'info');
    await this.create('passthrough', now.opco, { routeId: now.sheets[0].body['routeId'] ?? '' });
    this.waiting = { opco: now.opco, id: now.params.id, api };
  }
  /** What the new pass-through is for, when a biller waits for it. */
  purpose() {
    return this.waiting?.api ?? '';
  }
  /** The form for another country. What was filled in stays, except what belongs to the country. */
  move(opco: string) {
    const now = this.opened();
    const route = this.route();
    return this.create(now?.kind ?? (this.nav.parts()[0] as Kind), opco, now ? this.filled(now) : {}, now?.name).then(() => this.route.set(route));
  }
  /** What someone filled in. Everything else is made by the backend, such as the paths of a route from its ID. */
  private filled({ sheets: [sheet], given }: Opened): Json {
    return Object.fromEntries(Object.entries(sheet.body).filter(([key, value]) => given?.includes(key) || JSON.stringify(value) !== JSON.stringify(sheet.record[key])));
  }

  /** Without it, the value is typed as before. */
  async offer(opco: string) {
    if (this.offers()[opco]) return;
    const found = await this.api.choices(opco).catch(() => null);
    if (found) this.offers.update((all) => ({ ...all, [opco]: found }));
  }

  // ---------------------------------------------------------------- changing and saving

  set(at: number, path: Path, value: unknown) {
    const [now, id] = [this.opened(), this.opened()?.sheets[at]?.body['routeId']];
    this.write(at, (body) => setAt(body, path, value));
    // The paths of a new route have its ID in them. They follow it, also when someone changed something else about them.
    if (now?.fresh && now.kind === 'route' && path.length === 1 && path[0] === 'routeId') this.follow(at, String(id ?? ''), String(value ?? ''));
  }
  private follow(at: number, old: string, id: string) {
    const renamed = (value: unknown): unknown =>
      Array.isArray(value) ? value.map(renamed) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, renamed(inner)]))
      : typeof value === 'string' && value.startsWith('/') ? value.replace(`/${old}/`, () => `/${id}/`) : value;
    const paths = (record: Json) => ({ ...record, ...Object.fromEntries(['filters', 'predicates'].filter((key) => key in record).map((key) => [key, renamed(record[key])])) });
    this.opened.update((o) => o && { ...o, sheets: o.sheets.map((s, i) => (i === at ? { ...s, body: paths(s.body), record: paths(s.record) } : s)) });
  }
  write(at: number, change: (body: Json) => Json) {
    this.opened.update((o) => o && { ...o, sheets: o.sheets.map((s, i) => (i === at ? { ...s, body: change(s.body) } : s)) });
  }
  /** A biller gets another API, carried by a pass-through of its route or by a template. */
  connect(api: string, link: { passthroughId?: string; partnerFlowName?: string }) {
    const pass = this.opened()?.sheets.find((s) => s.kind === 'passthrough' && s.params.id === link.passthroughId)?.body;
    this.write(0, (body) => {
      const [rows, flows] = [(body['apiMappings'] ?? []) as Json[], body['flows']];
      const type = link.passthroughId ? 'ARCHWAY' : 'BACKBONE';
      // Like the others of this biller, without what identifies one of them.
      const like = Object.fromEntries(Object.entries(rows.find((m) => m['integrationType'] === type) ?? rows[0] ?? {}).filter(([key]) => !/^(?:id|optlock|created|updated)/i.test(key)));
      const row = { ...like, apiName: api, seq: rows.filter((m) => m['apiName'] === api && m['status'] !== 'DISABLED').length, url: pass ? (pass['requestUrl'] ?? pass['apiUrl'] ?? null) : null, integrationType: type, passthroughId: link.passthroughId ?? null, partnerFlowName: link.partnerFlowName ?? null, status: 'ENABLED', skipAPISequence: false };
      return { ...body, apiMappings: [...rows, row], ...(Array.isArray(flows) && !flows.includes(api) ? { flows: [...flows, api] } : {}) };
    });
  }
  disconnect(at: number) {
    this.write(0, (body) => {
      const rows = (body['apiMappings'] ?? []) as Json[];
      const [gone, left] = [rows[at]?.['apiName'], rows.filter((_, i) => i !== at)];
      const flows = body['flows'];
      return { ...body, apiMappings: left, ...(Array.isArray(flows) && !left.some((m) => m['apiName'] === gone) ? { flows: flows.filter((f) => f !== gone) } : {}) };
    });
  }
  /** Open a record as it was before a change. That is a change like any other: it is looked at, and saved with the button. */
  async putBack(past: Past): Promise<boolean> {
    const then = await this.desk.run('Bringing it back', () => this.api.back(past.id));
    if (!then) return false;
    if (then.kind === 'template') {
      const now = this.works.current();
      if (now?.live?.id !== then.params.id || now.opco !== then.opco) await this.works.openLive(then.opco, then.params.id, then.params.tenantId);
      const work = this.works.current();
      if (work?.live?.id !== then.params.id) return false;
      await this.works.putBack(work, then.record);
      return true;
    }
    const at = (o: Opened | null) => (o && o.opco === then.opco ? o.sheets.findIndex((s) => s.kind === then.kind && s.params.id === then.params.id) : -1);
    // It may be a part of the biller that is open.
    if (this.nav.page() !== this.opened()?.kind || at(this.opened()) < 0) {
      await this.load(then.kind, then.opco, then.params, true);
      if (at(this.opened()) < 0) return false;
      this.go(then.kind, then.opco, then.params);
    }
    this.write(at(this.opened()), () => then.record);
    this.desk.say(this.edits() ? 'This is how it was. It is so again once you save it.' : 'It is the same as what is live now.', this.edits() ? 'good' : 'info');
    return true;
  }
  reset() {
    this.opened.update((o) => o && { ...o, sheets: o.sheets.map((s) => ({ ...s, body: s.record })) });
  }
  /** Compare what was changed with the live records. */
  async review() {
    const now = this.opened();
    if (!now) return;
    const found = await this.desk.run('Checking', async () => {
      if (now.fresh) {
        const values = this.filled(now);
        const route = this.route();
        // The route comes first, because the biller points to it.
        const first = route ? [await this.api.create('route', now.opco, { routeId: values['code'] ?? '', uri: route })] : [];
        return [...first, await this.api.create(now.kind, now.opco, { ...values, ...(route ? { routeId: values['code'] ?? '' } : {}) })];
      }
      const list: Draft[] = [];
      for (const s of now.sheets) if (changed(s.record, s.body)) list.push(await this.api.draft('update', s.kind, now.opco, s.params, s.body));
      return list;
    });
    if (found) this.drafts.set(found);
  }
  async save() {
    const [list, now] = [this.drafts() ?? [], this.opened()];
    if (!now) return;
    const saved: Answer[] = [];
    for (const draft of list) {
      const answer = await this.desk.run('Saving', () => this.api.apply(draft));
      if (!answer) break;
      saved.push(answer);
      this.drafts.update((d) => d && d.filter((x) => x !== draft));
      // The route is there now. Should the biller fail, it is linked and not created again.
      if (now.fresh && draft.kind === 'route' && now.kind === 'biller') {
        this.route.set('');
        this.set(0, ['routeId'], draft.params.id);
      }
    }
    if (saved.length < list.length) return;
    this.drafts.set(null);
    const [last, partly, waiting] = [saved.at(-1), saved.some((a) => a.unsaved?.length || a.note), this.waiting];
    if (now.fresh && now.kind === 'passthrough' && waiting?.opco === now.opco && last?.record?.['id']) {
      this.waiting = null;
      await this.load('biller', waiting.opco, { id: waiting.id }, true);
      this.connect(waiting.api, { passthroughId: String(last.record['id']) });
      this.nav.go('biller', waiting.opco, waiting.id);
      return this.desk.say('The pass-through is created. It is connected here once you save the biller.', 'info');
    }
    const named = String(last?.record?.['name'] || last?.params?.id || '');
    this.desk.say(partly ? saved.map((a) => a.reply).join(' ') : now.fresh ? `The ${NOUN[now.kind]} ${named} is created${saved.length > 1 ? ', with its route' : ''}.` : saved.length === 1 ? `The ${NOUN[list[0].kind]} ${named} is saved.` : `${saved.length} records are saved.`, partly ? 'info' : 'good');
    if (now.fresh) {
      const params = last?.params ?? now.params;
      this.opened.set(null);
      this.go(now.kind, now.opco, params);
    } else await this.load(now.kind, now.opco, now.params, true);
  }
}
