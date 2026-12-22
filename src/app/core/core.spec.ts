import { TestBed } from '@angular/core/testing';
import { Store } from './store';
import { cleanAuuid, Session } from './session';
import { describe, expect, it } from 'vitest';
import { findField, interpret, Outcome } from './instructions';
import { Rules } from './models';
import { rank, sourceSample, statusRule } from './suggest';
import { zip } from './zip';
import { detect, emptyPayloads, EXAMPLES, fieldLabel, progress, sampleValue, prettyJson, prettyXml, problem, shortLabels, inputName } from './payload';

const none: Rules = { mappings: {}, validations: [], conditions: [], filters: [] };
const fields = {
  source: ['transactionId', 'msisdn', 'amount', 'status', 'customer.name', 'items.0.code', 'items.0.qty', '{urn:x}Env.{urn:x}ref_no'],
  target: ['mobileNumber', 'total', 'message', 'paid', 'biller.name', 'agent.name'],
  targetTypes: { total: 'number', paid: 'boolean' } as const,
};
const run = (text: string, rules = none) => interpret(text, rules, fields);
const rules = (outcome: Outcome) => {
  if (outcome.kind !== 'rules') throw new Error(JSON.stringify(outcome));
  return outcome.rules;
};
const problemText = (outcome: Outcome) => (outcome.kind === 'problem' ? outcome.text : '');

describe('instructions', () => {
  it('maps fields in any case, by short name, and with an arrow', () => {
    expect(rules(run('map MSISDN to mobile_number')).mappings).toEqual({ mobileNumber: 'msisdn' });
    expect(rules(run('amount -> total')).mappings).toEqual({ total: 'amount' });
    expect(rules(run('map ref_no to message')).mappings).toEqual({ message: '{urn:x}Env.{urn:x}ref_no' });
  });
  it('asks which field when a short name is ambiguous', () => {
    expect(problemText(run('map msisdn to name'))).toContain('more than one target field: biller.name, agent.name');
    expect(findField('name', fields.target)).toHaveLength(2);
  });
  it('names the fields that exist when one does not', () => {
    expect(problemText(run('require foo'))).toContain('transactionId');
    expect(problemText(run('require trans'))).toContain('Did you mean: transactionId?');
  });
  it.each([
    ['require msisdn', { field: 'msisdn', type: 'required' }],
    ['msisdn is required', { field: 'msisdn', type: 'required' }],
    ['amount must be at least 1.5', { field: 'amount', type: 'min', value: 1.5 }],
    ['msisdn must be at most 12 digits', { field: 'msisdn', type: 'max_length', value: 12 }],
    ['msisdn must be 12 digits', { field: 'msisdn', type: 'length', value: 12 }],
    ['status must be one of 200, 201 or 202', { field: 'status', type: 'enum', value: '200,201,202' }],
    ['amount must be a number', { field: 'amount', type: 'type', value: 'number' }],
    ['msisdn regex [0-9]{12}', { field: 'msisdn', type: 'regex', value: '[0-9]{12}' }],
  ])('reads “%s”', (text, rule) => expect(rules(run(text)).validations).toEqual([rule]));

  it('replaces a rule of the same kind instead of stacking it', () => {
    const first = rules(run('amount must be at least 1'));
    expect(rules(run('amount must be at least 5', first)).validations).toEqual([{ field: 'amount', type: 'min', value: 5 }]);
    expect(first.validations[0].value).toBe(1);
  });
  it('builds conditions with values of the target type', () => {
    expect(rules(run('set message to All good when status is 200, otherwise Failed')).conditions).toEqual([
      { target: 'message', branches: [{ field: 'status', operator: 'eq', value: '200', then: 'All good' }], else: 'Failed' },
    ]);
    expect(rules(run('set paid to true if amount >= 100 else false')).conditions[0]).toEqual({
      target: 'paid', branches: [{ field: 'amount', operator: 'gte', value: 100, then: true }], else: false,
    });
    expect(problemText(run('set total to lots when status is 200, otherwise 0'))).toContain('is a number');
  });
  it('needs an otherwise for the first case, then adds cases', () => {
    expect(problemText(run('set message to OK when status is 200'))).toContain('otherwise');
    const first = rules(run('set message to OK when status is 200, otherwise Failed'));
    const second = rules(run('set message to Pending when status in (102, 202)', first)).conditions[0];
    expect(second.branches[1]).toEqual({ field: 'status', operator: 'in', value: ['102', '202'], then: 'Pending' });
    expect(second.else).toBe('Failed');
  });
  it('filters list items', () => {
    expect(rules(run('keep only items where qty >= 2')).filters).toEqual([{ field: 'items.0.qty', mode: 'include', operator: 'gte', values: [2] }]);
    expect(rules(run('exclude items where code is WATER')).filters).toEqual([{ field: 'items.0.code', mode: 'exclude', values: ['WATER'] }]);
  });
  it('removes rules and reads several lines', () => {
    const many = rules(run('require msisdn\namount must be at least 1'));
    expect(many.validations).toHaveLength(2);
    expect(rules(run('remove rules on amount', many)).validations).toEqual([{ field: 'msisdn', type: 'required' }]);
  });
  it('sets a value that is always sent', () => {
    expect(rules(run('set message to "Hello there"')).mappings).toEqual({ message: '=Hello there' });
    expect(rules(run('set total to 5')).mappings).toEqual({ total: '=5' });
    expect(problemText(run('set total to many'))).toContain('is a number');
  });
  it('tests after applying rules when asked to', () => {
    expect(run('require msisdn\ntest it')).toMatchObject({ kind: 'rules', test: true, message: '' });
  });
  it('recognises commands and passes anything else to the service', () => {
    expect(run('Test it.')).toEqual({ kind: 'command', command: 'test' });
    expect(run('undo')).toEqual({ kind: 'command', command: 'undo' });
    expect(run('make me a sandwich')).toMatchObject({ kind: 'rules', message: 'make me a sandwich', said: [] });
  });
});

describe('zip', () => {
  it('writes a readable archive', async () => {
    // FileReader, because the test browser's Blob has no arrayBuffer().
    const blob = zip([{ name: 'a.ftl', text: 'hé' }]);
    const bytes = new Uint8Array(await new Promise<ArrayBuffer>((done) => {
      const reader = new FileReader();
      reader.onload = () => done(reader.result as ArrayBuffer);
      reader.readAsArrayBuffer(blob);
    }));
    expect(String.fromCharCode(...bytes.slice(0, 2))).toBe('PK');
    expect(bytes.length).toBe(30 + 5 + 3 + 46 + 5 + 22);
  });
});

describe('payloads', () => {
  it('finds the sample value of a target field', () => {
    const payloads = { ...emptyPayloads(), target: '{"a":{"b":[{"c":"X"}]},"n":0}' };
    expect([sampleValue(payloads, 'a.b.0.c'), sampleValue(payloads, 'n'), sampleValue(payloads, 'zz')]).toEqual(['X', '0', '']);
    const xml = { ...emptyPayloads(), targetFormat: 'XML' as const, target: '<s:E xmlns:s="u.r/n"><s:B><c>USSD</c></s:B></s:E>' };
    expect(sampleValue(xml, '{u.r/n}E.{u.r/n}B.c')).toBe('USSD');
  });
  it('detects formats', () => {
    expect([detect(' {"a":1}'), detect('<a/>'), detect('4=12\n11=x'), detect('hello')]).toEqual(['JSON', 'XML', 'ISO', null]);
  });
  it('indents JSON without changing long numbers or text', () => {
    expect(prettyJson('{"n":12345678901234567890,"s":"a, {b}: \\"c\\"","e":{},"l":[]}')).toBe(
      '{\n  "n": 12345678901234567890,\n  "s": "a, {b}: \\"c\\"",\n  "e": {},\n  "l": []\n}');
  });
  it('indents XML but leaves mixed text alone', () => {
    expect(prettyXml('<a>\n<b> x </b><c><d/></c></a>')).toBe('<a>\n  <b> x </b>\n  <c>\n    <d/>\n  </c>\n</a>');
    expect(prettyXml('<a>t<b/></a>')).toBe('<a>t<b/></a>');
  });
  it('explains invalid input', () => {
    expect(problem('[1]', 'JSON')).toContain('object');
    expect(problem('<a>', 'XML')).toContain('Not valid XML');
    expect(problem('{"a":1}', 'JSON')).toBeNull();
  });
  it('names test inputs in plain words', () => {
    expect(inputName('If condition: !(body.request.amount)?? || ((body.request.amount?number lt 1.0))')).toBe('amount is missing or breaks its check');
    expect(inputName('If condition: ((body.request.ccy)?? && (body.request.ccy?string == "RWF"))')).toBe('ccy is RWF');
    expect(inputName('Else branch: All earlier conditions in this chain are false')).toBe('No condition matches');
    expect(inputName('body.request.items: multiple items')).toBe('items: several items');
  });
  it('shortens field names for people', () => {
    expect(fieldLabel('{http://a.b/c}Body.items.0.code')).toBe('Body.items[].code');
    expect(fieldLabel('@fullname:first|last')).toBe('first + last');
    expect(shortLabels(['Pay.a', 'Pay.b.c', 'headers.x'], 'XML')).toEqual(['a', 'b.c', 'headers.x']);
  });
});

describe('request and response', () => {
  it('knows which sides are empty, incomplete or ready', () => {
    const p = emptyPayloads('RESPONSE');
    expect(progress(p)).toBe('empty');
    expect(progress({ ...p, source: '{"a":1}' })).toBe('incomplete');
    const ready = { ...p, source: '{"a":1}', target: '{"b":1}' };
    expect(progress(ready)).toBe('ready');
    expect(progress({ ...ready, failure: '<a/>' })).toBe('incomplete');
    expect(progress({ ...ready, direction: 'REQUEST', headers: '[1]' })).toBe('incomplete');
  });
  it('ships examples that fill both sides', () => {
    for (const e of EXAMPLES) expect([e.request.direction, progress(e.request), e.response.direction, progress(e.response)]).toEqual(['REQUEST', 'ready', 'RESPONSE', 'ready']);
  });
});

describe('suggestions', () => {
  const p = { ...emptyPayloads('RESPONSE'), source: '{"resultCode":"00","txnRef":"T1","cust":{"mobile":"254700000000"},"paidAmt":10.5,"ccy":"KES"}', target: '{"referenceId":"","msisdn":"","amount":0,"currency":"","message":"","code":""}' };
  const sources = ['resultCode', 'txnRef', 'cust.mobile', 'paidAmt', 'ccy'];
  it.each([['referenceId', 'txnRef'], ['msisdn', 'cust.mobile'], ['amount', 'paidAmt'], ['currency', 'ccy'], ['code', 'resultCode']])('puts the right field first for %s', (target, source) =>
    expect(rank(target, sources, p)[0].field).toBe(source));
  it('suggests nothing strong for an unrelated field', () => expect(rank('favouriteColour', sources, p)[0].score).toBeLessThan(0.35));
  it('never offers the payee for the payer, or the other way round', () => {
    const pay = { ...emptyPayloads('REQUEST'), source: '{"payer":{"msisdn":"1"},"payee":{"name":"biller","code":"B"}}', target: '{"payer":{"name":"","mobileNumber":""}}' };
    const found = rank('payer.name', ['payer.msisdn', 'payee.name', 'payee.code'], pay).map((s) => s.field);
    expect(found).not.toContain('payee.name');
    expect(rank('payee.code', ['payee.code', 'payer.msisdn'], pay)[0].field).toBe('payee.code');
  });
  it('knows ISO field numbers', () => {
    const iso = { ...p, sourceFormat: 'ISO' as const, source: '4=1250\n11=004512\n39=00', target: '{"stan":"","status":""}' };
    expect(rank('stan', ['4', '11', '39'], iso)[0].field).toBe('11');
    expect(statusRule('status', ['4', '11', '39'], iso)?.branches[0]).toEqual({ field: '39', operator: 'eq', value: '00', then: 'Success' });
  });
  it('offers a rule for messages only on responses', () => {
    expect(statusRule('message', sources, p)?.branches[0].field).toBe('resultCode');
    expect(statusRule('message', sources, { ...p, direction: 'REQUEST' })).toBeNull();
    expect(statusRule('amount', sources, p)).toBeNull();
  });
  it('reads samples from headers and joined names', () => {
    const r = { ...emptyPayloads(), headers: '{"channel":"USSD"}', source: '{"a":"Asha","b":"Rao"}' };
    expect(sourceSample(r, 'headers.channel')).toBe('USSD');
    expect(sourceSample(r, '@fullname:a|b')).toBe('Asha Rao');
  });
});

describe('AUUID', () => {
  it.each([[' b0123456 ', 'B0123456'], ['a.b-1', 'A.B-1'], ['', ''], ['ab', ''], ['a b c', ''], ['me@example.com', '']])('reads %s', (typed, auuid) => expect(cleanAuuid(typed)).toBe(auuid));
});

describe('each person has their own work', () => {
  const as = (auuid: string) => {
    const session = new Session();
    session.signIn(auuid);
    return session;
  };
  it('keeps storage apart and gives earlier work to the first person', () => {
    localStorage.clear();
    localStorage.setItem('chats', 'earlier');
    const one = as('b001');
    expect(one.read('chats')).toBe('earlier');
    const two = as('b002');
    expect(two.read('chats')).toBeNull();
    two.write('chats', 'mine');
    expect([as('B001').read('chats'), as('B002').read('chats')]).toEqual(['earlier', 'mine']);
  });
});

describe('Sculpt templates in Transform', () => {
  const side = (template: string) => ({
    side: 'request' as const, template, source: '{"msisdn":"1"}', target: '{"phone":"1"}', sourceFormat: 'JSON' as const, targetFormat: 'JSON' as const,
    rows: [{ target_field: 'phone', source_field: 'msisdn', confidence: 1, reason: 'In the live template' }], sourceFields: ['msisdn'], targetFields: ['phone'],
    test: { side: 'request' as const, type: 'JSONTOJSON', status: 'passed' as const, note: '', error: '', input: '{"msisdn":"1"}', output: '{"phone":"1"}', expected: '{"phone":"1"}', differences: [] },
  });
  it('opens the live template as a version, linked to its flow, and adds a version only when it changed', () => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    const session = TestBed.inject(Session);
    session.signIn('b001');
    const store = TestBed.inject(Store);
    const link = { opco: 'TZ', flowName: 'acme-Pay' };
    store.importTemplate(link, [side('{"phone":"${body.request.msisdn}"}')], 'Tanzania');
    const chat = store.chat()!;
    expect([chat.title, chat.sculpt, chat.versions.length, store.version()!.rules.mappings, store.version()!.runs[0].result.passed, store.tab()]).toEqual(['acme-Pay', link, 1, { phone: 'msisdn' }, true, 'mapping']);
    store.importTemplate(link, [side('{"phone":"${body.request.msisdn}"}')], 'Tanzania');
    expect(store.chats().length).toBe(1);
    expect(store.chat()!.versions.length).toBe(1);
    store.importTemplate(link, [side('{"phone":"0${body.request.msisdn}"}')], 'Tanzania');
    expect([store.chats().length, store.chat()!.versions.length, store.version()!.number]).toEqual([1, 2, 2]);
  });
});

describe('request samples for Sculpt', () => {
  it('are kept as inputRequest, inputHeaders and additionalProperties', async () => {
    const { sculptInput } = await import('../ui/template-panel');
    expect(JSON.parse(sculptInput({ source: '{"msisdn":"1"}', headers: '{"x-id":"7"}', properties: '', sourceFormat: 'JSON' }))).toEqual({ inputRequest: { msisdn: '1' }, inputHeaders: { 'x-id': '7' }, additionalProperties: {} });
    expect(JSON.parse(sculptInput({ source: '<a/>', headers: 'not json', properties: '{"p":1}', sourceFormat: 'XML' }))).toEqual({ inputRequest: '<a/>', inputHeaders: {}, additionalProperties: { p: 1 } });
  });
});

describe('contracts', () => {
  it('keeps the contract a generation reports, and keeps it when a later version has none', async () => {
    TestBed.configureTestingModule({});
    TestBed.inject(Session).signIn('B0000001');
    const store = TestBed.inject(Store);
    const chat = { id: 'c1', title: 'x', updated: 1, messages: [], versions: [], current: 0 };
    store.chats.set([chat]);
    const result = { template: 't', mappings: [], validations: [], conditions: [], filters: [], source_fields: [], target_fields: [], warnings: [],
      contract: { kind: 'lookup' as const, label: 'Lookup', confidence: 1, signals: [], bag: null } };
    const add = (store as unknown as { add: (id: string, p: unknown, r: unknown) => void }).add.bind(store);
    add('c1', emptyPayloads('REQUEST'), result);
    expect(store.chats()[0].contract).toEqual({ kind: 'lookup', label: 'Lookup' });
    add('c1', emptyPayloads('REQUEST'), { ...result, contract: undefined });
    expect(store.chats()[0].contract?.kind).toBe('lookup');
  });
});

describe('theme', () => {
  it('starts dark, switches, remembers the choice and marks the page', async () => {
    localStorage.removeItem('biller-ai.theme');
    const { Theme } = await import('./theme');
    TestBed.resetTestingModule();
    const theme = TestBed.inject(Theme);
    expect(theme.name()).toBe('dark');
    expect(document.documentElement.dataset['theme']).toBe('dark');
    theme.toggle();
    expect(theme.name()).toBe('light');
    expect(document.documentElement.dataset['theme']).toBe('light');
    expect(localStorage.getItem('biller-ai.theme')).toBe('light');
    expect(document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content).toBe('#ffffff');
    TestBed.resetTestingModule();
    expect(TestBed.inject(Theme).name()).toBe('light');
    theme.set('dark');
  });
});

describe('document plan', () => {
  it('is sent while the planned standard API is still chosen, and not after another is picked', async () => {
    const { Api } = await import('./api');
    TestBed.resetTestingModule();
    const api = TestBed.inject(Api);
    const sent: unknown[] = [];
    (api as unknown as { call: (path: string, body: unknown) => Promise<unknown> }).call = async (_path, body) => (sent.push(body), {});
    const plan = { category: 'LOOKUP' as const, evidence: 'Validates an account.', authentication: null, encryption: null, request_plan: null, response_plan: null };
    const operation = { id: 'op1', name: 'Validate', method: '', url: '', page: null, preset: 'LookupDetails', request: null, response: null, errorResponse: null, headers: [], warnings: [], plan, planPreset: 'LookupDetails' };
    await api.onboard(operation, 'LookupDetails', true);
    await api.onboard(operation, 'TxnStatus', true);
    expect((sent[0] as { plan?: unknown }).plan).toEqual(plan);
    expect('plan' in (sent[1] as object)).toBe(false);
  });
});

describe('uploads', () => {
  it('gzips a contract that shrinks, and sends what is already compressed as it is', async () => {
    const { Api, gzip } = await import('./api');
    TestBed.resetTestingModule();
    const api = TestBed.inject(Api);
    const sent: { content: string; encoding?: string }[] = [];
    (api as unknown as { post: (path: string, body: unknown) => Promise<unknown> }).post = async (_path, body) => (sent.push(body as never), {});
    const contract = JSON.stringify({ openapi: '3.0.1', info: { description: 'meter token payment '.repeat(20000) } });
    const random = crypto.getRandomValues(new Uint8Array(60000));
    // Some test DOMs have no File.arrayBuffer; browsers do.
    const file = (name: string, bytes: Uint8Array) => ({ name, arrayBuffer: async () => bytes.slice().buffer }) as unknown as File;
    await api.document(file('contract.json', new TextEncoder().encode(contract)));
    await api.document(file('scan.pdf', random));
    if (await gzip(new Uint8Array([1]))) {
      expect(sent[0].encoding).toBe('gzip');
      expect(sent[0].content.length).toBeLessThan(contract.length / 5);
    }
    expect(sent[1].encoding).toBeUndefined();
  });
});

describe('large uploads', () => {
  it('sends a file that does not compress in parts, each under the limit, then joins them', async () => {
    const { Api, PART } = await import('./api');
    TestBed.resetTestingModule();
    const api = TestBed.inject(Api);
    const sent: { path: string; body: Record<string, unknown> }[] = [];
    (api as unknown as { post: (path: string, body: unknown) => Promise<unknown> }).post = async (path, body) => (sent.push({ path, body: body as Record<string, unknown> }), {});
    const pdf = new Uint8Array(PART * 2 + 1000);
    for (let i = 0; i < pdf.length; i += 65536) crypto.getRandomValues(pdf.subarray(i, i + 65536));
    await api.document({ name: 'big.pdf', arrayBuffer: async () => pdf.slice().buffer } as unknown as File);
    const parts = sent.filter((s) => s.path === 'documents/parts');
    expect(parts.map((p) => p.body['index'])).toEqual([0, 1, 2]);
    expect(parts.every((p) => (p.body['content'] as string).length < 1_000_000)).toBe(true);
    const last = sent.at(-1)!;
    expect(last.path).toBe('documents');
    expect(last.body).toEqual({ filename: 'big.pdf', upload: parts[0].body['upload'], parts: 3 });
    const joined = parts.map((p) => atob(p.body['content'] as string)).join('');
    expect(joined.length).toBe(pdf.length);
  });
});
