export type Kind = 'biller' | 'route' | 'passthrough' | 'template';
export type Json = Record<string, unknown>;

export interface Opco {
  code: string;
  name: string;
  currency: string;
}
export interface HubStatus {
  connected: boolean;
  writes: boolean;
  /** Backend settings that still have to be filled in. */
  missing?: string[];
  /** Invented data on this computer, not the organisation's systems. */
  simulated?: boolean;
  opcos: Opco[];
}
export interface Finding {
  level: 'bad' | 'warn' | 'info';
  agent: Kind;
  text: string;
}
export interface Change {
  path: string;
  before: unknown;
  after: unknown;
  kind?: 'added' | 'removed' | 'changed';
}
export interface Params {
  id: string;
  routeId?: string;
  /** Templates only, when the tenant is not the country. */
  tenantId?: string;
}
/** A record this person opened, to open again in one click. */
export interface Recent {
  kind: Kind;
  opco: string;
  params: Params;
  title: string;
  at: number;
}
export interface Draft {
  action: 'create' | 'update';
  kind: Kind;
  opco: string;
  params: Params;
  body: Json;
  changes: Change[];
  fingerprint: string;
  missing: string[];
  warnings: string[];
  tests?: TemplateTest[];
}
/** One template in search results. Headers and template text are left out. */
export interface TemplateSummary {
  flowName: string;
  tenantId: string;
  status: string;
  httpMethod: string;
  url: string;
  namespace: string;
  requestType: string;
  responseType: string;
  hasRequest: boolean;
  hasResponse: boolean;
  updatedAt: string;
  updatedBy: string;
}
/** A Sculpt template rendered with its own samples. */
export interface TemplateTest {
  side: 'request' | 'response';
  type: string;
  status: 'passed' | 'different' | 'failed' | 'untested';
  note: string;
  error: string;
  input: string;
  output: string;
  expected: string;
  differences: string[];
}
/** One side of a template, ready for the transformation workbench. */
export interface OpenedSide {
  side: 'request' | 'response';
  template: string;
  source: string;
  target: string;
  sourceFormat: 'JSON' | 'XML' | 'ISO';
  targetFormat: 'JSON' | 'XML' | 'ISO';
  rows: { target_field: string; source_field: string; confidence: number; reason: string }[];
  sourceFields: string[];
  targetFields: string[];
  /** Request side only: inputHeaders and additionalProperties from Sculpt's structure, as JSON text. */
  headers?: string;
  properties?: string;
  test: TemplateTest;
}
export interface Trace {
  biller: Json;
  route: Json | null;
  passthroughs: Json[];
  templates: Json[];
  findings: Finding[];
  problems: string[];
}
/** What an agent answers. `kind` says which of the other fields are present. */
export interface Answer extends Partial<Trace> {
  kind: 'trace' | 'record' | 'list' | 'compare' | 'draft' | 'question' | 'help' | 'note' | 'saved' | 'error';
  reply: string;
  agent?: Kind;
  opco?: string;
  opcos?: string[];
  params?: Params;
  record?: Json | null;
  editing?: boolean;
  of?: Kind | 'category';
  routeId?: string;
  items?: Json[];
  changes?: Change[];
  draft?: Draft;
  options?: string[];
  pending?: unknown;
  unsaved?: string[];
  note?: string;
  tests?: TemplateTest[];
  /** The person asked to open this template in Transform. */
  open?: 'studio';
  total?: number;
  query?: string;
}
export interface Turn {
  id: number;
  /** The page it was asked on. Agent pages show only their own. */
  where?: string;
  you?: string;
  answer?: Answer;
  /** A question or draft that was already dealt with. */
  done?: boolean;
}
export interface HistoryItem {
  id: number;
  at: string;
  agent: string;
  summary: string;
  ok: boolean;
  kind: Kind;
  opco: string;
  params: Params;
  changes: Change[];
}
export interface Panel {
  mode: 'view' | 'create';
  kind: Kind;
  opco: string;
  params: Params;
  /** As it was read, or as it was prepared. */
  record: Json;
  body: Json;
  draft: Draft | null;
  /** Templates only: how it rendered with its own samples. */
  tests?: TemplateTest[] | null;
}

export const AGENTS: { kind: Kind; name: string; noun: string; plural: string; key: string; about: string }[] = [
  { kind: 'biller', name: 'Biller', noun: 'biller', plural: 'billers', key: 'code', about: 'Biller setup, connected APIs and payment flow' },
  { kind: 'route', name: 'Route', noun: 'route', plural: 'routes', key: 'routeId', about: 'How calls reach a partner: address, login and timeouts' },
  { kind: 'passthrough', name: 'Pass-through', noun: 'pass-through', plural: 'pass-throughs', key: 'id', about: 'One partner API on a route' },
  { kind: 'template', name: 'Sculpt', noun: 'template', plural: 'templates', key: 'flowName', about: 'Request and response templates for a flow' },
];
export const agentOf = (kind: Kind) => AGENTS.find((a) => a.kind === kind)!;
