import { inject, Injectable } from '@angular/core';
import { ApiError } from './api-error';
import { Answer, Asked, Built, Change, Choices, Copies, Draft, Guess, Json, Kind, Knowledge, LearningStatus, LivePartner, Naming, Onboarded, OnboardingRecord, OnboardingRules, Operation, Params, Part, Past, Place, Preset, Room, Search, Side, Sought, Status, TestInput, TestRun, View, Worth } from './models';
import { Session } from './session';
import { Progress, Uploader } from './upload';

export { ApiError };

/** The backend this page needs: API_LEVEL in the backend's app/version.py. Raise both together. */
export const NEEDS_API_LEVEL = 13;
/** The backend's name for a format that it proposes, when none of our standard APIs does what the partner's API does. */
export const OWN = 'Own';

interface Envelope<T> {
  st: boolean;
  msgId: string;
  data: T;
}

function describe(status: number, data: unknown): string {
  const detail = (data as { detail?: unknown } | null)?.detail;
  if (status === 401 && typeof detail === 'string' && detail.includes('AUUID')) return detail;
  if (status === 401 || status === 403) return 'The service did not accept this connection. Check the gateway or ingress identity settings.';
  if (status === 413) return 'This is larger than a proxy in front of the backend accepts. Use shorter samples, or have its request size limit raised.';
  if (status === 404 && detail === 'Not Found') return 'The deployed backend does not have this feature yet. Deploy the latest version.';
  if (typeof detail === 'string' && detail) return detail;
  // The proxy answered instead of the backend.
  if (status === 502 || status === 503) return `The backend could not be reached (${status} from the proxy in front of it). It may be restarting. Try again in a moment.`;
  if (status === 504) return 'The backend took longer to answer than the proxy in front of it waits (504). Try again, or with less at once.';
  if (Array.isArray(detail) && detail.length)
    return detail
      .map((e: { loc?: unknown[]; msg?: string }) => {
        const where = (e.loc ?? []).filter((part) => part !== 'body').join('.');
        return (where ? where + ': ' : '') + (e.msg ?? 'Invalid value.');
      })
      .join('\n');
  return `The service returned an error (${status}).`;
}

/** The fields the backend takes. What it worked out itself is not sent back. */
export function partOf(view: Part): Part {
  const { direction, source_format, target_format, template, source, headers, properties, made, target, url, names, notes } = view;
  return { direction, source_format, target_format, template, source, headers, properties, made, target, ...(direction === 'REQUEST' ? { url: url ?? '', names: names ?? [] } : {}), notes: notes ?? {} };
}

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly session = inject(Session);
  private base = '/transformation-agent';
  private readonly uploader = new Uploader((path, body) => this.call(`transformations/${path}`, body));

  /** config.json is read at start-up so one build can be deployed to every environment. */
  async configure() {
    try {
      const config = await (await fetch('config.json', { cache: 'no-store' })).json();
      if (typeof config.apiBase === 'string') this.base = config.apiBase.replace(/\/+$/, '');
    } catch {
      // Keep the default context path.
    }
  }

  /** Is the backend up, and what does it offer? 0: a version from before it said so. null: it could not be asked. */
  async ready(): Promise<{ online: boolean; level: number | null }> {
    try {
      const response = await fetch(this.base + '/ready', { signal: AbortSignal.timeout(8000) });
      const data = await response.json().then((envelope: Partial<Envelope<{ api_level?: number }>>) => envelope?.data).catch(() => null);
      return { online: response.ok, level: data ? (data.api_level ?? 0) : null };
    } catch {
      return { online: false, level: null };
    }
  }

  // ---------------------------------------------------------------- transformations

  open(part: Part) {
    return this.call<View>('workbench/open', { ...partOf(part), ...(part.auto ? { auto: true } : {}) });
  }
  change(part: Part, changes: Change[], text = '') {
    return this.call<View & Asked>('workbench/change', { part: partOf(part), changes, text });
  }
  /** Try a template with these inputs. Without inputs, those worth trying are suggested. Nothing is saved. */
  test(part: Part, inputs: TestInput[] = [], opco = '') {
    return this.call<{ inputs: TestInput[]; runs: TestRun[] }>('workbench/test', { part: partOf(part), inputs, opco });
  }
  build(request: { text?: string; request?: string; response?: string; failure?: string; preset?: string; ours?: Partial<Record<Side, string>>; country?: string; url?: string; method?: string }) {
    return this.call<Built>('workbench/build', request);
  }
  /** A flow name that says what an API is: like the live ones of its kind, or from what the document says it does. */
  name(about: { partner: string; opco: string; api: string; title: string; about: string; url: string; taken: string[] }) {
    return this.call<Naming>('workbench/name', about);
  }
  live(opco: string, flow: string, tenant = '') {
    return this.call<Built>('workbench/live', { opco, flow, tenant });
  }
  draftTemplate(request: { opco: string; parts: Part[]; params?: Params; name?: string; partner?: string; api?: string; values?: Json; complete?: boolean; was?: Partial<Record<Side | 'url', string>> }) {
    return this.call<Draft>('workbench/draft', { ...request, params: request.params ?? {}, parts: request.parts.map(partOf) });
  }
  /** The same change in the other countries where this partner is live, each as a draft. */
  elsewhere(opco: string, parts: Part[], params: Params) {
    return this.call<{ places: Place[]; unclear: string[] }>('workbench/elsewhere', { opco, params, parts: parts.map(partOf) });
  }
  /** A live template for other countries, a draft for each. Without countries: only where it and its partner are live. */
  replicate(opco: string, params: Params, parts: Part[], to: { opco: string; name?: string; tenant?: string; texts?: Record<string, string> }[], values: Json = {}) {
    return this.call<Copies>('workbench/replicate', { opco, params, parts: parts.map(partOf), to, values });
  }
  approve(parts: Part[]) {
    return this.call<{ saved: Side[] }>('workbench/approve', { parts: parts.map(partOf) });
  }

  // ---------------------------------------------------------------- the organisation's records

  status() {
    return this.call<Status>('biller-ai/status');
  }
  /** Only this kind is looked for. deep: a template that is not known yet may be looked up in Sculpt, which is one call to it. */
  find(query: string, opco: string, kind: Sought, deep = false, most = 12) {
    return this.call<Search>('biller-ai/find', { query, opco, kind, deep, most });
  }
  /** Read the list of billers of a country again. The search uses one that is up to 12 hours old. */
  listBillers(opco: string) {
    return this.call<{ count: number; loading: boolean; problem: string; read_at: string }>('biller-ai/billers', { opco });
  }
  choices(opco: string) {
    return this.call<Choices>('biller-ai/choices', { opco });
  }
  /** Everything of one partner that is live, in every country. */
  partner(id: string) {
    return this.call<LivePartner>('biller-ai/partner', { id });
  }
  ask(prompt: string, opco: string, context: unknown, pending: unknown) {
    return this.call<Answer>('biller-ai/ask', { prompt, opco, context: context ?? null, pending: pending ?? null });
  }
  read(kind: Kind, opco: string, params: Params) {
    return this.call<Answer>('biller-ai/read', { kind, opco, id: params.id, routeId: params.routeId ?? '', tenantId: params.tenantId ?? '' });
  }
  draft(action: Draft['action'], kind: Kind, opco: string, params: Params, body: Json) {
    return this.call<Draft>('biller-ai/draft', { action, kind, opco, params, body });
  }
  create(kind: Kind, opco: string, values: Json) {
    return this.call<Draft>('biller-ai/new', { kind, opco, values });
  }
  apply({ action, kind, opco, params, body, fingerprint, source, keys }: Draft) {
    return this.call<Answer>('biller-ai/apply', { action, kind, opco, params, body, fingerprint, ...(source ? { source } : {}), ...(keys ? { keys } : {}), confirmed: true });
  }
  async history() {
    return (await this.call<{ changes: Past[] }>('biller-ai/history')).changes;
  }
  /** Every change of one record that was saved from here, whoever made it. */
  async changes(kind: Kind, opco: string, params: Params) {
    return (await this.call<{ changes: Past[] }>('biller-ai/changes', { kind, opco, id: params.id, routeId: params.routeId ?? '', tenantId: params.tenantId ?? '' })).changes;
  }
  /** The record as it was before a change. Nothing is saved. */
  back(change: number) {
    return this.call<{ kind: Kind; opco: string; params: Params; record: Json }>('biller-ai/back', { change });
  }
  /** Every partner in every country at a glance. */
  room() {
    return this.call<Room>('biller-ai/room');
  }

  // ---------------------------------------------------------------- documents and standard APIs

  /** Reads a partner document of up to 10 MB, however small the requests have to be on the way. */
  document(file: File, progress?: Progress) {
    return this.uploader.document(file, progress);
  }
  /** One API of a document as templates. country: how a phone number, a currency or a country is written where the document does not name one. */
  onboard(operation: Operation, preset: string, country = '') {
    const { request, response, errorResponse } = operation;
    const side = (sample: Operation['request']) => sample && { format: sample.format, payload: sample.payload, fields: sample.fields ?? [], ...(sample.built ? { built: true } : {}), ...(sample.inAddress ? { inAddress: true } : {}) };
    // The plan was made for one standard API; with another one chosen, the service matches fields itself.
    const plan = operation.plan && operation.planPreset === preset ? operation.plan : preset === OWN ? { about: operation.plan?.['about'] ?? { name: operation.name } } : undefined;
    // With the parts of its address that change, the answer has the address as a template.
    const parameters = operation.parameters?.length ? { url: operation.templateUrl ?? operation.url, parameters: operation.parameters } : {};
    return this.call<Onboarded>('transformations/onboard', { preset, ...parameters, request: side(request), response: side(response), errorResponse: side(errorResponse), use_learned: true, run_tests: false, ...(plan ? { plan } : {}), ...(/^[A-Z]{2}$/.test(country) ? { country } : {}) });
  }
  /** What a person said about an API of a document: one of our standard APIs, or null for none of them. It is read that way from then on. */
  choose({ name, url, path, request, response }: Operation, preset: string | null) {
    const side = (sample: Operation['request']) => sample && { format: sample.format, payload: sample.payload };
    return this.call<{ learned: boolean }>('transformations/documents/choice', { name: name.slice(0, 200), url: (path ?? url).slice(0, 4000), request: side(request), response: side(response), preset });
  }
  /** The whole onboarding record of a biller. What someone verified, answered or changed goes in as it is. Nothing is saved. */
  onboarding(request: { opco: string; document: unknown; answers: Json; templates: Record<string, Partial<Record<Side, Part>> & { settings?: Json }>; changes: { path: string[]; value: unknown }[] }) {
    return this.call<OnboardingRecord>('biller-ai/onboarding', request);
  }
  onboardingRules() {
    return this.call<OnboardingRules>('biller-ai/onboarding/rules');
  }
  async presets() {
    return (await this.call<{ presets: Preset[] }>('transformations/presets')).presets;
  }
  async savePreset(preset: { action?: 'delete'; id?: string } & Partial<Omit<Preset, 'id' | 'custom'>>) {
    return (await this.call<{ presets: Preset[] }>('transformations/presets', preset)).presets;
  }

  // ---------------------------------------------------------------- learning

  /** What was found in the live templates while they were read. */
  worth(opco = '') {
    return this.call<Worth>('biller-ai/review', { opco });
  }
  knowledge() {
    return this.call<Knowledge>('biller-ai/knowledge');
  }
  /** What would fill a field of a partner. said: its name, or what a document says about it. */
  tryName(said: string, side: Side) {
    return this.call<Guess>('biller-ai/knowledge/try', /\s/.test(said) ? { text: said, side } : { name: said, side });
  }
  learning() {
    return this.call<LearningStatus>('biller-ai/learning');
  }
  /** Read the live templates of these countries, or of all of them, and learn from them. It runs in the backend. */
  learn(opcos: string[] = []) {
    return this.call<LearningStatus>('biller-ai/learning', { opcos });
  }
  stopLearning() {
    return this.call<LearningStatus>('biller-ai/learning/stop', {});
  }

  /** Sends a POST, or a GET when there is no body. */
  async call<T>(path: string, body?: unknown): Promise<T> {
    let response: Response;
    try {
      response = await fetch(`${this.base}/api/v2/${path}`, {
        headers: { 'x-auuid': this.session.auuid(), ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
        ...(body === undefined ? {} : { method: 'POST', body: JSON.stringify(body) }),
        signal: AbortSignal.timeout(180_000),
      });
    } catch (error) {
      if ((error as Error).name === 'TimeoutError') throw new ApiError(408, 'The backend did not answer in time. Try again.');
      throw new ApiError(0, 'The backend could not be reached. Check that it is running, then try again.');
    }
    let envelope: Envelope<T> | null = null;
    try {
      envelope = await response.json();
    } catch {
      // A proxy error page is not JSON; the status still says what happened.
    }
    if (!response.ok || !envelope?.st) throw new ApiError(response.status, describe(response.status, envelope?.data));
    return envelope.data;
  }
}
