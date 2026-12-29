import { ApplicationRef, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api, partOf } from '../core/api';
import { Desk } from '../core/desk';
import { Change, Operation, Part, Row, View } from '../core/models';
import { Partners } from '../core/partners';
import { Session } from '../core/session';
import { pieces } from '../core/text';
import { Work, Works } from '../core/works';
import { ReplicatePage } from '../pages/replicate';
import { WorkPage } from '../pages/work';
import { ANSWERS, toItsFields, toTransformation } from './testing';
import { Save } from './save';

const CODE = '<#assign body=JsonUtils.getJsonAsMap(input)>https://api.zuku.example/c/${body.request.ref}?type=WATER';
const PEOPLE = 'https://api.zuku.example/c/{ref}?type=WATER';
const part = (name: string, more: Partial<Row> = {}): Row => ({ target_field: `URL.${name}`, source_field: name, kind: 'field', value: '12', sample: null, input: '12', reason: 'In the template', confidence: 1, where: 'path', absent: null, ...more });
const field = (name: string): Row => ({ target_field: name, source_field: 'msisdn', kind: 'field', value: '0788', sample: null, input: '0788', reason: 'In the template', confidence: 1, line: 3 });
const asks = (more: Partial<View> = {}): View => ({
  direction: 'REQUEST', source_format: 'JSON', target_format: 'JSON', template: '', source: '{"ref":"12"}', headers: {}, properties: {}, target: '', notes: {}, url: CODE, names: ['ref'], pattern: PEOPLE,
  rows: [part('ref'), part('type', { kind: 'fixed', source_field: '=WATER', value: 'WATER', where: 'query', absent: undefined })],
  checks: [], test: { status: 'passed', error: '', output: '', note: '', made: false, url: 'https://api.zuku.example/c/12?type=WATER' }, unreadable: '', completed: 0, said: [], not_sent: [], to_check: 0, sources: [{ name: 'ref', value: '12', used: 1 }, { name: 'msisdn', value: '0788', used: 0 }], ...more,
});
const answers = (): View => ({ ...asks({ url: undefined, names: undefined, pattern: undefined, rows: [], template: 'R' }), direction: 'RESPONSE' });
/** What the backend makes of a change, as far as the page needs it. */
const changed = async (_: Part, [change]: Change[]) => (change.address !== undefined ? asks({ url: change.address.replaceAll('{', '${'), pattern: change.address, said: ['The URL is changed'] }) : asks({ url: CODE + '&x=1', pattern: PEOPLE + '&x=1', said: ['Changed'] }));
let api: Record<string, ReturnType<typeof vi.fn>>;

async function show<T>(type: Type<T>, more: Record<string, unknown> = {}, before: () => void = () => undefined, inputs: () => Record<string, unknown> = () => ({})) {
  TestBed.resetTestingModule();
  api = Object.fromEntries(Object.entries({ ...ANSWERS, presets: async () => [], find: async () => ({ items: [] }), change: changed, ...more }).map(([name, answer]) => [name, vi.fn(answer as () => unknown)]));
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: api }] });
  TestBed.inject(Session).signIn('B0000001');
  const desk = TestBed.inject(Desk);
  desk.status.set({ connected: true, writes: true, opcos: [{ code: 'KE', name: 'Kenya', currency: 'KES' }, { code: 'UG', name: 'Uganda', currency: 'UGX' }] });
  desk.online.set(true);
  before();
  const fixture = TestBed.createComponent(type) as ComponentFixture<unknown>;
  for (const [name, value] of Object.entries(inputs())) fixture.componentRef.setInput(name, value);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  const settle = async (ms = 0) => {
    for (let i = 0; i < 3; i++) {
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
  const type_ = async (selector: string, value: string, event = 'input', ms = 0) => {
    const box = find<HTMLInputElement>(selector);
    box.value = value;
    box.dispatchEvent(new Event(event, { bubbles: true }));
    await settle(ms);
  };
  await settle();
  if ((type as unknown) === WorkPage) await toItsFields(root, settle);
  return { root, desk, fixture, settle, text, find, click, type: type_ };
}
const first = () => TestBed.inject(Works).all()[0];
const work = (sides: Work['sides'] | { request?: View; response?: View }, extra: Partial<Work> = {}) => () => {
  const works = TestBed.inject(Works);
  const id = works.add(works.from({ kind: 'built', sides: sides as never, url: CODE, method: 'GET' }, { name: 'Zuku', who: 'Zuku', opco: 'KE', ...extra }));
  location.hash = `#/t/${id}`;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};
const live = { live: { id: 'zuku-ke-Lookup', tenantId: 'KE' }, record: { url: CODE, httpMethod: 'GET', flowName: 'zuku-ke-Lookup' }, name: 'zuku-ke-Lookup' };

beforeEach(() => {
  localStorage.clear();
  location.hash = '';
});
afterEach(() => document.body.replaceChildren());

describe('a URL that is filled when it is called', () => {
  it('stands above its parts, which are changed like fields', async () => {
    const ui = await show(WorkPage, {}, work({ request: asks(), response: answers() }));
    expect([ui.text('.whole span')[0], ui.text('.whole i'), ui.text('.whole b')]).toEqual([PEOPLE, ['{ref}'], ['GET']]);
    expect(ui.text('app-table .line .name')).toEqual(['ref', 'type']);
    expect(ui.text('app-table .nothing')).toEqual(['It sends no message. Everything that it asks is in the URL.']);
    // What is called with the sample, and that nothing else is sent.
    await ui.click('app-popup [role=tab]', 'FreeMarker Editor');
    expect([ui.text('.response .call'), ui.text('.response .note'), ui.text('.code .note')]).toEqual([['GEThttps://api.zuku.example/c/12?type=WATER'], ['No message is sent with it.'], ['There is no request template, because no message is sent with this call.']]);
    await ui.click('app-popup [role=tab]', 'Field mapping');
    await ui.click('app-table .line', 'ref');
    // A part of the path has no name that is sent, and the path cannot do without it.
    expect(ui.text('app-field footer')).toEqual([]);
    await ui.click('app-field .opt', 'msisdn');
    expect(api['change'].mock.lastCall!.slice(1)).toEqual([[{ target: 'URL.ref', source: 'msisdn' }], '']);
    expect([first().url, first().sides.request!.view.url]).toEqual([CODE + '&x=1', CODE + '&x=1']);
    await ui.click('app-table .line', 'type');
    expect(ui.text('app-field footer')[0]).toContain('Remove');
  });

  it('is told apart from the message that is sent with it', async () => {
    const ui = await show(WorkPage, {}, work({ request: asks({ template: 'T', rows: [part('ref'), field('phone')], test: { ...asks().test, output: '{"phone":"0788"}' } }) }, { method: 'POST' }));
    expect([ui.text('app-table h3'), ui.text('app-table .line .name')]).toEqual([['In the message'], ['ref', 'phone']]);
    expect([ui.text('app-table .nothing'), ui.text('.foot .btn')]).toEqual([[], ['Add a field', 'Add a group', 'Add a list', 'Add a check']]);
    // While someone looks for a field, the URL makes room.
    await ui.type('.say-it input', 're');
    expect([ui.text('.whole'), ui.text('app-table h3')]).toEqual([[], ['In the URL']]);
  });

  it('is changed as people read it, and gets parameters', async () => {
    const ui = await show(WorkPage, {}, work({ request: asks() }));
    await ui.click('.whole');
    const box = ui.find<HTMLTextAreaElement>('#whole-url');
    expect(box.value).toBe(PEOPLE);
    box.value = 'https://uat.zuku.example/{ref}/bills';
    box.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await ui.settle();
    expect([api['change'].mock.lastCall![1], ui.text('.whole span')[0]]).toEqual([[{ address: 'https://uat.zuku.example/{ref}/bills' }], 'https://uat.zuku.example/{ref}/bills']);
    await ui.click('.foot .btn', 'Add a parameter');
    await ui.type('#new-name', 'lang');
    await ui.click('.new .btn', 'Add');
    expect(api['change'].mock.lastCall![1]).toEqual([{ add: 'URL.lang', exact: true }]);
    // Both can be taken back.
    TestBed.inject(Works).undo(first().id, 'request');
    TestBed.inject(Works).undo(first().id, 'request');
    expect(first().url).toBe(CODE);
  });

  it('has an editor of its own, and what is submitted there counts', async () => {
    const open = vi.fn(async (given: Part) => asks({ url: given.url, pattern: 'x' }));
    const ui = await show(WorkPage, { open }, work({ request: asks() }));
    await toTransformation(ui.root, ui.settle, 'URL');
    expect([ui.text('app-popup h2'), ui.find<HTMLTextAreaElement>('.code textarea').value, ui.text('.response .call')]).toEqual([['URL Transformation'], CODE, ['GEThttps://api.zuku.example/c/12?type=WATER']]);
    await ui.type('.code textarea', CODE + '&y=2');
    await ui.click('.submit');
    expect([open.mock.lastCall![0].url, first().url, ui.root.querySelector('app-popup')]).toEqual([CODE + '&y=2', CODE + '&y=2', null]);
  });

  it('is saved with the template, line by line, and another one can be entered there', async () => {
    const draft = { action: 'update', kind: 'template', opco: 'KE', params: { id: 'zuku-ke-Lookup', tenantId: 'KE' }, body: { url: 'NEW' }, changes: [{ path: 'url', before: CODE, after: 'NEW' }], missing: [], warnings: [], lines: { url: [{ kind: '-', text: CODE }, { kind: '+', text: 'NEW' }] }, fingerprint: 'f' };
    const ui = await show(Save, { draftTemplate: async () => draft, elsewhere: async () => ({ places: [], unclear: [] }), apply: async () => ({ kind: 'saved', reply: 'Saved.' }) }, work({ request: asks() }, live), () => ({ work: first() }));
    await ui.settle(5);
    const sent = () => api['draftTemplate'].mock.lastCall![0];
    expect([sent().was, sent().parts[0].url, sent().parts[0].names, sent().values]).toEqual([{ request: '', url: CODE }, CODE, ['ref'], {}]);
    // It is shown once, as code, and not a second time as a value.
    expect([ui.text('app-save h3, h3'), ui.text('dl')]).toEqual([['URL'], []]);
    await ui.click('button', 'Address and headers');
    expect(ui.find<HTMLInputElement>('#save-url').value).toBe(PEOPLE);
    await ui.type('#save-url', 'https://new.zuku.example/{ref}', 'input', 400);
    expect([api['change'].mock.lastCall![1], sent().parts[0].url, 'url' in sent().values]).toEqual([[{ address: 'https://new.zuku.example/{ref}' }], 'https://new.zuku.example/${ref}', false]);
    await ui.click('.btn.main');
    await ui.settle(5);
    expect([first().sides.request!.view.url, first().sides.request!.address, TestBed.inject(Works).dirty(first())]).toEqual(['https://new.zuku.example/${ref}', 'https://new.zuku.example/${ref}', false]);
  });

  it('counts as a change of a live template, and can be brought back', async () => {
    await show(WorkPage, {}, work({ request: asks() }, live));
    const works = TestBed.inject(Works);
    expect([works.dirty(first()), works.raw(first())['url']]).toEqual([false, CODE]);
    await works.change(first(), 'request', [{ target: 'URL.ref', source: 'msisdn' }]);
    expect([works.dirty(first()), works.raw(first())['url'], first().settings]).toEqual([true, CODE + '&x=1', undefined]);
    // From the list of all fields: the same step, and the old one is written as Sculpt has it.
    await works.set(first(), 'url', PEOPLE);
    expect(api['change'].mock.lastCall![1]).toEqual([{ address: CODE }]);
    works.undo(first().id, 'request');
    works.undo(first().id, 'request');
    expect([works.dirty(first()), first().url]).toEqual([false, CODE]);
  });

  it('is still there after a reload, also what was kept by an earlier version', async () => {
    const open = vi.fn(async (given: Part) => asks({ url: given.url }));
    await show(WorkPage, { open }, work({ request: asks() }, live));
    const works = TestBed.inject(Works);
    await works.change(first(), 'request', [{ target: 'URL.ref', source: 'msisdn' }]);
    works.start();
    await works.wake(first().id);
    expect([open.mock.lastCall![0].url, works.dirty(first()), first().sides.request!.address]).toEqual([CODE + '&x=1', true, CODE]);
    const session = TestBed.inject(Session);
    session.write('biller-ai.works', JSON.stringify([{ id: '7', name: 'old', opco: 'KE', url: 'https://old.example/pay?a=1', method: 'POST', side: 'request', updated: 1, sides: { request: { part: { ...partOf(asks()), url: undefined }, first: '' } } }]));
    works.start();
    await works.wake('7');
    expect(open.mock.lastCall![0].url).toBe('https://old.example/pay');
  });
});

describe('an API of a document that asks in its URL', () => {
  const api_: Operation = { id: 'get', name: 'Get customer', method: 'GET', url: 'https://dummy.partner.example/v1/c/{accountNumber}', dummyUrl: true, page: null, preset: 'LookupDetails', planPreset: 'LookupDetails', parameters: [{ name: 'accountNumber', in: 'path', required: true }], request: { format: 'JSON', payload: { accountNumber: '' }, inAddress: true }, response: null, errorResponse: null, headers: [], warnings: [], review: [] };
  const made = '<#assign body=JsonUtils.getJsonAsMap(input)>https://dummy.partner.example/v1/c/${body.request.ref}';

  it('is built with its parameters, and the template gets the URL that is filled', async () => {
    const onboard = async () => ({ problems: {}, open: [], request: { source: {}, target: '', source_format: 'JSON', target_format: 'JSON', result: { template: 'CHECKS', mappings: [{ target_field: 'URL.accountNumber', source_field: 'ref', confidence: 1, reason: 'Said so' }], warnings: [], url: made, names: ['accountNumber'] } } });
    const open = vi.fn(async (given: Part) => asks({ ...given, pattern: 'https://dummy.partner.example/v1/c/{accountNumber}', test: { ...asks().test, url: 'https://dummy.partner.example/v1/c/12' } }));
    await show(WorkPage, { onboard, open, document: async () => ({ partner: 'Zuku', filename: 'z.md', operations: [api_], domains: [] }) });
    const [partners, works] = [TestBed.inject(Partners), TestBed.inject(Works)];
    await partners.read(new File(['x'], 'z.md'));
    expect([open.mock.lastCall![0].url, open.mock.lastCall![0].names, Object.keys(open.mock.lastCall![0].notes)]).toEqual([made, ['accountNumber'], ['URL.accountNumber']]);
    expect([first().url, first().api, first().method]).toEqual([made, 'LookupDetails', 'GET']);
    // The real domain goes into what was built, and what fills it stays.
    partners.rebase(partners.all()[0].id, 'https://api.zuku.example');
    const view = first().sides.request!.view;
    expect([first().url, view.url, view.pattern, view.test.url, first().dummy]).toEqual([...[made, made, 'https://dummy.partner.example/v1/c/{accountNumber}', 'https://dummy.partner.example/v1/c/12'].map((url) => url.replace('https://dummy.partner.example', 'https://api.zuku.example')), undefined]);
    // One that someone wrote by hand stays where it is.
    works.take(first(), 'request', { ...view, url: 'https://own.example/${x}', pattern: 'https://own.example/{x}' });
    partners.rebase(partners.all()[0].id, 'https://other.zuku.example');
    expect(first().url).toBe('https://own.example/${x}');
  });

  it('sends the address and its parameters to the backend', async () => {
    const calls: [string, Record<string, unknown>][] = [];
    TestBed.resetTestingModule();
    const real = TestBed.inject(Api);
    (real as unknown as { call: unknown }).call = async (path: string, body: Record<string, unknown>) => (calls.push([path, body]), {});
    await real.onboard({ ...api_, templateUrl: 'https://x.example/c/{accountNumber}?a=1' }, 'LookupDetails', 'KE');
    await real.onboard({ ...api_, parameters: [] }, 'LookupDetails');
    expect(calls.map(([, body]) => [body['url'], body['parameters'], (body['request'] as object)])).toEqual([
      ['https://x.example/c/{accountNumber}?a=1', api_.parameters, { format: 'JSON', payload: { accountNumber: '' }, fields: [], inAddress: true }], [undefined, undefined, { format: 'JSON', payload: { accountNumber: '' }, fields: [], inAddress: true }]]);
    // An answer has no address of its own.
    expect([Object.keys(partOf(asks())).includes('url'), Object.keys(partOf(answers())).includes('url')]).toEqual([true, false]);
  });
});

describe('the URL of a copy for another country', () => {
  const copy = { opco: 'UG', name: 'Uganda', flow: 'zuku-ug-Lookup', tenant: 'UG', state: 'new', why: '', url: CODE, pattern: PEOPLE, method: 'GET', headers: {}, comes: { url: 'same' }, changed: [], doubts: [], says: [], lines: {}, draft: { action: 'create', kind: 'template', opco: 'UG', params: { id: 'zuku-ug-Lookup' }, body: { url: CODE, httpMethod: 'GET', flowName: 'zuku-ug-Lookup', tenantId: 'UG' }, changes: [], missing: [], warnings: [], fingerprint: '' } };

  it('is changed as people read it, and what fills it goes along', async () => {
    const apply = vi.fn(async (_: { body: Record<string, unknown> }) => ({ kind: 'saved', reply: '' }));
    const ui = await show(ReplicatePage, { replicate: async (_: string, __: object, ___: object, to: object[]) => (to.length ? { there: [], near: [], places: [copy] } : { there: [], near: [], places: [] }), apply }, () => {
      location.hash = '#/replicate/KE/zuku-ke-Lookup';
      window.dispatchEvent(new HashChangeEvent('hashchange'));
    });
    await ui.click('.chip', 'Uganda');
    await ui.settle(450);
    const box = () => ui.find<HTMLInputElement>('[aria-label="Address in Uganda"]');
    expect(box().value).toBe(PEOPLE);
    await ui.type('[aria-label="Address in Uganda"]', 'https://ug.zuku.example/{ref}', 'input', 400);
    expect([api['change'].mock.lastCall![0].url, api['change'].mock.lastCall![1], box().value]).toEqual([CODE, [{ address: 'https://ug.zuku.example/{ref}' }], 'https://ug.zuku.example/{ref}']);
    await ui.click('.btn.main');
    await ui.settle(5);
    expect(apply.mock.lastCall![0].body['url']).toBe('https://ug.zuku.example/${ref}');
  });
});

it('an address is shown with what changes in it', () => {
  expect(pieces(PEOPLE)).toEqual([{ text: 'https://api.zuku.example/c/', changes: false }, { text: '{ref}', changes: true }, { text: '?type=WATER', changes: false }]);
});
