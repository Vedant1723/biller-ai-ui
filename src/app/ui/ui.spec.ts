import { ApplicationRef, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Copy, CountryLearning, Draft, Found, Knowledge, LearningStatus, Past, Place, Room, Row, Status, View, Worth } from '../core/models';
import { Partners } from '../core/partners';
import { Records } from '../core/records';
import { Session } from '../core/session';
import { Works } from '../core/works';
import { Activity } from '../pages/activity';
import { AnswerPage } from '../pages/answer';
import { CreatePage } from '../pages/create';
import { Home } from '../pages/home';
import { KnowledgePage } from '../pages/knowledge';
import { LivePage } from '../pages/live';
import { PassesPage } from '../pages/passes';
import { RecordPage } from '../pages/record';
import { RoomPage } from '../pages/room';
import { WorkPage } from '../pages/work';
import { Box } from './box';
import { Code } from './code';
import { doesOf } from './form';
import { Learning } from './learning';
import { Mark } from './mark';
import { Replicate } from './replicate';
import { valueOf } from './rule';
import { slug } from './save';
import { WorthALook } from './worth';

const row = (target_field: string, more: Partial<Row> = {}): Row => ({ target_field, source_field: '', kind: 'field', value: '1', sample: '1', input: '1', reason: '', confidence: 1, line: 1, ...more });
const view = (more: Partial<View> = {}): View => ({
  direction: 'REQUEST', source_format: 'JSON', target_format: 'JSON', template: 'T', source: '{"a":"1"}', headers: {}, properties: {}, target: '{}', notes: {},
  rows: [row('ref', { source_field: 'txn.ref', same: true }), row('pay.phone', { source_field: 'payer.msisdn', format: 'phone:+250', format_label: 'starting with +250', choices: [{ value: 'phone:+250', label: 'starting with +250' }, { value: 'phone:0/250', label: 'starting with 0' }] })],
  checks: [], sources: [{ name: 'txn.ref', value: 'R-1', used: 1 }, { name: 'payer.msisdn', value: '0788', used: 1 }, { name: 'payer.name', value: 'Jane 30', used: 0 }],
  test: { status: 'passed', error: '', output: '{"ref":"R-1"}', note: '', made: false }, unreadable: '', completed: 0, said: [], not_sent: [], to_check: 0, ...more,
});
const status: Status = { connected: true, writes: true, opcos: [{ code: 'KE', name: 'Kenya', currency: 'KES' }, { code: 'UG', name: 'Uganda', currency: 'UGX' }] };

let api: Record<string, ReturnType<typeof vi.fn>>;
/** A part of the page with a backend that answers what a test says. */
async function show<T>(type: Type<T>, answers: Record<string, unknown> = {}, before: () => void = () => undefined, inputs: Record<string, unknown> | (() => Record<string, unknown>) = {}) {
  TestBed.resetTestingModule();
  api = Object.fromEntries(Object.entries({ find: async () => ({ items: [], loading: false, countries: [], problem: '' }), presets: async () => [], ...answers }).map(([name, answer]) => [name, vi.fn(answer as () => unknown)]));
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: api }] });
  TestBed.inject(Session).signIn('B0000001');
  const desk = TestBed.inject(Desk);
  desk.status.set(status);
  desk.online.set(true);
  before();
  const fixture = TestBed.createComponent(type);
  for (const [name, value] of Object.entries(typeof inputs === 'function' ? inputs() : inputs)) fixture.componentRef.setInput(name, value);
  document.body.append(fixture.nativeElement);
  const ui = helpers(fixture as ComponentFixture<unknown>);
  await ui.settle();
  return { ...ui, desk };
}
function helpers(fixture: ComponentFixture<unknown>) {
  const root = fixture.nativeElement as HTMLElement;
  const settle = async (ms = 0) => {
    for (let i = 0; i < 3; i++) {
      TestBed.inject(ApplicationRef).tick();
      fixture.detectChanges();
      await (vi.isFakeTimers() ? vi.advanceTimersByTimeAsync(i ? 0 : ms) : new Promise((done) => setTimeout(done, i ? 0 : ms)));
    }
    fixture.detectChanges();
  };
  /** What a person reads: the texts of all parts, one space apart. */
  const read = (element: Element) => {
    const [walker, parts] = [document.createTreeWalker(element, NodeFilter.SHOW_TEXT), [] as string[]];
    while (walker.nextNode()) parts.push(walker.currentNode.textContent!);
    return parts.join(' ').replace(/\s+/g, ' ').trim();
  };
  const text = (selector: string) => [...root.querySelectorAll(selector)].map(read);
  const find = (selector: string, words = '') => {
    const found = [...root.querySelectorAll<HTMLElement>(selector)].find((e) => (e.getAttribute('aria-label') ?? '').includes(words) || e.textContent!.replace(/\s+/g, ' ').includes(words));
    if (!found) throw new Error(`No ${selector} with “${words}” in: ${root.textContent!.replace(/\s+/g, ' ').slice(0, 600)}`);
    return found;
  };
  return {
    fixture, root, settle, text, find,
    click: async (selector: string, words = '') => (find(selector, words).click(), settle()),
    type: async (selector: string, value: string) => {
      const box = find(selector) as HTMLInputElement;
      box.value = value;
      box.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    },
    key: async (selector: string, key: string) => (find(selector).dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })), settle()),
  };
}
const work = (request: View, more = {}) => () => {
  const works = TestBed.inject(Works);
  works.all.set([]);
  const made = works.from({ kind: 'built', sides: { request }, preset: { id: 'ProcessTxn', name: 'Process transaction' } }, { opco: 'KE', ...more });
  works.add({ ...made, id: 'w1' });
  location.hash = '#/t/w1';
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};
beforeEach(() => {
  localStorage.clear();
  Element.prototype.scrollIntoView = () => undefined;
});
afterEach(() => (document.body.replaceChildren(), (location.hash = '')));

describe('the fields of a template', () => {
  it('show what is sent, where it comes from, and how it is written', async () => {
    const ui = await show(WorkPage, {}, work(view({ rows: [...view().rows, row('v', { kind: 'fixed', source_field: '=2.0', value: '2.0' }), row('at', { kind: 'now', source_field: '@now:yyyy' }), row('st', { kind: 'rule', rule_text: 'A when x is 1, otherwise B' }), row('t', { kind: 'text', source_field: '@text:Bill {txn.ref}' })] })));
    expect(ui.text('app-table .line')).toEqual(['ref 1 txn.ref', 'phone 1 payer.msisdn starting with +250', 'v 2.0 Always the same', 'at 1 The time it is sent', 'st 1 A when x is 1, otherwise B', 't 1 Bill {txn.ref}']);
    expect(ui.text('app-table h3')).toEqual(['pay']);
    expect(ui.root.querySelectorAll('app-table .value app-icon')).toHaveLength(1);
  });

  it('are changed with two clicks: the line, and what fills it', async () => {
    const change = async () => view({ said: ['pay.phone now comes from payer.name'] });
    const ui = await show(WorkPage, { change }, work(view()));
    await ui.click('app-table .line', 'phone');
    // What fills it now stands first, then every other field with its sample.
    expect(ui.text('app-field .opt')).toEqual(['payer.msisdn 0788', 'txn.ref R-1', 'payer.name Jane 30']);
    await ui.click('app-field .opt', 'payer.name');
    expect(api['change'].mock.calls[0].slice(1)).toEqual([[{ target: 'pay.phone', source: 'payer.name' }], '']);
    expect([ui.root.querySelector('app-field'), ui.desk.toast()!.text]).toEqual([null, 'pay.phone now comes from payer.name.']);
  });

  it('say why they are filled like that, when it was worked out', async () => {
    const rows = [row('ref', { source_field: 'txn.ref', reason: 'Learned from live templates and approvals', confidence: .934 }), row('phone', { source_field: 'payer.msisdn', reason: 'You approved this before' }), row('name', { source_field: 'payer.name', reason: 'In the template' })];
    const ui = await show(WorkPage, {}, work(view({ rows })));
    const said: string[][] = [];
    for (const { target_field } of rows) {
      await ui.click('app-table .line', target_field);
      said.push(ui.text('app-field .why'));
      await ui.click('app-table .line', target_field);
    }
    expect(said).toEqual([['Why Learned from live templates and approvals, 93% sure.'], ['Why You approved this before.'], []]);
  });
  it('take a fixed value that is typed, and offer fields that only hold it after that', async () => {
    const ui = await show(WorkPage, { change: async () => view() }, work(view()));
    await ui.click('app-table .line', 'ref');
    await ui.type('app-field input', '30');
    expect(ui.text('app-field .opt')).toEqual(['Always “30”', 'payer.name Jane 30']);
    await ui.type('app-field input', 'Bill {ref} for {payer.name}');
    expect(ui.text('app-field .opt')).toEqual(['The text “Bill {ref} for {payer.name}”']);
    await ui.key('app-field input', 'Enter');
    expect(api['change'].mock.calls[0][1]).toEqual([{ target: 'ref', source: '@text:Bill {txn.ref} for {payer.name}' }]);
  });

  it('are written another way, renamed, removed and made to depend on something in the same place', async () => {
    const ui = await show(WorkPage, { change: async () => view() }, work(view()));
    const asked = async (open: () => Promise<unknown>) => {
      await ui.click('app-table .line', 'phone');
      await open();
      return api['change'].mock.calls.at(-1)![1][0];
    };
    expect(await asked(() => ui.click('.ways button', 'starting with 0'))).toEqual({ target: 'pay.phone', format: 'phone:0/250' });
    expect(await asked(() => ui.click('.ways button', 'as it is'))).toEqual({ target: 'pay.phone', format: 'none' });
    expect(await asked(() => ui.click('app-field button', 'the time it is sent'))).toEqual({ target: 'pay.phone', source: '@now' });
    expect(await asked(() => ui.click('app-field footer button', 'Remove'))).toEqual({ target: 'pay.phone', remove: true });
    expect(await asked(async () => {
      await ui.click('app-field footer button', 'Rename');
      await ui.type('#field-name', 'mobile');
      await ui.click('app-field .btn.main');
    })).toEqual({ target: 'pay.phone', rename: 'mobile' });
    expect(await asked(async () => {
      await ui.click('app-field button', 'a condition');
      const field = ui.find('app-rule select', 'Field') as HTMLSelectElement;
      field.value = 'payer.name';
      field.dispatchEvent(new Event('change'));
      await ui.settle();
      await ui.type('app-rule input[aria-label="What is sent then"]', 'YES');
      await ui.type('app-rule input[aria-label="What is sent otherwise"]', 'NO');
      await ui.click('app-rule .btn.main');
    })).toEqual({ target: 'pay.phone', rule: { branches: [{ field: 'payer.name', operator: 'eq', value: 'Jane 30', then: 'YES' }], else: 'NO' } });
  });

  it('that need a look are settled with one click', async () => {
    const rows = [row('acct', { source_field: 'txn.ref', check: true, reason: 'Another field is the account already', suggestions: ['payer.name'] }), row('plan', { kind: 'fixed', source_field: '=GOLD', check: true, reason: 'Our request has nothing like it', ask: 'orderDetails.plan' })];
    const ui = await show(WorkPage, { change: async () => view() }, work(view({ rows, to_check: 2 })));
    expect(ui.text('.look')).toEqual(['Another field is the account already Keep it payer.name Jane 30', 'Our request has nothing like it Ask for it as orderDetails.plan Always “GOLD”']);
    expect(ui.text('.sides [role=tab]')[0]).toBe('Request 2 fields to look at');
    await ui.click('.look .chip', 'Ask for it');
    expect(api['change'].mock.calls[0][1]).toEqual([{ target: 'plan', ask: 'orderDetails.plan' }]);
  });

  it('that are open can all take their first suggestion with one click', async () => {
    const rows = [row('acct', { source_field: 'txn.ref', check: true }), row('st', { kind: 'rule', rule: { branches: [], else: 'NO' }, check: true }), row('plan', { kind: 'fixed', source_field: '=GOLD', check: true, ask: 'orderDetails.plan', suggestions: ['payer.name'] }), row('who', { kind: 'fixed', source_field: '=', check: true, suggestions: ['payer.name'] }), row('x', { kind: 'fixed', source_field: '=1', check: true }), row('ok')];
    const ui = await show(WorkPage, { change: async () => view({ said: ['a', 'b', 'c'] }) }, work(view({ rows, to_check: 5 })));
    await ui.click('.all .btn');
    // It is what the first button of each field does.
    expect(api['change'].mock.calls[0][1]).toEqual([{ target: 'acct', source: 'txn.ref' }, { target: 'st', rule: { branches: [], else: 'NO' } }, { target: 'plan', ask: 'orderDetails.plan' }, { target: 'who', source: 'payer.name' }, { target: 'x', source: '=1' }]);
    expect([ui.desk.toast()!.text, ui.root.querySelector('.all')]).toEqual(['3 fields are changed.', null]);
  });

  it('are found while someone types, and changed when they write a sentence', async () => {
    const question = { text: 'Which ref?', options: ['ref', 'pay.ref'], sentence: 'set {} to 1' };
    const ui = await show(WorkPage, { change: vi.fn().mockResolvedValueOnce({ question }).mockResolvedValue(view({ said: ['done'] })) }, work(view()));
    await ui.type('.say-it input', 'pho');
    expect(ui.text('app-table .line')).toHaveLength(1);
    await ui.type('.say-it input', 'set the ref to 1');
    expect(ui.text('app-table .line')).toHaveLength(2);
    (ui.find('.say-it') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await ui.settle();
    expect(ui.text('.ask')).toEqual(['Which ref? ref pay.ref']);
    await ui.click('.ask .btn', 'pay.ref');
    expect(api['change'].mock.calls.map((c) => c[2])).toEqual(['set the ref to 1', 'set pay.ref to 1']);
    expect((ui.find('.say-it input') as HTMLInputElement).value).toBe('');
  });

  it('that the partner has and the template does not send are one click away', async () => {
    const ui = await show(WorkPage, { change: async () => view({ rows: [...view().rows, row('email')] }) }, work(view({ not_sent: ['email'] })));
    await ui.click('.left .chip', 'email');
    expect(api['change'].mock.calls[0][1]).toEqual([{ add: 'email' }]);
    // And it is open, to choose something else.
    expect(ui.find('app-field').getAttribute('aria-label')).toBe('Change email');
  });
});

describe('the texts of a template', () => {
  it('are read again after a pause in typing, and what is typed meanwhile stays', async () => {
    vi.useFakeTimers();
    const open = async (part: View) => view({ template: part.template });
    const ui = await show(WorkPage, { open }, work(view()));
    await ui.click('app-pane [role=tab]', 'Template');
    await ui.type('app-pane textarea', 'T1');
    await ui.settle(300);
    await ui.type('app-pane textarea', 'T12');
    expect(api['open']).not.toHaveBeenCalled();
    await ui.settle(600);
    expect([api['open'].mock.calls.length, api['open'].mock.calls[0][0].template, (ui.find('app-pane textarea') as HTMLTextAreaElement).value]).toEqual([1, 'T12', 'T12']);
    vi.useRealTimers();
  });

  it('say which line is wrong', async () => {
    const ui = await show(WorkPage, {}, work(view({ template: 'a\nb\nc', test: { status: 'failed', error: 'Syntax error in template "x" in line 2, column 1:\nwhatever', output: '', note: '', made: false } })));
    expect(ui.text('.sides .state')[0]).toBe('Does not work yet');
    await ui.click('app-pane .link', 'Show line 2');
    expect(ui.text('app-code .numbers .mark')).toEqual(['2']);
  });

  it('that cannot be shown as a table are edited as code', async () => {
    const ui = await show(WorkPage, {}, work(view({ rows: [], unreadable: 'This template can only be changed in the code: it calls a library.' })));
    expect([ui.root.querySelector('app-table'), ui.text('.why')[0]]).toEqual([null, 'This template can only be changed in the code: it calls a library.']);
    expect(ui.find('app-pane [aria-selected=true]').textContent).toBe('Template');
  });

  it.each([
    ['REQUEST', '{"a": "${body.x?json_string}"}<#-- note --><#if x>', [['to', '"a"'], ['from', '${body.x?json_string}'], ['comment', '<#-- note -->'], ['logic', '<#if x>']]],
    ['RESPONSE', '<u:Ref>${body.y}</u:Ref>', [['to', '<u:Ref>'], ['from', '${body.y}'], ['to', '</u:Ref>']]],
  ])('have one colour for what is read and one for what is written: %s', async (direction, text, parts) => {
    const ui = await show(Code, {}, undefined, { text, direction });
    expect([...ui.root.querySelectorAll('code span')].filter((s) => s.className).map((s) => [s.className, s.textContent])).toEqual(parts);
    expect(ui.root.querySelector('pre')!.textContent!.trimEnd()).toBe(text);
  });
});

describe('saving', () => {
  const draft = (more: Partial<Draft> = {}): Draft => ({ action: 'update', kind: 'template', opco: 'KE', params: { id: 'acme-ke-Pay', tenantId: 'KE' }, body: {}, changes: [{ path: 'requestTemplate', before: 'a', after: 'b' }], fingerprint: 'f', missing: [], warnings: [], lines: { request: [{ kind: '-', text: 'old' }, { kind: '+', text: 'new' }] }, ...more });
  const pause = async (ui: { settle: (ms?: number) => Promise<void> }) => (await ui.settle(380), ui.settle());

  it('asks for the partner, and gives a new template its name', async () => {
    const draftTemplate = vi.fn(async (request: { partner?: string; name?: string }) => draft({ action: 'create', name: request.name || `${request.partner!.toLowerCase()}-ke-Pay`, lines: {} }));
    const ui = await show(WorkPage, { draftTemplate }, work(view(), { headers: { Authorization: '', 'X-Client': 'airtel' } }));
    await ui.click('.acts .btn.main');
    expect(ui.text('app-save footer .open')).toEqual(['Name the partner.']);
    await ui.type('#save-partner', 'Kilima');
    await ui.type('#save-url', 'https://kilima.example');
    await pause(ui);
    expect([draftTemplate.mock.calls.at(-1)![0], ui.text('.called b')]).toEqual([expect.objectContaining({ partner: 'Kilima', name: '', api: 'ProcessTxn', opco: 'KE' }), ['kilima-ke-Pay']]);
    // The key that was left out of the cURL command is asked for.
    expect(ui.text('app-save footer .open')).toEqual(['Fill in the header Authorization, or remove it.']);
    await ui.type('#save-headers', '{"X-Client": "airtel"}');
    await ui.click('.called .link');
    await ui.type('#save-name', 'my-own');
    await pause(ui);
    expect([draftTemplate.mock.calls.at(-1)![0], ui.text('app-save footer .open'), ui.text('app-save .btn.main')]).toEqual([expect.objectContaining({ name: 'my-own', partner: '' }), [], ['Save to Kenya']]);
  });

  it('offers the same change where the partner is live too, and saves it there only when someone chooses that', async () => {
    const places: Place[] = [
      { opco: 'UG', name: 'Uganda', flow: 'acme-ug-Pay', tenant: 'UG', state: 'ready', why: '', done: ['x'], draft: draft({ opco: 'UG', params: { id: 'acme-ug-Pay' } }) },
      { opco: 'RW', name: 'Rwanda', flow: 'acme-rw-Pay', tenant: 'RW', state: 'different', why: 'amt is different there: it is always 5.', done: [], draft: null }, { opco: 'TZ', name: 'Tanzania', flow: 'acme-tz-Pay', tenant: 'TZ', state: 'already', why: '', done: [], draft: null },
    ];
    const apply = vi.fn(async (sent: Draft) => (sent.opco === 'XX' ? Promise.reject(new Error('no')) : { kind: 'saved', reply: 'Updated.' }));
    const ui = await show(WorkPage, { draftTemplate: async () => draft(), elsewhere: async () => ({ places, unclear: [] }), apply }, work(view(), { live: { id: 'acme-ke-Pay' }, name: 'acme-ke-Pay' }));
    TestBed.inject(Works).all.update((all) => all.map((w) => ({ ...w, sides: { request: { ...w.sides.request!, first: 'before' } } })));
    await ui.settle();
    await ui.click('.acts .btn.main');
    await ui.settle();
    expect(ui.text('.places li')).toEqual(['Uganda acme-ug-Pay Look', 'Rwanda amt is different there: it is always 5.']);
    expect([ui.text('app-save .btn.main'), ui.root.querySelectorAll('.places input:checked').length, ui.root.querySelectorAll('.places input:disabled').length]).toEqual([['Save to Kenya'], 0, 1]);
    await ui.click('.places .link', 'What changes in Uganda');
    expect(ui.text('.places app-lines')).toEqual(['- old + new']);
    await ui.click('.places input');
    expect(ui.text('app-save .btn.main')).toEqual(['Save to Kenya and Uganda']);
    (ui.find('app-save form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await ui.settle();
    expect([apply.mock.calls.map((c) => c[0].opco), ui.desk.toast()!.text]).toEqual([['KE', 'UG'], 'Saved in Kenya and Uganda.']);
  });
});

describe('replicating a template', () => {
  const draft = (opco: string, more: Partial<Draft> = {}): Draft => ({ action: 'create', kind: 'template', opco, params: { id: `acme-${opco}`, tenantId: opco }, body: { flowName: `acme-${opco}`, url: 'https://a.example', headers: { Authorization: '••••••' } }, changes: [], fingerprint: '', missing: [], warnings: [], source: { opco: 'KE', id: 'acme-KE', tenantId: 'KE' }, ...more });
  const copy = (opco: string, more: Partial<Copy> = {}): Copy => ({ opco, name: opco === 'UG' ? 'Uganda' : 'Rwanda', flow: `acme-${opco}`, tenant: opco, state: 'new', why: '', url: 'https://a.example', method: 'POST', headers: { Authorization: '••••••' }, comes: { url: 'same', headers: [] }, changed: [{ before: 'KES', after: 'UGX', count: 1 }], doubts: [], says: [], lines: { request: [{ kind: '-', text: 'KES' }, { kind: '+', text: 'UGX' }] }, draft: draft(opco), ...more });
  const live = { live: { id: 'acme-KE', tenantId: 'KE' }, name: 'acme-KE', record: { headers: { Authorization: '••••••' } }, url: 'https://a.example' };
  async function open(places: (to: { opco: string; name?: string }[]) => Copy[], answers: Record<string, unknown> = {}, to: string[] = []) {
    const three = { ...status, opcos: [...status.opcos, { code: 'RW', name: 'Rwanda', currency: 'RWF' }] };
    const ui = await show(Replicate, { replicate: async (_: string, __: unknown, ___: unknown, wanted: { opco: string; name?: string }[]) => ({ there: [], near: ['UG'], places: places(wanted) }), apply: async (d: Draft) => ({ kind: 'saved', reply: '', params: d.params }), ...answers }, () => (work(view(), live)(), TestBed.inject(Desk).status.set(three)), () => ({ work: TestBed.inject(Works).all()[0], to }));
    return ui;
  }

  it('shows the template, where its partner is live, and prepares a country when it is chosen', async () => {
    const ui = await open((to) => to.map((t) => copy(t.opco)));
    expect(ui.text('.about')[0]).toContain('Live in Kenya Address POST https://a.example Request 2 fields, JSON to JSON Headers Authorization');
    expect([ui.text('.where p'), ui.text('.chip')]).toEqual([['The partner is live in Uganda already.'], ['Rwanda', 'Uganda', 'Kenya, with another name']]);
    await ui.click('.chip', 'Uganda');
    expect((ui.find('.place input.mono') as HTMLInputElement).value).toBe('acme-UG');
    expect(ui.text('.note')).toEqual(['The same as in Kenya. Change it if the partner has another one in Uganda.', 'Authorization: the key of Kenya is used. Put in another one under Headers if Uganda has its own.', 'Changed for Uganda: KES UGX']);
    await ui.click('.link', 'Look');
    expect(ui.text('app-lines')).toEqual(['- KES + UGX']);
  });
  it('saves every country with what was changed for it, and says so', async () => {
    const ui = await open((to) => to.map((t) => copy(t.opco)));
    await ui.click('.link', 'All countries');
    const [first] = ui.root.querySelectorAll<HTMLInputElement>('.pair input');
    first.value = 'https://rw.example/pay';
    first.dispatchEvent(new Event('input'));
    await ui.settle();
    expect(ui.text('.btn.main')).toEqual(['Replicate to Rwanda and Uganda']);
    await ui.click('.btn.main');
    const sent = api['apply'].mock.calls.map((c) => c[0] as Draft);
    expect(sent.map((d) => [d.opco, d.body['url'], d.source?.id])).toEqual([['RW', 'https://rw.example/pay', 'acme-KE'], ['UG', 'https://a.example', 'acme-KE']]);
    expect(TestBed.inject(Desk).toast()?.text).toBe('Replicated to Rwanda and Uganda.');
  });
  it('keeps one that failed in sight, and tries it again', async () => {
    let bad = true;
    const ui = await open((to) => to.map((t) => copy(t.opco)), { apply: async (d: Draft) => { if (d.opco === 'UG' && bad) throw new Error('Uganda did not answer.'); return { kind: 'saved', reply: '', params: d.params }; } });
    await ui.click('.link', 'All countries');
    await ui.click('.btn.main');
    expect([ui.text('.place .state'), ui.text('.place .say p')]).toEqual([['Saved', 'New there'], ['Uganda did not answer.']]);
    bad = false;
    await ui.click('.btn.main');
    expect(api['apply'].mock.calls.map((c) => (c[0] as Draft).opco)).toEqual(['RW', 'UG', 'UG']);
  });
  it('asks again when the name is changed, and does not save a name that is taken', async () => {
    const ui = await open((to) => to.map((t) => (t.name === 'free' ? copy(t.opco, { flow: 'free', draft: draft(t.opco) }) : copy(t.opco, { state: 'taken', why: 'Give this one another name.', draft: null }))));
    await ui.click('.chip', 'with another name');
    expect([ui.text('.place .state'), (ui.find('.btn.main') as HTMLButtonElement).disabled]).toEqual([['Give this one another name.'], true]);
    await ui.type('.place input.mono', 'free');
    await ui.settle(420);
    expect([ui.text('.place .state'), ui.text('.btn.main')]).toEqual([['New there'], ['Replicate to Kenya']]);
  });
  it('lets someone write a text differently where it still names the other country', async () => {
    const said = { text: 'Kenya Power bill', instead: 'Uganda Power bill' };
    const ui = await open((to) => to.map((t) => {
      const mine = (t as { texts?: Record<string, string> }).texts ?? {};
      return copy(t.opco, { says: mine[said.text] === undefined ? [said] : [], changed: [{ before: 'KES', after: 'UGX', count: 1 }, ...Object.entries(mine).map(([before, after]) => ({ before, after, count: 1 }))] });
    }), {}, ['UG']);
    expect(ui.text('.note').at(-1)).toBe('It still says “Kenya Power bill”. Change it');
    await ui.click('.note .link', 'Change it');
    const box = () => ui.find('.place input', 'Instead of “Kenya Power bill” in Uganda') as HTMLInputElement;
    expect(box().value).toBe('Uganda Power bill');
    box().value = 'Umeme bill';
    box().dispatchEvent(new Event('input'));
    await ui.settle(420);
    // It stays where it is while someone writes, and is not said twice.
    expect([api['replicate'].mock.calls.at(-1)![3], box().value, ui.text('.swaps')]).toEqual([[{ opco: 'UG', name: '', tenant: '', texts: { 'Kenya Power bill': 'Umeme bill' } }], 'Umeme bill', ['Changed for Uganda: KES UGX']]);
    await ui.click('.place .btn', 'Leave it');
    await ui.settle(420);
    expect([api['replicate'].mock.calls.at(-1)![3][0].texts, ui.text('.note').at(-1)]).toEqual([{}, 'It still says “Kenya Power bill”. Change it']);
  });
  it('replaces only the texts where it is live already, and leaves alone what is the same', async () => {
    const ui = await open((to) => to.map((t) => (t.opco === 'UG' ? copy('UG', { state: 'there', comes: { url: 'live' }, draft: draft('UG', { action: 'update' }) }) : copy('RW', { state: 'same', lines: {}, draft: null }))), {}, ['UG', 'RW']);
    expect(ui.text('.place .state')).toEqual(['Live there already. Its request template is replaced', 'The same is live there already']);
    expect(ui.root.querySelectorAll('.place .row').length).toBe(1);
    await ui.click('.btn.main', 'Replicate to Uganda');
    expect(api['apply']).toHaveBeenCalledTimes(1);
  });
  it('takes the other templates of the partner along, and never replaces one that is live without being told', async () => {
    const [mine, lookup] = [(to: { opco: string }[]) => to.map((t) => copy(t.opco)), (to: { opco: string }[]) => to.map((t) => (t.opco === 'UG' ? copy('UG', { flow: 'acme-ug-Lookup', state: 'there', comes: { url: 'live' }, draft: draft('UG', { action: 'update' }) }) : copy('RW', { flow: 'acme-rw-Lookup' })))];
    const replicate = async (_: string, params: { id: string }, __: unknown, to: { opco: string }[]) => ({ there: [], near: ['UG'], what: 'Process transaction', along: [{ flow: 'acme-ke-Lookup', tenant: 'KE', name: 'Customer details' }], places: params.id === 'acme-ke-Lookup' ? lookup(to) : mine(to) });
    const ui = await open(() => [], { replicate }, ['RW']);
    expect([ui.text('.place h3'), ui.text('.what'), ui.text('.btn.main')]).toEqual([['Rwanda'], [], ['Replicate to Rwanda']]);
    await ui.click('.chip', 'Customer details');
    expect([ui.text('.what'), ui.text('.btn.main')]).toEqual([['Process transaction', 'Customer details'], ['Replicate 2 templates to Rwanda']]);
    // One call for each template, with only its new countries.
    await ui.click('.chip', 'Uganda');
    expect(api['replicate'].mock.calls.slice(-2).map((c) => [c[1].id, c[3].map((t: { opco: string }) => t.opco)])).toEqual([['acme-KE', ['UG']], ['acme-ke-Lookup', ['UG']]]);
    expect([ui.text('.place .state'), ui.text('.btn.main')]).toEqual([['New there', 'New there', 'New there', 'Live there already, and stays as it is'], ['Replicate 3 templates to Rwanda and Uganda']]);
    await ui.click('.place .link', 'Replace it');
    expect(ui.text('.btn.main')).toEqual(['Replicate 4 templates to Rwanda and Uganda']);
    await ui.click('.place .ico', 'Leave out Uganda, Customer details');
    await ui.click('.btn.main');
    expect(api['apply'].mock.calls.map((c) => (c[0] as Draft).opco)).toEqual(['RW', 'RW', 'UG']);
    expect(TestBed.inject(Desk).toast()?.text).toBe('Replicated 3 templates to Rwanda and Uganda.');
  });
  it('shows only the names when there are many countries', async () => {
    const ui = await open((to) => to.map((t) => copy(t.opco)), {}, ['UG', 'RW']);
    await ui.click('.chip', 'with another name');
    expect([ui.text('.place .name').length, ui.root.querySelectorAll('.place input').length]).toEqual([3, 0]);
    await ui.click('.place .link', 'Edit');
    expect(ui.root.querySelectorAll('.place .pair input').length).toBe(1);
  });
});

describe('where saving is switched off', () => {
  const note = 'Saving is switched off in this environment. The setting ESB_ALLOW_WRITES switches it on.';
  const off = (before: () => void) => () => (before(), TestBed.inject(Desk).status.set({ ...status, writes: false }));
  const draft = { action: 'create', kind: 'template', opco: 'KE', name: 'acme-ke-Pay', params: {}, body: {}, changes: [{ path: 'x', before: 1, after: 2 }], fingerprint: '', missing: [], warnings: [], lines: {} };
  const disabled = (ui: { find: (s: string) => HTMLElement }, selector: string) => (ui.find(selector) as HTMLButtonElement).disabled;

  it('a template says so before anybody fills in the rest', async () => {
    const ui = await show(WorkPage, { draftTemplate: async () => draft }, off(work(view(), { who: 'Acme', url: 'https://acme.example' })));
    await ui.click('.acts .btn.main');
    expect(ui.text('app-save .say')).toEqual([note + ' You can download the template from the menu.']);
    await ui.settle(380);
    expect([ui.text('.called b'), disabled(ui, 'app-save .btn.main')]).toEqual([['acme-ke-Pay'], true]);
  });
  it('a replication can be looked at, and its button does not pretend to do something', async () => {
    const copy = { opco: 'UG', name: 'Uganda', flow: 'acme-ug', tenant: 'UG', state: 'new', why: '', url: 'https://a.example', method: 'POST', headers: {}, comes: { url: 'same', headers: [] }, changed: [], doubts: [], says: [], lines: {}, draft };
    const apply = vi.fn();
    const ui = await show(Replicate, { replicate: async () => ({ there: [], near: [], places: [copy] }), apply }, off(work(view(), { live: { id: 'acme-ke' }, name: 'acme-ke' })), () => ({ work: TestBed.inject(Works).all()[0], to: ['UG'] }));
    await ui.settle();
    expect([ui.text('.say'), ui.text('.btn.main'), disabled(ui, '.btn.main')]).toEqual([[note], ['Replicate to Uganda'], true]);
    (ui.find('form') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await ui.settle();
    expect(apply).not.toHaveBeenCalled();
  });
  it('a new record says so at the top, and its review shows what would be sent', async () => {
    const create = async (kind: string, opco: string, values: object) => ({ ...draft, kind, opco, body: { code: '', name: '', routeId: '', ...values }, params: { id: 'acme' } });
    const ui = await show(RecordPage, { create, choices: async () => ({ categories: [], codes: [], routes: [], habit: { pattern: '{partner}', case: 'lower', join: '-', of: 0 }, loading: false, problem: '' }) }, off(() => ((location.hash = '#/new/biller/KE'), window.dispatchEvent(new HashChangeEvent('hashchange')))));
    expect(ui.text('app-form .say')).toEqual([note]);
    await ui.type('#new-name', 'Acme');
    await ui.click('[role=radio]', 'Later');
    await ui.click('app-form .btn.main');
    await ui.settle();
    expect([ui.text('app-review .say')[0], disabled(ui, 'app-review .btn.main')]).toEqual([note, true]);
  });
  it('it is noticed without loading the page again, once it is switched on', async () => {
    let writes = false;
    const ui = await show(Home, { status: async () => ({ ...status, writes }), ready: async () => ({ online: true, level: 9 }), worth: async () => ({ kinds: [], items: [], checked: 0 }) }, off(() => undefined));
    const before = ui.desk.status();
    await ui.desk.refresh();
    expect([ui.desk.locked(), ui.desk.status() !== before || api['status'].mock.calls.length]).toEqual([true, 1]);
    writes = true;
    await ui.desk.refresh();
    await ui.desk.refresh();
    expect([ui.desk.locked(), api['status'].mock.calls.length]).toEqual([false, 2]);
  });
});

describe('the control room', () => {
  const room: Room = {
    apis: [{ id: 'LookupDetails', name: 'Customer details' }, { id: 'ProcessTxn', name: 'Process transaction' }], countries: [{ opco: 'KE', templates: 3, partners: 2, look: 1 }, { opco: 'UG', templates: 1, partners: 1, look: 0 }],
    rows: [{ id: 'acme', name: 'Acme', templates: 3, at: { KE: '12', UG: '1-' } }, { id: 'zed-tv', name: 'Zed TV', templates: 1, at: { KE: '-0' } }], templates: 4, look: 1, nameless: 2, read_at: new Date().toISOString(), read: true, before: 0, running: false,
    changes: [{ id: 5, at: new Date().toISOString(), by: 'B0000009', agent: 'Route agent', summary: 'Updated route “acme” in Kenya', ok: true, back: true, kind: 'route', opco: 'KE', params: { id: 'acme' } }],
  };
  const open = (more: Partial<Room> = {}) => show(RoomPage, { room: async () => ({ ...room, ...more }) });

  it('shows every partner in every country, one lamp for each API', async () => {
    const ui = await open();
    expect(ui.text('header p')).toEqual(['4 live templates of 2 partners in 2 countries , 1 worth a look . Read just now.']);
    expect(ui.text('thead th')).toEqual(['Partner', 'Kenya 3', 'Uganda 1']);
    expect([...ui.root.querySelectorAll('tbody td')].map((td) => [...td.querySelectorAll('i')].map((i) => i.className).join(' '))).toEqual(['on look', 'on ', ' off', '']);
    expect(ui.text('td .tip')).toEqual(['Acme in Kenya: Customer details. Process transaction, worth a look', 'Acme in Uganda: Customer details', 'Zed TV in Kenya: Process transaction, switched off', 'Zed TV is not live in Uganda. Click to put it there']);
    expect(ui.text('.small')[0]).toContain('2 more templates have a name that does not say whose they are');
  });
  it('leads to the partner, and to putting it where it is missing', async () => {
    const ui = await open();
    ui.find('td[data-to="acme/KE"]').click();
    expect(location.hash).toBe('#/live/acme');
    ui.find('td[data-to="zed-tv/UG"] .tip').click();
    expect(location.hash).toBe('#/live/zed-tv/UG');
  });
  it('finds a partner, and shows those of one country', async () => {
    const ui = await open();
    await ui.type('input', 'tv zed');
    expect(ui.text('tbody th')).toEqual(['Zed TV']);
    await ui.type('input', 'nobody');
    expect(ui.text('tbody')).toEqual(['No partner is called “nobody”.']);
    await ui.type('input', '');
    await ui.click('thead button', 'Uganda');
    expect([ui.desk.opco(), ui.text('tbody th')]).toEqual(['UG', ['Acme']]);
    await ui.click('thead button', 'Uganda');
    expect(ui.desk.opco()).toBe('');
  });
  it('says who changed what last, and opens it', async () => {
    const ui = await open();
    expect(ui.text('.changes li')).toEqual(['Updated route “acme” in Kenya B0000009 just now']);
    await ui.click('.changes button');
    expect(location.hash).toBe('#/route/KE/acme');
  });
  it('is not slowed down by hundreds of partners', async () => {
    const ui = await open({ rows: Array.from({ length: 700 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, templates: 1, at: { KE: '1-' } })) });
    expect(ui.root.querySelectorAll('tbody tr').length).toBe(60);
    await ui.click('.btn', '640 more partners');
    expect(ui.root.querySelectorAll('tbody tr').length).toBe(300);
  });
  it('fills by itself while the live templates are being read', async () => {
    vi.useFakeTimers();
    try {
      let read = 0;
      const ui = await show(RoomPage, { room: async () => ({ ...room, ...(read++ ? {} : { rows: [], countries: [], templates: 0, read: false, running: true, changes: [] }) }) });
      expect([ui.text('app-teach p'), ui.text('table')]).toEqual([['It is reading the live templates.'], []]);
      await ui.settle(4100);
      expect(ui.text('tbody th')).toEqual(['Acme', 'Zed TV']);
      await ui.settle(9000);
      expect(api['room']).toHaveBeenCalledTimes(2);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('the history of a record', () => {
  const at = (hash: string) => () => ((location.hash = hash), window.dispatchEvent(new HashChangeEvent('hashchange')));
  const past = (id: number, more: Partial<Past> = {}): Past => ({ id, at: '2026-12-23T04:00:00Z', by: 'B0000009', agent: 'Sculpt agent', summary: 'Updated', ok: true, back: true, action: 'update', kind: 'template', opco: 'KE', params: { id: 'acme-ke', tenantId: 'KE' }, changes: [], ...more });
  const live = { live: { id: 'acme-ke', tenantId: 'KE' }, name: 'acme-ke', record: { url: 'https://now.example', httpMethod: 'POST' } };

  it('says who changed a template and how, and brings an earlier version back as a change that is not saved', async () => {
    const changes = async () => [past(2, { lines: { request: [{ kind: '-', text: 'T' }, { kind: '+', text: 'NEW' }] }, changes: [{ path: 'url', before: 'https://then.example', after: 'https://now.example' }] }), past(1, { action: 'create', back: false })];
    const back = async () => ({ kind: 'template', opco: 'KE', params: { id: 'acme-ke', tenantId: 'KE' }, record: { requestTemplate: 'OLD', url: 'https://then.example', httpMethod: 'POST' } });
    const ui = await show(WorkPage, { changes, back, open: async (part: View) => ({ ...view(), template: part.template }), draftTemplate: async () => ({ changes: [{ path: 'url' }], missing: [], warnings: [], lines: {} }), elsewhere: async () => ({ places: [] }) }, work(view(), live));
    await ui.click('.more .ico');
    await ui.click('.more .opt', 'History');
    await ui.settle();
    expect(api['changes']).toHaveBeenCalledWith('template', 'KE', { id: 'acme-ke', tenantId: 'KE' });
    expect([ui.text('app-history app-lines'), ui.text('app-history dd'), ui.text('app-history .who'), ui.text('app-history .head .btn').length]).toEqual([['- T + NEW'], ['https://then.example https://now.example'], ['B0000009', 'B0000009'], 1]);
    await ui.click('app-history .head .btn');
    await ui.settle();
    const now = TestBed.inject(Works).current()!;
    expect([now.sides.request!.view.template, now.sides.request!.past.length, now.settings, TestBed.inject(Works).dirty(now), ui.text('.acts .main')]).toEqual(['OLD', 1, { url: 'https://then.example', httpMethod: 'POST' }, true, ['Save to Sculpt']]);
    // The address of then is in the last look before it is saved.
    await ui.click('.acts .main');
    await ui.settle(380);
    expect([(ui.find('#save-url') as HTMLInputElement).value, api['draftTemplate'].mock.calls.at(-1)![0].values.url]).toEqual(['https://then.example', 'https://then.example']);
  });
  it('a record gets its earlier values as changes that wait to be saved, also from the list of what someone saved', async () => {
    const record = { routeId: 'acme', uri: 'https://now.example', active: true };
    const answers = { read: async () => ({ kind: 'record', agent: 'route', record }), back: async () => ({ kind: 'route', opco: 'KE', params: { id: 'acme' }, record: { ...record, uri: 'https://then.example' } }), changes: async () => [past(7, { kind: 'route', params: { id: 'acme' }, changes: [{ path: 'uri', before: 'https://then.example', after: 'https://now.example' }] })], history: async () => [past(7, { kind: 'route', params: { id: 'acme' } })] };
    const ui = await show(RecordPage, answers, at('#/route/KE/acme'));
    await ui.click('header .btn', 'History');
    await ui.settle();
    await ui.click('app-history .head .btn', 'Go back');
    await ui.settle();
    expect([ui.text('.bar p'), ui.root.querySelector('app-history'), ui.desk.toast()!.text]).toEqual([['1 change is not saved'], null, 'This is how it was. It is so again once you save it.']);

    const list = await show(Activity, answers, at('#/activity'));
    await list.click('.do .btn', 'Go back to before this');
    await list.settle();
    expect([location.hash, TestBed.inject(Records).edits()]).toEqual(['#/route/KE/acme', 1]);
  });
  it('says so when nothing was changed from here', async () => {
    const ui = await show(WorkPage, { changes: async () => [] }, work(view(), live));
    await ui.click('.more .ico');
    await ui.click('.more .opt', 'History');
    await ui.settle();
    expect(ui.text('app-history .body')[0]).toContain('Nothing was changed from here yet');
  });
});

describe('the logo', () => {
  const served = (config: object) => vi.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(JSON.stringify(config)));
  afterEach(() => void vi.restoreAllMocks());

  it('is the one of the organisation when config.json names it, and ours when the file is missing', async () => {
    served({ logo: ' brand/logo.svg ' });
    const ui = await show(Mark);
    expect(ui.find('img').getAttribute('src')).toBe('brand/logo.svg');
    ui.find('img').dispatchEvent(new Event('error'));
    await ui.settle();
    expect([ui.root.querySelector('img'), !!ui.root.querySelector('svg')]).toEqual([null, true]);
  });
  it('is ours without one', async () => {
    served({ apiBase: '/x' });
    expect(!!(await show(Mark)).root.querySelector('svg')).toBe(true);
  });
});

describe('what is worth a look', () => {
  const item = (flow: string, more = {}) => ({ opco: 'KE', flow, tenant: 'KE', side: 'request' as const, field: '', ...more });
  const worth: Worth = { templates: 11, serious: 4, first: 4, better: 7, live: { templates: 80, partners: 12, countries: 2 }, read: true, kinds: [
    { kind: 'broken', title: 'Cannot run', why: 'FreeMarker stops.', serious: true, count: 3, items: [item('a-1', { line: 6 }), item('a-2', { line: 1 }), item('a-3', { line: 2 })] },
    { kind: 'typo', title: 'Field name with a typo', why: 'A letter is different.', serious: true, count: 1, items: [item('b-1', { opco: 'UG', field: 'order.acount', like: 'order.account' })] },
    { kind: 'secret', title: 'A key in the template', why: 'Everyone can read it.', serious: false, count: 7, items: Array.from({ length: 7 }, (_, i) => item('c-' + i, { field: '{urn:x}Pay.{urn:x}apiKey' })) }] };

  it('stands on the start page, one of each kind first, and opens the template', async () => {
    const live = vi.fn(async () => ({ kind: 'live', sides: {} }));
    const ui = await show(Home, { worth: async () => worth, live });
    expect(ui.text('.list li')).toEqual(['a-1 Kenya Cannot run', 'b-1 Uganda Field name with a typo', 'a-2 Kenya Cannot run', 'a-3 Kenya Cannot run']);
    expect(ui.text('.room')).toEqual(['80 live templates of 12 partners in 2 countries']);
    await ui.click('.list button', 'b-1');
    expect(live).toHaveBeenCalledWith('UG', 'b-1', 'KE');
  });

  it('is listed by kind, for the country someone works in', async () => {
    const ui = await show(WorthALook, { worth: async () => worth });
    expect(ui.text('h2')).toEqual(['Cannot run 3', 'Field name with a typo 1', 'These work, and could be safer', 'A key in the template 7']);
    expect(ui.text('.sum')).toEqual(['4 of 80 live templates have a mistake that is worth fixing first. 7 more work and could be safer. Open one to see it and put it right. Nothing is saved until you save it.']);
    expect(ui.text('li').slice(0, 4)).toEqual(['a-1 Line 6 of the request template Kenya', 'a-2 Line 1 of the request template Kenya', 'a-3 Line 2 of the request template Kenya', 'b-1 order.acount, probably order.account Uganda']);
    expect(ui.text('li')).toHaveLength(9);
    await ui.click('.btn', 'Show all 7');
    expect([ui.text('li').length, ui.text('li').at(-1)]).toEqual([11, 'c-6 apiKey in the request Kenya']);
    ui.desk.choose('UG');
    await ui.settle();
    expect(api['worth'].mock.calls.map((c) => c[0])).toEqual(['', 'UG']);
  });

  it('is said when nothing was read or nothing was found', async () => {
    expect((await show(WorthALook, { worth: async () => ({ kinds: [], templates: 0, serious: 0, read: false }) })).root.textContent).toContain('has not read the live templates yet');
    expect((await show(WorthALook, { worth: async () => ({ kinds: [], templates: 0, serious: 0, read: true }) })).root.textContent).toContain('Nothing stands out');
  });
  it('says so when an earlier version read the templates, and one click reads them again', async () => {
    const learn = vi.fn(async () => ({}));
    const found = { kinds: [], templates: 0, serious: 0, read: true, before: 235 };
    const look = await show(WorthALook, { worth: async () => found, learn });
    expect(look.root.textContent).not.toContain('Nothing stands out');
    const ui = await show(Home, { worth: async () => found, learn });
    expect(ui.root.textContent).toContain('This version learns more from the live templates');
    (ui.root.querySelector('app-teach button') as HTMLElement).click();
    await ui.fixture.whenStable();
    expect(learn).toHaveBeenCalledTimes(1);
    expect(location.hash).toBe('#/knowledge/templates');
    const busy = await show(Home, { worth: async () => ({ ...found, running: true }), learn });
    (busy.root.querySelector('app-teach button') as HTMLElement).click();
    expect(learn).toHaveBeenCalledTimes(1);
    expect((await show(Home, { worth: async () => ({ ...found, before: 0 }), learn })).root.querySelector('app-teach .say')).toBeNull();
  });

  it('comes with an example for someone who has nothing to paste yet', async () => {
    const build = vi.fn(async () => ({ kind: 'built', sides: { request: view() }, url: 'https://api.kilima.example/pay' }));
    const ui = await show(Home, { worth: async () => ({ kinds: [], templates: 0, serious: 0, read: true }), build });
    await ui.click('.btn', 'Try it with an example');
    expect([build.mock.calls.length, TestBed.inject(Works).all()[0].name, ui.root.querySelector('.ask > .btn')]).toEqual([1, 'Kilima', null]);
  });
});

describe('what it knows', () => {
  const names = (...all: string[]) => all.map((name, i) => ({ name, uses: 9 - i, partners: 2 }));
  const known: Knowledge = { approved: 3, names: 5, learned: { templates: 365, patterns: 232, fields: 499, updated_at: '', check: { tested: 170, correct: 170, correct_by_name_only: 159 } },
    glossary: [{ field: 'payer.msisdn', side: 'request', uses: 40, names: names('phone', 'mobileNo') }, { field: 'txn.ref', side: 'request', uses: 60, names: names('reference', 'requestId') }, { field: 'status', side: 'response', uses: 20, names: names('state') }] };

  it('is said in numbers, and listed by our fields, the most used first', async () => {
    const ui = await show(KnowledgePage, { knowledge: async () => known });
    expect(ui.text('.sum')[0]).toContain('It knows 5 names that partners use for 3 of our fields, from 365 live templates and 3 saved or approved mappings .');
    expect(ui.text('.words b')).toEqual(['ref', 'msisdn']);
    await ui.type('.find input', 'mobile');
    expect(ui.text('.words li')).toEqual(['msisdn payer mobileNo 8']);
  });
  it('can be tried with a name', async () => {
    const ui = await show(KnowledgePage, { knowledge: async () => known, tryName: async () => ({ field: 'payer.msisdn', confidence: 0.93, reason: 'Learned from live templates', others: ['payer.name'] }) });
    await ui.type('#try', 'custMobNo');
    await new Promise((done) => setTimeout(done, 220));
    await ui.settle();
    expect(api['tryName']).toHaveBeenCalledWith('custMobNo', 'request');
    expect(ui.text('.guess')[0]).toContain('It is filled from payer.msisdn . Learned from live templates, 93% sure.');
  });
  it('does not claim to know anything before the templates were read, or while it puts together what was read', async () => {
    const [nothing, soon] = [{ ...known, learned: null, glossary: [], names: 0 }, { ...known, glossary: [], names: 0 }];
    expect((await show(KnowledgePage, { knowledge: async () => nothing })).text('.sum')[0]).toContain('It has not read the live templates yet.');
    expect((await show(KnowledgePage, { knowledge: async () => soon })).text('.sum')[0]).toBe('It is putting together what was read. Look again in a moment.');
  });
});

describe('a comparison', () => {
  it('leaves out what is different in every country, unless someone asks for it', async () => {
    const ui = await show(AnswerPage, {}, () => TestBed.inject(Records).said.set({ you: 'compare', answer: { kind: 'compare', reply: '1 difference.', opcos: ['KE', 'UG'], changes: [{ path: 'retryAllowed', before: true, after: false }], usual: [{ path: 'defaultCurrency', before: 'KES', after: 'UGX' }] } }));
    expect(ui.text('tbody tr')).toHaveLength(1);
    await ui.click('.link', 'Show what is different');
    expect(ui.text('tbody tr')).toHaveLength(2);
  });
});

describe('the one box', () => {
  const found: Found[] = [{ kind: 'biller', id: 'acme-ke', name: 'Acme', opco: 'KE', detail: 'WATER' }, { kind: 'template', id: 'acme-ke-Pay', name: 'acme-ke-Pay', opco: 'KE', detail: '', tenantId: 'KE' }];
  const paste = (ui: { find: (s: string) => HTMLElement }, text: string) => {
    const event = new Event('paste', { bubbles: true, cancelable: true });
    Object.assign(event, { clipboardData: { getData: () => text, files: [] } });
    ui.find('textarea').dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('looks while someone types, and Enter opens the first', async () => {
    const live = vi.fn();
    const ui = await show(Box, { find: async () => ({ items: found, loading: false, countries: [], problem: '' }) }, () => vi.spyOn(TestBed.inject(Records), 'go').mockImplementation(live));
    await ui.type('textarea', 'acme');
    await ui.settle(160);
    expect(ui.text('.opt')).toEqual(['Acme WATER, acme-ke Kenya', 'acme-ke-Pay Kenya']);
    await ui.key('textarea', 'ArrowDown');
    await ui.key('textarea', 'Enter');
    expect(live).toHaveBeenCalledWith('template', 'KE', { id: 'acme-ke-Pay', tenantId: 'KE' });
    expect((ui.find('textarea') as HTMLTextAreaElement).value).toBe('');
  });

  it('puts what someone wants done before what was found', async () => {
    const ui = await show(Box, { find: async () => ({ items: found, loading: false, countries: [], problem: '' }) });
    await ui.type('textarea', 'disable acme');
    await ui.settle(160);
    expect(ui.text('.opt')[0]).toBe('disable acme');
    const ask = vi.spyOn(TestBed.inject(Records), 'ask').mockResolvedValue(undefined);
    await ui.key('textarea', 'Enter');
    expect(ask).toHaveBeenCalledWith('disable acme');
  });

  it('builds from a paste without another key, and leaves a pasted name for the search', async () => {
    const begin = vi.fn(async () => ({ kind: 'built' }));
    const ui = await show(Box, {}, () => vi.spyOn(TestBed.inject(Works), 'begin').mockImplementation(begin as never));
    expect(paste(ui, '{"a": 1}')).toBe(true);
    await ui.settle();
    expect(begin).toHaveBeenCalledWith('{"a": 1}');
    expect(paste(ui, 'acme-ke')).toBe(false);
  });

  it('gives a sample file to the builder and everything else to the document reader', async () => {
    const ui = await show(Box);
    const [begin, read] = [vi.spyOn(TestBed.inject(Works), 'begin').mockResolvedValue({ kind: 'built' }), vi.spyOn(TestBed.inject(Partners), 'read').mockResolvedValue(undefined)];
    const box = ui.fixture.componentInstance as Box;
    const file = (name: string, text: string) => [Object.assign(new File([text], name), { text: async () => text })] as unknown as FileList;
    box.files(file('sample.json', '{"a": 1}'));
    await ui.settle(5);
    box.files(file('api.pdf', '%PDF'));
    await ui.settle(5);
    expect([begin.mock.calls.map((c) => c[0]), read.mock.calls.map((c) => c[0].name)]).toEqual([['{"a": 1}'], ['api.pdf']]);
  });

  it('says so when a typing error was corrected, and when there is nothing', async () => {
    const ui = await show(Box, { find: vi.fn().mockResolvedValueOnce({ items: found, loading: false, countries: [], problem: '', meant: 'acme' }).mockResolvedValue({ items: [], loading: false, countries: [], problem: '' }) });
    await ui.type('textarea', 'acem');
    await ui.settle(160);
    expect(ui.text('.hint')[0]).toBe('Nothing is called “acem”. This is what was found for “acme”.');
    await ui.type('textarea', 'zzz');
    await ui.settle(160);
    expect([ui.text('.hint')[0], ui.text('.opt')]).toEqual(['No template is called “zzz”.', []]);
  });

  it('searches only the kind that was chosen, and remembers it', async () => {
    const ui = await show(Box, { find: async () => ({ items: [], loading: false, countries: [], problem: '' }) });
    const kinds = ui.find('.kind select') as HTMLSelectElement;
    expect([...kinds.options].map((o) => o.text)).toEqual(['Templates', 'Partners', 'Billers', 'Routes', 'Pass-throughs']);
    kinds.value = 'biller';
    kinds.dispatchEvent(new Event('change'));
    await ui.type('textarea', 'acme');
    await ui.settle(160);
    expect(api['find'].mock.calls).toEqual([['acme', '', 'biller']]);
    expect([(ui.find('textarea') as HTMLTextAreaElement).placeholder, ui.desk.kind(), TestBed.inject(Session).read('biller-ai.kind')]).toEqual(['Search billers, or paste', 'biller', 'biller']);
    ui.desk.seek('template');
  });

  it('looks for a template once more in Sculpt itself, when nothing that was read has the name', async () => {
    const find = vi.fn(async (_text: string, _opco: string, _kind: string, deep?: boolean) => ({ items: deep ? [found[1]] : [], loading: false, countries: ['KE'], problem: '' }));
    const ui = await show(Box, { find });
    await ui.type('textarea', 'acme-ke-Pay');
    await ui.settle(160);
    expect([find.mock.calls.length, ui.text('.opt')]).toEqual([1, []]);
    await ui.settle(500);
    expect([find.mock.calls[1], ui.text('.opt')]).toEqual([['acme-ke-Pay', '', 'template', true], ['acme-ke-Pay Kenya']]);
  });

  it('asks for the country before it lists billers, and opens a whole name with one call', async () => {
    const go = vi.fn();
    const ui = await show(Box, { find: async (_: string, opco: string) => ({ items: [], loading: false, countries: opco ? [opco] : [], unread: opco ? [] : ['KE', 'UG'], problem: '' }) }, () => vi.spyOn(TestBed.inject(Records), 'go').mockImplementation(go));
    ui.desk.seek('biller');
    await ui.type('textarea', 'acme-ug');
    await ui.settle(160);
    expect([ui.text('.hint')[0], ui.text('.places .btn')]).toEqual(['Billers are searched in one country at a time. Which one?', ['Kenya', 'Uganda']]);
    await ui.click('.places .btn', 'Uganda');
    await ui.settle(160);
    expect([ui.desk.opco(), ui.text('.opt')]).toEqual(['UG', ['Open the biller acme-ug in Uganda']]);
    await ui.key('textarea', 'Enter');
    expect(go).toHaveBeenCalledWith('biller', 'UG', { id: 'acme-ug' });
    ui.desk.seek('template');
    ui.desk.choose('');
  });
});

describe('a partner', () => {
  const at = (hash: string) => () => ((location.hash = hash), window.dispatchEvent(new HashChangeEvent('hashchange')));

  it('is shown in every country, and what is missing somewhere is put there from here', async () => {
    const live = (opco: string, flow: string, off = false) => ({ opco, flow, tenant: opco, off });
    const partner = { id: 'acme', name: 'Acme', countries: ['KE', 'UG'], templates: 3, apis: [{ api: 'ProcessTxn', name: 'Pay', live: [live('KE', 'acme-ke-ProcessTxn'), live('UG', 'acme-ug-ProcessTxn', true)] }, { api: 'LookupDetails', name: 'Look up', live: [live('KE', 'acme-ke-LookupDetails')] }], billers: [{ opco: 'KE', code: 'acme-ke', name: 'Acme', off: false }] };
    const replicate = vi.fn();
    const ui = await show(LivePage, { partner: async () => partner }, () => (at('#/live/acme')(), vi.spyOn(TestBed.inject(Works), 'replicate').mockImplementation(replicate)));
    expect([ui.text('h1'), ui.text('header p'), ui.text('thead th'), ui.text('tbody tr')]).toEqual([['Acme'], ['3 live templates in Kenya and Uganda'], ['API', 'Kenya', 'Uganda'], ['Pay acme-ke-ProcessTxn acme-ug-ProcessTxn Disabled', 'Look up acme-ke-LookupDetails Replicate here']]);
    await ui.click('td .btn', 'Replicate here');
    expect(replicate).toHaveBeenCalledWith('KE', 'acme-ke-LookupDetails', 'KE', ['UG']);
    expect(ui.text('section li')).toEqual(['Acme Kenya acme-ke']);
  });
  it('goes to a new country with everything it has, as after a click in the control room', async () => {
    const live = (opco: string, flow: string, off = false) => ({ opco, flow, tenant: opco, off });
    const partner = { id: 'acme', name: 'Acme', countries: ['KE'], templates: 3, billers: [], apis: [{ api: 'LookupDetails', name: 'Look up', live: [live('KE', 'acme-ke-LookupDetails')] }, { api: 'ProcessTxn', name: 'Pay', live: [live('KE', 'acme-ke-ProcessTxn')] }, { api: 'TxnStatus', name: 'Status', live: [live('KE', 'acme-ke-old', true)] }] };
    const replicate = vi.fn();
    const ui = await show(LivePage, { partner: async () => partner }, () => (at('#/live/acme')(), vi.spyOn(TestBed.inject(Works), 'replicate').mockImplementation(replicate)));
    expect([ui.text('thead th'), ui.text('.to option')]).toEqual([['API', 'Kenya'], ['Put it in another country', 'Uganda']]);
    const to = ui.find('.to') as HTMLSelectElement;
    to.value = 'UG';
    to.dispatchEvent(new Event('change'));
    await ui.settle();
    expect([location.hash, ui.text('thead th'), ui.text('.new p')]).toEqual(['#/live/acme/UG', ['API', 'Kenya', 'Uganda'], ['It is not live in Uganda yet. Both templates of Kenya can be put there, with the currency, dialling code and names of Uganda.']]);
    // The payment is opened, and the others go along. What is switched off stays.
    await ui.click('.new .btn', 'Replicate both to Uganda');
    expect(replicate).toHaveBeenCalledWith('KE', 'acme-ke-ProcessTxn', 'KE', ['UG'], true);
    await ui.click('.new .btn', 'Not now');
    expect(ui.text('thead th')).toEqual(['API', 'Kenya']);
  });
});

describe('the pass-throughs of a route', () => {
  const at = (hash: string) => () => ((location.hash = hash), window.dispatchEvent(new HashChangeEvent('hashchange')));

  it('are listed with where they go', async () => {
    const ui = await show(PassesPage, { read: async () => ({ kind: 'list', items: [{ id: 'p1', name: 'acme-pay', method: 'POST', domain: 'https://acme.example', apiUrl: '/pay', valid: true }, { id: 'p2', name: '', method: 'GET', domain: 'https://acme.example', apiUrl: '/st', valid: false }] }) }, at('#/passthrough/KE/r1'));
    expect([api['read'].mock.calls, ui.text('h1'), ui.text('li')]).toEqual([[['passthrough', 'KE', { id: 'r1' }]], ['Pass-throughs of r1'], ['acme-pay POST https://acme.example/pay', 'No name GET https://acme.example/st Disabled']]);
    await ui.click('li button');
    expect(location.hash).toBe('#/passthrough/KE/r1/p1');
  });

  it('say so when they cannot be listed', async () => {
    const ui = await show(PassesPage, { read: () => Promise.reject(new Error('The organisation API did not answer.')) }, at('#/passthrough/KE/r2'));
    expect(ui.text('.page')).toEqual(['They could not be listed The organisation API did not answer.']);
  });
});

describe('a new template', () => {
  it('is built from what the partner receives and answers, and knows its partner and country', async () => {
    location.hash = '#/new/template/KE/Kilima%20Power';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    const make = vi.fn(async () => undefined);
    const ui = await show(CreatePage, { presets: async () => [{ id: 'p1', name: 'Process transaction' }] }, () => vi.spyOn(TestBed.inject(Works), 'make').mockImplementation(make as never));
    const button = ui.find('form .btn.main') as HTMLButtonElement;
    expect([(ui.find('#t-partner') as HTMLInputElement).value, (ui.find('#t-country') as HTMLSelectElement).value, button.disabled]).toEqual(['Kilima Power', 'KE', true]);
    await ui.type('#t-request', '{"a": 1, "b": {"c": 2}}');
    expect([ui.text('.two p'), button.disabled]).toEqual([['JSON, 2 fields'], false]);
    await ui.type('#t-reply', '<r><ok>1</ok></r>');
    await ui.type('#t-failed', '<r><ok>0</ok></r>');
    expect(ui.text('.two p')).toEqual(['JSON, 2 fields', 'XML']);
    button.click();
    await ui.settle();
    expect(make).toHaveBeenCalledWith({ request: '{"a": 1, "b": {"c": 2}}', response: '<r><ok>1</ok></r>', failure: '<r><ok>0</ok></r>', preset: '', country: 'KE' }, 'Kilima Power', 'KE');
    await ui.type('#t-request', "curl -X POST https://acme.example -d '{\"a\":1}'");
    button.click();
    await ui.settle();
    expect(make).toHaveBeenLastCalledWith(expect.objectContaining({ text: "curl -X POST https://acme.example -d '{\"a\":1}'" }), 'Kilima Power', 'KE');
  });
});

describe('a new record', () => {
  const at = (hash: string) => () => ((location.hash = hash), window.dispatchEvent(new HashChangeEvent('hashchange')));
  const plain: Record<string, Record<string, unknown>> = {
    biller: { code: '', name: '', categoryCode: '', routeId: '', apiMappings: [], defaultCurrency: 'KES' },
    route: { routeId: '', uri: '', active: true, metadata: { 'response-timeout': '5000' } },
    passthrough: { name: '', routeId: '', method: 'POST', domain: '', apiUrl: '', requestUrl: '', valid: true },
  };
  const key: Record<string, string> = { biller: 'code', route: 'routeId', passthrough: 'name' };
  const create = async (kind: string, opco: string, values: Record<string, unknown>) => {
    const body = { ...plain[kind], ...(kind === 'biller' ? { defaultCurrency: opco === 'KE' ? 'KES' : 'UGX' } : {}), ...values };
    return { action: 'create', kind, opco, params: { id: String(body[key[kind] as keyof typeof body]) }, body, changes: [], missing: [], warnings: [], fingerprint: '' };
  };
  const choices = async (opco: string) => ({ categories: ['WATER'], codes: ['lake-ke'], routes: ['lake-ke'], habit: opco === 'KE' ? { pattern: '{partner}-{cc}', case: 'lower', join: '-', of: 3 } : { pattern: '{partner}', case: 'upper', join: '_', of: 4 }, loading: false, problem: '' });
  const value = (ui: { find: (s: string) => HTMLElement }, selector: string) => (ui.find(selector) as HTMLInputElement).value;

  it('asks for the country first, when none is chosen', async () => {
    const ui = await show(RecordPage, { create, choices }, at('#/new/biller'));
    expect([ui.text('h1'), ui.text('.options .btn')]).toEqual([['New biller'], ['Kenya', 'Uganda']]);
    await ui.click('.options .btn', 'Uganda');
    await ui.settle();
    expect([location.hash, value(ui, '#new-country')]).toEqual(['#/new/biller/UG', 'UG']);
  });

  it('gets a code like the others of its country, and its route with it', async () => {
    const apply = vi.fn(async (draft: Draft) => ({ kind: 'saved', params: draft.params, record: draft.body, reply: 'Created.' }));
    const ui = await show(RecordPage, { create, choices, apply, read: async () => ({ kind: 'trace', biller: { code: 'x' } }) }, at('#/new/biller/KE'));
    const button = ui.find('app-form .btn.main') as HTMLButtonElement;
    await ui.click('app-form .btn.main');
    expect([ui.text('p.bad'), document.activeElement!.id]).toEqual([['Give it a name.', 'Give it a code.', 'Enter the address of the partner, starting with https://. Or choose “Later”.'], 'new-name']);
    await ui.type('#new-name', 'Lake Kenya');
    expect([value(ui, '#new-code'), ui.text('p.bad')[0]]).toEqual(['lake-ke', 'There is a biller with this code already. Open it']);
    await ui.type('#new-name', 'Kilima Power');
    await ui.type('#new-category', 'WATER');
    await ui.type('#new-uri', 'https://api.kilima.example');
    expect([value(ui, '#new-code'), button.textContent!.trim(), ui.text('p.bad')]).toEqual(['kilima-power-ke', 'Create the biller and its route', []]);
    // Another country writes them another way, and what was filled in stays.
    const country = ui.find('#new-country') as HTMLSelectElement;
    country.value = 'UG';
    country.dispatchEvent(new Event('change'));
    await ui.settle(5);
    expect([value(ui, '#new-name'), value(ui, '#new-code'), value(ui, '#new-uri'), location.hash]).toEqual(['Kilima Power', 'KILIMA_POWER', 'https://api.kilima.example', '#/new/biller/UG']);
    await ui.click('app-form .btn.main');
    await ui.settle();
    expect([ui.text('app-review h2'), ui.text('app-review h3')]).toEqual([['Create the biller Kilima Power and its route'], ['Route KILIMA_POWER', 'Biller Kilima Power']]);
    await ui.click('app-review .btn.main');
    await ui.settle(5);
    expect(apply.mock.calls.map(([d]) => [d.kind, d.opco, d.body['routeId'], d.body['uri'] ?? d.body['defaultCurrency']])).toEqual([['route', 'UG', 'KILIMA_POWER', 'https://api.kilima.example'], ['biller', 'UG', 'KILIMA_POWER', 'UGX']]);
    expect([ui.desk.toast()!.text, location.hash]).toEqual(['The biller Kilima Power is created, with its route.', '#/biller/UG/KILIMA_POWER']);
  });

  it('links the route that was made already, when the biller itself fails', async () => {
    const apply = vi.fn().mockImplementationOnce(async (draft: Draft) => ({ kind: 'saved', params: draft.params, record: draft.body, reply: 'Created.' })).mockRejectedValueOnce(new Error('The category does not exist.'));
    const ui = await show(RecordPage, { create, choices, apply }, at('#/new/biller/KE'));
    await ui.type('#new-name', 'Kilima');
    await ui.type('#new-uri', 'https://api.kilima.example');
    await ui.click('app-form .btn.main');
    await ui.settle();
    await ui.click('app-review .btn.main');
    await ui.settle(5);
    expect([ui.desk.toast()!.text, ui.text('app-review h2')]).toEqual(['The category does not exist.', ['Create the biller Kilima']]);
    await ui.click('app-review .btn', 'Keep editing');
    await ui.click('app-form .btn.main');
    await ui.settle();
    expect(api['create'].mock.calls.at(-1)).toEqual(['biller', 'KE', expect.objectContaining({ code: 'kilima-ke', routeId: 'kilima-ke' })]);
  });

  it('takes the whole address of a pass-through apart, and knows what it is for', async () => {
    const ui = await show(RecordPage, { create, choices, read: async () => ({ kind: 'record', record: { routeId: 'lake-ke', uri: 'https://lake.example/' } }) }, at('#/new/passthrough/KE'));
    await ui.type('#new-code', 'lake-ke');
    await ui.settle(5);
    expect(value(ui, '#new-uri')).toBe('https://lake.example');
    await ui.type('#new-uri', 'https://lake.example/v1/payments/status');
    const { body } = TestBed.inject(Records).opened()!.sheets[0];
    expect([body['domain'], body['apiUrl'], body['requestUrl'], body['name'], value(ui, '#new-does')]).toEqual(['https://lake.example', '/v1/payments/status', '/v1/payments/status', 'lake-ke-txn-status', 'txn-status']);
  });

  it.each([['/v1/payments', 'process-txn'], ['/payments/status', 'txn-status'], ['/bills/pay', 'process-txn'], ['/customers/validate', 'lookup-details'], ['/v2/bills', 'lookup-details'], ['/refund', 'reverse-txn'], ['/x', 'process-txn'], ['', 'process-txn']])('%s is for %s', (path, does) => expect(doesOf(path)).toBe(does));
});

describe('a biller', () => {
  const biller = { code: 'acme-ke', name: 'Acme', status: 'ENABLED', routeId: 'r1', apiMappings: [{ apiName: 'ProcessTxn', seq: 0, passthroughId: 'p1', partnerFlowName: 'acme-Pay' }, { apiName: 'LookupDetails', seq: 0, passthroughId: 'p0' }, { apiName: 'TxnStatus', status: 'DISABLED', url: '/st' }] };
  const trace = { kind: 'trace', opco: 'KE', params: { id: 'acme-ke' }, biller, route: { routeId: 'r1', uri: 'https://acme.example', active: true }, passthroughs: [{ id: 'p1', name: 'pay', routeId: 'r1', method: 'POST', domain: 'https://acme.example', apiUrl: '/pay', valid: true }], findings: [{ level: 'warn', agent: 'biller', text: 'Retries are on.' }], problems: [], reply: '' };
  const at = (hash: string) => () => ((location.hash = hash), window.dispatchEvent(new HashChangeEvent('hashchange')));

  it('shows its APIs in the order of a payment, with templates that are only found by their name', async () => {
    const near: Found[] = [{ kind: 'template', id: 'acme-ke-LookupDetails', name: 'acme-ke-LookupDetails', opco: 'KE', detail: '', tenantId: 'KE' }, { kind: 'template', id: 'acme-ke-Old', name: 'acme-ke-Old', opco: 'KE', detail: '', tenantId: 'KE' }];
    const ui = await show(RecordPage, { read: async () => trace, find: async () => ({ items: near }) }, at('#/biller/KE/acme-ke'));
    expect(ui.text('.apis li').map((t) => t.replace(/\s*Pass-through$/, ''))).toEqual(['Look up the bill Template Its pass-through does not exist', 'Pay POST https://acme.example/pay acme-Pay', 'Ask for the status Disabled /st']);
    expect(ui.text('.near')[0]).toBe('Templates with its name that are not connected acme-ke-Old');
    expect(ui.text('.say')).toEqual(['Retries are on.']);
  });

  it('is read once, although the browser tells about the new address after the page knew it', async () => {
    const ui = await show(RecordPage, { read: async () => (await new Promise((done) => setTimeout(done, 5)), trace) }, at('#/biller/KE/acme-ke'));
    await ui.settle(20);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await ui.settle(20);
    expect([api['read'].mock.calls.length, api['find'].mock.calls.length, ui.text('h1')]).toEqual([1, 1, ['Acme']]);
  });

  it('is changed in place, with one review for everything that belongs to it', async () => {
    const draft = vi.fn(async (_action: string, kind: string, opco: string, params: object, body: object) => ({ action: 'update', kind, opco, params, body, changes: [{ path: 'x', before: 1, after: 2 }], missing: [], warnings: [], fingerprint: 'f' }));
    const apply = vi.fn(async () => ({ kind: 'saved', reply: 'Saved.' }));
    const ui = await show(RecordPage, { read: async () => trace, draft, apply }, at('#/biller/KE/acme-ke'));
    await ui.click('.power');
    await ui.click('button', 'Settings');
    const uri = ui.root.querySelectorAll<HTMLInputElement>('.inside app-sheet input')[0];
    uri.value = 'https://new.example';
    uri.dispatchEvent(new Event('change'));
    await ui.settle();
    expect(ui.text('.bar p')).toEqual(['2 changes are not saved']);
    await ui.click('.bar .btn.main');
    expect(draft.mock.calls.map((c) => [c[1], c[3], (c[4] as Record<string, unknown>)['status'] ?? (c[4] as Record<string, unknown>)['uri']])).toEqual([['biller', { id: 'acme-ke' }, 'DISABLED'], ['route', { id: 'r1' }, 'https://new.example']]);
    expect(ui.text('app-review h3')).toEqual(['Biller Acme', 'Route r1']);
    await ui.click('app-review .btn.main');
    await ui.settle();
    expect([apply.mock.calls.length, api['read'].mock.calls.length, ui.root.querySelector('app-review'), ui.desk.toast()!.text]).toEqual([2, 2, null, '2 records are saved.']);
  });

  it('offers the categories and routes that exist, once someone goes into the field', async () => {
    const choices = vi.fn(async () => ({ categories: ['TV', 'WATER'], codes: [], routes: ['r1', 'r2'], habit: { pattern: '', case: '', join: '', of: 0 }, loading: false, problem: '' }));
    const ui = await show(RecordPage, { read: async () => ({ ...trace, biller: { ...biller, categoryCode: 'WATER' } }), choices }, at('#/biller/KE/acme-ke'));
    const field = (name: string) => ui.find('app-sheet .field', name).querySelector('input')!;
    field('Name').dispatchEvent(new Event('focus'));
    await ui.settle();
    expect(choices).not.toHaveBeenCalled();
    field('Category').dispatchEvent(new Event('focus'));
    await ui.settle();
    const offers = (name: string) => [...document.getElementById(field(name).getAttribute('list')!)!.querySelectorAll('option')].map((o) => o.value);
    expect([offers('Category'), offers('Route ID'), field('Name').getAttribute('list')]).toEqual([['TV', 'WATER'], ['r1', 'r2'], null]);
    field('Route ID').dispatchEvent(new Event('focus'));
    await ui.settle();
    expect(choices).toHaveBeenCalledTimes(1);
  });

  it('gets another API through a pass-through of its route or a template, and loses one that is off', async () => {
    const draft = vi.fn(async (_action: string, kind: string, opco: string, params: object, body: object) => ({ action: 'update', kind, opco, params, body, changes: [{ path: 'apiMappings.3.apiName', before: null, after: 'x' }], missing: [], warnings: [], fingerprint: 'f' }));
    const near: Found[] = [{ kind: 'template', id: 'acme-ke-ReverseTxn', name: 'acme-ke-ReverseTxn', opco: 'KE', detail: '', tenantId: 'KE' }];
    const passes = [...trace.passthroughs, { id: 'p9', name: 'acme-ke-account-status', routeId: 'r1', method: 'POST', domain: 'https://acme.example', apiUrl: '/acc', requestUrl: '/acc', valid: true }];
    const ui = await show(RecordPage, { read: async () => ({ ...trace, passthroughs: passes }), find: async () => ({ items: near }), draft }, at('#/biller/KE/acme-ke'));
    await ui.click('.btn', 'Connect an API');
    const pick = async (selector: string, choice: string) => {
      const select = ui.find(selector) as HTMLSelectElement;
      select.value = choice;
      select.dispatchEvent(new Event('change'));
      await ui.settle();
      return select;
    };
    await pick('#c-api', 'AccountStatus');
    const by = ui.find('#c-by') as HTMLSelectElement;
    expect([...by.options].map((o) => [o.text, o.selected])).toEqual([['Choose one', false], ['acme-ke-account-status', true], ['acme-ke-ReverseTxn', false], ['Another template', false], ['A new pass-through', false]]);
    await ui.click('.btn', 'Connect it');
    await ui.click('.near .btn', 'Connect');
    await ui.click('.apis .ico', 'Take Ask for the status off');
    expect(ui.text('.apis li').map((t) => t.split(' Not saved')[0]).slice(-2)).toEqual(['Account status', 'Reverse']);
    expect(ui.text('.bar p')).toEqual(['3 changes are not saved']);
    await ui.click('.bar .btn.main');
    const rows = (draft.mock.calls[0][4] as { apiMappings: Record<string, unknown>[] }).apiMappings;
    expect(rows.slice(2)).toEqual([{ apiName: 'AccountStatus', seq: 0, url: '/acc', integrationType: 'ARCHWAY', passthroughId: 'p9', partnerFlowName: null, status: 'ENABLED', skipAPISequence: false }, { apiName: 'ReverseTxn', seq: 0, url: null, integrationType: 'BACKBONE', passthroughId: null, partnerFlowName: 'acme-ke-ReverseTxn', status: 'ENABLED', skipAPISequence: false }]);
    expect([ui.text('app-review dt'), ui.text('app-review dd')]).toEqual([['Ask for the status', 'Account status', 'Reverse'], ['connected not connected', 'connected through acme-ke-account-status', 'connected through the template acme-ke-ReverseTxn']]);
  });

  it('is waited for while its new pass-through is made, and gets it connected', async () => {
    const made = { id: 'p7', name: 'r1-reverse-txn', routeId: 'r1', method: 'POST', domain: 'https://acme.example', apiUrl: '/reverse', requestUrl: '/reverse', valid: true };
    const passes = [...trace.passthroughs];
    const ui = await show(RecordPage, {
      read: async () => ({ ...trace, passthroughs: [...passes] }),
      create: async (kind: string, opco: string, values: Record<string, unknown>) => ({ action: 'create', kind, opco, params: { id: String(values['name'] ?? '') }, body: { name: '', domain: '', apiUrl: '', requestUrl: '', method: 'POST', ...values }, changes: [], missing: [], warnings: [], fingerprint: '' }),
      choices: async () => ({ categories: [], codes: [], routes: ['r1'], habit: { pattern: '{partner}', case: '', join: '-', of: 0 }, loading: false, problem: '' }),
      apply: async () => (passes.push(made as never), { kind: 'saved', params: { id: 'r1-reverse-txn' }, record: made, reply: 'Created.' }),
    }, at('#/biller/KE/acme-ke'));
    await ui.click('.btn', 'Connect an API');
    const what = ui.find('#c-api') as HTMLSelectElement;
    what.value = 'ReverseTxn';
    what.dispatchEvent(new Event('change'));
    await ui.settle();
    const by = ui.find('#c-by') as HTMLSelectElement;
    by.value = '+';
    by.dispatchEvent(new Event('change'));
    await ui.settle();
    await ui.click('.btn', 'Create it');
    await ui.settle();
    expect([location.hash, (ui.find('#new-code') as HTMLInputElement).value, (ui.find('#new-does') as HTMLSelectElement).value, (ui.find('#new-name') as HTMLInputElement).value]).toEqual(['#/new/passthrough/KE', 'r1', 'reverse-txn', 'r1-reverse-txn']);
    await ui.type('#new-uri', 'https://acme.example/reverse');
    await ui.click('app-form .btn.main');
    await ui.settle();
    await ui.click('app-review .btn.main');
    await ui.settle(5);
    expect([location.hash, ui.text('.bar p'), ui.text('.apis li').find((t) => t.startsWith('Reverse'))]).toEqual(['#/biller/KE/acme-ke', ['1 change is not saved'], 'Reverse Not saved yet POST https://acme.example/reverse Pass-through']);
  });
});

describe('learning from live templates', () => {
  const country = (opco: string, name: string, change: Partial<CountryLearning> = {}): CountryLearning => ({ opco, name, state: 'never', problem: '', total: 0, read: 0, learned: 0, changed: 0, removed: 0, skipped: [], started_at: null, finished_at: null, ...change });
  const state = (countries: CountryLearning[], change: Partial<LearningStatus> = {}): LearningStatus => ({ running: countries.some((c) => ['waiting', 'running', 'stopping'].includes(c.state)), building: false, problem: '', every_hours: 0, countries, learned: null, ...change });
  const learned = { templates: 28, patterns: 20, fields: 61, check: null, updated_at: '2026-12-22T10:00:00Z' };
  /** The answers of the backend, one for each call. The last one stays. */
  async function open(...answers: (LearningStatus | Error)[]) {
    const calls: string[] = [];
    const next = (call: string) => {
      calls.push(call);
      const answer = answers.length > 1 ? answers.shift()! : answers[0];
      return answer instanceof Error ? Promise.reject(answer) : Promise.resolve(answer);
    };
    const ui = await show(Learning, { learning: () => next('look'), learn: (opcos: string[]) => next('learn ' + opcos.join()), stopLearning: () => next('stop') });
    return { ...ui, calls, line: () => ui.text('[role=status]')[0], rows: () => ui.text('.card > li') };
  }
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('starts all countries, follows them, and then says what was not used and why', async () => {
    const ui = await open(
      state([country('UG', 'Uganda'), country('KE', 'Kenya')]),
      state([country('UG', 'Uganda', { state: 'waiting' }), country('KE', 'Kenya', { state: 'running', read: 48, total: 60 })]),
      state([country('UG', 'Uganda', { state: 'done' }), country('KE', 'Kenya', { state: 'done' })], { running: true, building: true }),
      state([country('UG', 'Uganda', { state: 'done', read: 10, learned: 10, total: 10, finished_at: '2026-12-22T10:00:00Z' }), country('KE', 'Kenya', { state: 'done', read: 60, learned: 55, total: 60, skipped: [
        { reason: 'No request or response template', count: 3, example: 'a', examples: ['a', 'b', 'c'], unread: false }, { reason: 'Could not be read: its output is not JSON', count: 1, example: 'acme-ke-Odd', unread: true }] })], { learned, every_hours: 24 }),
    );
    let ended = 0;
    (ui.fixture.componentInstance as Learning).learned.subscribe(() => ended++);
    expect([ui.rows().map((r) => r.split(' ')[0]), ui.line()]).toEqual([['Kenya', 'Uganda'], 'No country has been read yet.']);
    await ui.click('.btn', 'Learn from all countries');
    expect([ui.calls, ui.line()]).toEqual([['look', 'learn '], 'Reading Kenya. 1 more is waiting.']);
    await ui.settle(1500);
    expect(ui.line()).toBe('Putting together what was read.');
    await ui.settle(1500);
    expect(ui.line()).toMatch(/^Last read .+ It reads them again every 24 hours\.$/);
    expect(ui.rows()[0]).toContain('Learned from 55 of 60 templates');
    expect(ui.rows()[0]).toContain('3 have nothing to learn from: 3 × No request or response template, such as a, b and c 1 could not be read: 1 × Its output is not JSON, such as acme-ke-Odd');
    const asked = ui.calls.length;
    await ui.settle(20_000);
    expect([ui.calls.length, ended]).toEqual([asked, 1]);
  });

  it('says why a country failed, tries only that one again, and follows it through a failed answer', async () => {
    const failed = state([country('UG', 'Uganda', { state: 'failed', problem: 'The Uganda API refused this call (401).' })], { learned });
    const ui = await open(failed, state([country('UG', 'Uganda', { state: 'running' })], { learned }), new Error('gone'), state([country('UG', 'Uganda', { state: 'stopping', read: 4, total: 9 })]), state([country('UG', 'Uganda', { state: 'stopped', read: 4, total: 9 })]));
    expect(ui.rows()[0]).toContain('refused this call (401)');
    await ui.click('.btn', 'Try again: Uganda');
    await ui.settle(1500);
    expect(ui.line()).toBe('Reading Uganda.');
    await ui.settle(6000);
    expect(ui.line()).toBe('Stopping after the current page.');
    await ui.settle(1500);
    expect(ui.rows()[0]).toContain('Stopped after 4 of 9');
    expect(ui.find('.btn', 'Go on: Uganda')).toBeTruthy();
    ui.fixture.destroy();
  });
});

describe('small things', () => {
  it.each([['eq', '00', '00'], ['in', '00, 000,', ['00', '000']], ['gt', '5', 5], ['exists', 'x', undefined]])('a condition with %s takes %s', (operator, text, value) => expect(valueOf(operator, text)).toEqual(value));
  it.each([['Acme Power, process transaction', 'acme-power-process-transaction'], ['Société Générale & Co', 'societe-generale-co'], ['acme-ke_Pay.v2', 'acme-ke_pay.v2']])('%s can be a template name', (name, expected) => expect(slug(name)).toBe(expected));
});
