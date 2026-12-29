import { TestBed } from '@angular/core/testing';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Api, NEEDS_API_LEVEL } from './api';
import { changed, getAt, groups, HIDDEN, leaves, parse, setAt } from './fields';
import { nice } from './labels';
import { Json, Row, View } from './models';
import { Nav } from './nav';
import { outcomeOf } from './partners';
import { cleanAuuid, Session } from './session';
import { ago, asks, bare, curls, firstLine, grouped, isPaste, isRequest, kindOf, leaf, parent, places, pretty, prettyJson, spoken, unwrap, verdict, wrap } from './text';
import { Theme } from './theme';
import { zip } from './zip';

const row = (target_field: string, more: Partial<Row> = {}): Row => ({ target_field, source_field: 'x', kind: 'field', value: 'v', sample: null, input: 'v', reason: '', confidence: 1, ...more });
const view = (more: Partial<View>): View => ({
  direction: 'REQUEST', source_format: 'JSON', target_format: 'JSON', template: '', source: '', headers: {}, properties: {}, target: '', notes: {}, rows: [], checks: [], sources: [],
  test: { status: 'passed', error: '', output: '', note: '', made: false }, unreadable: '', completed: 0, said: [], not_sent: [], to_check: 0, ...more,
});

describe('names of fields', () => {
  it('are read without namespaces, and a list stands for its first item', () => {
    expect(bare('{urn:x}Body.{urn:y}Amount')).toBe('Body.Amount');
    expect([leaf('items.0.code'), leaf('codes.0'), leaf('{urn:x}Pay.{urn:x}Ref')]).toEqual(['code', 'codes[]', 'Ref']);
    expect([parent('a.items.0.code'), parent('0.id'), parent('id')]).toEqual(['a.items[]', '[]', '']);
  });
  it('stand under their object, in the order of the output, and an XML envelope is left out', () => {
    expect(grouped([row('id'), row('a.x'), row('a.y'), row('b')], 'JSON').map((g) => [g.name, g.rows.length])).toEqual([['', 1], ['a', 2], ['', 1]]);
    expect(grouped([row('Env.Body.Pay.Ref'), row('Env.Body.Pay.Cust.No')], 'XML').map((g) => g.name)).toEqual(['Pay', 'Pay.Cust']);
    expect(grouped([row('Env.Ref')], 'XML').map((g) => g.name)).toEqual(['Env']);
    // Everything that a field can be added to, and how people say it.
    expect(places([row('a.b.c'), row('items.0.code'), row('tags.0'), { ...row('extra'), kind: 'empty', source_field: '={}' }, { ...row('list'), kind: 'empty', source_field: '=[]' }])).toEqual(
      [['a', 'a'], ['a.b', 'a.b'], ['items.0', 'items[]'], ['extra', 'extra'], ['list.0', 'list[]']].map(([path, name]) => ({ path, name })));
    expect(['items.0.code', 'tags.0', 'a.1.b', '0.x', '{urn:x}Bills.Bill.0.id', 'v1.0beta'].map(spoken)).toEqual(['items[].code', 'tags[]', 'a.1.b', '0.x', 'Bills.Bill[].id', 'v1.0beta']);
  });
  it('are said the way people say them', () => expect([nice('responseTimeout'), nice('metadata.connect-timeout'), nice('apiMappings.0.seq')]).toEqual(['Response timeout', 'Settings, Connect timeout in ms', 'APIs, #1, Order']));
});

describe('the state of a side in one line', () => {
  it.each([
    [{ test: { status: 'failed', error: 'x', output: '', note: '', made: false }, to_check: 3 }, 'bad', 'Does not work yet'],
    [{ to_check: 1 }, 'warn', '1 field to look at'],
    [{ to_check: 2 }, 'warn', '2 fields to look at'],
    [{ test: { status: 'untested', error: '', output: '', note: '', made: false } }, 'off', 'Not tested'],
    [{ rows: [row('a', { same: true }), row('b')] }, 'good', "Matches the partner's sample"],
    [{ rows: [row('a', { same: true }), row('b', { same: false })] }, 'good', 'Works'],
    [{ rows: [row('a', { same: true })], not_sent: ['c'] }, 'good', 'Works'],
  ] as [Partial<View>, string, string][])('%#: %s', (more, tone, text) => expect(verdict(view(more))).toEqual({ tone, text }));
});

describe('texts', () => {
  it('names the field that a template misses', () => {
    expect(firstLine('The following has evaluated to null or missing:\n==> body.request.txn.reff  [in template "t" at line 3, column 9]\n----')).toBe('The input has no txn.reff, and the template needs it.');
    expect(firstLine('Syntax error in line 3 [in template "x"]\nmore')).toBe('Syntax error in line 3');
  });
  it('indents JSON without changing long numbers', () => {
    expect(prettyJson('{"a":12345678901234567890,"b":[],"c":{"d":"x, y"}}')).toBe('{\n  "a": 12345678901234567890,\n  "b": [],\n  "c": {\n    "d": "x, y"\n  }\n}');
    expect(pretty(' not json ')).toBe('not json');
  });
  it('puts a request together with its headers the way Sculpt keeps it, and takes it apart, without changing long numbers', () => {
    const [source, long] = ['{"id": 12345678901234567890, "s": "12345678901234567890", "n": -1.5}', '"id": 12345678901234567890'];
    const whole = wrap(source, { h: '1' }, { p: 2 });
    expect([whole.includes(long), unwrap(whole)]).toEqual([true, { source: '{\n  "id": 12345678901234567890,\n  "s": "12345678901234567890",\n  "n": -1.5\n}', headers: { h: '1' }, properties: { p: 2 } }]);
    // XML and ISO lines stay a text, and nothing is an empty request.
    expect([JSON.parse(wrap('<a/>', {}, {})).inputRequest, unwrap(wrap('<a/>', {}, {})).source, JSON.parse(wrap('', {}, {}))]).toEqual(['<a/>', '<a/>', { inputRequest: {}, inputHeaders: {}, additionalProperties: {} }]);
    expect([unwrap(source), unwrap('{"inputRequest": {')]).toEqual([{ source, headers: {}, properties: {} }, { source: '{"inputRequest": {', headers: {}, properties: {} }]);
  });
  it('says how long ago', () => {
    const now = Date.parse('2026-12-22T12:00:00Z');
    expect([5, 61, 3 * 60, 3600, 5 * 3600, 26 * 3600].map((s) => ago(now - s * 1000, now))).toEqual(['just now', '1 minute ago', '3 minutes ago', '1 hour ago', '5 hours ago', '1 day ago']);
    expect(ago('2026-06-01T00:00:00Z', now)).toContain('2026');
  });
  it.each([['{"a": 1}', 'JSON'], ['[{"a": ....}]', 'JSON'], ['<Pay>....</Pay>', 'XML'], ['<isomsg><field id="0" value="0200"/></isomsg>', 'ISO 8583'], ['0=0200\n3=000000\n....\n4=5', 'ISO 8583'], ['MTI: 0200\nDE3 : 000000', 'ISO 8583'], ['[000] 0200\n[003] 000000', 'ISO 8583'],
    ['{"MTI": "0200", "DE3": "0"}', 'ISO 8583'], ['0200B238000108A08000000000000400000050000', 'ISO 8583'], ['# Pay\n$ curl -X POST https://x', 'cURL'], ['curl.exe https://x', 'cURL'], ['a=1&b=2', 'form'], ['umeme uganda', ''], ['100 people\n200 people', '']])('%s is %s', (text, kind) => expect(kindOf(text)).toBe(kind));
  it('counts cURL commands', () => expect([curls('curl https://a'), curls('curl https://a\n\n# next\ncurl -d x https://b'), curls('the curling club')]).toEqual([1, 2, 0]));
  it.each([['{"a": 1}', true], [' <Envelope/>', true], ['curl -X POST https://x', true], ['0=0200\n2=4042', true], ['<#assign a = 1>', true], ['Request:\n{"a": 1}', true], ['umeme uganda', false], ['disable biller acme', false], ['a=b', false]])('%s is something to build from: %s', (text, expected) => expect(isPaste(text)).toBe(expected));
  it.each([['disable biller acme', true], ['compare acme with Kenya', true], ['list', false], ['demo power', false], ['new vision', true]])('%s is something to do: %s', (text, expected) => expect(isRequest(text)).toBe(expected));
});

describe('record fields', () => {
  const route: Json = { routeId: 'a', active: true, names: ['x', 'y'], metadata: { 'connect-timeout': '5000' }, filters: [{ name: 'Auth', args: { password: HIDDEN } }, { name: 'Auth', args: { q: 1 } }], config: {} };
  it('groups values and keeps same-named list items apart', () => {
    expect(groups(route).map((g) => g.name)).toEqual(['Main', 'metadata', 'filters: Auth', 'filters: Auth']);
    expect(leaves(route).find((l) => l.path[0] === 'names')?.value).toEqual(['x', 'y']);
  });
  it('changes one value without touching the original', () => {
    const next = setAt(route, ['filters', 0, 'args', 'password'], 'new');
    expect(getAt(next, ['filters', 0, 'args', 'password'])).toBe('new');
    expect(getAt(route, ['filters', 0, 'args', 'password'])).toBe(HIDDEN);
    expect([changed(route, next), changed(route, route)]).toEqual([1, 0]);
  });
  it.each([['5', 1, 5], ['a, b', ['x'], ['a', 'b']], ['', null, null], ['', 'x', ''], ['{"a":1}', {}, { a: 1 }], ['5000', '1', '5000']])('reads %s as the type it had', (text, before, value) => expect(parse(text, before)).toEqual(value));
  it('explains values that do not fit', () => {
    expect(() => parse('x', 1)).toThrow('number');
    expect(() => parse('[1]', {})).toThrow('object');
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

describe('AUUID', () => {
  it.each([[' b0123456 ', 'B0123456'], ['a.b-1', 'A.B-1'], ['', ''], ['ab', ''], ['a b c', ''], ['me@example.com', '']])('reads %s', (typed, auuid) => expect(cleanAuuid(typed)).toBe(auuid));
  it('keeps the work of people who share a browser apart', () => {
    localStorage.clear();
    localStorage.setItem('chats', 'earlier');
    const as = (auuid: string) => {
      const session = new Session();
      session.signIn(auuid);
      return session;
    };
    expect([as('b001').read('chats'), as('b002').read('chats')]).toEqual(['earlier', null]);
    as('b002').write('chats', 'mine');
    expect([as('B001').read('chats'), as('B002').read('chats')]).toEqual(['earlier', 'mine']);
  });
});

describe('theme', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('is light like Control Room until someone chooses, then keeps the choice', () => {
    localStorage.removeItem('biller-ai.theme');
    vi.stubGlobal('matchMedia', () => ({ matches: true }));
    TestBed.resetTestingModule();
    const theme = TestBed.inject(Theme);
    expect([theme.name(), document.documentElement.dataset['theme']]).toEqual(['light', 'light']);
    expect(document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.content).toBe('#ffffff');
    theme.toggle();
    expect([theme.name(), document.documentElement.dataset['theme'], localStorage.getItem('biller-ai.theme')]).toEqual(['dark', 'dark', 'dark']);
    TestBed.resetTestingModule();
    expect(TestBed.inject(Theme).name()).toBe('dark');
    localStorage.removeItem('biller-ai.theme');
  });
});

describe('the address', () => {
  it('says where someone is, with names that have slashes and spaces', () => {
    location.hash = '';
    TestBed.resetTestingModule();
    const nav = TestBed.inject(Nav);
    expect(nav.page()).toBe('home');
    nav.go('biller', 'KE', 'a/b c');
    expect([nav.page(), nav.parts(), location.hash]).toEqual(['biller', ['KE', 'a/b c'], '#/biller/KE/a%2Fb%20c']);
    nav.replace('t', '1');
    expect([nav.page(), nav.parts()]).toEqual(['t', ['1']]);
    location.hash = '#/%E0%A4%A';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    expect(nav.page()).toBe('%E0%A4%A');
    nav.go();
    expect(nav.page()).toBe('home');
  });
});

describe('the backend connection', () => {
  const api = (answer: () => Promise<Response>) => {
    TestBed.resetTestingModule();
    vi.stubGlobal('fetch', answer);
    return TestBed.inject(Api);
  };
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
  afterEach(() => vi.unstubAllGlobals());

  it('knows an older backend from one that is down', async () => {
    expect(await api(async () => json({ st: true, data: { ready: true, api_level: NEEDS_API_LEVEL } })).ready()).toEqual({ online: true, level: NEEDS_API_LEVEL });
    // Versions from before the level existed.
    expect(await api(async () => json({ st: true, data: { ready: true } })).ready()).toEqual({ online: true, level: 0 });
    // Up, but not ready: it still says which version it is.
    expect(await api(async () => json({ st: false, data: { ready: false, api_level: 1 } }, 503)).ready()).toEqual({ online: false, level: 1 });
    // A proxy's error page says nothing about the backend's version, so nothing is claimed about it.
    expect(await api(async () => new Response('<html>502 Bad Gateway</html>', { status: 502 })).ready()).toEqual({ online: false, level: null });
    expect(await api(async () => { throw new TypeError('Failed to fetch'); }).ready()).toEqual({ online: false, level: null });
  });

  it('tells no answer in time from no connection, and explains a refused size', async () => {
    const status = async (answer: () => Promise<Response>) => api(answer).presets().catch((e) => [e.status, e.message]);
    expect((await status(async () => { throw new DOMException('timed out', 'TimeoutError'); }) as [number, string])[0]).toBe(408);
    expect((await status(async () => { throw new TypeError('Failed to fetch'); }) as [number, string])[0]).toBe(0);
    expect(await status(async () => new Response('<html>413 Request Entity Too Large</html>', { status: 413 }))).toEqual([413, expect.stringContaining('larger than a proxy in front of the backend accepts')]);
    expect(await status(async () => new Response('<html>502 Bad Gateway</html>', { status: 502 }))).toEqual([502, expect.stringContaining('could not be reached (502 from the proxy')]);
    // The backend's own words come first.
    expect(await status(async () => json({ st: false, data: { detail: 'The database is not ready.' } }, 503))).toEqual([503, 'The database is not ready.']);
  });

  it('sends the plan of a document only while the planned standard API is still chosen', async () => {
    const target = api(async () => json({ st: true, data: {} }));
    const sent: { plan?: unknown }[] = [];
    (target as unknown as { call: (path: string, body: unknown) => Promise<unknown> }).call = async (_path, body) => (sent.push(body as object), {});
    const plan = { category: 'LOOKUP', evidence: 'Validates an account.', authentication: null, encryption: null, request_plan: null, response_plan: null };
    const operation = { id: 'op1', name: 'Validate', method: '', url: '', page: null, preset: 'LookupDetails', request: null, response: null, errorResponse: null, headers: [], warnings: [], plan, planPreset: 'LookupDetails' };
    await target.onboard(operation, 'LookupDetails');
    await target.onboard(operation, 'TxnStatus');
    expect([sent[0].plan, 'plan' in sent[1]]).toEqual([plan, false]);
  });

  it('says for which country an API is built, when one is chosen', async () => {
    const target = api(async () => json({ st: true, data: {} }));
    const sent: { country?: string }[] = [];
    (target as unknown as { call: (path: string, body: unknown) => Promise<unknown> }).call = async (_path, body) => (sent.push(body as object), {});
    const operation = { id: 'op1', name: 'Pay', method: '', url: '', page: null, preset: 'ProcessTxn', request: null, response: null, errorResponse: null, headers: [], warnings: [] };
    for (const country of ['UG', '', 'ALL']) await target.onboard(operation, 'ProcessTxn', country);
    expect(sent.map((body) => ('country' in body ? body.country : 'none'))).toEqual(['UG', 'none', 'none']);
  });

  it('asks what a name means, or what a description means', async () => {
    const target = api(async () => json({ st: true, data: {} }));
    const sent: unknown[] = [];
    (target as unknown as { call: (path: string, body: unknown) => Promise<unknown> }).call = async (_path, body) => (sent.push(body), {});
    await target.tryName('custMobNo', 'request');
    await target.tryName('Phone number of the payer', 'response');
    expect(sent).toEqual([{ name: 'custMobNo', side: 'request' }, { text: 'Phone number of the payer', side: 'response' }]);
  });

  it('says that a sample was made from a field table, because its zeros are nobody’s values', async () => {
    const target = api(async () => json({ st: true, data: {} }));
    const sent: { request: object; response: object }[] = [];
    (target as unknown as { call: (path: string, body: unknown) => Promise<unknown> }).call = async (_path, body) => (sent.push(body as (typeof sent)[0]), {});
    const operation = { id: 'op1', name: 'Pay', method: '', url: '', page: null, preset: 'ProcessTxn', request: { format: 'JSON' as const, payload: { amount: 5 } }, response: { format: 'JSON' as const, payload: { code: 0 }, built: true }, errorResponse: null, headers: [], warnings: [] };
    await target.onboard(operation, 'ProcessTxn');
    expect(sent[0]).toMatchObject({ request: { payload: { amount: 5 }, fields: [] }, response: { payload: { code: 0 }, built: true } });
    expect('built' in sent[0].request).toBe(false);
  });
});

describe('a sentence about a template', () => {
  it('is a question or a change', () => {
    for (const text of ['why is status FAILED', 'what happens when email is missing?', 'where is msisdn used', 'when does it stop?', 'is anything wrong with it', 'check this template', 'status?']) expect([text, asks(text)]).toEqual([text, true]);
    for (const text of ['', 'use txn.ref for requestId', 'can you remove remarks?', 'check that phone is required', 'when currency is missing send KES', 'phone is required', 'whatever = 1', 'remove remarks?']) expect([text, asks(text)]).toEqual([text, false]);
  });
});

describe('how an answer says that it worked', () => {
  const said = (values: object) => outcomeOf({ outcome: { field: 'Reply.STATUS', success: ['200'], pending: [], present: false, message: '', evidence: '', check: false, ...values } });
  it('is one sentence', () => {
    expect(said({ message: 'Reply.MESSAGE' })).toBe('Success when STATUS is 200, else failed. Its text is in MESSAGE.');
    expect(said({ field: 'Report.TxSts', success: ['ACSC', 'ACCC'], pending: ['A', 'B', 'C', 'D', 'E', 'F'] })).toBe('Success when TxSts is ACSC or ACCC, pending when it is A, B, C, D or 2 more, else failed.');
    expect(said({ field: 'people.0', success: [], present: true })).toBe('Success when people[] is there, else failed.');
  });
  it('says when the document does not tell which value is a good one', () => {
    expect(said({ success: [], pending: ['PDNG'] })).toBe('STATUS says how it went, pending when it is PDNG. The document does not say which value means success.');
  });
  it('is nothing for an API without one, and for a document read before', () => {
    expect(outcomeOf({})).toBe('');
    expect(outcomeOf({ outcome: null })).toBe('');
  });
});
