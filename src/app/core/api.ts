import { inject, Injectable } from '@angular/core';
import { Built, Contract, ContractKind, FeedbackResult, FieldPreset, GenerateResult, ModelStatus, Operation, ParsedDocument, Payloads, Preset, Rules, TestInput, TestResult } from './models';
import { Session } from './session';

interface Envelope<T> {
  st: boolean;
  msgId: string;
  data: T;
}

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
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
  if (status === 413) return 'The file is larger than the server accepts. Upload a smaller document.';
  if (status === 404 && detail === 'Not Found') return 'The deployed backend does not have this feature yet. Deploy the latest version.';
  if (typeof detail === 'string' && detail) return detail;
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

  /** config.json is read at start-up so one build can be deployed to every environment. */
  async configure() {
    try {
      const config = await (await fetch('config.json', { cache: 'no-store' })).json();
      if (typeof config.apiBase === 'string') this.base = config.apiBase.replace(/\/+$/, '');
    } catch {
      // Keep the default context path.
    }
  }

  async ready(): Promise<boolean> {
    try {
      return (await fetch(this.base + '/ready', { signal: AbortSignal.timeout(8000) })).ok;
    } catch {
      return false;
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

  async document(file: File) {
    const bytes = new Uint8Array(await file.arrayBuffer());
    // Contracts (JSON, YAML, XML) shrink several times when gzipped, so they fit under a proxy's request limit.
    // PDF, Word and Excel are compressed already; they go as they are when gzip would not help.
    const packed = await gzip(bytes);
    const smaller = packed && packed.length < bytes.length * 0.9;
    const data = smaller ? packed : bytes;
    const encoding = smaller ? { encoding: 'gzip' } : {};
    if (data.length <= PART) return this.post<ParsedDocument>('documents', { filename: file.name, content: base64(data), ...encoding });
    // Larger files (PDF, Word and Excel barely compress) go in parts, so no request is over a proxy's 1 MB limit.
    // getRandomValues works on plain-HTTP pages too, unlike randomUUID.
    const upload = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    const parts = Math.ceil(data.length / PART);
    for (let index = 0; index < parts; index++) {
      await this.post('documents/parts', { upload, index, content: base64(data.subarray(index * PART, (index + 1) * PART)) });
    }
    return this.post<ParsedDocument>('documents', { filename: file.name, upload, parts, ...encoding });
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
    } catch {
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

/** Bytes per request: base64 makes 600 KB about 800 KB, safely under the 1 MB request limit nginx has by default. */
export const PART = 600_000;

/** gzip with the browser's own CompressionStream; null where the browser has none. */
export async function gzip(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

export function base64(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 32768) binary += String.fromCharCode(...bytes.subarray(i, i + 32768));
  return btoa(binary);
}
