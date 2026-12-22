export type Format = 'JSON' | 'XML' | 'ISO';
export type Direction = 'REQUEST' | 'RESPONSE';
export type Scalar = string | number | boolean | null;

export interface Validation {
  field: string;
  type: string;
  value?: string | number;
  on_failure?: 'stop' | 'fallback';
  fallback_value?: string | number;
  fallback_fields?: string[];
  message?: string;
}
export interface Branch {
  field: string;
  operator: string;
  value?: Scalar | Scalar[];
  then: Scalar;
}
export interface Condition {
  target: string;
  branches: Branch[];
  else: Scalar;
}
export interface Filter {
  field: string;
  mode: 'include' | 'exclude';
  operator?: string;
  values: (string | number)[];
}

/** What the person typed on the payload form. Payloads stay text so long numbers keep every digit. */
export interface Payloads {
  direction: Direction;
  sourceFormat: Format;
  targetFormat: Format;
  source: string;
  target: string;
  headers: string;
  properties: string;
  useLearned: boolean;
  /** Response only: what the partner sends when it fails. Run as a second test. */
  failure?: string;
}

export interface Rules {
  mappings: Record<string, string>;
  validations: Validation[];
  conditions: Condition[];
  filters: Filter[];
}

export interface MappingRow {
  target_field: string;
  source_field: string;
  confidence: number;
  reason: string;
}

export interface GenerateResult {
  template: string;
  mappings: MappingRow[];
  validations: Validation[];
  conditions: Condition[];
  filters: Filter[];
  source_fields: string[];
  target_fields: string[];
  warnings: string[];
  learned_match?: 'exact' | 'similar' | 'none';
  learned_mapping_count?: number;
  model_mapping_count?: number;
  /** A live Sculpt template with the same output fields, whose mappings were used. */
  live_template?: LiveTemplate | null;
  live_mapping_count?: number;
  unmapped_fields?: string[];
  contract?: Contract;
}

export interface LiveTemplate {
  flow: string;
  country: string;
  uses: number;
}

/** Which organisation contract a payload is. Worked out by the service from what its fields mean. */
export type ContractKind = 'lookup' | 'payment' | 'other';
export interface Contract {
  kind: ContractKind;
  label: string;
  confidence: number;
  signals: string[];
  /** customerParameters for a lookup, orderDetails for a process transaction. */
  bag: { name: string; present: boolean; path: string; fields: string[] } | null;
}
/** Fields to add into a contract's customerParameters or orderDetails. */
export interface FieldPreset {
  id: string;
  name: string;
  kind: Exclude<ContractKind, 'other'>;
  fields: Record<string, unknown>;
  custom?: boolean;
  /** Seen together in the person's own transformations, or in live templates. */
  learned?: boolean;
  live?: boolean;
  uses?: number;
}

export interface Suggestion {
  id: string;
  title: string;
  reason: string;
  confidence: string;
  start: number;
  end: number;
  before: string;
  after: string;
  line: number;
}
export interface TestResult {
  passed: boolean;
  stage: string;
  error: string;
  output: string;
  suggestions: Suggestion[];
  findings: { category: string; message: string }[];
  guidance: string;
  corrected_template?: string;
}
export interface TestRun {
  id: string;
  name: string;
  input: unknown;
  result: TestResult;
  /** Set by automatic tests: some inputs are meant to be rejected. */
  expected?: 'render' | 'reject';
  ok?: boolean;
}
export interface TestInput {
  name: string;
  input_payload: unknown;
}

export interface Version {
  number: number;
  template: string;
  payloads: Payloads;
  rules: Rules;
  rows: MappingRow[];
  sourceFields: string[];
  targetFields: string[];
  warnings: string[];
  learned: 'exact' | 'similar' | 'none';
  learnedCount: number;
  modelCount?: number;
  live?: LiveTemplate & { count: number };
  edited: boolean;
  /** Set when this is a live template opened from Sculpt. */
  fromSculpt?: boolean;
  approved: boolean;
  runs: TestRun[];
}

export interface Message {
  id: string;
  role: 'user' | 'agent';
  kind: 'payloads' | 'text' | 'version' | 'test' | 'approved' | 'error' | 'help';
  text: string;
  detail?: string;
  version?: number;
  payloads?: Payloads;
  passed?: boolean;
}

export interface Conversation {
  id: string;
  title: string;
  updated: number;
  messages: Message[];
  versions: Version[];
  current: number;
  partnerId?: string;
  /** The request and the response of one transformation share this. */
  pairId?: string;
  side?: Side;
  /** The Sculpt template this was opened from, or last saved to. */
  sculpt?: { opco: string; flowName: string; tenantId?: string };
  /** Lookup, process transaction or other, from the organisation's side of the payloads. */
  contract?: { kind: ContractKind; label: string };
}

export interface FeedbackResult {
  learning?: { saved: boolean; message: string };
  retraining?: { status: string };
  status?: string;
  test?: { mapping_passed: boolean; output: string; error: string; expected_output?: string };
}

export interface FieldRule {
  name: string;
  path?: string;
  type?: string;
  required?: boolean;
  description?: string;
  max_length?: number;
}
export interface Sample {
  format: Format;
  payload: unknown;
  page?: number | null;
  fields?: FieldRule[];
}
export type Side = 'request' | 'response';

/** One API found in a partner document, and what was built from it. */
export interface Operation {
  id: string;
  name: string;
  method: string;
  url: string;
  page: number | null;
  preset: string | null;
  request: Sample | null;
  response: Sample | null;
  errorResponse: Sample | null;
  headers: FieldRule[];
  warnings: string[];
  selected?: boolean;
  state?: 'working' | 'done' | 'error';
  error?: string;
  problems?: Partial<Record<Side, string>>;
  chats?: Partial<Record<Side, string>>;
  /** The document plan for this operation, when the document says what it does. */
  plan?: OperationPlan | null;
  /** The standard API the plan chose; the plan is followed only while this is still the one chosen. */
  planPreset?: string | null;
  /** Why the plan left this operation out. */
  skipped?: { category: 'OTHER' | 'UNCERTAIN'; reason: string } | null;
  review?: ReviewItem[];
}

export interface OperationPlan {
  category: 'LOOKUP' | 'PROCESS_TRANSACTION';
  /** An exact quote from the document. */
  evidence: string;
  authentication: string | null;
  encryption: string | null;
  request_plan: { mappings: Record<string, string>; unmapped: string[]; optional: string[]; rules: { field: string; type: string; value: unknown; evidence: string }[] } | null;
  response_plan: { mappings: Record<string, string>; unmapped: string[]; conditions: (Condition & { evidence: string })[] } | null;
}
export interface ReviewItem {
  operation: string;
  field: string | null;
  question: string;
  /** Needs an answer before the transformation is right. */
  blocking: boolean;
}
export interface ParsedDocument {
  partner: string;
  filename: string;
  operations: Operation[];
  warnings: string[];
  /** Sections that are not about the APIs, such as revision history or contacts. Only API content is used. */
  leftOut?: string[];
}
export interface Partner extends ParsedDocument {
  id: string;
  updated: number;
}

export interface Preset {
  id: string;
  name: string;
  keywords: string;
  custom: boolean;
  request: unknown;
  response: unknown;
  status: { field: string; success: Scalar; failure: Scalar } | null;
}

export interface BuiltSide {
  source: unknown;
  target: unknown;
  source_format: Format;
  target_format: Format;
  result: GenerateResult;
  tests: { name: string; input: unknown; result: TestResult; expected: 'render' | 'reject'; ok: boolean }[];
  test_problem: string;
}
export interface Built {
  request?: BuiltSide;
  response?: BuiltSide;
  problems: Partial<Record<Side, string>>;
}

export interface ModelCheck {
  tested: number;
  correct: number;
  correct_by_name_only: number;
}
export interface ModelStatus {
  version: string | null;
  approved_payloads: number;
  learned_mappings: number;
  check: ModelCheck | null;
}

/** Learning from the live Sculpt templates of one country. */
export interface CountryLearning {
  opco: string;
  name: string;
  state: 'never' | 'waiting' | 'running' | 'stopping' | 'done' | 'failed' | 'stopped';
  problem: string;
  total: number;
  read: number;
  learned: number;
  changed: number;
  removed: number;
  /** `unread`: the template maps something that could not be understood. Otherwise there is nothing in it to learn from. */
  skipped: { reason: string; count: number; example: string; examples?: string[]; unread?: boolean }[];
  started_at: string | null;
  finished_at: string | null;
}
export interface LearningStatus {
  running: boolean;
  /** All countries are read; the patterns and the model are being rebuilt. */
  building: boolean;
  problem: string;
  /** How often it runs by itself. 0: only when someone starts it. */
  every_hours: number;
  countries: CountryLearning[];
  learned: { templates: number; patterns: number; fields: number; check: ModelCheck | null; updated_at: string } | null;
}
