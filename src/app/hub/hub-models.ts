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
}
export interface Turn {
  id: number;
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
}

export const AGENTS: { kind: Kind; name: string; noun: string; plural: string; key: string; about: string }[] = [
  { kind: 'biller', name: 'Biller', noun: 'biller', plural: 'billers', key: 'code', about: 'Biller setup, connected APIs and payment flow' },
  { kind: 'route', name: 'Route', noun: 'route', plural: 'routes', key: 'routeId', about: 'How calls reach a partner: address, login and timeouts' },
  { kind: 'passthrough', name: 'Pass-through', noun: 'pass-through', plural: 'pass-throughs', key: 'id', about: 'One partner API on a route' },
  { kind: 'template', name: 'Sculpt', noun: 'template', plural: 'templates', key: 'flowName', about: 'Request and response templates for a flow' },
];
export const agentOf = (kind: Kind) => AGENTS.find((a) => a.kind === kind)!;
