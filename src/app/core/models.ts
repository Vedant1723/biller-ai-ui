export type Json = Record<string, unknown>;
export type Format = 'JSON' | 'XML' | 'ISO';
export type Direction = 'REQUEST' | 'RESPONSE';
export type Side = 'request' | 'response';
export type Scalar = string | number | boolean | null;
export type Kind = 'biller' | 'route' | 'passthrough' | 'template';

// ------------------------------------------------------------------ a transformation

/** One comparison: a field, and what it has to be. */
export interface Test {
  field: string;
  operator: string;
  value?: Scalar | Scalar[];
}
/** What a condition asks for. */
export interface Asking extends Test {
  /** More that has to be true as well, or with any: one of them is enough. */
  also?: Test[];
  any?: boolean;
}
export interface Branch extends Asking {
  /** What is written: a fixed value, or a field. */
  then: Scalar;
  from?: string;
  format?: string;
}
export interface Rule {
  target?: string;
  branches: Branch[];
  else: Scalar;
  else_from?: string;
  else_format?: string;
}
/** A condition that fits, found by the backend: what it changes, and why. */
export interface Idea {
  id: string;
  title: string;
  text: string;
  why: string;
  targets: string[];
  changes: Change[];
  /** It is a check, which stops, and no value. */
  check?: boolean;
}
/** One value the template writes: what it is, where it comes from, and what it is for the sample. */
export interface Row {
  target_field: string;
  /** An input field; =text for a fixed value; @text:Bill {field}; @now:pattern; empty for a rule or code. */
  source_field: string;
  kind: 'field' | 'fixed' | 'rule' | 'text' | 'now' | 'code' | 'empty';
  rule?: Rule;
  rule_text?: string;
  format?: string;
  format_label?: string;
  choices?: { value: string; label: string }[];
  /** What comes out, what the partner's sample has there, and what went in. */
  value: string | null;
  sample: string | null;
  input: string | null;
  same?: boolean | null;
  reason: string;
  confidence: number;
  check?: boolean;
  /** It is a part of the URL, and no field of the message: in its path, or behind the question mark. */
  where?: 'site' | 'path' | 'query';
  suggestions?: string[];
  /** A new field of our own request that could fill it, for something only the customer knows. */
  ask?: string;
  missing?: boolean;
  /** What is written when the input does not have this field. null: the template stops. Not there when it is decided in the code. */
  absent?: string | null;
  code?: string;
  reads?: string[];
  line?: number | null;
  /** A condition that was added by itself, because the document says it. */
  added?: boolean;
}
export interface Note {
  ideas?: { rule?: Rule; check?: Json; why: string; sure: boolean }[];
  confidence?: number;
  reason?: string;
  check?: boolean;
  suggestions?: string[];
}
/** One side as the backend takes it. The template text is the only truth; everything else is read from it. */
export interface Part {
  direction: Direction;
  source_format: Format;
  target_format: Format;
  template: string;
  source: string;
  headers: Json;
  properties: Json;
  /** The input was made up, because the template has none. It is shown, and not saved. */
  made?: boolean | null;
  target: string;
  /** The address that a request goes to. Sculpt fills it from the same input, so it can be a template too. */
  url?: string;
  /** What the partner calls the parts of its path that change. */
  names?: string[];
  notes: Record<string, Note>;
  /** Add the conditions that the document says. */
  auto?: boolean;
}
/** A check that stops a wrong input. when: only then it counts; whole: it is nothing but that condition. */
export interface Guard {
  message: string;
  condition: string;
  line: number;
  when?: Asking;
  when_text?: string;
  whole?: boolean;
}
/** A list of the output, and the list of the input it is filled from. one: it has a single item, which can be repeated. only: which of the items it has. */
export interface Filled {
  target: string;
  each: string;
  one: boolean;
  only?: { field?: string; operator?: string; value?: Scalar | Scalar[]; code?: string };
}
export interface View extends Part {
  rows: Row[];
  checks: Guard[];
  lists?: Filled[];
  /** http: the HTTP status of the partner's answer, which is no field of it. */
  sources: { name: string; value: string | null; used: number; http?: boolean }[];
  /** Why the template stops, in plain words. */
  wrong?: Told | null;
  /** Conditions that fit and are not there yet. */
  ideas?: Idea[];
  test: { status: 'passed' | 'failed' | 'untested' | 'different'; error: string; output: string; note: string; made: boolean; /** The address that is called with this input. */ url?: string };
  /** The address as people read it: https://partner.example/customers/{accountNumber}. */
  pattern?: string;
  /** Why this template can only be changed in the code, or empty. */
  unreadable: string;
  /** References without braces that were completed. */
  completed: number;
  said: string[];
  not_sent: string[];
  to_check: number;
  failure?: string;
  failure_output?: string;
  /** Fields that were added to our own request because this partner needs them. */
  added?: string[];
  live_template?: { flow: string; country: string; uses: number } | null;
}
/** One place of the template text, and what stands there instead. */
export interface Edit {
  start: number;
  end: number;
  before: string;
  after: string;
}
/** One thing about a template. line: where it stands in the code. fixes: what would put it right. */
export interface Told {
  text: string;
  line?: number | null;
  serious?: boolean;
  fixes?: { text: string; edits: Edit[] }[];
}
/** What a template does, for a question about it. cards: parts of FreeMarker, with an example and what it writes. */
export interface Explained {
  title: string;
  lines: Told[];
  cards?: { name: string; text: string; example?: string; gives?: string }[];
  code?: string;
}
/** What a change was, the one thing that is not clear about it, or the answer to a question. */
export interface Asked {
  question?: { text: string; options: string[]; sentence: string };
  answer?: Explained;
}
export type Change = { /** The whole address, with a name in braces for what is filled. */ address?: string; code?: Edit[]; target?: string; source?: string; ask?: string; format?: string; rule?: Rule; remove?: boolean; rename?: string; add?: string; exact?: boolean; each?: string; only?: { field: string; operator: string; value?: Scalar | Scalar[] } | null; absent?: string | null; check?: Json; recheck?: number; when?: Asking | null; message?: string; drop_check?: number };

/** An input to try a template with. expect says what should come of it; one of your own has none. */
export interface TestInput {
  id: string;
  name: string;
  source: string;
  headers: Json;
  properties: Json;
  expect: Json;
  /** The template is not ready to be saved while this one goes wrong. */
  required?: boolean;
}
/** A flow name for a new template. others: ones that fit as well. */
export interface Naming {
  name: string;
  others: string[];
  like: string;
  why: string;
}
/** A change of the template that could put something right. */
export interface Fix {
  title: string;
  before: string;
  after: string;
  start: number;
  end: number;
  line: number;
}
export interface TestRun {
  id: string;
  /** stopped: a check of the template refused the input. */
  status: 'passed' | 'failed' | 'stopped' | 'untested';
  /** Is it as it should be? null: a person has to look. */
  ok: boolean | null;
  said: string;
  error: string;
  output: string;
  /** The address that would be called. */
  url?: string;
  /** Every value of the output, by its field. */
  values?: Record<string, string | null>;
  fixes: Fix[];
}

export interface Built {
  kind: 'built' | 'opened' | 'words' | 'ours' | 'document' | 'live';
  sides?: Partial<Record<Side, View>>;
  problems?: Partial<Record<Side, string>>;
  /** The one of our APIs that our side was filled from. Nothing when a person entered our side. */
  preset?: { id: string; name: string } | null;
  name?: string;
  url?: string;
  method?: string;
  headers?: Json;
  text?: string;
  ours?: string;
  opco?: string;
  params?: Params;
  record?: Json;
  /** What is worth a look in a live template. */
  found?: Remark[];
  /** Where else a live template is live, and whose it is. */
  also?: Twin[];
  partner?: { id: string; name: string; templates: number } | null;
}

// ------------------------------------------------------------------ the organisation's records

export interface Opco {
  code: string;
  name: string;
  currency: string;
}
export interface Status {
  connected: boolean;
  writes: boolean;
  /** Backend settings that still have to be filled in. */
  missing?: string[];
  /** Invented data on this computer, not the organisation's systems. */
  simulated?: boolean;
  opcos: Opco[];
}
export interface Params {
  id: string;
  routeId?: string;
  /** Templates only, when the tenant is not the country. */
  tenantId?: string;
}
/** What the search looks for. One at a time, so that only that is asked for. */
export type Sought = 'template' | 'partner' | 'biller' | 'route' | 'passthrough';
export interface Found {
  kind: Sought;
  id: string;
  /** The route whose pass-throughs these are. */
  routeId?: string;
  name: string;
  opco: string;
  detail: string;
  tenantId?: string;
  off?: boolean;
}
export interface Search {
  items: Found[];
  total: number;
  /** The billers of this country are being listed for the first time. */
  loading: boolean;
  countries: string[];
  problem: string;
  /** What was looked for after a typing error was corrected. */
  meant?: string;
  /** Countries whose billers were never listed, so they were not searched. */
  unread: string[];
  /** When the list of billers that was searched was read. */
  read_at: string;
}
export interface Finding {
  level: 'bad' | 'warn' | 'info';
  agent: Kind;
  text: string;
}
export interface Difference {
  path: string;
  before: unknown;
  after: unknown;
  kind?: 'added' | 'removed' | 'changed';
}
export interface Line {
  kind: '+' | '-' | ' ' | '…';
  text: string;
}
export interface Draft {
  action: 'create' | 'update';
  kind: Kind;
  opco: string;
  params: Params;
  body: Json;
  changes: Difference[];
  fingerprint: string;
  missing: string[];
  warnings: string[];
  lines?: Partial<Record<Side | 'url', Line[]>>;
  /** References without braces that stay as they are live. */
  bare?: number;
  /** What a new record is called: for a template made from the partner, for others as it was said. */
  name?: string;
  /** The address of the partner that was said together with a new biller. */
  address?: string;
  /** Where a copy comes from, and the template whose keys are used first. The backend takes hidden values from there. */
  source?: Origin;
  keys?: Origin;
}
export interface Origin {
  opco: string;
  id: string;
  tenantId: string;
}
/** A live template that is to be replicated. */
export interface Source extends Twin {}
export interface Along {
  flow: string;
  tenant: string;
  name: string;
}
/** A live template as it would be in another country. `comes` says where its address and its keys are from. */
export interface Copy {
  opco: string;
  name: string;
  flow: string;
  tenant: string;
  /** It is there already, and switched off. */
  off?: boolean;
  /** new: it is created. there: it is live there, and its texts are replaced. taken: another one has this name. */
  state: 'new' | 'there' | 'same' | 'taken' | 'failed';
  why: string;
  url: string;
  /** The address as people read it. */
  pattern?: string;
  method: string;
  headers: Json;
  comes: { url?: 'live' | 'sibling' | 'changed' | 'same'; headers?: string[]; flow?: string };
  changed: { before: string; after: string; count: number }[];
  doubts: string[];
  /** Texts that still speak of the other country, and what they may have to say. */
  says: { text: string; instead: string }[];
  lines: Partial<Record<Side | 'url', Line[]>>;
  draft: Draft | null;
}
export interface Copies {
  /** Countries where this template is live, and where another one of the partner is. */
  there: string[];
  near: string[];
  /** What this one is for, and the partner's other templates in the same country, which can go along. */
  what?: string;
  along?: Along[];
  places: Copy[];
}
/** The same change in another country where the partner is live, as a draft, or why it does not fit there. */
export interface Place {
  opco: string;
  name: string;
  flow: string;
  tenant: string;
  state: 'ready' | 'different' | 'already' | 'failed';
  why: string;
  done: string[];
  draft: Draft | null;
}
/** Everything of one partner that is live: its templates by API, and its billers. */
export interface LivePartner {
  id: string;
  name: string;
  templates: number;
  countries: string[];
  /** known: one of our APIs, or one that the name says. Otherwise it is the name of the template without its country. */
  apis: { api: string; name: string; known?: boolean; live: (Twin & { off: boolean })[] }[];
  billers: { opco: string; code: string; name: string; off: boolean }[];
}
/** What a form for a new record offers in one country. */
export interface Choices {
  categories: string[];
  routes: string[];
  /** Codes that are taken. */
  codes: string[];
  habit: { pattern: string; case: string; join: string; of: number };
  loading: boolean;
  problem: string;
}
/** The same template in another country. */
export interface Twin {
  opco: string;
  flow: string;
  tenant: string;
}
/** What the backend answers to a request in words. `kind` says which of the other fields are there. */
export interface Answer {
  kind: 'trace' | 'record' | 'list' | 'compare' | 'draft' | 'question' | 'help' | 'note' | 'saved';
  reply: string;
  /** How something is written in FreeMarker. */
  taught?: Explained;
  agent?: Kind;
  of?: Kind | 'category';
  opco?: string;
  opcos?: string[];
  params?: Params;
  record?: Json | null;
  biller?: Json;
  route?: Json | null;
  passthroughs?: Json[];
  templates?: Json[];
  findings?: Finding[];
  problems?: string[];
  items?: Json[];
  routeId?: string;
  total?: number;
  query?: string;
  changes?: Difference[];
  /** Differences that every two countries have, such as the currency. */
  usual?: Difference[];
  draft?: Draft;
  options?: string[];
  pending?: unknown;
  unsaved?: string[];
  note?: string;
  open?: 'studio';
  /** A template to copy, and the countries that were named. */
  replicate?: { opco: string; params: Params; to: string[]; name: string };
}
/** A change that was saved to the organisation's systems from here. */
export interface Changed {
  id: number;
  at: string;
  /** Who saved it. Only there when changes of everyone are listed. */
  by?: string;
  agent: string;
  summary: string;
  ok: boolean;
  /** How it was before is kept, so it can be put back. */
  back: boolean;
  action?: 'create' | 'update';
  kind: Kind;
  opco: string;
  params: Params;
}
export interface Past extends Changed {
  changes: Difference[];
  /** The lines of a template that changed. */
  lines?: Partial<Record<Side | 'url', Line[]>>;
}

// ------------------------------------------------------------------ the control room

/** Every partner in every country. `at`: one character per API of `apis`: 1 live, 2 worth a look, 0 switched off, - not there. */
export interface Room {
  apis: { id: string; name: string }[];
  countries: { opco: string; templates: number; partners: number; look: number }[];
  rows: { id: string; name: string; templates: number; at: Record<string, string> }[];
  templates: number;
  look: number;
  /** Templates whose name does not say whose they are. */
  nameless: number;
  read_at: string | null;
  read: boolean;
  before: number;
  running: boolean;
  changes: Changed[];
}

// ------------------------------------------------------------------ what is worth a look in live templates

/** Something in a live template that works and may still be wrong, with the change that puts it right when there is one. */
export interface Remark {
  side: Side;
  kind: 'broken' | 'number' | 'always' | 'typo' | 'beside' | 'bare' | 'reference' | 'secret';
  field: string;
  text: string;
  fix: { label: string; changes: Change[]; complete?: boolean } | null;
}
export interface Worth {
  kinds: { kind: Remark['kind']; title: string; why: string; serious: boolean; count: number; items: { opco: string; flow: string; tenant: string; side: Side; field: string; like?: string; line?: number }[] }[];
  templates: number;
  serious: number;
  /** Templates with a mistake, and templates that work and could be better. */
  first?: number;
  better?: number;
  /** How much is live, as it was last read. */
  live?: { templates: number; partners: number; countries: number };
  /** Live templates were read at least once. */
  read: boolean;
  /** How many of them were read by an earlier version, which did not look for mistakes. */
  before?: number;
  /** They are being read right now. */
  running?: boolean;
}

// ------------------------------------------------------------------ documents and standard APIs

export interface FieldRule {
  name: string;
  path?: string;
  required?: boolean;
}
export interface Sample {
  format: Format;
  payload: unknown;
  page?: number | null;
  fields?: FieldRule[];
  /** The document has no sample, so this one was made from its field table or schema: 0 and false in it are nobody's values. */
  built?: boolean;
  /** This is no message: all of it goes into the address, as with a GET. */
  inAddress?: boolean;
}
export interface ReviewItem {
  operation: string;
  field: string | null;
  question: string;
  /** Needs an answer before the transformation is right. */
  blocking: boolean;
}
/** One API found in a partner document. */
/** A part of an address that changes: {accountNumber} in its path, or what stands behind the question mark. */
export interface Parameter {
  name: string;
  in: 'path' | 'query';
  example?: string;
  description?: string;
  required?: boolean;
}
export interface Operation {
  id: string;
  name: string;
  method: string;
  /** The whole address. Where the document does not say the domain it is a dummy one. */
  url: string;
  /** The address as the document writes it. */
  path?: string;
  dummyUrl?: boolean;
  /** What goes into the flow template, when that is not the whole address: without the values of one example behind the question mark. */
  templateUrl?: string;
  addressNote?: string;
  page: number | null;
  preset: string | null;
  request: Sample | null;
  response: Sample | null;
  errorResponse: Sample | null;
  headers: FieldRule[];
  /** How its answer says whether it worked. present: the field only has to be there. No success and not present: the document does not say which value is a good one. */
  outcome?: Outcome | null;
  /** What changes in its address with every call. A GET asks everything there. */
  parameters?: Parameter[];
  warnings: string[];
  /** basis: what tells what it is for. "description" when the document says so, "learned" when people did, else its name, its fields or its address. */
  plan?: { category: string; evidence: string; basis?: string[]; authentication: string | null; encryption: string | null; request_plan: unknown; response_plan: unknown; about?: { name?: string; country?: string } } | null;
  /** The standard API the plan chose. The plan is followed only while this is still the one chosen. */
  planPreset?: string | null;
  /** Not one of our standard APIs. suggestion: the one that it could be, which the document does not say. */
  skipped?: { category: 'OTHER' | 'UNCERTAIN'; reason: string; evidence?: string | null; suggestion?: string | null } | null;
  review?: ReviewItem[];
  /** What the document says about units, formats, time-outs and the like. Only what is stated is kept here. */
  facts?: Fact[];
  /** Fields whose question is still open after building: only these are worth asking the partner. */
  open?: string[];
  /** The transformation made from it, and what stood in the way. */
  work?: string;
  problem?: string;
  /** Why a side of its template could not be built. */
  missing?: Partial<Record<Side, string>>;
}
export interface Outcome {
  field: string;
  success: string[];
  pending: string[];
  present: boolean;
  /** The field with the partner's own text, if there is one. */
  message: string;
  evidence: string;
  check: boolean;
}
export interface Fact {
  topic: string;
  status: 'STATED' | 'NOT_FOUND';
  page: number | null;
  quote: string | null;
  confidence: number;
  /** Statements that contradict each other. None of them was chosen. */
  conflicts?: { page: number | null; quote: string }[];
}
/** What the document leaves open for these APIs, as a question to the partner. */
export interface Question {
  topic: string;
  question: string;
  operations: string[];
}
export interface ParsedDocument {
  questions?: Question[];
  partner: string;
  filename: string;
  operations: Operation[];
  warnings: string[];
  /** Sections that are not about the APIs, such as revision history or contacts. */
  leftOut?: string[];
  /** The country that the contract is for, and what says so. Without a code there are several that fit, or none. */
  country?: { code: string | null; evidence: string[]; candidates: { code: string; why: string[] }[] };
  /** The domains that the document has, the one for tests first. */
  domains?: { label: string; url: string }[];
}
/** Where someone is with onboarding a partner. It is kept with the document, and everything else is worked out from it again. */
export interface Onboarding {
  /** What a person says: a field of the biller, or api:<id> with the name of the platform for that API. null leaves it out. */
  answers: Record<string, unknown>;
  /** The transformations that are open for it, by the id of the API. */
  works: Record<string, string>;
  /** The templates of an API as someone verified them. Only these go into the record as they are. */
  verified: Record<string, { at: number; parts: Partial<Record<Side, Part>>; /** The other fields of its flow template that someone changed. */ settings?: Json; /** Its address, when no message is sent with it. */ url?: string }>;
  /** What someone looked at and found right, or takes care of outside of here. */
  seen: string[];
  /** Changes in the record that no answer stands for. */
  changes: Placed[];
}
export interface Placed { path: string[]; value: unknown }
export interface Point { field: string; why: string; value?: unknown; suggestion?: string[] }
export interface OnboardedApi { name: string; id: string; api: string; request?: OnboardedSide; response?: OnboardedSide; problems: Partial<Record<Side, string>>; open?: string[] }
/** The record of a biller as it would be onboarded, and where everything in it comes from. */
export interface OnboardingRecord {
  record: Json;
  report: { complete: boolean; missing: Point[]; confirm: Point[]; later: Point[]; fromContract: { field: string; value: unknown; said: string }[]; derived: { field: string; value: unknown; how: string }[]; defaults: { field: string; value: unknown; note?: string }[]; notUsed: string[] };
  apis: OnboardedApi[];
  leftOut: { id: string; api: string; why: string }[];
  /** With BACKBONE there is no pass-through that could hold them. */
  templates?: Json[];
}
export interface OnboardingRule { kind: 'default' | 'contract' | 'derived' | 'system'; value?: unknown; allowed?: string[]; how?: string; note?: string }
export interface OnboardingRules { biller: Record<string, OnboardingRule>; apiNames: Record<string, unknown> }
export interface Partner extends ParsedDocument {
  onboarding?: Onboarding;
  /** Where the partner is, when someone chose or entered it. */
  base?: string;
  id: string;
  opco: string;
  /** Where its country comes from, when it is onboarded. */
  placed?: 'contract' | 'desk' | 'you';
  updated: number;
}
export interface MappingRow {
  target_field: string;
  source_field: string;
  confidence: number;
  reason: string;
  check?: boolean;
  suggestions?: string[];
  /** Conditions that the document says for this field. */
  ideas?: Note['ideas'];
}
export interface OnboardedSide {
  source: unknown;
  target: unknown;
  source_format: Format;
  target_format: Format;
  /** url: the address as a template, when anything in it changes. */
  result: { template: string; mappings: MappingRow[]; warnings: string[]; url?: string; names?: string[] };
}
export interface Onboarded {
  request?: OnboardedSide;
  response?: OnboardedSide;
  problems: Partial<Record<Side, string>>;
  open?: string[];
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

// ------------------------------------------------------------------ what was learned

export interface ModelCheck {
  tested: number;
  correct: number;
  correct_by_name_only: number;
}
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
  /** An earlier version read them, and learned less from them than this one would. */
  before?: boolean;
}
export interface Learned {
  templates: number;
  patterns: number;
  fields: number;
  /** Result codes of partners whose meaning the response templates show. */
  results?: number;
  check: ModelCheck | null;
  /** What it learned did worse than the names alone, so it is not used for now. */
  held_back?: boolean;
  updated_at: string;
}
export interface LearningStatus {
  running: boolean;
  /** All countries are read; the patterns and the model are being rebuilt. */
  building: boolean;
  problem: string;
  /** How often it runs by itself. 0: only when someone starts it. */
  every_hours: number;
  countries: CountryLearning[];
  learned: Learned | null;
}
export interface Entry {
  field: string;
  side: Side;
  uses: number;
  names: { name: string; uses: number; partners: number }[];
}
export interface Knowledge {
  glossary: Entry[];
  names: number;
  approved: number;
  /** Descriptions in documents that people explained by how they filled the fields. */
  lessons?: number;
  learned: Learned | null;
}
export interface Guess {
  field: string;
  confidence: number;
  reason: string;
  others: string[];
  fixed?: boolean;
  /** For a description: the words that decided, and the values that it lists. */
  words?: string[];
  values?: Record<string, string>;
}
