import { computed, inject, Injectable, signal } from '@angular/core';
import { ApiError } from '../core/api';
import { Session } from '../core/session';
import { Store } from '../core/store';
import { changed } from './fields';
import { buildGraph } from './graph';
import { HubApi } from './hub-api';
import { agentOf, Answer, Draft, HistoryItem, HubStatus, Json, Kind, Panel, Params, Recent, TemplateTest, Turn } from './hub-models';

const KEY = 'biller-ai.opco';
const RECENT = 'biller-ai.recent';
export type Place = 'talk' | 'history' | 'studio' | Kind;

/** One conversation with the agents, the record that is open, and what the 3D stage shows. Nothing here is written to browser storage except the country. */
@Injectable({ providedIn: 'root' })
export class HubStore {
  private readonly api = inject(HubApi);
  private readonly session = inject(Session);
  private readonly studio = inject(Store);
  private next = 1;

  /** The open section of the app. */
  readonly place = signal<Place>('talk');
  readonly status = signal<HubStatus | null>(null);
  readonly problem = signal('');
  readonly opco = signal('TZ');
  readonly turns = signal<Turn[]>([]);
  readonly busy = signal('');
  readonly panel = signal<Panel | null>(null);
  readonly history = signal<HistoryItem[] | null>(null);
  /** Records this person opened, newest first. Kept in this browser for this AUUID. */
  readonly recent = signal<Recent[]>([]);
  /** A short confirmation that disappears by itself. */
  readonly toast = signal<{ text: string; tone: Kind | 'error' } | null>(null);
  private toastTimer = 0;
  readonly opcos = computed(() => this.status()?.opcos ?? []);
  readonly country = computed(() => this.name(this.opco()));
  /** The record that “it” refers to. */
  private readonly context = signal<{ kind: Kind; opco: string; id: string; routeId: string; tenantId?: string } | null>(null);
  private readonly trace = signal<Answer | null>(null);
  readonly graph = computed(() => {
    const trace = this.trace();
    return trace?.biller ? buildGraph({ biller: trace.biller, route: trace.route ?? null, passthroughs: trace.passthroughs ?? [], templates: trace.templates ?? [], findings: [], problems: [] }) : null;
  });
  readonly graphOpco = computed(() => this.trace()?.opco ?? this.opco());
  readonly graphTitle = computed(() => {
    const trace = this.trace();
    return trace?.biller ? `${trace.biller['name'] || trace.params?.id}, ${this.name(trace.opco!)}` : '';
  });
  readonly edits = computed(() => {
    const panel = this.panel();
    return panel && panel.mode === 'view' ? changed(panel.record, panel.body) : 0;
  });

  name(code: string) {
    return this.opcos().find((o) => o.code === code)?.name ?? code;
  }

  async load() {
    this.opco.set(this.session.read(KEY) || 'TZ');
    try {
      this.recent.set(JSON.parse(this.session.read(RECENT) ?? '[]'));
    } catch {
      this.recent.set([]);
    }
    try {
      this.status.set(await this.api.status());
      this.problem.set('');
    } catch (error) {
      this.problem.set((error as Error).message);
    }
  }

  choose(code: string) {
    this.opco.set(code);
    try {
      this.session.write(KEY, code);
    } catch {
      // The choice simply lasts for this visit.
    }
  }

  async ask(text: string) {
    const prompt = text.trim();
    if (!prompt || this.busy()) return;
    const last = this.turns().at(-1);
    const pending = last?.answer?.kind === 'question' && !last.done ? last.answer.pending : null;
    this.settle();
    this.add({ you: prompt });
    await this.work('Thinking', () => this.api.ask(prompt, this.opco(), this.context(), pending));
  }

  async open(kind: Kind, opco: string, params: Params) {
    if (this.busy()) return;
    await this.work(`Reading the ${agentOf(kind).noun}`, () => this.api.read(kind, opco, params), kind === 'biller');
  }

  /**
   * Find a template and go straight to Transform with what it maps. A template with no request or response
   * template stays open here to be filled in.
   */
  async findTemplate(opco: string, params: Params) {
    await this.open('template', opco, params);
    const panel = this.panel();
    if (panel?.kind !== 'template' || panel.mode !== 'view' || panel.params.id !== params.id) return;
    const problem = await this.toStudio();
    if (problem) this.add({ answer: { kind: 'error', reply: problem } });
    else this.panel.set(null);
  }

  /** The template's own settings (address, method, status), opened from Transform. */
  async editTemplate(link: { opco: string; flowName: string; tenantId?: string }) {
    this.choose(link.opco);
    this.place.set('template');
    await this.open('template', link.opco, { id: link.flowName, ...(link.tenantId ? { tenantId: link.tenantId } : {}) });
  }

  /** Back to the map, with an empty conversation. */
  reset() {
    this.turns.set([]);
    this.trace.set(null);
    this.context.set(null);
    this.panel.set(null);
  }
  showMap() {
    this.trace.set(null);
  }

  async startNew(kind: Kind, values: Json) {
    await this.guard(`Preparing the ${agentOf(kind).noun}`, async () => {
      const draft = await this.api.create(kind, this.opco(), values);
      this.edit(draft);
    });
  }

  /** Open a prepared record in the editor. */
  edit(draft: Draft, record?: Json | null) {
    this.panel.set({ mode: draft.action === 'create' ? 'create' : 'view', kind: draft.kind, opco: draft.opco, params: draft.params, record: record ?? draft.body, body: draft.body, draft: null });
  }
  view(kind: Kind, opco: string, params: Params, record: Json, tests: TemplateTest[] | null = null) {
    this.panel.set({ mode: 'view', kind, opco, params, record, body: record, draft: null, tests });
    this.remember(kind, opco, params, String(record['name'] && kind !== 'template' ? record['name'] : params.id));
  }

  /** Open a record again from the recent list or the changes. Billers show their whole payment path. */
  reopen(item: { kind: Kind; opco: string; params: Params }) {
    if (item.opco !== this.opco()) this.choose(item.opco);
    return this.open(item.kind, item.opco, item.params);
  }
  forget(item: Recent) {
    this.recent.update((all) => all.filter((r) => r !== item));
    this.saveRecent();
  }
  notify(text: string, tone: Kind | 'error') {
    clearTimeout(this.toastTimer);
    this.toast.set({ text, tone });
    this.toastTimer = window.setTimeout(() => this.toast.set(null), tone === 'error' ? 8000 : 4500);
  }
  private remember(kind: Kind, opco: string, params: Params, title: string) {
    const same = (r: Recent) => r.kind === kind && r.opco === opco && r.params.id === params.id && (r.params.tenantId ?? '') === (params.tenantId ?? '') && (r.params.routeId ?? '') === (params.routeId ?? '');
    this.recent.update((all) => [{ kind, opco, params, title: title || params.id, at: Date.now() }, ...all.filter((r) => !same(r))].slice(0, 20));
    this.saveRecent();
  }
  private saveRecent() {
    try {
      this.session.write(RECENT, JSON.stringify(this.recent()));
    } catch {
      // The list simply lasts for this visit.
    }
  }

  /** Render the template in the editor with its own samples, edits included. Nothing is saved. */
  async retest() {
    const panel = this.panel();
    if (!panel || panel.kind !== 'template' || this.busy()) return '';
    this.busy.set('Testing');
    try {
      const tests = await this.api.templateTest(panel.body);
      this.panel.update((p) => p && { ...p, tests });
      return '';
    } catch (error) {
      return (error as Error).message;
    } finally {
      this.busy.set('');
    }
  }

  /** Open the template in the editor in Transform, to review or change it there. */
  async toStudio(): Promise<string> {
    const panel = this.panel();
    if (!panel || panel.kind !== 'template' || this.busy()) return '';
    const flowName = String(panel.body['flowName'] || panel.params.id || '');
    this.busy.set('Opening in Transform');
    try {
      const sides = await this.api.templateOpen(panel.record);
      if (!sides.length) return 'This template has no request or response template to open yet. Build one in Transform, then send it to Sculpt.';
      const tenantId = String(panel.body['tenantId'] || panel.params.tenantId || '').toUpperCase();
      this.studio.importTemplate({ opco: panel.opco, flowName, ...(tenantId && tenantId !== panel.opco ? { tenantId } : {}) }, sides, this.name(panel.opco));
      this.place.set('studio');
      return '';
    } catch (error) {
      return (error as Error).message;
    } finally {
      this.busy.set('');
    }
  }
  change(body: Json) {
    this.panel.update((p) => p && { ...p, body, draft: null });
  }

  /** Ask the backend what would change. Returns a message when it cannot say. */
  async review(): Promise<string> {
    const panel = this.panel();
    if (!panel || this.busy()) return '';
    this.busy.set('Checking');
    try {
      const draft = await this.api.draft(panel.mode === 'create' ? 'create' : 'update', panel.kind, panel.opco, panel.params, panel.body);
      this.panel.update((p) => p && { ...p, draft });
      return '';
    } catch (error) {
      return (error as Error).message;
    } finally {
      this.busy.set('');
    }
  }

  /** Save a draft the person confirmed. */
  async confirm(draft: Draft): Promise<string> {
    if (this.busy()) return '';
    this.busy.set(`Saving to ${this.name(draft.opco)}`);
    try {
      const answer = await this.api.apply(draft);
      this.settle();
      this.panel.set(null);
      this.receive(answer, false);
      this.notify(answer.reply, draft.kind);
      this.history.set(null);
      // Show the new state of a biller that is on the stage.
      const shown = this.trace();
      if (shown?.params && shown.opco === draft.opco) void this.refresh(shown.opco!, shown.params);
      return '';
    } catch (error) {
      return (error as Error).message;
    } finally {
      this.busy.set('');
    }
  }
  discard(turn: Turn) {
    this.turns.update((all) => all.map((t) => (t.id === turn.id ? { ...t, done: true } : t)));
  }

  /** Send finished templates to Sculpt: a change when the flow exists, otherwise a new one. */
  async publish(flowName: string, opco: string, values: Json): Promise<string> {
    if (this.busy()) return '';
    this.busy.set('Looking for this flow');
    try {
      let current: Json | null = null;
      try {
        current = (await this.api.read('template', opco, { id: flowName })).record ?? null;
      } catch (error) {
        if (!(error instanceof ApiError) || error.status !== 404) throw error;
      }
      if (current) this.panel.set({ mode: 'view', kind: 'template', opco, params: { id: flowName }, record: current, body: { ...current, ...values }, draft: null });
      else this.edit(await this.api.create('template', opco, { ...values, flowName }));
      this.choose(opco);
      this.place.set('template');
    } catch (error) {
      return (error as Error).message;
    } finally {
      this.busy.set('');
    }
    // Straight to the differences and the test results; nothing is saved until the person confirms.
    return this.review();
  }

  async loadHistory() {
    try {
      this.history.set(await this.api.history());
    } catch (error) {
      this.problem.set((error as Error).message);
    }
  }

  private async refresh(opco: string, params: Params) {
    try {
      this.trace.set(await this.api.read('biller', opco, params));
    } catch {
      // The picture stays as it was; the saved record is already in the conversation.
    }
  }

  private async work(label: string, run: () => Promise<Answer>, speak = true) {
    this.busy.set(label);
    try {
      this.receive(await run(), true, speak);
    } catch (error) {
      this.add({ answer: { kind: 'error', reply: (error as Error).message } });
    } finally {
      this.busy.set('');
    }
  }

  /** Run once the current step has finished. */
  private async whenFree(run: () => Promise<string>) {
    while (this.busy()) await new Promise((done) => setTimeout(done, 50));
    const problem = await run();
    if (problem) this.add({ answer: { kind: 'error', reply: problem } });
  }

  private async guard(label: string, run: () => Promise<void>) {
    if (this.busy()) return;
    await this.work(label, async () => {
      await run();
      return { kind: 'note', reply: '' };
    });
  }

  private receive(answer: Answer, open = true, speak = true) {
    const { kind, agent, opco, params } = answer;
    if (agent && opco && params && (kind === 'trace' || kind === 'record' || kind === 'saved')) this.context.set({ kind: agent, opco, id: params.id, routeId: params.routeId ?? '', tenantId: params.tenantId ?? '' });
    if (kind === 'trace' && opco && params && answer.biller) this.remember('biller', opco, params, String(answer.biller['name'] || params.id));
    if (answer.draft?.action === 'update') this.context.set({ kind: answer.draft.kind, opco: answer.draft.opco, id: answer.draft.params.id, routeId: answer.draft.params.routeId ?? '', tenantId: answer.draft.params.tenantId ?? '' });
    // The map and the next question follow the country that was just used.
    if (opco && opco !== this.opco()) this.choose(opco);
    if (kind === 'trace') this.trace.set(answer);
    if (open && kind === 'record' && answer.record && agent) this.view(agent, opco!, params!, answer.record, answer.tests ?? null);
    if (open && kind === 'draft' && answer.draft?.action === 'create') this.edit(answer.draft);
    if (answer.reply && (speak || kind === 'trace')) this.add({ answer });
    if (answer.open === 'studio' && kind === 'record' && agent === 'template') void this.whenFree(() => this.toStudio());
  }

  private add(turn: Omit<Turn, 'id'>) {
    this.turns.update((all) => [...all, { where: this.place(), ...turn, id: this.next++ }].slice(-60));
  }
  /** Only the newest question or draft can still be answered. */
  private settle() {
    this.turns.update((all) => all.map((t) => (t.answer && !t.done && ['question', 'draft'].includes(t.answer.kind) ? { ...t, done: true } : t)));
  }
}
