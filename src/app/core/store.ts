import { computed, inject, Injectable, signal } from '@angular/core';
import { Api, ApiError, EMPTY, NEEDS_API_LEVEL } from './api';
import { interpret } from './instructions';
import type { OpenedSide } from '../hub/hub-models';
import { BuiltSide, Conversation, FieldPreset, GenerateResult, ParsedDocument, MappingRow, Message, Operation, Partner, Payloads, Preset, Rules, Scalar, Side, Suggestion, TestInput, TestRun, Version } from './models';
import { Session } from './session';
import { Progress } from './upload';
import { asText, inputName, pretty, shortLabels, sideOf, xmlRoot } from './payload';

const KEY = 'transformation-agent.chats';
const PARTNERS = 'transformation-agent.partners';
const id = () => crypto.randomUUID?.() ?? Math.random().toString(36).slice(2);
const clone = <T>(value: T): T => structuredClone(value);

export type Page = 'home' | 'partner' | 'presets' | 'learning';
export type Tab = 'mapping' | 'rules' | 'template' | 'test';

/** Reads scalar types from a JSON target example so conditions send matching values. */
export function targetTypes(payloads: Payloads): Record<string, 'number' | 'boolean' | 'string'> {
  const types: Record<string, 'number' | 'boolean' | 'string'> = {};
  if (payloads.targetFormat !== 'JSON') return types;
  const walk = (value: unknown, path: string[]) => {
    if (value && typeof value === 'object')
      Object.entries(value as object).forEach(([key, child]) => walk(child, [...path, key]));
    else types[path.join('.')] = typeof value === 'number' ? 'number' : typeof value === 'boolean' ? 'boolean' : 'string';
  };
  try {
    walk(JSON.parse(payloads.target), []);
  } catch {
    // The payload form already reports invalid JSON.
  }
  return types;
}

/** At most a hundred items and about 300,000 characters each, which stays under a proxy's 1 MB in any script. */
export function batches<T>(items: T[], length: (item: T) => number, most = 100, characters = 300_000): T[][] {
  const out: T[][] = [];
  let used = 0;
  for (const item of items) {
    if (!out.length || out.at(-1)!.length >= most || used + length(item) > characters) {
      out.push([]);
      used = 0;
    }
    out.at(-1)!.push(item);
    used += length(item);
  }
  return out;
}

@Injectable({ providedIn: 'root' })
export class Store {
  private api = inject(Api);
  private readonly session = inject(Session);

  readonly chats = signal<Conversation[]>([]);
  readonly partners = signal<Partner[]>([]);
  readonly partnerId = signal<string | null>(null);
  readonly page = signal<Page>('home');
  readonly presets = signal<Preset[]>([]);
  /** customerParameters and orderDetails presets: built in, learned, and the person's own. */
  readonly fieldPresets = signal<FieldPreset[]>([]);
  readonly partner = computed(() => this.partners().find((p) => p.id === this.partnerId()) ?? null);
  readonly activeId = signal<string | null>(null);
  readonly busy = signal<string>('');
  readonly online = signal<boolean | null>(null);
  /** The deployed backend is older than this page, so newer features fail there. */
  readonly outdated = signal(false);
  readonly tab = signal<Tab>('mapping');
  readonly panelOpen = signal(true);
  readonly approving = signal(false);
  /** Payloads on the form: a new chat, or an edit of the current one. */
  readonly form = signal<Payloads | null>(null);
  /** Mapping and rule edits not yet applied to the template. */
  readonly draft = signal<Rules | null>(null);
  readonly storageFull = signal(false);

  readonly chat = computed(() => this.chats().find((c) => c.id === this.activeId()) ?? null);
  readonly side = computed<Side>(() => (this.chat() ? sideOf(this.chat()!) : 'request'));
  /** The request and the response of the open transformation, whichever exist. */
  readonly sides = computed(() => {
    const chat = this.chat();
    const mine = chat ? this.family(chat) : [];
    return { request: mine.find((c) => sideOf(c) === 'request'), response: mine.find((c) => sideOf(c) === 'response') };
  });
  readonly version = computed(() => {
    const chat = this.chat();
    return chat?.versions.find((v) => v.number === chat.current) ?? null;
  });
  readonly rules = computed<Rules>(() => this.draft() ?? this.version()?.rules ?? EMPTY);
  readonly changes = computed(() => {
    const draft = this.draft();
    const base = this.version()?.rules;
    if (!draft || !base) return 0;
    const keys = new Set([...Object.keys(draft.mappings), ...Object.keys(base.mappings)]);
    let count = [...keys].filter((k) => (draft.mappings[k] ?? '') !== (base.mappings[k] ?? '')).length;
    for (const part of ['validations', 'conditions', 'filters'] as const) {
      const before = base[part].map((r) => JSON.stringify(r));
      const after = draft[part].map((r) => JSON.stringify(r));
      count += Math.max(after.filter((r) => !before.includes(r)).length, before.filter((r) => !after.includes(r)).length);
    }
    return count;
  });
  /** Target fields with neither a source nor a condition. */
  readonly unmapped = computed(() => {
    const version = this.version();
    const rules = this.rules();
    if (!version) return [];
    return version.targetFields.filter((t) => !rules.mappings[t] && !rules.conditions.some((c) => c.target === t));
  });

  /** Runs once, after someone has signed in. */
  async start() {
    this.chats.set(this.load(KEY));
    this.partners.set(this.load(PARTNERS));
    await this.api.configure();
    const check = async () => {
      const { online, level } = await this.api.ready();
      this.online.set(online);
      if (level !== null) this.outdated.set(level < NEEDS_API_LEVEL);
    };
    void check();
    void this.loadPresets().catch(() => undefined);
    void this.loadFieldPresets().catch(() => undefined);
    void this.classifyOld();
    setInterval(() => document.visibilityState === 'visible' && void check(), 30_000);
  }

  newChat() {
    this.go('home');
    this.form.set(null);
    this.draft.set(null);
  }

  go(page: Page, partnerId: string | null = null) {
    this.activeId.set(null);
    this.partnerId.set(partnerId);
    this.page.set(page);
  }

  async loadFieldPresets() {
    this.fieldPresets.set((await this.api.fieldPresets()).presets);
  }

  async saveFieldPreset(change: Parameters<Api['saveFieldPreset']>[0]) {
    this.fieldPresets.set((await this.api.saveFieldPreset(change)).presets);
  }

  /** Chats saved before contracts were recognised get their category, a few at a time so that no request gets too large. */
  private async classifyOld() {
    const todo = this.chats().filter((c) => !c.contract && c.versions.length).slice(0, 300).map((c) => {
      const p = c.versions.find((v) => v.number === c.current)?.payloads ?? c.versions[0].payloads;
      const ours = p.direction === 'REQUEST';
      return { id: c.id, payload: ours ? p.source : p.target, format: ours ? p.sourceFormat : p.targetFormat };
    });
    for (const items of batches(todo.filter((item) => item.payload.trim()), (item) => item.payload.length)) {
      try {
        const found = new Map((await this.api.classify(items)).items.map((r) => [r.id, r]));
        this.chats.update((all) => all.map((c) => (found.has(c.id) && !c.contract ? { ...c, contract: { kind: found.get(c.id)!.kind, label: found.get(c.id)!.label } } : c)));
        this.persist();
      } catch (error) {
        if (error instanceof ApiError && error.status === 413) continue; // One very large sample; the others can still go.
        return; // An older backend: the chats stay uncategorised.
      }
    }
  }

  async loadPresets() {
    this.presets.set((await this.api.presets()).presets);
  }

  /** Read a document and open its page. Nothing is built until the person says so. */
  async upload(file: File, progress?: Progress) {
    // Each operation carries its own part of the plan, so the whole plan is not kept twice.
    const { plan: _plan, ...document } = (await this.api.document(file, progress)) as ParsedDocument & { plan?: unknown };
    if (!this.presets().length) await this.loadPresets();
    const partner: Partner = { ...document, id: id(), updated: Date.now(), operations: document.operations.map((o) => ({ ...o, selected: !!o.preset, planPreset: o.plan ? o.preset : null })) };
    this.partners.update((all) => [partner, ...all]);
    this.persist();
    this.go('partner', partner.id);
  }

  patchPartner(partnerId: string, change: Partial<Partner>) {
    this.partners.update((all) => all.map((p) => (p.id === partnerId ? { ...p, ...change, updated: Date.now() } : p)));
    this.persist();
  }

  patchOperation(partnerId: string, operationId: string, change: Partial<Operation>) {
    const partner = this.partners().find((p) => p.id === partnerId);
    if (partner) this.patchPartner(partnerId, { operations: partner.operations.map((o) => (o.id === operationId ? { ...o, ...change } : o)) });
  }

  removePartner(partnerId: string) {
    this.chats.update((all) => all.filter((c) => c.partnerId !== partnerId));
    this.partners.update((all) => all.filter((p) => p.id !== partnerId));
    this.persist();
    if (this.partnerId() === partnerId || (this.activeId() && !this.chat())) this.go('home');
  }

  /** Mappings, checks, templates and tests for every chosen API, one at a time so progress is visible. */
  async build(partnerId: string) {
    if (this.busy()) return;
    const chosen = this.partners().find((p) => p.id === partnerId)!.operations.filter((o) => o.selected && o.preset);
    try {
      for (const [index, operation] of chosen.entries()) {
        this.busy.set(`Building ${index + 1} of ${chosen.length}: ${operation.name}`);
        this.patchOperation(partnerId, operation.id, { state: 'working', error: undefined });
        try {
          const built = await this.api.onboard(operation, operation.preset!, true);
          if (!this.partners().some((p) => p.id === partnerId)) return;
          const old = Object.values(operation.chats ?? {});
          this.chats.update((all) => all.filter((c) => !old.includes(c.id)));
          const chats: Operation['chats'] = {};
          for (const side of ['request', 'response'] as const) if (built[side]) chats[side] = this.fromBuilt(partnerId, operation, side, built[side]);
          this.patchOperation(partnerId, operation.id, { state: 'done', chats, problems: built.problems, selected: false });
        } catch (error) {
          this.patchOperation(partnerId, operation.id, { state: 'error', error: (error as Error).message });
        }
      }
    } finally {
      this.busy.set('');
    }
  }

  private fromBuilt(partnerId: string, operation: Operation, side: Side, built: BuiltSide): string {
    const chatId = id();
    const payloads: Payloads = {
      direction: side === 'request' ? 'REQUEST' : 'RESPONSE',
      sourceFormat: built.source_format,
      targetFormat: built.target_format,
      source: asText(built.source),
      target: asText(built.target),
      headers: '',
      properties: '',
      useLearned: true,
      ...(side === 'response' && operation.errorResponse?.format === built.source_format ? { failure: asText(operation.errorResponse.payload) } : {}),
    };
    const runs: TestRun[] = built.tests.map((t) => ({ ...t, id: id(), name: t.name, input: t.name === 'Your example' ? payloads.source : t.input }));
    const chat: Conversation = { id: chatId, partnerId, side, title: `${operation.name} ${side}`, updated: Date.now(), messages: [], versions: [], current: 0 };
    this.chats.update((all) => [chat, ...all]);
    this.say(chatId, { role: 'user', kind: 'payloads', text: side === 'request' ? 'Our request to the partner’s request' : 'The partner’s response to our response', payloads });
    this.add(chatId, payloads, built.result);
    this.patchVersion(chatId, 1, (v) => ({ ...v, runs }));
    if (built.test_problem) this.say(chatId, { role: 'agent', kind: 'error', text: 'Not tested yet. ' + built.test_problem });
    else if (runs.length) {
      const good = runs.filter((r) => r.ok).length;
      this.say(chatId, { role: 'agent', kind: 'test', version: 1, passed: good === runs.length, text: `${good} of ${runs.length} automatic tests gave the expected result.` });
    }
    return chatId;
  }

  open(chatId: string) {
    this.activeId.set(chatId);
    this.partnerId.set(this.chat()?.partnerId ?? null);
    this.form.set(null);
    this.draft.set(null);
    this.tab.set('mapping');
  }

  remove(chatId: string) {
    const chat = this.chats().find((c) => c.id === chatId);
    const gone = chat ? this.family(chat).map((c) => c.id) : [];
    const open = this.activeId();
    this.chats.update((all) => all.filter((c) => !gone.includes(c.id)));
    if (open && gone.includes(open)) this.newChat();
    this.persist();
  }

  rename(chatId: string, title: string) {
    const name = title.trim();
    const chat = this.chats().find((c) => c.id === chatId);
    if (name && chat) for (const one of this.family(chat)) this.patch(one.id, (c) => ({ ...c, title: name.slice(0, 80) }));
  }

  private family(chat: Conversation): Conversation[] {
    if (chat.pairId) return this.chats().filter((c) => c.pairId === chat.pairId);
    const ids = this.operation(chat)?.chats;
    return ids ? this.chats().filter((c) => c.id === ids.request || c.id === ids.response) : [chat];
  }

  private operation(chat: Conversation): Operation | undefined {
    return this.partners().find((p) => p.id === chat.partnerId)?.operations.find((o) => Object.values(o.chats ?? {}).includes(chat.id));
  }

  /** Switch between the request and the response, starting the missing one when needed. */
  openSide(side: Side) {
    const chat = this.chat();
    if (!chat || this.side() === side) return;
    const other = this.sides()[side];
    if (other) {
      const tab = this.tab();
      this.open(other.id);
      return this.tab.set(tab);
    }
    const operation = this.operation(chat);
    const pairId = operation ? undefined : (chat.pairId ?? id());
    const next: Conversation = { id: id(), title: operation ? `${operation.name} ${side}` : chat.title, side, pairId, partnerId: chat.partnerId, updated: Date.now(), messages: [], versions: [], current: 0 };
    this.chats.update((all) => [next, ...all.map((c) => (c.id === chat.id && pairId ? { ...c, pairId } : c))]);
    if (operation) this.patchOperation(chat.partnerId!, operation.id, { chats: { ...operation.chats, [side]: next.id } });
    this.persist();
    this.open(next.id);
  }

  clear() {
    this.chats.set([]);
    this.partners.set([]);
    this.newChat();
    this.persist();
  }

  show(tab: Tab) {
    this.tab.set(tab);
    this.panelOpen.set(true);
  }

  select(version: number) {
    const chat = this.chat();
    if (!chat) return;
    this.draft.set(null);
    this.patch(chat.id, (c) => ({ ...c, current: version }));
  }

  edit(change: (rules: Rules) => void) {
    const next = clone(this.rules());
    change(next);
    this.draft.set(next);
    if (!this.changes()) this.draft.set(null);
  }

  /** A new transformation. Its request and response stay separate, and either can be added later. */
  async create(name: string, sides: Payloads[]) {
    if (this.busy() || !sides.length) return;
    const pairId = id();
    const title = name.trim() || this.title(sides[0]);
    const chats = sides.map((p): Conversation => ({ id: id(), pairId, side: p.direction === 'REQUEST' ? 'request' : 'response', title, updated: Date.now(), messages: [], versions: [], current: 0 }));
    this.chats.update((all) => [...chats, ...all]);
    this.open(chats[0].id);
    for (const [index, payloads] of sides.entries()) await this.begin(chats[index].id, payloads);
  }

  /**
   * A live Sculpt template as a transformation. The live template becomes a version as it is, with what it maps and how it tested,
   * so nothing is regenerated until the person asks for a change. Opening the same flow again adds a version only when it changed.
   */
  importTemplate(link: { opco: string; flowName: string; tenantId?: string }, sides: OpenedSide[], country: string) {
    const linked = this.chats().filter((c) => c.sculpt?.opco === link.opco && c.sculpt.flowName === link.flowName);
    const pairId = linked[0]?.pairId ?? id();
    let first = '';
    for (const part of sides) {
      let chat = linked.find((c) => sideOf(c) === part.side);
      if (!chat) {
        chat = { id: id(), pairId, side: part.side, title: link.flowName, sculpt: link, updated: Date.now(), messages: [], versions: [], current: 0 };
        this.chats.update((all) => [chat!, ...all]);
      }
      first ||= chat.id;
      const latest = chat.versions.find((v) => v.number === chat!.current);
      const test = part.test;
      const said = { passed: 'It works with the sample saved in Sculpt.', different: `It renders, but its fields differ from the expected output: ${test.differences.slice(0, 5).join(', ')}${test.differences.length > 5 ? ', and more' : ''}.`, failed: `It fails: ${explain(test.error)}`, untested: test.note || 'It was not tested.' }[test.status];
      if (latest?.template === part.template) {
        this.say(chat.id, { role: 'agent', kind: 'text', text: `The live ${part.side} template in ${country} has not changed since you opened it. ${said}` });
        continue;
      }
      const payloads: Payloads = { direction: part.side === 'request' ? 'REQUEST' : 'RESPONSE', sourceFormat: part.sourceFormat, targetFormat: part.targetFormat, source: part.source, target: part.target, headers: part.headers ?? '', properties: part.properties ?? '', useLearned: true };
      const number = Math.max(0, ...chat.versions.map((v) => v.number)) + 1;
      const run: TestRun = {
        id: id(), name: 'Sample saved in Sculpt', input: part.source, expected: 'render', ok: test.status === 'passed',
        result: { passed: test.status === 'passed' || test.status === 'different', stage: test.status === 'failed' ? 'runtime' : 'passed', error: test.error, output: test.output, suggestions: [], findings: [], guidance: test.note },
      };
      const version: Version = {
        number, template: part.template, payloads, rows: part.rows,
        rules: { mappings: Object.fromEntries(part.rows.filter((r) => r.source_field).map((r) => [r.target_field, r.source_field])), validations: [], conditions: [], filters: [] },
        sourceFields: part.sourceFields, targetFields: part.targetFields, warnings: [], learned: 'none', learnedCount: 0, edited: true, fromSculpt: true, approved: false, runs: test.status === 'untested' ? [] : [run],
      };
      this.patch(chat.id, (c) => ({ ...c, sculpt: link, versions: [...c.versions, version], current: number }));
      this.say(chat.id, { role: 'agent', kind: 'version', version: number, text: `Opened the live ${part.side} template of ${link.flowName} in ${country} as version ${number}. ${said}` });
    }
    if (first) {
      this.open(first);
      // What it maps is what people look at first; the template text is one tab away.
      this.tab.set('mapping');
    }
    void this.classifyOld();
  }

  /** Remember which Sculpt flow these transformations were saved to. */
  link(chatIds: string[], sculpt: { opco: string; flowName: string; tenantId?: string }) {
    for (const chatId of chatIds) this.patch(chatId, (c) => ({ ...c, sculpt }));
  }

  /** The first generation of one side, or a new one after its payloads changed. */
  async submit(payloads: Payloads) {
    const chat = this.chat();
    if (!chat || this.busy()) return;
    this.form.set(null);
    this.draft.set(null);
    await this.begin(chat.id, payloads);
  }

  private async begin(chatId: string, payloads: Payloads) {
    const find = () => this.chats().find((c) => c.id === chatId);
    const again = !!find()?.versions.length;
    const count = find()?.versions.length ?? 0;
    this.say(chatId, { role: 'user', kind: 'payloads', text: again ? 'Use these payloads instead' : `Transform this ${payloads.direction.toLowerCase()}`, payloads: clone(payloads) });
    await this.work(`Matching the ${payloads.direction.toLowerCase()} fields`, chatId, async () => {
      // Rules from older payloads may not fit the new ones, so start fresh.
      this.add(chatId, payloads, await this.api.generate(payloads, EMPTY, '', payloads.useLearned));
    }, payloads);
    if ((find()?.versions.length ?? 0) > count) await this.test(undefined, chatId);
  }

  /** The person agreed that these matches mean the same thing. */
  confirmRows(targets: string[]) {
    const chat = this.chat();
    const version = this.version();
    if (!chat || !version || !targets.length) return;
    this.patchVersion(chat.id, version.number, (v) => ({ ...v, rows: v.rows.map((r) => (targets.includes(r.target_field) ? { ...r, confidence: 1, reason: 'You confirmed this' } : r)) }));
  }

  private currentOf(chatId: string): Version | undefined {
    const chat = this.chats().find((c) => c.id === chatId);
    return chat?.versions.find((v) => v.number === chat.current);
  }

  /** A typed instruction. */
  async send(text: string) {
    const chat = this.chat();
    const version = this.version();
    if (!chat || !version || this.busy() || !text.trim()) return;
    this.say(chat.id, { role: 'user', kind: 'text', text: text.trim() });
    const outcome = interpret(text, this.rules(), {
      source: version.sourceFields,
      target: version.targetFields,
      targetTypes: targetTypes(version.payloads),
    });
    if (outcome.kind === 'problem') return this.say(chat.id, { role: 'agent', kind: 'error', text: outcome.text });
    if (outcome.kind === 'rules') {
      const before = this.version();
      await this.apply(outcome.rules, outcome.message, outcome.said);
      if (outcome.test && this.version() !== before) await this.test();
      return;
    }
    switch (outcome.command) {
      case 'help':
        return this.say(chat.id, { role: 'agent', kind: 'help', text: 'Type one instruction per line. For example:' });
      case 'test':
        return this.test();
      case 'approve':
        this.approving.set(true);
        return;
      case 'generate':
        return this.apply(this.rules());
      case 'undo': {
        const before = chat.versions.filter((v) => v.number < version.number).at(-1);
        if (!before) return this.say(chat.id, { role: 'agent', kind: 'error', text: 'This is the first version, so there is nothing to undo.' });
        this.select(before.number);
        return this.say(chat.id, { role: 'agent', kind: 'text', text: `Back to version ${before.number}. Later versions are still in the version list.` });
      }
    }
  }

  /** Regenerate with exactly the mappings and rules on screen. */
  async apply(rules: Rules = this.rules(), message = '', said: string[] = []) {
    const chat = this.chat();
    const version = this.version();
    if (!chat || !version || this.busy()) return;
    const sent = clone(rules);
    const edits = this.changes();
    if (!said.length && edits) said = [`applied your ${edits === 1 ? 'change' : edits + ' changes'}`];
    // Conditions own their targets; sending a mapping too would be contradictory.
    for (const condition of sent.conditions) delete sent.mappings[condition.target];
    await this.work('Updating the template', chat.id, async () => {
      const result = await this.api.generate(version.payloads, sent, message);
      this.draft.set(null);
      this.add(chat.id, version.payloads, result, version, said);
    });
    // Every new version is tested without anyone having to ask.
    const current = this.currentOf(chat.id);
    if (current && current.number !== version.number) await this.test(undefined, chat.id);
  }

  saveTemplate(template: string, note = 'Saved your edit as a new version.') {
    const chat = this.chat();
    const version = this.version();
    if (!chat || !version || template === version.template) return;
    const number = Math.max(...chat.versions.map((v) => v.number)) + 1;
    const next: Version = { ...clone(version), number, template, edited: true, fromSculpt: false, approved: false, runs: [] };
    this.draft.set(null);
    this.patch(chat.id, (c) => ({ ...c, versions: [...c.versions, next], current: number }));
    this.say(chat.id, { role: 'agent', kind: 'version', version: number, text: note });
  }

  async fix(suggestion: Suggestion) {
    const version = this.version();
    if (!version) return;
    // The service counts characters, not UTF-16 units.
    const characters = Array.from(version.template);
    if (characters.slice(suggestion.start, suggestion.end).join('') !== suggestion.before) return;
    characters.splice(suggestion.start, suggestion.end - suggestion.start, suggestion.after);
    const input = version.runs[0]?.input ?? version.payloads.source;
    this.saveTemplate(characters.join(''), `Applied “${suggestion.title}” as a new version.`);
    await this.test([{ name: 'Your example', input_payload: input }]);
  }

  /** Runs the samples from the form unless other inputs are given. */
  async test(inputs?: TestInput[], chatId = this.activeId()) {
    const chat = this.chats().find((c) => c.id === chatId);
    const version = chat && this.currentOf(chat.id);
    if (!chat || !version || this.busy()) return;
    if (inputs) this.tab.set('test');
    inputs ??= examples(version.payloads);
    await this.work(inputs.length > 1 ? `Running ${inputs.length} tests` : 'Running the template', chat.id, async () => {
      const runs: TestRun[] = [];
      for (const input of inputs)
        runs.push({ id: id(), name: input.name, input: input.input_payload, result: await this.api.test(version.template, version.payloads, input.input_payload) });
      this.patchVersion(chat.id, version.number, (v) => ({ ...v, runs }));
      const passed = runs.filter((r) => r.result.passed).length;
      const single = runs.length === 1 ? runs[0].result : null;
      this.say(chat.id, {
        role: 'agent',
        kind: 'test',
        version: version.number,
        passed: passed === runs.length,
        text: single
          ? single.passed
            ? 'It rendered, and the output is well formed. Check the values before you approve it.'
            : `It did not produce valid output. ${explain(single.error)}`
          : `${passed} of ${runs.length} inputs rendered. ${passed < runs.length ? 'A rejected input can be correct when a rule is meant to stop it.' : 'Check the values before you approve it.'}`,
      });
    });
  }

  async suggestInputs(): Promise<{ inputs: TestInput[]; note: string }> {
    const version = this.version()!;
    let template = version.template;
    if (version.rules.filters.length && !version.edited) {
      // The service cannot read filtered lists yet, so base the inputs on the same template without filters.
      const rules = clone(version.rules);
      for (const condition of rules.conditions) delete rules.mappings[condition.target];
      template = (await this.api.generate(version.payloads, { ...rules, filters: [] })).template;
    }
    const data = await this.api.inputs(template, version.payloads, xmlRoot(version.payloads));
    const rest = data.input_scenarios ?? [];
    return {
      inputs: [{ name: 'All fields filled', input_payload: data.input_payload }, ...rest.map((i) => ({ ...i, name: inputName(i.name) }))],
      note: (data.warnings ?? []).slice(1).join(' '),
    };
  }

  async approve(expected: string, comment: string) {
    const chat = this.chat();
    const version = this.version();
    if (!chat || !version || this.busy()) return;
    this.approving.set(false);
    await this.approveVersion(chat, version, expected, comment);
  }

  /** Approve several tested transformations after one review. Returns how many were saved. */
  async approveAll(chatIds: string[]): Promise<number> {
    let saved = 0;
    for (const chatId of chatIds) {
      const chat = this.chats().find((c) => c.id === chatId);
      const version = chat?.versions.find((v) => v.number === chat.current);
      const run = version?.runs.find((r) => r.result.passed && r.input === version.payloads.source);
      if (!chat || !version || !run || version.approved) continue;
      await this.approveVersion(chat, version, pretty(run.result.output, version.payloads.targetFormat), 'Approved from the partner page');
      if (this.chats().find((c) => c.id === chatId)?.versions.find((v) => v.number === version.number)?.approved) saved++;
    }
    return saved;
  }

  private async approveVersion(chat: Conversation, version: Version, expected: string, comment: string) {
    await this.work('Checking the output, then saving', chat.id, async () => {
      const rules = clone(version.rules);
      for (const condition of rules.conditions) delete rules.mappings[condition.target];
      const result = await this.api.approve(version.payloads, rules, version.template, expected, comment);
      if (result.status === 'validation_failed' || result.test?.mapping_passed === false) {
        this.say(chat.id, {
          role: 'agent',
          kind: 'error',
          text: 'Not approved: the rendered output does not match the expected output.',
          detail: result.test?.error ? explain(result.test.error) : result.test?.output,
        });
        return;
      }
      this.patchVersion(chat.id, version.number, (v) => ({ ...v, approved: true }));
      this.say(chat.id, {
        role: 'agent',
        kind: 'approved',
        version: version.number,
        passed: !!result.learning?.saved,
        text: result.learning?.saved
          ? 'Approved. This exact payload will reuse everything here, and the model has learned its field names for other partners.'
          : 'Approved and saved, but the mappings were not learned, because on their own they do not reproduce this output. That usually means the template was edited by hand.',
      });
    });
  }

  private add(chatId: string, payloads: Payloads, result: GenerateResult, previous?: Version, said: string[] = []) {
    const chat = this.chats().find((c) => c.id === chatId)!;
    const number = Math.max(0, ...chat.versions.map((v) => v.number)) + 1;
    const before = new Map(previous?.rows.map((r) => [r.target_field, r]));
    // Later versions send every mapping explicitly; keep the original reason for the ones nobody touched.
    const rows: MappingRow[] = result.mappings.map((row) => {
      const old = before.get(row.target_field);
      return old && old.source_field === row.source_field && row.source_field ? { ...row, reason: old.reason, confidence: old.confidence } : row;
    });
    const version: Version = {
      number,
      template: result.template,
      payloads: clone(payloads),
      rules: {
        mappings: Object.fromEntries(rows.map((r) => [r.target_field, r.source_field])),
        validations: result.validations ?? [],
        conditions: result.conditions ?? [],
        filters: result.filters ?? [],
      },
      rows,
      // header.* is a legacy copy of headers.*
      sourceFields: result.source_fields.filter((f) => !(f.startsWith('header.') && result.source_fields.includes('headers.' + f.slice(7)))),
      targetFields: result.target_fields,
      // Missing mappings are shown on the fields themselves.
      warnings: result.warnings.filter((w) => !w.includes('no source mapping')),
      learned: previous?.learned ?? result.learned_match ?? 'none',
      learnedCount: previous?.learnedCount ?? result.learned_mapping_count ?? 0,
      modelCount: previous?.modelCount ?? result.model_mapping_count ?? 0,
      live: previous ? previous.live : result.live_template && result.live_mapping_count ? { ...result.live_template, count: result.live_mapping_count } : undefined,
      edited: false,
      approved: false,
      runs: [],
    };
    const contract = result.contract ? { kind: result.contract.kind, label: result.contract.label } : undefined;
    this.patch(chatId, (c) => ({ ...c, versions: [...c.versions, version], current: number, contract: contract ?? c.contract }));
    if (!previous) this.tab.set('mapping');
    this.say(chatId, { role: 'agent', kind: 'version', version: number, text: this.summary(version, !!previous, said) });
  }

  private summary(version: Version, update: boolean, said: string[]): string {
    const controlled = new Set(version.rules.conditions.map((c) => c.target));
    const total = version.targetFields.length;
    const names = shortLabels(version.targetFields, version.payloads.targetFormat);
    const missing = version.rows.filter((r) => !r.source_field && !controlled.has(r.target_field)).map((r) => names[version.targetFields.indexOf(r.target_field)] ?? r.target_field);
    const opening = update ? (said.length ? `Done: ${said.join('; ')}.` : 'Updated the template.') : '';
    const learned =
      update || version.learned === 'none' ? '' : version.learned === 'exact'
        ? `I reused ${version.learnedCount} approved mappings for this payload.`
        : `I reused ${version.learnedCount} mappings from a similar approved payload, so check those.`;
    const live = !update && version.live ? `${version.live.count} ${version.live.count === 1 ? 'mapping is' : 'mappings are'} as in ${version.live.flow}, a live template with the same output.` : '';
    const model = !update && version.modelCount ? `The model matched ${version.modelCount}${version.learnedCount || version.live ? ' more' : ''} from what it learned.` : '';
    const matched = missing.length
      ? `${total - missing.length} of ${total} fields are connected. ${list(missing)} ${missing.length === 1 ? 'is' : 'are'} left to pick, with suggestions ready.`
      : update ? '' : `All ${total} fields are connected.`;
    return [opening, learned, live, model, matched].filter(Boolean).join(' ');
  }

  private async work(label: string, chatId: string, task: () => Promise<void>, retry?: Payloads) {
    this.busy.set(label);
    try {
      await task();
    } catch (error) {
      if ((error as Error).message.startsWith('Instruction not understood'))
        return this.say(chatId, { role: 'agent', kind: 'help', text: 'I did not understand that, so nothing changed. Use your own field names in instructions like these:' });
      this.say(chatId, { role: 'agent', kind: 'error', text: (error as Error).message, payloads: retry ? clone(retry) : undefined });
    } finally {
      this.busy.set('');
    }
  }

  private say(chatId: string, message: Omit<Message, 'id'>) {
    this.patch(chatId, (c) => ({ ...c, updated: Date.now(), messages: [...c.messages, { ...message, id: id() }] }));
  }

  private patchVersion(chatId: string, number: number, change: (v: Version) => Version) {
    this.patch(chatId, (c) => ({ ...c, versions: c.versions.map((v) => (v.number === number ? change(v) : v)) }));
  }

  private patch(chatId: string, change: (c: Conversation) => Conversation) {
    this.chats.update((all) => all.map((c) => (c.id === chatId ? change(c) : c)));
    this.persist();
  }

  private title(payloads: Payloads): string {
    if (payloads.targetFormat === 'XML') {
      const root = payloads.target.match(/<([A-Za-z_][\w:.-]*)/)?.[1]?.split(':').pop();
      if (root) return `${payloads.sourceFormat} to ${root}`;
    }
    return `${payloads.sourceFormat} to ${payloads.targetFormat} ${payloads.direction.toLowerCase()}`;
  }

  private load<T>(key: string): T[] {
    try {
      const saved: unknown = JSON.parse(this.session.read(key) ?? '[]');
      return Array.isArray(saved) ? saved : [];
    } catch {
      return [];
    }
  }

  private persist() {
    try {
      this.session.write(KEY, JSON.stringify(this.chats()));
      this.session.write(PARTNERS, JSON.stringify(this.partners().map((p) => ({ ...p, operations: p.operations.map((o) => (o.state === 'working' ? { ...o, state: undefined } : o)) }))));
      this.storageFull.set(false);
    } catch {
      this.storageFull.set(true);
    }
  }
}

function examples(payloads: Payloads): TestInput[] {
  const failure = payloads.direction === 'RESPONSE' && payloads.failure?.trim();
  return [{ name: 'Your example', input_payload: payloads.source }, ...(failure ? [{ name: 'Failed response', input_payload: failure }] : [])];
}

/** FreeMarker names a missing field on its second line, so a plain first line would not say which one. */
export function explain(error: string): string {
  const missing = error.match(/null or missing:\s*==>\s*(\S+)/)?.[1];
  if (!missing) return firstLine(error);
  const field = missing.replace(/^body\.?(request\.?)?/, '').replace(/^row\d+\./, '');
  return `The template reads “${field || missing}”, but the input does not have it.`;
}

export function firstLine(error: string): string {
  return error.split(/\r?\n/)[0].trim();
}

function list(names: string[]): string {
  if (names.length > 3) return `${names.slice(0, 3).join(', ')} and ${names.length - 3} more`;
  return names.length < 2 ? (names[0] ?? '') : names.slice(0, -1).join(', ') + ' and ' + names.at(-1);
}

export function showValue(value: Scalar | Scalar[] | undefined): string {
  return Array.isArray(value) ? value.join(', ') : value === null ? 'null' : value === undefined ? '' : String(value);
}

