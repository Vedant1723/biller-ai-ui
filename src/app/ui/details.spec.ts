import { ApplicationRef, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Row, TestInput, View } from '../core/models';
import { Partners } from '../core/partners';
import { Proofs } from '../core/proofs';
import { Session } from '../core/session';
import { Work, Works } from '../core/works';
import { WorkPage } from '../pages/work';
import { cut, whole } from './details';
import { lineOf } from './pane';
import { ANSWERS } from './testing';

const row = (target_field: string, more: Partial<Row> = {}): Row => ({ target_field, source_field: 'x', kind: 'field', value: '1', sample: '1', input: '1', reason: '', confidence: 1, line: 1, ...more });
const view = (direction: 'REQUEST' | 'RESPONSE', more: Partial<View> = {}): View => ({
  direction, source_format: 'JSON', target_format: 'JSON', template: 'T', source: '{"a":"1"}', headers: {}, properties: {}, target: '{}', notes: {}, rows: [row(direction === 'REQUEST' ? 'ref' : 'status', { value: 'SUCCESS' })], checks: [], sources: [],
  test: { status: 'passed', error: '', output: '{}', note: '', made: false }, unreadable: '', completed: 0, said: [], not_sent: [], to_check: 0, ...(direction === 'REQUEST' ? { url: 'https://uat.bank.example/pay', pattern: 'https://uat.bank.example/pay' } : { failure: '{"code":"91"}' }), ...more,
});
let api: Record<string, ReturnType<typeof vi.fn>>;

async function show(more: Record<string, unknown> = {}, before: () => void = () => undefined, type: Type<unknown> = WorkPage) {
  TestBed.resetTestingModule();
  api = Object.fromEntries(Object.entries({ ...ANSWERS, presets: async () => [], find: async () => ({ items: [] }), read: async () => ({}), open: async (part: View) => ({ ...view(part.direction), ...part }), elsewhere: async () => ({ places: [] }), ...more }).map(([name, answer]) => [name, vi.fn(answer as () => unknown)]));
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: api }] });
  TestBed.inject(Session).signIn('B0000001');
  const desk = TestBed.inject(Desk);
  desk.status.set({ connected: true, writes: true, opcos: [{ code: 'KE', name: 'Kenya', currency: 'KES' }, { code: 'UG', name: 'Uganda', currency: 'UGX' }] });
  desk.online.set(true);
  before();
  const fixture = TestBed.createComponent(type) as ComponentFixture<unknown>;
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  const settle = async (ms = 0) => {
    for (let i = 0; i < 4; i++) {
      TestBed.inject(ApplicationRef).tick();
      fixture.detectChanges();
      await new Promise((done) => setTimeout(done, i ? 0 : ms));
    }
    fixture.detectChanges();
  };
  const words = (e: Element) => e.textContent!.replace(/\s+/g, ' ').trim();
  const text = (selector: string) => [...root.querySelectorAll(selector)].map(words);
  const find = <E extends HTMLElement = HTMLElement>(selector: string, some = ''): E => {
    const found = [...root.querySelectorAll<E>(selector)].find((e) => (e.getAttribute('aria-label') ?? '').includes(some) || words(e).includes(some));
    if (!found) throw new Error(`No ${selector} with “${some}” in: ${words(root).slice(0, 600)}`);
    return found;
  };
  const click = async (selector: string, some = '') => (find(selector, some).click(), settle());
  const put = async (selector: string, value: string) => {
    const box = find<HTMLInputElement>(selector);
    box.value = value;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    await settle();
  };
  await settle();
  return { root, desk, settle, text, find, click, put };
}
const now = () => TestBed.inject(Works).current()!;
const work = (sides: Work['sides'] | { request?: View; response?: View }, extra: Partial<Work> = {}) => () => {
  const works = TestBed.inject(Works);
  const id = works.add(works.from({ kind: 'built', sides: sides as never, url: 'https://uat.bank.example/pay', method: 'POST' }, { name: 'Savings Bank', who: 'Savings Bank', opco: 'UG', ...extra }));
  location.hash = `#/t/${id}`;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};
const both = () => ({ request: view('REQUEST'), response: view('RESPONSE') });
const value = (ui: Awaited<ReturnType<typeof show>>, id: string) => ui.find<HTMLInputElement>(id).value;

beforeEach(() => {
  localStorage.clear();
  location.hash = '';
});
afterEach(() => document.querySelectorAll('body > *').forEach((e) => e.remove()));

describe('an address in two parts', () => {
  it.each([['https://a.example/v1/pay?x={y}', 'https://a.example', '/v1/pay?x={y}'], ['https://a.example', 'https://a.example', ''], ['/v1/pay', '', '/v1/pay'], ['', '', '']])('takes %s apart', (url, domain, path) => {
    expect([cut(url), whole(domain, path)]).toEqual([{ domain, path }, url]);
  });
  it('takes a domain as people write it', () => {
    expect([whole('a.example/', 'pay'), whole(' https://a.example ', '/pay'), whole('', '/pay')]).toEqual(['https://a.example/pay', 'https://a.example/pay', '/pay']);
  });
});

describe('the line of a mistake', () => {
  const template = '<#setting a="b">\n<#assign body = x>\n{\n  "status": <#if (a)?has_content>"OK"<#else>"NO"</#if>\n  "code": "1",\n  "list": {"name": ${b}},\n  "name": ${c}\n}';
  it.each([
    ["The output is not valid JSON: Expecting ',' delimiter: line 3 column 3 (char 19)", '{\n  "status": "OK"\n  "code": "1"\n}', 4],
    ['The output is not valid JSON: Expecting value: line 6 column 11 (char 60)', '{\n  "status": "OK",\n  "code": "1",\n  "list": 1,\n  "x": 1,\n  "name": \n}', 7],
    ['The output is not valid JSON: Extra data: line 9 column 1 (char 99)', '{}', 0],
    ['Unknown field x in template, line 5, column 3', '', 5],
    ['Something else', '', 0],
  ])('%s', (error, output, line) => expect(lineOf(template, output, error)).toBe(line));
});

describe('the details of a template', () => {
  const names = { name: 'savings-bank-ug-ProcessTxn', others: ['savings-bank-ug-WalletToBank'], like: 'acacia-ke-ProcessTxn', why: 'Named like acacia-ke-ProcessTxn, which is live' };

  it('come first, with a name, the country, the domain and a way into both transformations', async () => {
    const ui = await show({ name: async () => names }, work(both(), { title: 'Wallet to bank', says: 'Credits the account.' }));
    expect([ui.find('.sides [aria-selected=true]').textContent!.trim(), value(ui, '#set-flowName'), value(ui, '#set-tenantId'), value(ui, '#set-domain'), value(ui, '#set-path'), value(ui, '#set-httpMethod')]).toEqual(['Details', 'savings-bank-ug-ProcessTxn', 'UG', 'https://uat.bank.example', '/pay', 'POST']);
    expect(ui.text('.go')).toEqual(['Request Transformation', 'Response Transformation']);
    expect(api['name'].mock.calls).toEqual([[{ partner: 'Savings Bank', opco: 'UG', api: '', title: 'Wallet to bank', about: 'Credits the account.', url: 'https://uat.bank.example/pay', taken: [] }]]);
    // One click takes the other name, and a name that someone wrote is not made again.
    await ui.click('.hint .link', 'WalletToBank');
    await ui.put('#set-tenantId', 'KE');
    expect([value(ui, '#set-flowName'), now().flow, now().opco, api['name'].mock.calls.length]).toEqual(['savings-bank-ug-WalletToBank', 'savings-bank-ug-WalletToBank', 'KE', 1]);
    // An empty one brings the suggestion back, for the country it is now.
    await ui.put('#set-flowName', '');
    expect([now().flow, api['name'].mock.calls.at(-1)![0].opco]).toEqual([undefined, 'KE']);
  });

  it('take another domain or endpoint', async () => {
    const ui = await show({ change: async (part: View, changes: { address: string }[]) => ({ ...view('REQUEST'), url: changes[0].address, pattern: changes[0].address }) }, work(both()));
    await ui.put('#set-domain', 'live.bank.example');
    expect([api['change'].mock.calls[0][1], value(ui, '#set-domain')]).toEqual([[{ address: 'https://live.bank.example/pay' }], 'https://live.bank.example']);
  });

  it('show what is worth a look in a live template, and lead to it', async () => {
    const live = { live: { id: 'bank-ug-Pay', tenantId: 'UG' }, record: { status: 'ENABLED' }, name: 'bank-ug-Pay', found: [{ side: 'response', kind: 'reference', field: 'status', text: 'status is always SUCCESS, whatever the partner answers', fix: null }] };
    const ui = await show({}, work(both(), live as never));
    expect(ui.text('.side .remark')).toEqual(['status is always SUCCESS, whatever the partner answers']);
    await ui.click('.side .remark');
    expect([ui.find('.sides [aria-selected=true]').textContent!.trim().slice(0, 8), ui.text('.how [aria-pressed=true]')]).toEqual(['Response', ['List']]);
  });

  it('open each transformation in its FreeMarker editor, with the output beside it', async () => {
    const ui = await show({}, work(both()));
    await ui.click('.go', 'Response');
    expect([ui.find('.sides [aria-selected=true]').textContent!.trim().slice(0, 8), ui.text('.how [aria-pressed=true]'), ui.text('.write h2'), ui.root.querySelectorAll('app-pane').length]).toEqual(['Response', ['FreeMarker'], ['FreeMarker template'], 2]);
    const box = ui.find<HTMLTextAreaElement>('.write textarea');
    box.setSelectionRange(0, 1);
    await ui.click('.put .chip', '?has_content');
    expect(ui.find<HTMLTextAreaElement>('.write textarea').value).toBe('(T)?has_content');
    await ui.settle(600);
    expect(now().sides.response!.view.template).toBe('(T)?has_content');
  });
});

describe('saving to Sculpt', () => {
  const run = (wrong: string[] = []) => async (part: View, inputs: TestInput[] = []) =>
    inputs.length ? { inputs: [], runs: inputs.map(({ id }) => ({ id, status: wrong.includes(part.direction + id) ? 'failed' : 'passed', ok: !wrong.includes(part.direction + id), said: wrong.includes(part.direction + id) ? 'status is still SUCCESS' : 'Works', error: '', output: '{}', fixes: [] })) } : ANSWERS.test(part);
  const save = (ui: Awaited<ReturnType<typeof show>>) => ui.find<HTMLButtonElement>('.acts .main').disabled;

  it('waits until both sides pass, and again after every change', async () => {
    const ui = await show({ test: run(), draftTemplate: async () => ({ changes: [], missing: [], warnings: [], lines: {} }) }, work(both()));
    expect([save(ui), ui.text('.acts .run'), ui.text('.side .none')]).toEqual([true, ['Run tests'], ['Not tested yet.', 'Not tested yet.']]);
    // Each side can be tested on its own.
    await ui.click('.foot .btn', 'Test the request');
    expect([save(ui), ui.text('.checks li'), ui.desk.toast()!.text]).toEqual([true, ['Works with the sample', 'Writes valid JSON'], 'The request passes its tests. The response still has to.']);
    await ui.click('.acts .run');
    expect([save(ui), ui.text('.acts .passed'), ui.text('.checks li').slice(2)]).toEqual([false, ['Tests passed'], ['Works with the sample', 'Writes valid JSON', 'A failed reply is no success']]);
    // Any change of a template asks for a new test, and taking it back does not.
    await TestBed.inject(Works).edit(now(), 'request', { template: 'OTHER' });
    await ui.settle();
    expect([save(ui), ui.text('.side .none')]).toEqual([true, ['It changed after the last test, so test it again.']]);
    TestBed.inject(Works).undo(now().id, 'request');
    await ui.settle();
    expect(save(ui)).toBe(false);
  });

  it('says what is wrong when a test does not pass', async () => {
    const ui = await show({ test: run(['RESPONSEfailure']) }, work(both()));
    await ui.click('.acts .run');
    expect([save(ui), ui.text('.checks .bad'), ui.desk.toast()!.text, ui.desk.toast()!.tone]).toEqual([true, ['A failed reply is no success status is still SUCCESS'], 'The response does not pass. A failed reply is no success: status is still SUCCESS', 'bad']);
    expect(api['test'].mock.calls.at(-1)![1].at(-1)).toMatchObject({ id: 'failure', source: '{"code":"91"}', expect: { kind: 'failure', field: 'status', good: 'SUCCESS' }, required: true });
  });

  it('counts the test cases that someone wrote, and not the other inputs worth trying', async () => {
    const test = async (_: View, inputs: TestInput[] = []) => (inputs.length ? { inputs: [], runs: inputs.map(({ id }) => ({ id, status: 'passed', ok: id !== '1' && id !== 'c1', said: 'no', error: '', output: '', fixes: [] })) } : { inputs: [{ id: '0', name: 'The sample', required: true }, { id: '1', name: 'Without a' }], runs: [] });
    localStorage.clear();
    const ui = await show({ test }, work({ request: view('REQUEST') }));
    await ui.click('.acts .run');
    expect([save(ui), ui.text('.checks li').at(-1)]).toEqual([false, '1 other input, such as missing fields and quotes 1 to look at']);
    const { Cases } = await import('../core/cases');
    TestBed.inject(Cases).set(now(), 'request', [{ id: 'c1', name: 'Mine', source: '{}', headers: {}, properties: {}, expect: { kind: 'own', checks: [] } }]);
    await ui.settle();
    expect(save(ui)).toBe(true);
    await ui.click('.acts .run');
    expect([save(ui), ui.text('.checks .bad')]).toEqual([true, ['Mine no']]);
  });

  it('asks only for tests of what changed in a live template', async () => {
    const live = { live: { id: 'bank-ug-Pay', tenantId: 'UG' }, record: { url: 'https://uat.bank.example/pay', httpMethod: 'POST', status: 'ENABLED' }, name: 'bank-ug-Pay' };
    const ui = await show({ test: run() }, work(both(), live));
    expect([ui.text('.acts .main'), ui.text('.side .none'), ui.root.querySelector('.acts .run')]).toEqual([['Saved in Sculpt'], ['It is as it is live.', 'It is as it is live.'], null]);
    // Another status is no change of a template.
    await ui.put('#set-status', 'DISABLED');
    expect([save(ui), ui.root.querySelector('.acts .run')]).toEqual([false, null]);
    await TestBed.inject(Works).edit(now(), 'response', { template: 'NEW' });
    await ui.settle();
    expect([save(ui), TestBed.inject(Proofs).open(now())]).toEqual([true, ['response']]);
  });
});

describe('a document with one API', () => {
  it('leads to its template at once, for the country that it is about', async () => {
    const operation = { id: 'op1', name: 'Wallet to bank', method: 'POST', url: 'https://uat.bank.example/pay', preset: 'ProcessTxn', page: 1, request: { format: 'JSON', payload: {} }, response: null, errorResponse: null, headers: [], warnings: [], review: [], plan: { evidence: 'Credits the account.', about: { country: 'UG' } } };
    const side = { source: {}, target: {}, source_format: 'JSON', target_format: 'JSON', result: { template: 'T', mappings: [] } };
    await show({ document: async () => ({ partner: 'Savings Bank', filename: 'a.pdf', operations: [operation], warnings: [], domains: [{ label: 'UAT', url: 'https://uat.bank.example' }, { label: 'Production', url: 'https://bank.example' }] }), onboard: async () => ({ request: side, problems: {}, open: [] }) });
    await TestBed.inject(Partners).read(new File(['x'], 'a.pdf'));
    expect([location.hash.startsWith('#/t/'), now().opco, now().title, now().says, now().api]).toEqual([true, 'UG', 'Wallet to bank', 'Credits the account.', 'ProcessTxn']);
  });

  it('says why a side is missing, and builds it again', async () => {
    const operation = { id: 'op1', name: 'Lookup', method: 'POST', url: 'https://uat.bank.example/pay', preset: 'LookupDetails', page: 1, request: { format: 'JSON', payload: {} }, response: { format: 'JSON', payload: {} }, errorResponse: null, headers: [], warnings: [], review: [], plan: null };
    const side = { source: {}, target: {}, source_format: 'JSON', target_format: 'JSON', result: { template: 'T', mappings: [] } };
    let whole = false;
    const ui = await show({ document: async () => ({ partner: 'Savings Bank', filename: 'a.pdf', operations: [operation], warnings: [], domains: [] }), onboard: async () => (whole ? { request: side, response: side, problems: {}, open: [] } : { request: side, problems: { response: 'It is a list.' }, open: [] }) }, () => (TestBed.inject(Desk).opco.set('UG')));
    await TestBed.inject(Partners).read(new File(['x'], 'a.pdf'));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await ui.settle();
    expect(ui.text('.side .say')).toEqual(['It could not be built. It is a list.']);
    whole = true;
    await ui.click('.side .btn', 'Build it again');
    await ui.settle(5);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await ui.settle();
    expect([ui.text('.side .say'), ui.text('.go'), Object.keys(now().sides)]).toEqual([[], ['Request Transformation', 'Response Transformation'], ['request', 'response']]);
  });
});
