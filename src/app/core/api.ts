import { inject, Injectable } from '@angular/core';
import { ApiError } from './api-error';
import { Built, Contract, ContractKind, FeedbackResult, FieldPreset, GenerateResult, LearningStatus, ModelStatus, Operation, ParsedDocument, Payloads, Preset, Rules, TestInput, TestResult } from './models';
import { Session } from './session';
import { Progress, Uploader } from './upload';

export { ApiError };

/** The backend this page needs: API_LEVEL in the backend's app/version.py. Raise both together. */
export const NEEDS_API_LEVEL = 2;

interface Envelope<T> {
  st: boolean;
  msgId: string;
  data: T;
}

function context(payloads: Payloads, rules: Rules, message: string, useLearned: boolean) {
  const request = payloads.direction === 'REQUEST';
  return {
    direction: payloads.direction,
    type: payloads.sourceFormat + 'TO' + payloads.targetFormat,
    source: payloads.source,
    target: payloads.target,
    headers: request ? parseObject(payloads.headers) : {},
    additionalProperties: request ? parseObject(payloads.properties) : {},
    ...rules,
    message,
    use_learned: useLearned,
  };
}

export function parseObject(text: string): Record<string, unknown> {
  if (!text.trim()) return {};
  const value: unknown = JSON.parse(text);
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Expected a JSON object.');
  return value as Record<string, unknown>;
}

function describe(status: number, data: unknown): string {
  const detail = (data as { detail?: unknown } | null)?.detail;
  if (status === 401 && typeof detail === 'string' && detail.includes('AUUID')) return detail;
  if (status === 401 || status === 403)
    return 'The service did not accept this connection. Check the gateway or ingress identity settings.';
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

@Injectable({ providedIn: 'root' })
export class Api {
  private readonly session = inject(Session);
  private base = '/transformation-agent';
  private readonly uploader = new Uploader((path, body) => this.post(path, body));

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

  generate(payloads: Payloads, rules: Rules, message = '', useLearned = false) {
    return this.post<GenerateResult>('generate', context(payloads, rules, message, useLearned));
  }

  test(template: string, payloads: Payloads, input: unknown) {
    const { headers, additionalProperties } = context(payloads, EMPTY, '', false);
    // A suggested input is a complete envelope that already carries its own metadata.
    const envelope = !!input && typeof input === 'object' && 'inputRequest' in input;
    return this.post<TestResult>('test', {
      template,
      direction: payloads.direction,
      source_format: payloads.sourceFormat,
      target_format: payloads.targetFormat,
      input_payload: input,
      ...(envelope ? {} : { headers, additionalProperties }),
    });
  }

  inputs(template: string, payloads: Payloads, xmlRoot: string) {
    return this.post<{ input_payload: unknown; input_scenarios: TestInput[]; warnings: string[] }>('tools', {
      action: 'generate_payload',
      template,
      source_format: payloads.sourceFormat,
      direction: payloads.direction,
      xml_root: xmlRoot,
    });
  }

  approve(payloads: Payloads, rules: Rules, template: string, expected: string, comment: string) {
    return this.post<FeedbackResult>('feedback', {
      context: context(payloads, rules, '', false),
      template,
      expected_output: expected,
      comment,
      approved: true,
      sanitized: true,
    });
  }

  /** Reads a partner document of up to 10 MB, however small the requests have to be on the way. */
  document(file: File, progress?: Progress) {
    return this.uploader.document(file, progress);
  }

  onboard(operation: Operation, preset: string, useLearned: boolean) {
    const { request, response, errorResponse } = operation;
    const side = (sample: Operation['request']) => sample && { format: sample.format, payload: sample.payload, fields: sample.fields ?? [] };
    // The plan was made for one standard API; with another one chosen, the service matches fields itself.
    const plan = operation.plan && operation.planPreset === preset ? operation.plan : undefined;
    return this.post<Built>('onboard', { preset, request: side(request), response: side(response), errorResponse: side(errorResponse), use_learned: useLearned, ...(plan ? { plan } : {}) });
  }

  presets() {
    return this.post<{ presets: Preset[] }>('presets');
  }
  savePreset(preset: { action?: 'delete'; id?: string } & Partial<Omit<Preset, 'id' | 'custom'>>) {
    return this.post<{ presets: Preset[] }>('presets', preset);
  }
  classify(items: { id: string; payload: string; format: string }[]) {
    return this.post<{ items: (Contract & { id: string })[] }>('contracts/classify', { items });
  }
  fieldPresets() {
    return this.call<{ presets: FieldPreset[] }>('transformations/contracts/presets');
  }
  saveFieldPreset(preset: { action?: 'delete'; id?: string; name?: string; kind?: ContractKind; fields?: Record<string, unknown> }) {
    return this.post<{ presets: FieldPreset[] }>('contracts/presets', preset);
  }
  appendPreset(payload: string, format: string, kind: Exclude<ContractKind, 'other'>, fields: Record<string, unknown>) {
    return this.post<{ payload: string; added: string[]; kept: string[]; path: string; contract: Contract }>('contracts/append', { payload, format, kind, fields });
  }
  async model() {
    return (await this.post<{ field_model?: ModelStatus }>('model')).field_model ?? null;
  }

  /** How far learning from live templates is, in every country. */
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

  private post<T>(operation: string, body?: unknown): Promise<T> {
    return this.call(`transformations/${operation}`, body);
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

export const EMPTY: Rules = { mappings: {}, validations: [], conditions: [], filters: [] };
