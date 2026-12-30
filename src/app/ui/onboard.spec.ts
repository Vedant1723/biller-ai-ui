import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from '../core/api';
import { ApiError } from '../core/api-error';
import { Desk } from '../core/desk';
import { OnboardingRecord, Part, View } from '../core/models';
import { Nav } from '../core/nav';
import { differences, kindOf, Onboardings } from '../core/onboardings';
import { Partners } from '../core/partners';
import { Session } from '../core/session';
import { OnboardPage } from '../pages/onboard';
import { kindOfValue, typedAs } from './onboard-details';
import { ANSWERS } from './testing';

const made = (template: string, check = false) => ({ source: '{"a":1}', target: '{"b":1}', source_format: 'JSON' as const, target_format: 'JSON' as const, result: { template, warnings: [], mappings: [{ target_field: 'b', source_field: 'orderDetails.b', confidence: 1, reason: 'Nothing that we send is like it', check }] } });
const template = (name: string) => ({ flowName: `kilima-kilima-${name}-0`, httpMethod: 'POST', requestTemplate: 'T' });
const field = { name: 'b', label: 'Enter B', parentHierarchy: 'orderDetails.b', showExpression: 'true', visible: true, mandatory: true, fieldMin: null, fieldMax: 9 };
const api = (name: string, form = false) => ({ name, apiMappings: [{ url: `/${name}`, passthrough: { domain: 'https://kilima.example', apiUrl: '/pay', template: template(name) } }], ...(form ? { formMapping: { form: { fields: [field] } } } : {}) });
const record = (): OnboardingRecord => ({
  record: { name: 'Kilima', code: 'kilima', msisdn: null, status: 'DISABLED', sortOrder: 0, channels: ['selfcare'], customFlowSeq: null, apis: [api('ProcessTxn', true), api('TxnStatus')], account: [{ address: 'kilima', details: { nickName: null } }], route: { uri: 'https://kilima.example', predicates: [{ args: { pattern: '/x/kilima/**' } }], filters: [{ name: 'CircuitBreaker' }], metadata: { 'connect-timeout': '25000' } } },
  report: { complete: false, missing: [{ field: 'msisdn', why: 'The contract does not say it.' }], confirm: [{ field: 'code', why: 'It was made from the name.', value: 'kilima' }, { field: 'contract', why: 'In cents?' }], later: [], fromContract: [{ field: 'name', value: 'Kilima', said: 'Biller Name: Kilima' }], derived: [], defaults: [{ field: 'status', value: 'DISABLED' }], notUsed: [] },
  apis: [{ name: 'ProcessTxn', id: 'a', api: 'Pay', request: made('REQ', true), response: made('RES'), problems: {} }, { name: 'TxnStatus', id: 'b', api: 'Status', response: made('STA'), problems: {} }],
  leftOut: [{ id: 'c', api: 'Colours', why: 'None of our APIs does what it does.' }],
});
const operation = (id: string, name: string, preset: string | null, method = 'POST') => ({ id, name, method, url: 'https://kilima.example/pay', page: 1, preset, request: null, response: null, errorResponse: null, headers: [], warnings: [] });
const opened = (part: Part): View => ({ ...part, rows: part.direction === 'REQUEST' && part.template === 'REQ' ? [{ target_field: 'b', source_field: 'orderDetails.b', kind: 'field', value: '1', sample: '1', input: '1', reason: 'Nothing that we send is like it', confidence: 1, line: 1, check: true }] : [], checks: [], sources: [], test: { status: 'passed', error: '', output: '{}', note: '', made: false }, unreadable: '', completed: 0, said: [], not_sent: [], to_check: 0 }) as unknown as View;

let backend: Record<string, ReturnType<typeof vi.fn>>;
const answers = (more: Record<string, unknown> = {}) => ({
  ...ANSWERS, onboarding: async () => record(), onboardingRules: async () => ({ biller: { status: { kind: 'default', allowed: ['DISABLED', 'ENABLED'] } }, apiNames: { _: 'x', ReverseTxn: [] } }), presets: async () => [],
  document: async () => ({ partner: 'Kilima', filename: 'kilima.pdf', operations: [operation('a', 'Pay', 'ProcessTxn'), operation('b', 'Status', 'TxnStatus', 'GET'), operation('c', 'Colours', null)], warnings: [], domains: [{ label: 'UAT', url: 'https://kilima.example' }], settings: { 'Biller Name': 'Kilima' } }),
  open: async (part: Part) => opened(part), test: async (_: Part, inputs: unknown[]) => (inputs.length ? { inputs: [], runs: [{ id: 's', name: 'Sample', ok: true, status: 'passed', said: 'Works', output: '{}', error: '', url: '' }] } : { inputs: [{ id: 's', name: 'Sample', source: '{}', headers: {}, properties: {}, expect: {}, required: true }], runs: [] }), ...more,
});

async function start(more: Record<string, unknown> = {}, opco = 'KE') {
  TestBed.resetTestingModule();
  backend = Object.fromEntries(Object.entries(answers(more)).map(([name, answer]) => [name, vi.fn(answer as () => unknown)]));
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: backend }] });
  TestBed.inject(Session).signIn('B0000001');
  const desk = TestBed.inject(Desk);
  desk.status.set({ connected: true, writes: true, opcos: [{ code: 'KE', name: 'Kenya', currency: 'KES' }, { code: 'UG', name: 'Uganda', currency: 'UGX' }] });
  desk.opco.set(opco);
  const [partners, nav, onboardings] = [TestBed.inject(Partners), TestBed.inject(Nav), TestBed.inject(Onboardings)];
  await partners.read(new File(['x'], 'kilima.pdf'), true);
  const page = TestBed.createComponent(OnboardPage);
  document.body.append(page.nativeElement);
  const settle = async () => { for (let i = 0; i < 12; i++) { await new Promise((done) => setTimeout(done)); TestBed.inject(ApplicationRef).tick(); page.detectChanges(); } };
  await settle();
  const root = page.nativeElement as HTMLElement;
  const find = (selector: string, text = '') => [...root.querySelectorAll<HTMLElement>(selector)].find((e) => e.textContent!.includes(text));
  const click = async (selector: string, text = '') => { find(selector, text)!.click(); await settle(); };
  const type = async (selector: string, value: string) => { const box = root.querySelector<HTMLInputElement>(selector)!; box.value = value; box.dispatchEvent(new Event('change')); await settle(); };
  const asked = () => backend['onboarding'].mock.calls.at(-1)![0] as Parameters<Api['onboarding']>[0];
  return { root, find, click, type, settle, asked, nav, partners, onboardings, desk, id: partners.all()[0].id };
}
const verifyAll = async (ui: Awaited<ReturnType<typeof start>>) => {
  await ui.click('.next');
  await ui.click('.verify');
  await ui.click('.look .right');
  await ui.click('.verify');
};

describe('Partner Agent', () => {
  beforeEach(() => { localStorage.clear(); location.hash = ''; });
  afterEach(() => document.body.replaceChildren());

  it('goes to the contract after an upload, and waits for a country', async () => {
    const ui = await start({}, '');
    expect([ui.nav.page(), ui.root.querySelector<HTMLButtonElement>('.next')!.disabled, backend['onboarding'].mock.calls.length]).toEqual(['onboard', true, 0]);
    await ui.type('#ob-country', 'UG');
    expect([ui.asked().opco, ui.root.querySelector<HTMLButtonElement>('.next')!.disabled]).toEqual(['UG', false]);
    expect(ui.root.textContent).toContain('Biller Name');
  });

  it('asks about fields that are a guess before an API counts as verified, and sends what was verified', async () => {
    const ui = await start();
    await ui.click('.next');
    expect(ui.root.querySelectorAll('.apis > li')[1].textContent).not.toContain('Request Transformation'); // GET sends no message.
    await ui.click('.verify');
    expect([ui.find('.look')!.textContent, ui.asked().templates]).toEqual([expect.stringContaining('orderDetails.b'), {}]);
    await ui.click('.look .right');
    expect(Object.keys(ui.asked().templates)).toEqual(['a']);
    expect([ui.asked().templates['a'].request!.template, ui.asked().templates['a'].response!.template]).toEqual(['REQ', 'RES']);
    expect([ui.root.querySelectorAll('.apis > .yes').length, ui.root.querySelector<HTMLButtonElement>('.next')!.disabled]).toEqual([1, true]);
  });

  it('does not verify an API whose template fails its test', async () => {
    const ui = await start({ test: async (_: Part, inputs: unknown[]) => (inputs.length ? { inputs: [], runs: [{ id: 's', name: 'Sample', ok: false, status: 'failed', said: 'The input has no b.', output: '', error: '', url: '' }] } : { inputs: [{ id: 's', name: 'Sample', source: '{}', headers: {}, properties: {}, expect: {}, required: true }], runs: [] }) });
    await ui.click('.next');
    await ui.click('.verify');
    await ui.click('.look .right');
    expect([ui.find('.say.bad')!.textContent, ui.root.querySelectorAll('.yes').length]).toEqual([expect.stringContaining('The input has no b.'), 0]);
  });

  it('wants a template verified again after it was changed', async () => {
    const ui = await start();
    await verifyAll(ui);
    expect(ui.root.querySelector<HTMLButtonElement>('.next')!.disabled).toBe(false);
    const work = ui.onboardings.opened(ui.partners.find(ui.id)!, 'a')!;
    const { Works } = await import('../core/works');
    await TestBed.inject(Works).edit(work, 'request', { template: 'OTHER' });
    await ui.settle();
    expect([ui.onboardings.state(ui.partners.find(ui.id)!, 'a'), ui.root.querySelector<HTMLButtonElement>('.next')!.disabled]).toEqual(['changed', true]);
  });

  it('takes the other fields of the flow template along, and never a secret', async () => {
    const ui = await start();
    await verifyAll(ui);
    const { Works } = await import('../core/works');
    const works = TestBed.inject(Works);
    const work = ui.onboardings.opened(ui.partners.find(ui.id)!, 'a')!;
    expect([ui.onboardings.whose(work)!.id, work.flow, ui.asked().templates['a'].settings]).toEqual([ui.id, 'kilima-kilima-ProcessTxn-0', { httpMethod: 'POST' }]);
    works.patch(work.id, { flow: 'mine', settings: { serviceNames: ['ABPS'], headerTemplate: '' }, headers: { 'x-api-key': 'demo-key-not-real' } });
    await ui.settle();
    expect(ui.onboardings.state(ui.partners.find(ui.id)!, 'a')).toBe('changed');
    await ui.onboardings.verify(ui.id, ui.onboardings.made()[ui.id]!.apis[0]);
    expect(ui.asked().templates['a'].settings).toEqual({ flowName: 'mine', headerTemplate: '', httpMethod: 'POST', serviceNames: ['ABPS'] });
    expect(ui.desk.toast()!.text).toContain('secret');
  });

  it('opens a transformation on its page, and comes back from there', async () => {
    const ui = await start();
    await ui.click('.next');
    await ui.click('.side', 'Request');
    expect([ui.nav.page(), ui.root.querySelectorAll('app-onboard-template app-pane').length]).toEqual(['onboard', 1]);
    await ui.click('app-onboard-template [aria-pressed]', 'FreeMarker');
    expect(ui.find('app-onboard-template section[aria-label="FreeMarker editor"]')!.textContent).toContain('Valid');
    await ui.click('app-onboard-template .full');
    expect([ui.nav.page(), ui.nav.parts()[1]]).toEqual(['t', 'side']);
    const { WorkPage } = await import('../pages/work');
    const page = TestBed.createComponent(WorkPage);
    document.body.append(page.nativeElement);
    page.detectChanges();
    await ui.settle();
    page.detectChanges();
    const root = page.nativeElement as HTMLElement;
    expect([root.querySelector('.agent')!.getAttribute('href'), root.textContent!.includes('Save to Sculpt'), root.querySelector('[role=tab][aria-selected="true"]')!.textContent]).toEqual([`#/onboard/${ui.id}/apis`, false, expect.stringContaining('Request')]);
  });

  it('gives an API another name, and makes its templates again only for another kind', async () => {
    const ui = await start();
    await verifyAll(ui);
    await ui.onboardings.name(ui.id, 'a', 'ProcessTxnPull');
    expect([ui.asked().answers, Object.keys(ui.asked().templates)]).toEqual([{ 'api:a': 'ProcessTxnPull' }, ['a', 'b']]);
    await ui.onboardings.name(ui.id, 'a', 'LookupDetails');
    expect([ui.asked().answers, Object.keys(ui.asked().templates)]).toEqual([{ 'api:a': 'LookupDetails' }, ['b']]);
    await ui.type('select[aria-label="Onboard Colours as"]', 'ReverseTxn');
    expect(ui.asked().answers).toMatchObject({ 'api:c': 'ReverseTxn' });
  });

  it('asks for what is missing, and goes on when everything is answered and confirmed', async () => {
    let entered = false;
    const ui = await start({ onboarding: async ({ answers }: { answers: Record<string, unknown> }) => { const now = record(); if (answers['msisdn']) { entered = true; now.record['msisdn'] = answers['msisdn']; now.report.missing = []; } return now; } });
    await verifyAll(ui);
    await ui.click('.next');
    expect([ui.find('.todo .hold')!.textContent, ui.find('.notes', 'Ask the partner')!.textContent]).toEqual(['1 value is missing and 1 point has to be confirmed.', expect.stringContaining('In cents?')]);
    expect(ui.find('.field', 'MSISDN')!.querySelector('app-origin')!.textContent).toBe('Missing');
    await ui.type('#ob-msisdn', '100200');
    expect([entered, ui.root.querySelector<HTMLButtonElement>('.next')!.disabled]).toEqual([true, true]);
    const code = () => ui.root.querySelector('#ob-code')!.closest('.field')!;
    expect([code().querySelector('app-origin')!.textContent, code().textContent]).toEqual(['Worked out', expect.stringContaining('It was made from the name.')]);
    code().querySelector<HTMLInputElement>('.tick input')!.click();
    await ui.settle();
    expect([code().querySelector('app-origin')!.textContent, !!ui.root.querySelector('.todo')]).toEqual(['Confirmed', false]);
    await ui.click('.next');
    expect(ui.find('app-onboard-review')!.textContent).toContain('verified templates');
  });

  it('takes back what the backend refuses', async () => {
    const ui = await start({ onboarding: async ({ answers }: { answers: Record<string, unknown> }) => { if (answers['code']) throw new ApiError(422, 'This cannot be the code of a biller.'); return record(); } });
    await ui.onboardings.answer(ui.id, 'code', 'a b');
    expect([ui.onboardings.of(ui.partners.find(ui.id)!).answers, ui.desk.toast()!.text, ui.onboardings.problem()]).toEqual([{}, 'This cannot be the code of a biller.', '']);
  });

  it('changes a form field and the route in their places in the record', async () => {
    const ui = await start();
    await verifyAll(ui);
    await ui.click('.next');
    await ui.type('input[aria-label="Label of b"]', 'Your meter');
    const place = ['apis', 'ProcessTxn', 'formMapping', 'form', 'fields', 'b'];
    expect(ui.asked().changes).toEqual([{ path: [...place, 'label'], value: 'Your meter' }, { path: [...place, 'hint'], value: 'Your meter' }]);
    await ui.type('input[aria-label="Maximum of b"]', '');
    expect(ui.asked().changes.at(-1)).toEqual({ path: [...place, 'fieldMax'], value: null });
  });

  it('takes the country from the contract, and lets a person change it', async () => {
    const said = (country: unknown) => ({ document: async () => ({ ...(await answers()['document']()), country }) });
    let ui = await start(said({ code: 'UG', evidence: ['Its currency is UGX'], candidates: [] }));
    expect([ui.root.querySelector<HTMLSelectElement>('#ob-country')!.value, ui.asked().opco, ui.find('.what')!.textContent]).toEqual(['UG', 'UG', expect.stringMatching(/Contract.*Its currency is UGX\./s)]);
    await ui.type('#ob-country', 'KE');
    expect([ui.asked().opco, ui.find('app-origin')!.textContent]).toEqual(['KE', 'You']);
    localStorage.clear();
    document.body.replaceChildren();
    // Two that fit: nobody guesses, also not the one that someone works in.
    ui = await start(said({ code: null, evidence: [], candidates: [{ code: 'UG', why: ['Its currency is UGX'] }, { code: 'KE', why: ['It names Kenya once'] }] }));
    expect([ui.partners.all()[0].opco, backend['onboarding'].mock.calls.length, ui.root.querySelector<HTMLButtonElement>('.next')!.disabled]).toEqual(['', 0, true]);
    expect([ui.root.querySelector('optgroup')!.label, ui.find('.what')!.textContent]).toEqual(['Fits the contract', expect.stringContaining('Uganda: its currency is UGX. Kenya: it names Kenya once.')]);
    localStorage.clear();
    document.body.replaceChildren();
    ui = await start(said({ code: null, evidence: [], candidates: [] }));
    expect([ui.asked().opco, ui.find('app-origin')!.textContent]).toEqual(['KE', 'Your country']);
  });

  it('changes request and response as JSON in a window, with Save and Cancel', async () => {
    const ui = await start();
    await verifyAll(ui);
    await ui.click('.raw');
    const box = () => ui.root.querySelector<HTMLTextAreaElement>('app-onboard-config textarea')!;
    const write = async (text: string) => { box().value = text; box().dispatchEvent(new Event('input')); await ui.settle(); };
    const now = JSON.parse(box().value);
    expect([now.requestTemplate, now.responseTemplate, ui.root.querySelector<HTMLButtonElement>('.save')!.disabled]).toEqual(['REQ', 'RES', true]);
    await write('{"requestTemplate": ');
    expect([ui.find('app-onboard-config .bar')!.textContent, ui.root.querySelector<HTMLButtonElement>('.save')!.disabled]).toEqual([expect.stringContaining('Not valid yet'), true]);
    await write(JSON.stringify({ ...now, httpMethod: 'PUT' }));
    await ui.click('app-onboard-config button', 'Format');
    expect(box().value).toBe(JSON.stringify({ ...now, httpMethod: 'PUT' }, null, 2));
    // Closed without a decision, it is not lost.
    ui.root.querySelector<HTMLElement>('app-onboard-config [aria-label="Close"]')!.click();
    await ui.settle();
    expect(ui.find('.raw')!.textContent).toContain('Not saved');
    await ui.click('.raw');
    expect(JSON.parse(box().value).httpMethod).toBe('PUT');
    await ui.click('app-onboard-config button', 'Cancel');
    expect(ui.onboardings.state(ui.partners.find(ui.id)!, 'a')).toBe('yes');
    await ui.click('.raw');
    await write(JSON.stringify({ ...now, httpMethod: 'PUT' }));
    await ui.click('.save');
    expect([!!ui.root.querySelector('app-onboard-config'), ui.onboardings.state(ui.partners.find(ui.id)!, 'a')]).toEqual([false, 'changed']);
  });

  it('takes back what was changed in the window of a template', async () => {
    const ui = await start();
    await verifyAll(ui);
    await ui.click('.side', 'Request');
    await ui.click('app-onboard-template [aria-pressed]', 'FreeMarker');
    const { Works } = await import('../core/works');
    const work = () => ui.onboardings.opened(ui.partners.find(ui.id)!, 'a')!;
    await TestBed.inject(Works).edit(work(), 'request', { template: 'OTHER' });
    await ui.settle();
    expect(ui.onboardings.state(ui.partners.find(ui.id)!, 'a')).toBe('changed');
    await ui.click('app-onboard-template button', 'Undo my changes');
    expect([work().sides.request!.view.template, ui.onboardings.state(ui.partners.find(ui.id)!, 'a')]).toEqual(['REQ', 'yes']);
    await ui.click('app-onboard-template button', 'Done');
    expect(!!ui.root.querySelector('app-onboard-template')).toBe(false);
  });

  it('cannot be opened at a step that is not reached yet', async () => {
    const ui = await start();
    ui.nav.go('onboard', ui.id, 'review');
    await ui.settle();
    expect(ui.nav.parts()).toEqual([ui.id, 'apis']);
  });

  it('knows kinds of APIs, values and what was changed by hand', () => {
    expect(['ProcessTxnPull', 'ProcessTxn1', 'LookupDetails2', 'TxnStatusPull1'].map(kindOf)).toEqual(['ProcessTxn', 'ProcessTxn', 'LookupDetails', 'TxnStatus']);
    expect([typedAs('words', 'a, b,'), typedAs('number', ''), typedAs('text', ' '), typedAs('text', '{"a":1}'), typedAs('yes', 'false')]).toEqual([['a', 'b'], null, null, { a: 1 }, false]);
    expect([kindOfValue(true), kindOfValue('A', ['A']), kindOfValue([]), kindOfValue([{}]), kindOfValue({}), kindOfValue(null)]).toEqual(['yes', 'pick', 'words', 'json', 'json', 'text']);
    expect(differences({ a: 1, b: [{ c: 1 }, { c: 2 }], d: {} }, { a: 1, b: [{ c: 1 }, { c: 3 }], d: { x: 1 } })).toEqual([{ path: ['b', '1', 'c'], value: 3 }, { path: ['d'], value: { x: 1 } }]);
    expect([differences({ a: 1 }, { a: 1, z: 2 }), differences({ a: [1] }, { a: [1, 2] })]).toEqual([null, [{ path: ['a'], value: [1, 2] }]]);
  });
});
