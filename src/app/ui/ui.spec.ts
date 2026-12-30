import { ApplicationRef, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Copy, CountryLearning, Draft, Found, Knowledge, LearningStatus, Operation, Past, Place, Room, Row, Status, View, Worth } from '../core/models';
import { Partners, said } from '../core/partners';
import { Records } from '../core/records';
import { Session } from '../core/session';
import { Works } from '../core/works';
import { Activity } from '../pages/activity';
import { AnswerPage } from '../pages/answer';
import { CreatePage } from '../pages/create';
import { Home } from '../pages/home';
import { KnowledgePage } from '../pages/knowledge';
import { LivePage } from '../pages/live';
import { PartnerPage } from '../pages/partner';
import { PassesPage } from '../pages/passes';
import { RecordPage } from '../pages/record';
import { ReplicatePage } from '../pages/replicate';
import { RoomPage } from '../pages/room';
import { WorkPage } from '../pages/work';
import { ANSWERS, toItsFields } from './testing';
import { Box } from './box';
import { Code } from './code';
import { doesOf } from './form';
import { Learning } from './learning';
import { Mark } from './mark';
import { valueOf } from './asked';
import { slug } from './save';
import { Tree } from './tree';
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
  api = Object.fromEntries(Object.entries({ ...ANSWERS, find: async () => ({ items: [], loading: false, countries: [], problem: '' }), presets: async () => [], read: async () => ({}), ...answers }).map(([name, answer]) => [name, vi.fn(answer as () => unknown)]));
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
  if ((type as unknown) === WorkPage) await toItsFields(fixture.nativeElement, ui.settle);
  return { ...ui, desk };
}
/** Choose a field in a box of the condition editor, as someone who types a part of its name. */
async function choose(ui: { type: (s: string, t: string) => Promise<unknown>; click: (s: string, w?: string) => Promise<unknown> }, label: string, name: string) {
  await ui.type(`app-rule input[aria-label="${label}"]`, name);
  await ui.click('app-value .opt', name);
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

  it('say what is sent when the input does not have them, and that can be changed', async () => {
    const change = vi.fn(async (part: View, _: object[]) => ({ ...part, said: ['Done'] }));
    const rows = [row('ref', { source_field: 'txn.ref', absent: null }), row('currency', { source_field: 'payer.name', absent: 'KES' }), row('note', { source_field: 'payer.name' })];
    const ui = await show(WorkPage, { change }, work(view({ rows })));
    expect(ui.text('app-table .source')).toEqual(['txn.ref', 'payer.name KES when it is missing', 'payer.name']);
    const group = '[aria-label="When the input does not have it"]';
    await ui.click('app-table .line', 'ref');
    expect(ui.text(`${group} [aria-pressed=true]`)).toEqual(['send nothing at all']);
    await ui.click(`${group} button`, 'leave it empty');
    expect(change.mock.calls[0][1]).toEqual([{ target: 'ref', absent: '' }]);
    await ui.click('app-table .line', 'currency');
    const other = ui.find(`${group} input`) as HTMLInputElement;
    expect(other.value).toBe('KES');
    other.value = 'UGX';
    other.dispatchEvent(new Event('change', { bubbles: true }));
    await ui.settle();
    expect(change.mock.calls[1][1]).toEqual([{ target: 'currency', absent: 'UGX' }]);
    // When the template decides it in its own way, that is not asked.
    await ui.click('app-table .line', 'note');
    expect(ui.root.querySelector(group)).toBeNull();
  });

  it('are checked before anything is sent, with words of their own', async () => {
    const change = vi.fn(async (part: View, _: object[]) => ({ ...part, said: ['Done'] }));
    const ui = await show(WorkPage, { change }, work(view()));
    const add = async (kind: string, limit?: string, told?: string) => {
      await ui.click('app-table .btn', 'Add a check');
      await ui.type('app-guard input[aria-label="Field to check"]', 'txn.ref');
      await ui.click('app-guard .opt', 'txn.ref');
      const type = ui.find('app-guard select', 'Check') as HTMLSelectElement;
      type.value = kind;
      type.dispatchEvent(new Event('change', { bubbles: true }));
      await ui.settle();
      expect(!!ui.root.querySelector('app-guard [aria-label="Limit"]')).toBe(limit !== undefined);
      if (limit !== undefined) await ui.type('app-guard [aria-label="Limit"]', limit);
      if (told) await ui.type('app-guard .told', told);
      await ui.click('app-guard .main');
      return change.mock.calls.at(-1)![1];
    };
    expect(await add('length', '10', 'The meter has 10 digits')).toEqual([{ check: { field: 'txn.ref', type: 'length', value: '10', message: 'The meter has 10 digits' } }]);
    expect(await add('type:number')).toEqual([{ check: { field: 'txn.ref', type: 'type', value: 'number' } }]);
    expect(await add('email')).toEqual([{ check: { field: 'txn.ref', type: 'email' } }]);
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
      await ui.click('app-field [role=tab]', 'Depends on a condition');
      await ui.click('app-rule .way', 'The value of a field');
      await choose(ui, 'Field', 'payer.name');
      await ui.type('app-rule input[aria-label="What is sent then"]', 'YES');
      await ui.type('app-rule input[aria-label="What is sent otherwise"]', 'NO');
      await ui.click('app-rule .btn.main');
    })).toEqual({ target: 'pay.phone', rule: { branches: [{ field: 'payer.name', operator: 'eq', value: 'Jane 30', then: 'YES' }], else: 'NO' } });
  });

  it('that need a look are settled with one click', async () => {
    const rows = [row('acct', { source_field: 'txn.ref', check: true, reason: 'Another field is the account already', suggestions: ['payer.name'] }), row('plan', { kind: 'fixed', source_field: '=GOLD', check: true, reason: 'Our request has nothing like it', ask: 'orderDetails.plan' })];
    const ui = await show(WorkPage, { change: async () => view() }, work(view({ rows, to_check: 2 })));
    expect(ui.text('.look')).toEqual(['Another field is the account already Keep it payer.name Jane 30', 'Our request has nothing like it Ask for it as orderDetails.plan Always “GOLD”']);
    expect(ui.text('.sides [role=tab]').slice(0, 2)).toEqual(['Details', 'Request 2 fields to look at']);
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

  it('answer questions, and put right what is wrong with one click', async () => {
    const edits = [{ start: 4, end: 9, before: 'sum', after: 'sum?c' }];
    const wrong = { title: '1 thing is worth a look', lines: [{ text: 'sum is written as 1,500.', line: 8, serious: true, fixes: [{ text: 'Write it as a plain number', edits }] }] };
    const taught = { title: '?c', lines: [], code: '${body.sum?c}', cards: [{ name: '?c', text: 'Writes a value for a computer.', example: '${1500?c}', gives: '1500' }] };
    const ui = await show(WorkPage, { change: vi.fn().mockResolvedValueOnce({ answer: taught }).mockResolvedValueOnce({ answer: wrong }).mockResolvedValue(view({ template: 'NEW', said: ['done'] })) }, work(view()));
    await ui.type('.say-it input', 'what does ?c do?');
    expect(ui.text('.say-it .btn')).toEqual(['Ask']);
    (ui.find('.say-it') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await ui.settle();
    expect([ui.text('app-answer header b'), ui.text('app-answer code'), ui.text('.gives')]).toEqual([['?c'], ['${body.sum?c}'], ['${1500?c} writes 1500']]);
    await ui.click('app-answer .ico');
    await ui.click('.asks button', 'Is anything wrong?');
    expect(ui.text('app-answer li p')).toEqual(['sum is written as 1,500. line 8']);
    await ui.click('app-answer li .btn');
    expect(api['change'].mock.calls.map((c) => [c[1], c[2]])).toEqual([[[], 'what does ?c do?'], [[], 'is anything wrong with it?'], [[{ code: edits }], '']]);
    // The template is another one now, so what was said about it is gone.
    expect(ui.root.querySelector('app-answer')).toBeNull();
  });

  it('say in plain words why a template stops, with what puts it right', async () => {
    const edits = [{ start: 4, end: 9, before: 'kind', after: '(kind)!""' }];
    const test = { status: 'failed' as const, error: 'The following has evaluated to null or missing:\n==> body.kind  [in template "t" at line 13]', output: '', note: '', made: false };
    const ui = await show(WorkPage, { change: vi.fn().mockResolvedValue(view({ said: ['done'] })) }, work(view({ test, wrong: { text: 'The template stops: kind is missing in the input. (line 13)', line: 13, fixes: [{ text: 'Write nothing when it is missing', edits }] } })));
    expect([ui.text('.say.bad b'), ui.text('.say.bad .link'), ui.text('.say.bad pre')[0].slice(0, 13)]).toEqual([['The template stops: kind is missing in the input. (line 13)'], ['Show line 13'], 'The following']);
    await ui.click('.say.bad .btn', 'Write nothing when it is missing');
    expect(api['change'].mock.calls[0][1]).toEqual([{ code: edits }]);
  });

  it('that the partner has and the template does not send are one click away', async () => {
    const ui = await show(WorkPage, { change: async () => view({ rows: [...view().rows, row('email')] }) }, work(view({ not_sent: ['email'] })));
    await ui.click('.left .chip', 'email');
    expect(api['change'].mock.calls[0][1]).toEqual([{ add: 'email' }]);
    // And it is open, to choose something else.
    expect(ui.find('app-field').getAttribute('aria-label')).toBe('Change email');
  });
});

describe('the fields as lines', () => {
  const lines = async (answers = {}, more: Partial<View> = {}) => {
    const rows = [...view().rows, row('st', { kind: 'rule', rule_text: 'A when txn.ref is 1', rule: { target: 'st', branches: [{ field: 'txn.ref', operator: 'eq', value: '1', then: 'A' }], else: 'B' } }), row('v', { kind: 'fixed', source_field: '=2.0' }), row('t', { kind: 'text', source_field: '@text:Bill {payer.name} {gone}' })];
    const ui = await show(WorkPage, answers, work(view({ rows, ...more })));
    await ui.click('.how button', 'Lines');
    return ui;
  };

  it('show what fills what, also in a condition and in a text, and what the sample does not have', async () => {
    const ui = await lines();
    expect(ui.text('app-wires .left .end')).toEqual(['txn. ref', 'payer. msisdn', 'payer. name', 'gone']);
    expect(ui.text('app-wires .right .end')).toEqual(['ref', 'pay. phone', 'st A when txn.ref is 1', 'v always 2.0', 't Bill {payer.name} {gone}']);
    expect([...ui.root.querySelectorAll('app-wires path')].map((p) => p.getAttribute('d')!.split(' ')[1] + '>' + p.getAttribute('d')!.split(' ').at(-1))).toEqual(['17>17', '51>51', '17>85', '85>153', '119>153']);
    // What belongs to the field under the pointer stands out.
    ui.find('.right .end', 'ref, from').dispatchEvent(new MouseEvent('mouseenter'));
    await ui.settle();
    expect([ui.root.querySelectorAll('path.lit').length, ui.root.querySelectorAll('path.dim').length, ui.text('.left .lit')]).toEqual([1, 4, ['txn. ref']]);
  });

  it('are connected with one click on each side, from either of them', async () => {
    const change = vi.fn(async (part: View, _: object[]) => ({ ...view(), ...part, said: ['Done'] }));
    const ui = await lines({ change });
    await ui.click('.left .end', 'payer.name');
    expect(ui.text('app-wires .lead')).toEqual(['Now click what payer.name fills.']);
    await ui.click('.right .end', 'pay.phone');
    await ui.click('.right .end', 'v, always');
    await ui.click('.left .end', 'txn.ref');
    expect(change.mock.calls.map((c) => c[1])).toEqual([[{ target: 'pay.phone', source: 'payer.name' }], [{ target: 'v', source: 'txn.ref' }]]);
    // Anything else that can be chosen is in the list.
    await ui.click('.right .end', 'v, always');
    await ui.click('app-wires .link');
    await ui.settle(5);
    expect([ui.root.querySelector('app-wires'), ui.find('app-field').getAttribute('aria-label')]).toEqual([null, 'Change v']);
  });

  it('leave out what nothing reads when there is a lot of it', async () => {
    const ui = await lines({}, { rows: view().rows, sources: Array.from({ length: 60 }, (_, i) => ({ name: i ? 'extra.f' + i : 'txn.ref', value: '1', used: 0 })) });
    expect(ui.text('app-wires .left .end')).toEqual(['txn. ref', 'payer. msisdn']);
    await ui.click('app-wires .left .btn', '59 more that nothing reads');
    expect(ui.root.querySelectorAll('app-wires .left .end')).toHaveLength(61);
  });
});

describe('groups and lists of a template', () => {
  const nested = view({
    rows: [row('ref', { source_field: 'txn.ref' }), row('customer.name', { source_field: 'payer.name' }), row('items.0.code', { source_field: 'lines.0.sku' }), row('fees.0.kind', { kind: 'fixed', source_field: '=', value: '' }), row('extra', { kind: 'empty', source_field: '={}', value: '' })],
    lists: [{ target: 'items', each: 'lines', one: false }, { target: 'fees', each: '', one: true }],
    sources: [{ name: 'txn.ref', value: 'R-1', used: 1 }, { name: 'lines.0.sku', value: 'A1', used: 1 }, { name: 'lines.0.taxes.0.rate', value: '18', used: 0 }],
  });
  const change = () => vi.fn(async (part: View, _: object[]) => ({ ...part, said: ['Done'] }));

  it('say what is in them and where a list comes from, and one can be repeated for every item', async () => {
    const changed = change();
    const ui = await show(WorkPage, { change: changed }, work(nested));
    expect(ui.text('app-table h3 > span')).toEqual(['customer', 'items[]', 'fees[]']);
    expect([ui.text('app-table h3 small'), ui.text('.each option'), ui.text('app-table .source')[2]]).toEqual([['one for each of lines'], ['once', 'for each of lines', 'for each of lines[].taxes'], 'lines[].sku']);
    const often = ui.find('select.each') as HTMLSelectElement;
    often.value = 'lines';
    often.dispatchEvent(new Event('change', { bubbles: true }));
    await ui.settle();
    expect(changed.mock.calls[0][1]).toEqual([{ target: 'fees', each: 'lines' }]);
  });

  it('have only some of the items of the input, when someone says which', async () => {
    const changed = change();
    const sources = [{ name: 'lines.0.sku', value: 'A1', used: 1 }, { name: 'lines.0.type', value: 'BILL', used: 0 }, { name: 'lines.0.taxes.0.rate', value: '18', used: 0 }, { name: 'ref', value: '1', used: 0 }];
    const ui = await show(WorkPage, { change: changed }, work({ ...nested, sources }));
    await ui.click('button.each', 'all of them');
    // The fields of one item, without those of the lists inside it.
    expect(ui.text('#only-field option')).toEqual(['sku = A1', 'type = BILL']);
    const [field, how] = [...ui.root.querySelectorAll<HTMLSelectElement>('.new select')];
    const choose = async (list: HTMLSelectElement, value: string) => ((list.value = value), list.dispatchEvent(new Event('change', { bubbles: true })), await ui.settle());
    await choose(field, 'lines.0.type');
    expect((ui.find('.new input') as HTMLInputElement).value).toBe('BILL');
    await choose(how, 'in');
    await ui.type('.new input', 'BILL, FEE');
    await ui.click('.new .btn', 'Send only these');
    expect(changed.mock.calls[0][1]).toEqual([{ target: 'items', only: { field: 'lines.0.type', operator: 'in', value: ['BILL', 'FEE'] } }]);
    expect(ui.root.querySelector('.new')).toBeNull();

    const chosen = { ...nested, sources, lists: [{ target: 'items', each: 'lines', one: false, only: { field: 'lines.0.type', operator: 'eq', value: 'BILL' } }] };
    const again = await show(WorkPage, { change: changed }, work(chosen));
    expect(again.text('button.each')).toEqual(['only where type is BILL']);
    await again.click('button.each');
    expect([(again.find('#only-field') as HTMLSelectElement).value, (again.find('.new input') as HTMLInputElement).value]).toEqual(['lines.0.type', 'BILL']);
    await again.click('.new .btn', 'Send all of them');
    expect(changed.mock.calls.at(-1)![1]).toEqual([{ target: 'items', only: null }]);
    // What the page cannot say in its own words is left to the code.
    const code = await show(WorkPage, {}, work({ ...nested, lists: [{ target: 'items', each: 'lines', one: false, only: { code: 'l.a == l.b' } }] }));
    expect([code.text('button.each'), code.text('app-table h3 small')]).toEqual([[], ['one for each of lines', 'only some of them, chosen in the code']]);
  });

  it('are added at the end, inside each other, and where they stand', async () => {
    const changed = change();
    const ui = await show(WorkPage, { change: changed }, work(nested));
    const fill = async (name: string, inner?: string) => {
      await ui.type('#new-name', name);
      if (inner !== undefined) await ui.type('#new-inner', inner);
      await ui.click('.new .btn', 'Add');
      return changed.mock.calls.at(-1)![1];
    };
    await ui.click('.foot .btn', 'Add a group');
    expect(await fill('address', 'city')).toEqual([{ add: 'address.city', exact: true }]);
    await ui.click('.foot .btn', 'Add a list');
    const inside = ui.find('#new-inside') as HTMLSelectElement;
    expect([...inside.options].map((o) => o.text)).toEqual(['The top level', 'customer', 'items[]', 'fees[]', 'extra']);
    inside.value = 'items.0';
    inside.dispatchEvent(new Event('change', { bubbles: true }));
    expect(await fill('taxes', 'rate')).toEqual([{ add: 'items.0.taxes.0.rate', exact: true }]);
    // The plus beside a group, a list of plain values, and something that is empty.
    await ui.click('h3 .ico', 'Add a field to customer');
    expect(await fill('address.city')).toEqual([{ add: 'customer.address.city', exact: true }]);
    await ui.click('.foot .btn', 'Add a list');
    expect(await fill('tags', '')).toEqual([{ add: 'tags.0', exact: true }]);
    await ui.click('.line', 'extra');
    expect(await fill('note')).toEqual([{ add: 'extra.note', exact: true }]);
  });

  it('go with everything in them', async () => {
    const changed = change();
    const ui = await show(WorkPage, { change: changed }, work(nested));
    await ui.click('h3 .ico', 'Remove items[] and everything in it');
    await ui.click('h3 .ico', 'Remove customer and everything in it');
    expect(changed.mock.calls.map((c) => c[1])).toEqual([[{ target: 'items', remove: true }], [{ target: 'customer', remove: true }]]);
  });

  it('are shown when the template can only be changed in the code, without anything to change', async () => {
    const answer = { title: 'name is “Jane”', lines: [{ text: 'It comes from who.' }] };
    const ui = await show(WorkPage, { change: vi.fn().mockResolvedValue({ answer }) }, work({ ...nested, unreadable: 'This template can only be changed in the code: it is too deep.' }));
    expect([ui.text('app-table h3 > span'), ui.root.querySelectorAll('app-table .ico, .foot').length]).toEqual([['customer', 'items[]', 'fees[]'], 0]);
    expect(ui.text('.why')).toEqual(['This template can only be changed in the code: it is too deep. This is what it writes.']);
    // Why a field is like that can still be asked, and nothing else is sent.
    await ui.click('.line', 'name');
    expect(api['change'].mock.calls.map((c) => c[2])).toEqual([expect.stringMatching(/^why is .*name like this\?$/)]);
    expect(ui.text('app-answer li p')).toEqual(['It comes from who.']);
    await ui.type('.say-it input', 'remove the name');
    (ui.find('.say-it') as HTMLFormElement).dispatchEvent(new Event('submit', { cancelable: true }));
    await ui.settle();
    expect(api['change'].mock.calls).toHaveLength(1);
  });
});

describe('all fields of a flow template', () => {
  const record = { flowName: 'acme-ke-ProcessTxn', tenantId: 'KE', url: 'https://a.example', httpMethod: 'POST', headers: { 'x-api-key': '••••••', 'x-till': '4' }, connectionDetails: { timeouts: { read: 30 } }, serviceNames: ['ESB'], requireValidation: true, status: 'ENABLED', optLock: 3, updatedBy: 'B1', somethingNew: null, requestTemplate: 'T', version: null };
  const live = () => work(view({ made: false }), { live: { id: 'acme-ke-ProcessTxn', tenantId: 'KE' }, record, name: 'acme-ke-ProcessTxn' });
  const put = async (ui: Awaited<ReturnType<typeof show>>, id: string, said: string) => {
    const box = ui.find(id) as HTMLInputElement;
    box.value = said;
    box.dispatchEvent(new Event('change', { bubbles: true }));
    await ui.settle();
  };

  it('are there, whatever Sculpt calls them, and what is hidden stays hidden', async () => {
    const ui = await show(WorkPage, {}, live());
    await ui.click('.sides [role=tab]', 'Details');
    const names = ui.text('app-settings small');
    // The name, the tenant and the address stand above the others.
    expect(Object.keys(record).filter((name) => !names.includes(name))).toEqual(['flowName', 'tenantId', 'url', 'httpMethod'].filter((name) => name in record));
    expect([names.length, (ui.find('#set-domain') as HTMLInputElement).value]).toEqual([22, 'https://a.example']);
    expect([ui.text('app-settings h2'), (ui.find('app-settings input[type=password]') as HTMLInputElement).value, ui.root.textContent!.includes('••')]).toEqual([['The partner', 'The flow', 'Templates and samples', 'More', 'Set by Sculpt'], '', false]);
    await ui.type('app-settings .find', 'lock');
    expect(ui.text('app-settings small')).toEqual(['optLock']);
  });

  it('are changed in place, at every level, and wait to be saved', async () => {
    const ui = await show(WorkPage, {}, live());
    const now = () => TestBed.inject(Works).current()!.settings;
    await ui.click('.sides [role=tab]', 'Details');
    await put(ui, '#set-domain', 'b.example/');
    await put(ui, '#set-status', 'DISABLED');
    await ui.click('[role=switch]');
    await put(ui, '#set-serviceNames', 'ESB, USSD');
    await put(ui, 'app-tree input[type=password]', 'demo-key-not-real');
    const read = [...ui.root.querySelectorAll<HTMLInputElement>('app-tree app-tree input')][0];
    read.value = 'soon';
    read.dispatchEvent(new Event('change', { bubbles: true }));
    await ui.settle();
    expect(ui.text('app-tree [role=alert]')).toEqual(['Enter a number.']);
    read.value = '45';
    read.dispatchEvent(new Event('change', { bubbles: true }));
    await ui.settle();
    expect(now()).toEqual({ url: 'https://b.example', status: 'DISABLED', requireValidation: false, serviceNames: ['ESB', 'USSD'], headers: { 'x-api-key': 'demo-key-not-real', 'x-till': '4' }, connectionDetails: { timeouts: { read: 45 } } });
    expect([ui.text('.sides [role=tab]')[0], ui.text('.acts .main')]).toEqual(['Details 6 changed', ['Save to Sculpt']]);
    // A key never stays in this browser, and what is as it was is no change.
    expect(JSON.stringify(localStorage)).not.toContain('demo-key-not-real');
    await ui.click('.was', 'was https://a.example');
    await ui.click('app-tree button', 'Remove x-api-key');
    expect([now()!['url'], now()!['headers']]).toEqual([undefined, { 'x-till': '4' }]);
  });

  it('are read again after a reload, as soon as the systems of the organisation are there', async () => {
    const read = vi.fn().mockRejectedValueOnce(new Error('No answer.')).mockResolvedValue({ record });
    const ui = await show(WorkPage, { read }, () => {
      work(view({ made: false }), { live: { id: 'acme-ke-ProcessTxn', tenantId: 'KE' }, name: 'acme-ke-ProcessTxn' })();
      TestBed.inject(Desk).status.set(null);
    });
    await ui.click('.sides [role=tab]', 'Details');
    expect(read).not.toHaveBeenCalled();
    ui.desk.status.set(status);
    await ui.settle(5);
    expect([ui.text('.empty'), read.mock.calls]).toEqual([['The other fields could not be read. Try again'], [['template', 'KE', { id: 'acme-ke-ProcessTxn', tenantId: 'KE' }]]]);
    await ui.click('.empty .link', 'Try again');
    await ui.settle(5);
    expect([ui.text('app-settings small').length, read.mock.calls.length]).toEqual([22, 2]);
  });

  it('lead to the templates and samples, where they are changed', async () => {
    const ui = await show(WorkPage, {}, live());
    await ui.click('.sides [role=tab]', 'Details');
    await ui.click('#set-idealRequestOutput');
    expect([ui.root.querySelector('app-settings'), ui.text('app-pane [aria-selected=true]')]).toEqual([null, ['Partner’s request']]);
  });
});

describe('a flow template as JSON', () => {
  const record = { id: 'x1', flowName: 'acme-ke-Pay', tenantId: 'KE', status: 'ENABLED', url: 'https://a.example', headers: { 'x-api-key': '••••••' }, requestTemplate: 'T', requestInput: '{"inputRequest": {"a": "1"}, "inputHeaders": {}, "additionalProperties": {}}', requestTransformationType: 'JSONTOJSON', responseTemplate: null, optLock: 3 };
  const live = (more: Partial<View> = {}) => work(view({ made: false, target: '', ...more }), { live: { id: 'acme-ke-Pay', tenantId: 'KE' }, record, name: 'acme-ke-Pay' });
  const opening = { open: async (part: View) => ({ ...view(), ...part }) };
  const box = (ui: { find: (s: string) => HTMLElement }) => ui.find('app-raw textarea') as HTMLTextAreaElement;
  const write = async (ui: Awaited<ReturnType<typeof show>>, text: string) => {
    box(ui).value = text;
    box(ui).dispatchEvent(new Event('input', { bubbles: true }));
    await ui.settle();
  };
  const now = () => TestBed.inject(Works).current()!;

  it('is what Sculpt has, and is not lost while someone looks at another tab', async () => {
    const ui = await show(WorkPage, opening, live());
    await ui.click('.sides [role=tab]', 'JSON');
    expect([JSON.parse(box(ui).value), ui.text('app-raw header p'), (ui.find('.acts .main') as HTMLButtonElement).disabled]).toEqual([record, ['The whole record as it is live in Kenya. You can change it here too.'], true]);
    await write(ui, JSON.stringify({ ...record, status: 'DISABLED' }));
    await ui.click('.sides [role=tab]', 'Request');
    expect([ui.text('.sides [role=tab]').at(-1), now().settings]).toEqual(['JSON Not used yet', undefined]);
    await ui.click('.sides [role=tab]', 'JSON');
    expect(JSON.parse(box(ui).value).status).toBe('DISABLED');
    await ui.click('app-raw .btn', 'Discard');
    expect([JSON.parse(box(ui).value), ui.text('app-raw .btn')]).toEqual([record, ['Copy']]);
  });
  it('changes the template, the samples and every other field in one go', async () => {
    const ui = await show(WorkPage, opening, live());
    await ui.click('.sides [role=tab]', 'JSON');
    const value = { ...record, status: 'DISABLED', timeout: 9, requestTemplate: 'NEW', requestInput: '{"inputRequest": {"a": "2"}, "inputHeaders": {"h": "1"}, "additionalProperties": {}}' };
    await write(ui, JSON.stringify(value));
    await ui.click('app-raw .btn', 'Use these changes');
    await ui.settle(5);
    const side = now().sides.request!;
    expect([side.view.template, JSON.parse(side.view.source), side.view.headers, now().settings]).toEqual(['NEW', { a: '2' }, { h: '1' }, { status: 'DISABLED', timeout: 9 }]);
    const shown = JSON.parse(box(ui).value);
    expect([{ ...shown, requestInput: JSON.parse(shown.requestInput) }, ui.text('.sides [role=tab]')[0], ui.text('app-raw header p')]).toEqual([{ ...value, requestInput: JSON.parse(value.requestInput) }, 'Details 2 changed', ['The whole record with your changes, which are not saved yet.']]);
  });
  it('goes along when someone saves, and cannot be saved with a mistake in it', async () => {
    const draftTemplate = vi.fn(async () => ({ action: 'update', kind: 'template', opco: 'KE', params: {}, body: {}, changes: [{ path: 'status', before: 'ENABLED', after: 'DISABLED' }], fingerprint: '', missing: [], warnings: [], lines: {} }));
    const ui = await show(WorkPage, { ...opening, draftTemplate, elsewhere: async () => ({ places: [] }) }, live());
    await ui.click('.sides [role=tab]', 'JSON');
    await write(ui, '{"status": ');
    await ui.click('.sides [role=tab]', 'Request');
    await ui.click('.acts .main');
    expect([ui.root.querySelector('app-save'), ui.text('.sides [aria-selected=true]'), TestBed.inject(Desk).toast()!.text, (ui.find('app-raw .btn', 'Use these changes') as HTMLButtonElement).disabled]).toEqual([null, ['JSON'], 'The JSON has a mistake in it. Put it right or discard it first.', true]);
    // Its name and what Sculpt keeps itself stay as they are.
    await write(ui, JSON.stringify({ ...record, status: 'DISABLED', flowName: 'other', optLock: 9 }));
    await ui.click('.acts .main');
    await ui.settle(5);
    expect([!!ui.root.querySelector('app-save'), now().settings, TestBed.inject(Desk).toast()!.text]).toEqual([true, { status: 'DISABLED' }, 'flowName and optLock cannot be changed in a live template. To have it under another name, replicate it.']);
  });
  it('says so when only a sample changes, and that can be saved too', async () => {
    const draftTemplate = vi.fn(async () => ({ action: 'update', kind: 'template', opco: 'KE', params: {}, body: {}, changes: [{ path: 'requestInput', before: '', after: '' }], fingerprint: '', missing: [], warnings: [], lines: {} }));
    const ui = await show(WorkPage, { ...opening, draftTemplate, elsewhere: async () => ({ places: [] }) }, live());
    await TestBed.inject(Works).edit(now(), 'request', { source: '{"a": "3"}' });
    await ui.settle();
    expect(ui.text('.acts .main')).toEqual(['Save to Sculpt']);
    await ui.click('.acts .main');
    await ui.settle(5);
    expect(ui.text('app-save .called')).toEqual(['The sample of our request changes.']);
  });
});

describe('what a record holds', () => {
  it('can be added to and taken from at every level', async () => {
    const changed: unknown[] = [];
    const ui = await show(Tree, {}, undefined, { value: { filters: [{ name: 'StripPrefix', args: { parts: 2 } }], on: true }, name: 'Route' });
    (ui.fixture.componentRef.instance as Tree).changed.subscribe((value: unknown) => (changed.push(value), ui.fixture.componentRef.setInput('value', value)));
    await ui.click('button', 'Add an item to filters');
    expect(changed.at(-1)).toEqual({ filters: [{ name: 'StripPrefix', args: { parts: 2 } }, { name: '', args: { parts: 0 } }], on: true });
    await ui.click('button', 'Remove item 1');
    await ui.click('[role=switch]');
    expect(changed.at(-1)).toEqual({ filters: [{ name: '', args: { parts: 0 } }], on: false });
    await ui.click('button', 'Add a field to Route');
    (ui.find('.adding input') as HTMLInputElement).value = 'on';
    await ui.click('.adding .btn', 'Add');
    expect(ui.text('.adding [role=alert]')).toEqual(['There is a field on already.']);
    (ui.find('.adding input') as HTMLInputElement).value = 'metadata';
    (ui.find('.adding select') as HTMLSelectElement).value = 'list';
    await ui.click('.adding .btn', 'Add');
    expect(changed.at(-1)).toEqual({ filters: [{ name: '', args: { parts: 0 } }], on: false, metadata: [] });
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

const at = (hash: string) => () => ((location.hash = hash), window.dispatchEvent(new HashChangeEvent('hashchange')));

describe('replicating templates', () => {
  type To = { opco: string; name?: string; tenant?: string; texts?: Record<string, string> };
  const three = { ...status, opcos: [...status.opcos, { code: 'RW', name: 'Rwanda', currency: 'RWF' }] };
  const names: Record<string, string> = { KE: 'Kenya', UG: 'Uganda', RW: 'Rwanda' };
  const draft = (opco: string, more: Partial<Draft> = {}, flow = `acme-${opco}`): Draft => ({ action: 'create', kind: 'template', opco, params: { id: flow, tenantId: opco }, body: { flowName: flow, tenantId: opco, url: 'https://a.example', httpMethod: 'POST', headers: { Authorization: '••••••' } }, changes: [], fingerprint: '', missing: [], warnings: [], source: { opco: 'KE', id: 'acme-KE', tenantId: 'KE' }, ...more });
  const copy = (opco: string, more: Partial<Copy> = {}): Copy => ({ opco, name: names[opco], flow: `acme-${opco}`, tenant: opco, state: 'new', why: '', url: 'https://a.example', method: 'POST', headers: { Authorization: '••••••' }, comes: { url: 'same', headers: [] }, changed: [{ before: 'KES', after: 'UGX', count: 1 }], doubts: [], says: [], lines: { request: [{ kind: '-', text: 'KES' }, { kind: '+', text: 'UGX' }] }, draft: draft(opco, {}, more.flow), ...more });
  const said = { there: [], near: ['UG'], what: 'Process transaction', along: [] as object[] };
  /** The page with a template, and what the backend prepares for a country. */
  const open = (prepare: (to: To, id: string) => Copy, answers: Record<string, unknown> = {}, hash = '#/replicate/KE/acme-KE', before: () => void = () => undefined) =>
    show(ReplicatePage, { replicate: async (_: string, { id }: { id: string }, __: unknown, to: To[]) => ({ ...said, places: to.map((t) => prepare(t, id)) }), apply: async (d: Draft) => ({ kind: 'saved', reply: '', params: d.params }), ...answers }, () => (at(hash)(), before(), TestBed.inject(Desk).status.set(three)));
  const main = (ui: { find: (s: string) => HTMLElement }) => ui.find('.bar .btn') as HTMLButtonElement;
  const input = async (ui: Awaited<ReturnType<typeof show>>, box: HTMLInputElement | HTMLTextAreaElement, value: string, ms = 0) => {
    box.value = value;
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await ui.settle(ms);
  };

  it('are searched in every country, taken one by one or all together, and stand in the address', async () => {
    const found = (opco: string, detail = '') => ({ kind: 'template', title: `acme-${opco}`, detail, opco, id: `acme-${opco}`, tenantId: opco, routeId: '' });
    const ui = await open((t) => copy(t.opco), { find: async () => ({ items: [found('KE'), found('UG'), found('RW', 'Disabled in Sculpt')], total: 60, loading: false, countries: [], problem: '' }) }, '#/replicate');
    expect(ui.text('article')).toEqual([]);
    await input(ui, ui.find('#pick') as HTMLInputElement, 'acme', 160);
    // As many as fit are listed, and the rest is counted. One that is switched off is not taken with the others.
    expect([api['find'].mock.calls, ui.text('.opt'), ui.text('.foot')]).toEqual([[['acme', '', 'template', false, 40]], ['acme-KE Kenya', 'acme-UG Uganda', 'acme-RW Disabled Rwanda'], ['Take all 2 57 more are not shown. Type more of the name, or choose a country.']]);
    await ui.click('.opt', 'acme-UG');
    expect([location.hash, ui.text('ul.taken li')]).toEqual(['#/replicate/UG/acme-UG', ['acme-UG Uganda, Process transaction']]);
    await ui.click('.opt', 'acme-UG');
    expect(location.hash).toBe('#/replicate');
    await ui.click('.foot .link', 'Take all 2');
    expect(location.hash).toBe('#/replicate/KE/acme-KE/UG/acme-UG');
    const country = ui.find('app-pick select') as HTMLSelectElement;
    country.value = 'KE';
    country.dispatchEvent(new Event('change'));
    await ui.settle();
    expect(api['find'].mock.calls.at(-1)).toEqual(['acme', 'KE', 'template', false, 40]);
    await ui.key('#pick', 'Escape');
    expect(ui.text('.opt')).toEqual([]);
  });
  it('that nobody knows yet are looked for in Sculpt itself, after a pause', async () => {
    const find = vi.fn(async (_: string, __: string, ___: string, deep: boolean) => ({ items: deep ? [{ kind: 'template', title: 'new-KE', detail: '', opco: 'KE', id: 'new-KE', tenantId: 'KE' }] : [], total: deep ? 1 : 0, loading: false, countries: [], problem: '' }));
    const ui = await open((t) => copy(t.opco), { find }, '#/replicate');
    await input(ui, ui.find('#pick') as HTMLInputElement, 'new-KE', 160);
    expect([find.mock.calls.length, ui.text('.opt')]).toEqual([1, []]);
    await ui.settle(470);
    expect([find.mock.calls.map((c) => c[3]), ui.text('.opt')]).toEqual([[false, true], ['new-KE Kenya']]);
    await ui.key('#pick', 'Enter');
    expect(location.hash).toBe('#/replicate/KE/new-KE');
  });
  it('say what each copy would be, once a country is chosen', async () => {
    const ui = await open((t) => copy(t.opco));
    expect([ui.text('ul.taken li'), ui.text('.chip'), ui.text('.next')]).toEqual([['acme-KE Kenya, Process transaction'], ['All 2 countries', 'Rwanda', 'Uganda', 'Kenya, with another name'], ['Now choose where to.']]);
    await ui.click('.chip', 'Uganda');
    expect([ui.text('article h2'), (ui.find('.form input.mono') as HTMLInputElement).value]).toEqual([['Uganda'], 'acme-UG']);
    expect(ui.text('.note')).toEqual(['The same as in Kenya. Change it if the partner has another one in Uganda.', 'Authorization: the key of Kenya is used. Put in another one under Headers if Uganda has its own.', 'Changed for Uganda: KES UGX']);
    await ui.click('.head .link', 'Changes');
    expect(ui.text('app-lines')).toEqual(['- KES + UGX']);
  });
  it('go to all countries with one button, each with what was changed for it', async () => {
    const ui = await open((t) => copy(t.opco));
    await ui.click('.chip', 'All 2 countries');
    // One call for all of them.
    expect(api['replicate'].mock.calls.map((c) => (c[3] as To[]).map((t) => t.opco))).toEqual([[], ['RW', 'UG']]);
    await input(ui, ui.find('.pair input', 'Address in Rwanda') as HTMLInputElement, 'https://rw.example/pay');
    expect([main(ui).textContent, ui.text('.bar p')]).toEqual(['Replicate to Rwanda and Uganda', ['2 new']]);
    main(ui).click();
    await ui.settle();
    const sent = api['apply'].mock.calls.map((c) => c[0] as Draft);
    expect(sent.map((d) => [d.opco, d.body['url'], d.source?.id])).toEqual([['RW', 'https://rw.example/pay', 'acme-KE'], ['UG', 'https://a.example', 'acme-KE']]);
    expect([TestBed.inject(Desk).toast()?.text, ui.text('article .state'), main(ui).textContent]).toEqual(['Replicated to Rwanda and Uganda.', ['Saved', 'Saved'], 'Saved']);
    await ui.click('.chip', 'All 2 countries');
    expect(ui.text('article .state')).toEqual(['Saved', 'Saved']);
  });
  it('can be looked at and changed as JSON, and the form says the same', async () => {
    const ui = await open((t) => copy(t.name || t.opco === 'UG' ? 'UG' : t.opco, { flow: t.name || `acme-${t.opco}` }));
    await ui.click('.chip', 'Uganda');
    await ui.click('.head .link', 'JSON');
    const box = () => ui.find('app-json textarea') as HTMLTextAreaElement;
    const whole = JSON.parse(box().value);
    expect(whole).toEqual({ flowName: 'acme-UG', tenantId: 'UG', url: 'https://a.example', httpMethod: 'POST', headers: { Authorization: '••••••' } });
    await input(ui, box(), JSON.stringify({ ...whole, url: 'https://ug.example', extra: [1] }));
    expect((ui.find('.pair input', 'Address in Uganda') as HTMLInputElement).value).toBe('https://ug.example');
    await input(ui, ui.find('.pair input', 'Address in Uganda') as HTMLInputElement, 'https://other.example');
    expect(JSON.parse(box().value)).toEqual({ ...whole, url: 'https://other.example', extra: [1] });
    await input(ui, box(), '{\n"url": \n}');
    expect([ui.text('app-json [role=alert]')[0], ui.text('.bar p'), main(ui).disabled]).toEqual([expect.stringMatching(/^Line [23] has a mistake in it\. It is used as soon as it is right\.$/), ['The JSON for Uganda has a mistake in it.'], true]);
    // Another name in it is asked for, like in the form. What is taken out is not sent.
    await input(ui, box(), JSON.stringify({ flowName: 'mine', tenantId: 'UG', url: 'https://other.example', httpMethod: 'POST', extra: [1] }), 420);
    expect(api['replicate'].mock.calls.at(-1)![3]).toEqual([{ opco: 'UG', name: 'mine', tenant: 'UG', texts: {} }]);
    main(ui).click();
    await ui.settle();
    expect((api['apply'].mock.calls[0][0] as Draft).body).toEqual({ flowName: 'mine', tenantId: 'UG', url: 'https://other.example', httpMethod: 'POST', extra: [1] });
  });
  it('keep one that failed in sight, and try it again', async () => {
    let bad = true;
    const ui = await open((t) => copy(t.opco), { apply: async (d: Draft) => { if (d.opco === 'UG' && bad) throw new Error('Uganda did not answer.'); return { kind: 'saved', reply: '', params: d.params }; } });
    await ui.click('.chip', 'All 2 countries');
    main(ui).click();
    await ui.settle();
    expect([ui.text('article .state'), ui.text('article .say p'), TestBed.inject(Desk).toast()?.text]).toEqual([['Saved', 'New there'], ['Uganda did not answer.'], '1 saved, 1 not. The reason is shown at each.']);
    bad = false;
    main(ui).click();
    await ui.settle();
    expect(api['apply'].mock.calls.map((c) => (c[0] as Draft).opco)).toEqual(['RW', 'UG', 'UG']);
  });
  it('are asked for again when the name is changed, and a name that is taken is not saved', async () => {
    const ui = await open((t) => (t.name === 'free' ? copy('KE', { flow: 'free' }) : copy('KE', { state: 'taken', why: 'Give this one another name.', draft: null })));
    await ui.click('.chip', 'with another name');
    expect([ui.text('article .state'), main(ui).disabled]).toEqual([['Give this one another name.'], true]);
    await input(ui, ui.find('.form input.mono') as HTMLInputElement, 'free', 420);
    expect([ui.text('article .state'), main(ui).textContent]).toEqual([['New there'], 'Replicate to Kenya']);
  });
  it('can say a text differently where it still names the other country', async () => {
    const kenya = { text: 'Kenya Power bill', instead: 'Uganda Power bill' };
    const ui = await open((t) => copy(t.opco, { says: t.texts?.[kenya.text] === undefined ? [kenya] : [], changed: [{ before: 'KES', after: 'UGX', count: 1 }, ...Object.entries(t.texts ?? {}).map(([before, after]) => ({ before, after, count: 1 }))] }));
    await ui.click('.chip', 'Uganda');
    expect(ui.text('.note').at(-1)).toBe('It still says “Kenya Power bill”. Change it');
    await ui.click('.note .link', 'Change it');
    const box = () => ui.find('article input', 'Instead of “Kenya Power bill” in Uganda') as HTMLInputElement;
    expect(box().value).toBe('Uganda Power bill');
    await input(ui, box(), 'Umeme bill', 420);
    // It stays where it is while someone writes, and is not said twice.
    expect([api['replicate'].mock.calls.at(-1)![3], box().value, ui.text('.swaps')]).toEqual([[{ opco: 'UG', name: '', tenant: '', texts: { 'Kenya Power bill': 'Umeme bill' } }], 'Umeme bill', ['Changed for Uganda: KES UGX']]);
    await ui.click('article .btn', 'Leave it');
    await ui.settle(420);
    expect([(api['replicate'].mock.calls.at(-1)![3] as To[])[0].texts, ui.text('.note').at(-1)]).toEqual([{}, 'It still says “Kenya Power bill”. Change it']);
  });
  it('replace what is live there only when someone says so, and leave alone what is the same', async () => {
    const live = { state: 'there' as const, comes: { url: 'live' as const }, draft: draft('UG', { action: 'update' }) };
    const ui = await open((t) => (t.opco === 'UG' ? copy('UG', live) : copy('RW', { state: 'same', off: true, lines: {}, draft: null })));
    await ui.click('.chip', 'All 2 countries');
    expect([ui.text('article .state'), main(ui).disabled]).toEqual([['The same is there already, but disabled', 'Live there already, and stays as it is'], true]);
    await ui.click('.head .link', 'Replace it');
    expect([ui.text('article .state').at(-1), main(ui).textContent]).toEqual(['Its request template is replaced', 'Replicate to Uganda']);
    // Its name and state are its own there.
    expect(ui.text('.form .row > span')).toEqual(['Address']);
    main(ui).click();
    await ui.settle();
    expect(api['apply']).toHaveBeenCalledTimes(1);
  });
  it('are several at once, a card for each country, and the others of a partner are only offered', async () => {
    const answers = (id: string, to: To[]) => ({ ...said, along: id === 'acme-KE' ? [{ flow: 'acme-ke-Lookup', tenant: 'KE', name: 'Customer details' }] : [{ flow: 'acme-KE', tenant: 'KE', name: 'Process transaction' }], places: to.map((t) => (id === 'acme-KE' ? copy(t.opco) : t.opco === 'UG' ? copy('UG', { flow: 'acme-ug-Lookup', state: 'there', draft: draft('UG', { action: 'update' }, 'acme-ug-Lookup') }) : copy('RW', { flow: 'acme-rw-Lookup' }))) });
    const ui = await open(() => copy('RW'), { replicate: async (_: string, { id }: { id: string }, __: unknown, to: To[]) => answers(id, to) });
    await ui.click('.chip', 'Rwanda');
    expect([ui.text('ul.taken li').length, ui.text('.small')[0], main(ui).textContent]).toEqual([1, 'The partner has 1 more live template there. Add it', 'Replicate to Rwanda']);
    await ui.click('.small .link', 'Add it');
    expect([location.hash, main(ui).textContent]).toEqual(['#/replicate/KE/acme-KE/KE/acme-ke-Lookup', 'Replicate 2 templates to Rwanda']);
    // One call for each template, with only its new countries.
    await ui.click('.chip', 'Uganda');
    expect(api['replicate'].mock.calls.slice(-2).map((c) => [c[1].id, (c[3] as To[]).map((t) => t.opco)])).toEqual([['acme-KE', ['UG']], ['acme-ke-Lookup', ['UG']]]);
    expect([ui.text('.place h2'), ui.text('article .state'), ui.text('.bar p')]).toEqual([['Rwanda 2 new', 'Uganda 1 new, 1 live there already'], ['New there', 'New there', 'New there', 'Live there already, and stays as it is'], ['3 new']]);
    await ui.click('article .ico', 'Leave out Rwanda, acme-ke-Lookup');
    main(ui).click();
    await ui.settle();
    expect(api['apply'].mock.calls.map((c) => (c[0] as Draft).params.id)).toEqual(['acme-RW', 'acme-UG']);
    expect(TestBed.inject(Desk).toast()?.text).toBe('Replicated to Rwanda and Uganda.');
  });
  it('are saved once when the same one was chosen in two countries', async () => {
    const ui = await open((t) => copy(t.opco), {}, '#/replicate/KE/acme-KE/UG/acme-UG');
    await ui.click('.chip', 'Rwanda');
    expect([ui.text('article .state'), ui.text('.place h2'), main(ui).textContent]).toEqual([['New there', 'Not needed, the copy of acme-KE has this name'], ['Rwanda 1 new'], 'Replicate to Rwanda']);
    main(ui).click();
    await ui.settle();
    expect(api['apply']).toHaveBeenCalledTimes(1);
  });
  it('show only a line each when there are many, and everything about one with a click', async () => {
    const ui = await open((t) => copy(t.opco));
    await ui.click('.chip', 'All 2 countries');
    await ui.click('.chip', 'with another name');
    expect([ui.text('article .name').length, ui.root.querySelectorAll('article input').length, ui.text('article .look')]).toEqual([3, 0, ['1 thing to look at', '1 thing to look at', '1 thing to look at']]);
    await ui.click('article .link', 'Edit');
    expect(ui.root.querySelectorAll('article .pair input').length).toBe(1);
  });
  it('take along what someone changed and did not save, unless they want it as it is live', async () => {
    const changed = work(view({ template: 'NEW' }), { live: { id: 'acme-KE', tenantId: 'KE' }, name: 'acme-KE', settings: { status: 'DISABLED' } });
    const ui = await open((t) => copy(t.opco), {}, '#/replicate/KE/acme-KE', () => (changed(), at('#/replicate/KE/acme-KE')()));
    await ui.click('.chip', 'Uganda');
    const last = () => api['replicate'].mock.calls.at(-1)!;
    expect([ui.text('.own'), (last()[2] as { template: string }[]).map((p) => p.template), last()[4]]).toEqual([['with your changes that are not saved yet Use it as it is live'], ['NEW'], { status: 'DISABLED' }]);
    await ui.click('.own .link', 'Use it as it is live');
    expect([ui.text('.own'), last()[2], last()[4]]).toEqual([['as it is live Use my changes'], [], {}]);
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
    const copy = { opco: 'UG', name: 'Uganda', flow: 'acme-ug', tenant: 'UG', state: 'new', why: '', url: 'https://a.example', method: 'POST', headers: {}, comes: { url: 'same', headers: [] }, changed: [], doubts: [], says: [], lines: {}, draft: { ...draft, body: { url: 'https://a.example' } } };
    const apply = vi.fn();
    const ui = await show(ReplicatePage, { replicate: async (_: string, __: unknown, ___: unknown, to: unknown[]) => ({ there: [], near: [], places: to.length ? [copy] : [] }), apply }, off(at('#/replicate/KE/acme-ke')));
    await ui.click('.chip', 'Uganda');
    expect([ui.text('.say'), ui.text('.btn.main'), disabled(ui, '.btn.main')]).toEqual([[note], ['Replicate to Uganda'], true]);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 's', ctrlKey: true, cancelable: true }));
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
    expect([now.sides.request!.view.template, now.sides.request!.past.length, now.settings, TestBed.inject(Works).dirty(now), ui.text('.acts .main')]).toEqual(['OLD', 1, { url: 'https://then.example' }, true, ['Save to Sculpt']]);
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
    expect(ui.text('.sum')[0]).not.toContain('result code');
    expect(ui.text('.words b')).toEqual(['ref', 'msisdn']);
    await ui.type('.find input', 'mobile');
    expect(ui.text('.words li')).toEqual(['msisdn payer mobileNo 8']);
  });
  it('says how many result codes it knows', async () => {
    const ui = await show(KnowledgePage, { knowledge: async () => ({ ...known, learned: { ...known.learned!, results: 8 } }) });
    expect(ui.text('.sum')[0]).toContain('From the response templates it also knows what 8 result codes mean.');
  });
  it('can be tried with a name', async () => {
    const ui = await show(KnowledgePage, { knowledge: async () => known, tryName: async () => ({ field: 'payer.msisdn', confidence: 0.93, reason: 'Learned from live templates', others: ['payer.name'] }) });
    await ui.type('#try', 'custMobNo');
    await new Promise((done) => setTimeout(done, 220));
    await ui.settle();
    expect(api['tryName']).toHaveBeenCalledWith('custMobNo', 'request');
    expect(ui.text('.guess')[0]).toContain('It is filled from payer.msisdn . Learned from live templates, 93% sure.');
  });
  it('can be tried with what a document says about a field', async () => {
    const answer = { field: '', confidence: 0.97, reason: 'It is how it is paid. It takes the value of the partner for mobile money', others: [], is: 'payment method', words: ['cash', 'mobile'], values: { '01': 'cash', '02': 'mobile money', X: '' } };
    const ui = await show(KnowledgePage, { knowledge: async () => ({ ...known, lessons: 12 }), tryName: async () => answer });
    expect(ui.text('.sum')[0]).toContain('People have taught it what 12 descriptions in documents mean.');
    await ui.type('#try', '01 = cash, 02 = mobile money');
    await new Promise((done) => setTimeout(done, 220));
    await ui.settle();
    expect([ui.text('.guess')[0], ui.find('#try').classList.contains('mono')]).toEqual(['It is how it is paid. It takes the value of the partner for mobile money. It goes by “cash”, “mobile”. 01 cash 02 mobile money X', false]);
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

describe('a document of a partner', () => {
  const sample = (payload: unknown, format = 'JSON') => ({ format, payload }) as Operation['request'];
  const plan = (evidence: string, basis: string[]) => ({ category: 'PAYMENT', evidence, basis, authentication: null, encryption: null, request_plan: null, response_plan: null });
  const operation = (id: string, name: string, more: Partial<Operation> = {}): Operation => ({ id, name, method: 'POST', url: `https://api.zuri.example/${id}`, page: 3, preset: null, request: sample({ ref: 'R-1' }), response: sample({ code: '00' }), errorResponse: null, headers: [], warnings: [], review: [], ...more });
  const pay = operation('pay', 'Pay Bill', { preset: 'ProcessTxn', plan: plan('Pays a bill of a customer.', ['description']) });
  const look = operation('look', 'getInfo', { preset: 'LookupDetails', plan: plan('getInfo', ['name', 'fields']) });
  const undo = operation('undo', 'Reverse Payment', { skipped: { category: 'OTHER', reason: 'None of our standard APIs does this.', evidence: 'Takes back a payment.', suggestion: null }, plan: plan('Takes back a payment.', ['description']) });
  const odd = operation('odd', 'SVC-07', { method: '', url: '', request: null, response: sample('0=0210\n39=00', 'TEXT'), skipped: { category: 'UNCERTAIN', reason: 'The document does not say what it does.', suggestion: 'TxnStatus' } });
  const parsed = (operations: Operation[], more = {}) => ({ partner: 'Zuri', filename: 'zuri.pdf', operations, warnings: [], ...more });
  const presets = async () => [['LookupDetails', 'Customer details'], ['ProcessTxn', 'Process transaction'], ['TxnStatus', 'Transaction status']].map(([id, name]) => ({ id, name, keywords: '', custom: false, request: {}, response: {}, status: null }));
  const side = { source: { txn: 'R-1' }, target: { ref: 'R-1' }, source_format: 'JSON', target_format: 'JSON', result: { template: 'T', mappings: [{ target_field: 'ref', source_field: 'txn', confidence: 0.9, reason: 'The same meaning' }] } };
  const answers = (operations: Operation[], more = {}) => ({
    document: async () => parsed(operations, more), presets, choose: async () => ({ learned: true }), onboard: async () => ({ request: side, response: side, problems: {} }),
    open: async () => view({ rows: [row('ref', { source_field: 'txn', same: true })] }), ...more,
  });
  const drop = async (ui: { settle: (ms?: number) => Promise<void> }, ...names: string[]) => (await TestBed.inject(Partners).readAll((names.length ? names : ['zuri.pdf']).map((name) => new File(['x'], name))), (location.hash = `#/partner/${TestBed.inject(Partners).all()[0]?.id ?? ''}`), window.dispatchEvent(new HashChangeEvent('hashchange')), ui.settle());
  const pick = async (ui: { find: (s: string, w?: string) => HTMLElement; settle: () => Promise<void> }, label: string, value: string) => {
    const box = ui.find('select', label) as HTMLSelectElement;
    box.value = value;
    box.dispatchEvent(new Event('change'));
    await ui.settle();
  };

  it('shows the questions that a document leaves open, and what it says with the page', async () => {
    const facts = [
      { topic: 'amount_unit', status: 'STATED' as const, page: 22, quote: 'Amount in cents', confidence: 0.9 },
      { topic: 'timeout_retry', status: 'STATED' as const, page: null, quote: null, confidence: 0.5, conflicts: [{ page: 4, quote: '60 seconds' }, { page: 9, quote: '30 seconds' }] },
      { topic: 'reversal', status: 'NOT_FOUND' as const, page: null, quote: null, confidence: 0 },
    ];
    const questions = [{ topic: 'reversal', question: 'Can a payment be reversed?', operations: ['Pay Bill'] }, { topic: 'currency', question: 'Which currency?', operations: ['Pay Bill', 'getInfo'] }];
    const ui = await show(PartnerPage, answers([{ ...pay, facts }, look], { questions }));
    await drop(ui);
    expect(ui.text('.left summary')).toEqual(['2 questions for the partner that the document leaves open']);
    expect(ui.text('.left li')).toEqual(['Can a payment be reversed? for Pay Bill', 'Which currency? for all 2 APIs']);
    expect(ui.text('li.card details p').slice(0, 2)).toEqual(['Unit of the amount: “Amount in cents” (page 22)', 'Time-out and trying again: it says different things. “60 seconds” (page 4) and “30 seconds” (page 9).']);
    // What it does not say is not kept: a long manual has hundreds of APIs.
    expect(TestBed.inject(Partners).all()[0].operations[0].facts).toHaveLength(2);
  });

  it('is built where it fits one of ours, and shows the partner’s own request and response where it does not', async () => {
    const ui = await show(PartnerPage, answers([pay, look, undo, odd]));
    await drop(ui);
    expect(ui.text('header p')).toEqual(['4 APIs in zuri.pdf. 2 fit our standard APIs, 2 do something else and show the partner’s own request and response.']);
    expect(api['onboard'].mock.calls.map(([o, preset]) => [o.id, preset])).toEqual([['pay', 'ProcessTxn'], ['look', 'LookupDetails']]);
    const [first, second, third, fourth] = [...ui.root.querySelectorAll('li.card')];
    const words = (e: Element, s: string) => [...e.querySelectorAll(s)].map((x) => x.textContent!.replace(/\s+/g, ' ').trim());
    // What the document says of an API stands there. Where it says nothing, the page says what the choice is made from.
    expect([words(first, 'blockquote'), words(first, '.why'), (first.querySelector('.top select') as HTMLSelectElement).value, words(first, '.open b')]).toEqual([['Pays a bill of a customer.'], [], 'ProcessTxn', ['Request', 'Response']]);
    expect([words(second, 'blockquote'), words(second, '.why')]).toEqual([[], ['The document does not say what it does. This is from its name and its fields, so check that it is right.']]);
    expect([words(third, 'blockquote'), words(third, '.why'), words(third, 'app-theirs h3'), third.querySelector('.top select')]).toEqual([['Takes back a payment.'], ['None of our standard APIs does this.'], ['Partner’s request', 'Partner’s response'], null]);
    expect(third.querySelector('app-theirs')!.textContent).toContain('R-1');
    expect([words(fourth, 'app-theirs section > p'), words(fourth, '.why'), words(fourth, '.ways button')]).toEqual([['The document has none.'], ['The document does not say what it does. It could be our Transaction status.'], ['Generate its templates', 'It is our Transaction status', 'Start from an empty one']]);
  });

  it('is corrected with one choice, which the backend is told', async () => {
    const ui = await show(PartnerPage, answers([pay, odd]));
    await drop(ui);
    await ui.click('.ways button', 'It is our Transaction status');
    await ui.settle(5);
    expect([api['choose'].mock.calls[0], api['onboard'].mock.calls.at(-1)!.slice(1), ui.text('app-theirs')]).toEqual([[expect.objectContaining({ id: 'odd' }), 'TxnStatus'], ['TxnStatus', ''], []]);
    expect(ui.text('header p')).toEqual(['2 APIs in zuri.pdf.']);
    await pick(ui, 'Our standard API for Pay Bill', '');
    expect([api['choose'].mock.calls.at(-1), ui.text('.card .why')]).toEqual([[expect.objectContaining({ id: 'pay' }), null], ['You use the partner’s own request and response for this one.']]);
    await pick(ui, 'One of our standard APIs for Pay Bill', 'LookupDetails');
    await ui.settle(5);
    expect([api['choose'].mock.calls.at(-1)![1], api['onboard'].mock.calls.at(-1)![1], ui.text('app-theirs')]).toEqual(['LookupDetails', 'LookupDetails', []]);
  });

  it('is corrected even when the backend cannot remember the choice', async () => {
    const ui = await show(PartnerPage, answers([pay], { choose: async () => Promise.reject(new Error('gone')) }));
    await drop(ui);
    await pick(ui, 'Our standard API for Pay Bill', '');
    expect([ui.text('.card .why'), ui.desk.toast()]).toEqual([['You use the partner’s own request and response for this one.'], null]);
  });

  it('says when a choice of before was followed', async () => {
    const ui = await show(PartnerPage, answers([{ ...pay, plan: plan('Chosen here before.', ['learned']) }]));
    await drop(ui);
    expect(ui.text('.why')).toEqual(['Read the way it was chosen here before.']);
  });

  it('with many APIs builds the first ten, and the others when someone wants them', async () => {
    const many = Array.from({ length: 34 }, (_, i) => (i % 2 ? operation(`o${i}`, `Other ${i}`, { skipped: { category: 'OTHER', reason: 'None of our standard APIs does this.' } }) : operation(`p${i}`, `Pay ${i}`, { preset: 'ProcessTxn', plan: plan('Pays.', ['description']) })));
    const ui = await show(PartnerPage, answers(many));
    await drop(ui);
    // Those that fit come first, and only a part of the list is drawn.
    expect([api['onboard'].mock.calls.length, ui.text('header button.btn'), ui.text('.tabs button'), ui.root.querySelectorAll('li.card').length, ui.text('.card h2').slice(0, 3)]).toEqual([10, ['Build the other 7'], ['All 34', 'From our standard APIs 17', 'Their own 17'], 30, ['Pay 0', 'Pay 2', 'Pay 4']]);
    await ui.click('.btn', 'Show more, 4 are left');
    expect(ui.root.querySelectorAll('li.card').length).toBe(34);
    await ui.click('.tabs button', 'Their own');
    expect([ui.root.querySelectorAll('li.card').length, ui.text('.card h2')[0]]).toEqual([17, 'Other 1']);
    await ui.type('input[type=search]', 'other 33');
    expect(ui.text('.card h2')).toEqual(['Other 33']);
    await ui.type('input[type=search]', 'nothing like it');
    expect(ui.text('.page > ul > li')).toEqual(['No API in this document is called “nothing like it”.']);
    await ui.click('header button.btn', 'Build the other 7');
    await ui.settle(20);
    expect([api['onboard'].mock.calls.length, ui.text('header button.btn')]).toEqual([17, ['Generate the other 17']]);
    await ui.click('header button.btn', 'Generate the other 17');
    await ui.settle(20);
    expect([api['onboard'].mock.calls.length, api['onboard'].mock.calls[17][1], ui.text('header button.btn'), ui.text('header p')]).toEqual([34, 'Own', [], ['34 APIs in zuri.pdf.']]);
  });

  it('gets templates for an API that none of ours fits, with a format that is proposed for it', async () => {
    const ui = await show(PartnerPage, answers([undo]));
    await drop(ui);
    expect([api['onboard'].mock.calls.length, ui.text('header button.btn')]).toEqual([0, []]);
    await ui.click('.ways .btn', 'Generate its templates');
    await ui.settle(20);
    expect([api['onboard'].mock.calls.map((call) => call[1]), ui.root.querySelectorAll('.card .open').length, (ui.find('select', '') as HTMLSelectElement).selectedOptions[0].textContent]).toEqual([['Own'], 1, 'proposal for this API']);
  });

  it('stops building when someone wants that', async () => {
    let next: (value: unknown) => void = () => undefined;
    const ui = await show(PartnerPage, answers(Array.from({ length: 4 }, (_, i) => ({ ...pay, id: `p${i}`, name: `Pay ${i}` })), { onboard: () => new Promise((done) => (next = done)) }));
    const reading = drop(ui);
    await ui.settle(5);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await ui.settle();
    expect([ui.text('header .wait'), ui.text('header button.btn')]).toEqual([['Building, 4 to go'], ['Stop']]);
    await ui.click('header button.btn', 'Stop');
    next({ request: side, problems: {} });
    await reading;
    expect([api['onboard'].mock.calls.length, ui.text('header button.btn')]).toEqual([1, ['Build the other 3']]);
  });

  it('asks the most important questions first, and the rest on demand', async () => {
    const review = Array.from({ length: 9 }, (_, i) => ({ operation: 'Pay Bill', field: `f${i}`, question: `Question ${i}?`, blocking: i > 7 }));
    const ui = await show(PartnerPage, answers([{ ...pay, review }]));
    await drop(ui);
    expect([ui.text('.asks li').length, ui.text('.asks li')[0], ui.text('.asks .link')]).toEqual([6, 'Question 8?', ['3 more']]);
    await ui.click('.asks .link');
    expect([ui.text('.asks li').length, ui.text('.asks .link')]).toEqual([9, []]);
  });

  it('asks no longer what was settled when the template was built', async () => {
    const review = [['terminalId', true], ['accountNo', true], ['status', true], [null, false]].map(([field, blocking]) => ({ operation: 'Pay Bill', field: field as string | null, question: `About ${field}?`, blocking: !!blocking }));
    const ui = await show(PartnerPage, answers([{ ...pay, review }], { onboard: async () => ({ request: side, response: side, problems: {}, open: ['terminalId'] }) }));
    await drop(ui);
    expect(ui.text('.asks li')).toEqual(['About terminalId?', 'About null?']);
  });

  it('takes its own request and response to a new template', async () => {
    const ui = await show(PartnerPage, answers([{ ...undo, errorResponse: sample({ code: '99' }) }]));
    await drop(ui);
    await ui.click('.ways .btn', 'Start from an empty one');
    expect([location.hash, TestBed.inject(Works).seed()]).toEqual(['#/new/template', { partner: 'Zuri', opco: ui.desk.opco(), request: '{\n  "ref": "R-1"\n}', response: '{\n  "code": "00"\n}', failure: '{\n  "code": "99"\n}', url: 'https://api.zuri.example/undo', method: 'POST' }]);
  });

  it('is read one after the other when several are dropped, and one that is empty or fails stops no other', async () => {
    const document = vi.fn().mockRejectedValueOnce(new Error('This PDF is damaged.')).mockResolvedValueOnce(parsed([])).mockResolvedValueOnce(parsed([undo], { partner: 'Kilima', filename: 'kilima.docx' }));
    const ui = await show(PartnerPage, answers([], { document }));
    await drop(ui, 'a.pdf', 'b.pdf', 'kilima.docx');
    expect([document.mock.calls.map(([file]) => file.name), TestBed.inject(Partners).all().map((p) => p.partner), ui.text('header p')]).toEqual([['a.pdf', 'b.pdf', 'kilima.docx'], ['Kilima'], ['1 API in kilima.docx. None of them fits our standard APIs, so it shows the partner’s own request and response.']]);
  });

  it('shows a sample the way it is read', () => {
    expect(said(sample('<?xml version="1.0"?><a x="1"><b>1</b><c/><d><e>2</e><f></f></d><!-- g --><h><![CDATA[<i>]]></h></a>', 'XML')).split('\n')).toEqual(['<?xml version="1.0"?>', '<a x="1">', '  <b>1</b>', '  <c/>', '  <d>', '    <e>2</e>', '    <f></f>', '  </d>', '  <!-- g -->', '  <h><![CDATA[<i>]]></h>', '</a>']);
    expect(said(sample('<a>\n <b>1</b>\n</a>\n', 'XML'))).toBe('<a>\n <b>1</b>\n</a>');
    expect([said(null), said(sample({ '0': '0200', '39': '00' }, 'ISO')), said(sample([{ a: 1 }]))]).toEqual(['', '0=0200\n39=00', '[\n  {\n    "a": 1\n  }\n]']);
  });
});

describe('a partner', () => {
  it('is shown in every country, and what is missing somewhere is put there from here', async () => {
    const live = (opco: string, flow: string, off = false) => ({ opco, flow, tenant: opco, off });
    const partner = { id: 'acme', name: 'Acme', countries: ['KE', 'UG'], templates: 3, apis: [{ api: 'ProcessTxn', name: 'Pay', live: [live('KE', 'acme-ke-ProcessTxn'), live('UG', 'acme-ug-ProcessTxn', true)] }, { api: 'LookupDetails', name: 'Look up', live: [live('KE', 'acme-ke-LookupDetails')] }], billers: [{ opco: 'KE', code: 'acme-ke', name: 'Acme', off: false }] };
    const replicate = vi.fn();
    const ui = await show(LivePage, { partner: async () => partner }, () => (at('#/live/acme')(), vi.spyOn(TestBed.inject(Works), 'replicate').mockImplementation(replicate)));
    expect([ui.text('h1'), ui.text('header p'), ui.text('thead th'), ui.text('tbody tr')]).toEqual([['Acme'], ['3 live templates in Kenya and Uganda'], ['API', 'Kenya', 'Uganda'], ['Pay acme-ke-ProcessTxn acme-ug-ProcessTxn Disabled', 'Look up acme-ke-LookupDetails Replicate here']]);
    await ui.click('td .btn', 'Replicate here');
    expect(replicate).toHaveBeenCalledWith([live('KE', 'acme-ke-LookupDetails')], ['UG']);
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
    // The payment comes first. What is switched off stays.
    await ui.click('.new .btn', 'Replicate both to Uganda');
    expect(replicate).toHaveBeenCalledWith([{ ...live('KE', 'acme-ke-ProcessTxn'), api: 'ProcessTxn' }, { ...live('KE', 'acme-ke-LookupDetails'), api: 'LookupDetails' }], ['UG']);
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
  const here = () => ((location.hash = '#/new/template/KE/Kilima%20Power'), window.dispatchEvent(new HashChangeEvent('hashchange')));
  const presets = async () => [{ id: 'p1', name: 'Process transaction', request: { txn: { ref: 'R1' } }, response: { status: 'SUCCESS' } }, { id: 'p2', name: 'Customer details', request: { user: '1' }, response: { name: 'Jane' } }];
  const value = (ui: Awaited<ReturnType<typeof show>>, id: string) => (ui.find(id) as HTMLInputElement).value;
  const choose = async (ui: Awaited<ReturnType<typeof show>>, id: string, what: string) => {
    const list = ui.find(id) as HTMLSelectElement;
    list.value = what;
    list.dispatchEvent(new Event('change', { bubbles: true }));
    await ui.settle();
  };
  const making = async (answers = {}) => {
    here();
    const make = vi.fn(async (..._: unknown[]) => undefined);
    const blank = vi.fn(async (..._: unknown[]) => undefined);
    const ui = await show(CreatePage, { presets, ...answers }, () => (vi.spyOn(TestBed.inject(Works), 'make').mockImplementation(make as never), vi.spyOn(TestBed.inject(Works), 'blank').mockImplementation(blank as never)));
    return { ui, make, blank, button: ui.find('form .btn.main') as HTMLButtonElement };
  };

  it('is built from what the partner receives and answers, and knows its partner and country', async () => {
    const { ui, make, button } = await making();
    expect([value(ui, '#t-partner'), value(ui, '#t-country'), button.disabled]).toEqual(['Kilima Power', 'KE', true]);
    await ui.type('#t-request', '{"a": 1, "b": {"c": 2}}');
    expect([ui.text('.flow p').filter(Boolean), button.disabled]).toEqual([['JSON, 2 fields'], false]);
    await ui.type('#t-reply', '<r><ok>1</ok></r>');
    await ui.type('#t-failed', '<r><ok>0</ok></r>');
    expect(ui.text('.flow p').filter(Boolean)).toEqual(['JSON, 2 fields', 'XML']);
    button.click();
    await ui.settle();
    expect(make).toHaveBeenCalledWith({ request: '{"a": 1, "b": {"c": 2}}', response: '<r><ok>1</ok></r>', failure: '<r><ok>0</ok></r>', preset: '', ours: {}, country: 'KE' }, 'Kilima Power', 'KE', {});
    await ui.type('#t-request', "curl -X POST https://acme.example -d '{\"a\":1}'");
    button.click();
    await ui.settle();
    expect(make).toHaveBeenLastCalledWith(expect.objectContaining({ text: "curl -X POST https://acme.example -d '{\"a\":1}'" }), 'Kilima Power', 'KE', {});
  });

  it('shows what the chosen API of ours has, and sends only what someone changed in it', async () => {
    const { ui, make, button } = await making();
    await choose(ui, '#t-api', 'p1');
    expect([JSON.parse(value(ui, '#t-our-request')), JSON.parse(value(ui, '#t-our-reply')), ui.text('.ours p')]).toEqual([{ txn: { ref: 'R1' } }, { status: 'SUCCESS' }, ['JSON, 1 field, from Process transaction', 'JSON, 1 field, from Process transaction']]);
    await ui.type('#t-request', '{"a": 1}');
    button.click();
    await ui.settle();
    expect(make).toHaveBeenLastCalledWith(expect.objectContaining({ preset: 'p1', ours: {} }), 'Kilima Power', 'KE', {});
    await ui.type('#t-our-request', '{"txn": {"ref": "R1", "till": "4"}}');
    expect(ui.text('.ours p')[0]).toBe('JSON, 2 fields');
    button.click();
    await ui.settle();
    expect(make).toHaveBeenLastCalledWith(expect.objectContaining({ preset: 'p1', ours: { request: '{"txn": {"ref": "R1", "till": "4"}}' } }), 'Kilima Power', 'KE', {});
    // What someone entered is not lost with another API. The other side follows it.
    await choose(ui, '#t-api', 'p2');
    expect([JSON.parse(value(ui, '#t-our-request')).txn.till, JSON.parse(value(ui, '#t-our-reply'))]).toEqual(['4', { name: 'Jane' }]);
  });

  it('takes our own request and response when it is none of our APIs, and says what is missing', async () => {
    const { ui, make, button } = await making();
    await choose(ui, '#t-api', 'own');
    expect([value(ui, '#t-our-request'), document.activeElement!.id]).toEqual(['', 't-our-request']);
    await ui.type('#t-our-request', '{"id": "1"}');
    expect([ui.text('.end p'), button.disabled]).toEqual([['Paste a sample of the partner’s request or response too, or begin from nothing below.'], true]);
    await ui.type('#t-request', '{"ref": "1"}');
    expect(button.disabled).toBe(false);
    await ui.type('#t-reply', '{"code": "0"}');
    expect([ui.text('.end p'), button.disabled]).toEqual([['Enter our response too, or choose one of our APIs.'], true]);
    await ui.type('#t-our-reply', '{"ok": true}');
    button.click();
    await ui.settle();
    expect(make).toHaveBeenCalledWith({ request: '{"ref": "1"}', response: '{"code": "0"}', failure: '', preset: '', ours: { request: '{"id": "1"}', response: '{"ok": true}' }, country: 'KE' }, 'Kilima Power', 'KE', {});
  });

  it('takes headers and additional properties along, also when the request itself is one of our APIs', async () => {
    const { ui, make, blank, button } = await making();
    await ui.type('#t-request', '{"ref": "1"}');
    await ui.click('.link', 'Add headers');
    await ui.type('#t-headers', '{"x-country": ');
    expect([ui.text('.end p'), button.disabled]).toEqual([['The headers have to be JSON, such as {"name": "value"}.'], true]);
    await ui.type('#t-headers', '{"x-country": "KE"}');
    await ui.type('#t-properties', '{"partnerCode": "K1"}');
    button.click();
    await ui.settle();
    const sent = () => JSON.parse((make.mock.calls.at(-1) as unknown as [{ ours: { request: string } }])[0].ours.request);
    expect(sent()).toEqual({ inputRequest: '', inputHeaders: { 'x-country': 'KE' }, additionalProperties: { partnerCode: 'K1' } });
    // A whole sample, as a flow template has it, brings its own. What stands in the two boxes counts.
    await ui.type('#t-our-request', '{"inputRequest": {"id": 1}, "inputHeaders": {"x-country": "UG", "x-till": "4"}, "additionalProperties": {}}');
    button.click();
    await ui.settle();
    expect(sent()).toEqual({ inputRequest: JSON.stringify({ id: 1 }, null, 2), inputHeaders: { 'x-country': 'KE', 'x-till': '4' }, additionalProperties: { partnerCode: 'K1' } });
    await ui.click('.ways button', 'From nothing');
    expect(JSON.parse((blank.mock.calls[0][3] as { request: string }).request).inputHeaders).toEqual({ 'x-country': 'KE', 'x-till': '4' });
  });

  it('takes a sample from a file, and lays out what comes in one line', async () => {
    const { ui } = await making();
    const box = ui.root.querySelector('#t-request')!.closest('app-sample')!;
    const file = box.querySelector('input[type=file]') as HTMLInputElement;
    const open = async (name: string, text: string) => (Object.defineProperty(file, 'files', { value: [Object.assign(new File([text], name), { text: async () => text })], configurable: true }), file.dispatchEvent(new Event('change')), await ui.settle(20));
    await open('sample.json', '{"amount": 1500.00, "ref": "1"}');
    // The numbers stay as they were written.
    expect(value(ui, '#t-request')).toBe('{\n  "amount": 1500.00,\n  "ref": "1"\n}');
    await open('partner.pdf', '%PDF\0\0');
    expect([box.querySelector('p')!.textContent, value(ui, '#t-request')]).toEqual(['This is no text file. A whole document belongs to “From a document of the partner”.', '{\n  "amount": 1500.00,\n  "ref": "1"\n}']);
  });

  it('has every other field of the flow template, with groups and lists in them', async () => {
    const { ui, make, blank, button } = await making({ create: async () => ({ body: { url: '', httpMethod: 'POST', headers: {}, connectionDetails: {}, status: 'ENABLED', tenantId: 'KE', newInSculpt: 5 } }) });
    await ui.click('.end .plain', 'All fields');
    expect(ui.text('app-settings small')).toEqual(['url', 'httpMethod', 'connectionType', 'headers', 'connectionDetails', 'flowName', 'tenantId', 'status', 'namespace', 'downstreamName', 'serviceNames', 'application', 'requireValidation', 'version', 'reason', 'newInSculpt']);
    const url = ui.find('#set-url') as HTMLInputElement;
    url.value = 'https://a.example/pay';
    url.dispatchEvent(new Event('change', { bubbles: true }));
    await ui.settle();
    await ui.click('app-tree button', 'Add a field to Connection details');
    (ui.find('.adding input') as HTMLInputElement).value = 'timeouts';
    (ui.find('.adding select') as HTMLSelectElement).value = 'group';
    await ui.click('.adding .btn', 'Add');
    await ui.settle(40);
    await ui.click('app-tree button', 'Add a field to timeouts');
    (ui.find('.adding input') as HTMLInputElement).value = 'read';
    (ui.find('.adding select') as HTMLSelectElement).value = 'number';
    await ui.click('.adding .btn', 'Add');
    expect(ui.text('.end .plain')).toEqual(['All fields 2 filled in']);
    await ui.type('#t-request', '{"a": 1}');
    button.click();
    await ui.settle();
    expect(make.mock.calls[0][3]).toEqual({ url: 'https://a.example/pay', connectionDetails: { timeouts: { read: 0 } } });
    // From nothing, with the same values, and our request to pick from.
    await ui.type('#t-our-request', '{"id": "1"}');
    await choose(ui, '.ways select', 'XML');
    await ui.click('.ways button', 'From nothing');
    expect(blank).toHaveBeenCalledWith('Kilima Power', 'KE', { url: 'https://a.example/pay', connectionDetails: { timeouts: { read: 0 } } }, { request: '{"id": "1"}' }, 'XML');
  });

  it('begins with the samples of an API in a document, when that is none of ours', async () => {
    here();
    const ui = await show(CreatePage, { presets }, () => TestBed.inject(Works).seed.set({ partner: 'Zuri', opco: 'UG', request: '{"a": 1}', response: '{"b": 2}', failure: '{"b": 3}' }));
    expect(['#t-partner', '#t-country', '#t-api', '#t-request', '#t-reply', '#t-failed'].map((id) => value(ui, id))).toEqual(['Zuri', 'UG', 'own', '{"a": 1}', '{"b": 2}', '{"b": 3}']);
    expect([ui.text('.end p'), TestBed.inject(Works).seed()]).toEqual([['Enter our request and our response too, or choose one of our APIs.'], null]);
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

  it('has its ID in the paths of a route, also when someone added a filter before it was known', async () => {
    const paths = (id: string) => ({ filters: [{ name: 'RewritePath', args: { from: `/partners/${id}/(?<segment>.*)`, to: 'https://x//y' } }], predicates: [{ name: 'Path', args: { pattern: `/partners/${id}/**` } }] });
    const made = vi.fn(async (kind: string, opco: string, values: Record<string, unknown>) => create(kind, opco, { ...paths(String(values['routeId'] ?? '')), ...values }));
    const ui = await show(RecordPage, { create: made, choices }, at('#/new/route/KE'));
    await ui.click('app-form .plain', 'All settings');
    expect([ui.text('.branch h3'), ui.text('app-sheet .all')]).toEqual([['Settings', 'Filters', 'Matching rules'], []]);
    await ui.click('.branch button', 'Add an item to Filters');
    await ui.type('#new-name', 'Kilima Power');
    await ui.type('#new-uri', 'https://api.kilima.example');
    const texts = () => [...ui.root.querySelectorAll<HTMLInputElement>('.branch input')].map((i) => i.value).filter((v) => v.includes('/'));
    expect(texts()).toEqual(['/partners/kilima-power-ke/(?<segment>.*)', 'https://x//y', '/partners/kilima-power-ke/**']);
    await ui.click('app-form .btn.main');
    await ui.settle();
    // What only followed the ID is no change of a person. What was added goes along.
    const sent = made.mock.lastCall![2] as { filters: { name: string; args: Record<string, string> }[] };
    expect([Object.keys(sent).sort(), sent.filters.map((f) => [f.name, f.args['from']])]).toEqual([['filters', 'routeId', 'uri'], [['RewritePath', '/partners/kilima-power-ke/(?<segment>.*)'], ['', '']]]);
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

describe('testing a template', () => {
  const input = (id: string, name: string, source = '{"a":"1"}', expect: object = {}) => ({ id, name, source, headers: {}, properties: {}, expect });
  const suggested = [input('0', 'The sample'), input('1', 'Without ref', '{}', { kind: 'missing' }), input('2', 'Quotes in name', '{"a":"\\""}')];
  const fix = (title: string, start: number, end: number, after: string) => ({ title, before: 'x', after, start, end, line: 1 });
  const fine = { status: 'passed', ok: true, said: 'Works', error: '', output: '{"ref":"R-1"}', fixes: [] };
  type Asked = [View, { id: string; source: string; headers: object; properties: object }[], string?];
  /** A backend that suggests these inputs, and says what comes of each. */
  const bench = (say: (id: string, template: string) => object = () => fine) => vi.fn(async (...[part, inputs]: Asked) => (inputs?.length ? { inputs: [], runs: inputs.map((i) => ({ id: i.id, ...fine, ...say(i.id, part.template) })) } : { inputs: suggested, runs: [] }));
  const open = async (test: ReturnType<typeof bench>, answers = {}, more: Partial<View> = {}) => {
    const ui = await show(WorkPage, { test, ...answers }, work(view(more)));
    await ui.click('.sides [role=tab]', 'Test');
    await ui.settle(5);
    return ui;
  };

  it('suggests inputs, runs the first, and says of all of them what goes wrong', async () => {
    const test = bench((id) => (id === '1' ? { status: 'failed', ok: null, said: 'It fails when ref is missing', output: '' } : id === '2' ? { status: 'failed', ok: false, said: 'The output is not valid JSON, see line 1' } : {}));
    const ui = await open(test);
    expect([ui.text('app-bench nav .input'), ui.text('.out .say')]).toEqual([['New test case', 'The sample', 'Without ref', 'Quotes in name'], ['Works']]);
    expect(test.mock.calls.map((c) => c[1]?.length ?? 0)).toEqual([0, 1]);
    // One click shows what comes of an input.
    await ui.click('nav .input', 'Without ref');
    expect(ui.text('.out .say')).toEqual(['It fails when ref is missing']);
    await ui.click('app-bench header .btn', 'Run all 3');
    expect([ui.text('app-bench header .state'), ui.text('nav small')]).toEqual([['1 of 3 goes wrong, 1 to look at'], ['It fails when ref is missing', 'The output is not valid JSON, see line 1']]);
  });

  it('takes an input of your own, with headers, and keeps it as the sample when that is wanted', async () => {
    const test = bench();
    const change = vi.fn();
    const opened = vi.fn(async (part: View) => ({ ...view(), ...part }));
    const ui = await open(test, { open: opened, change });
    await ui.click('nav .input', 'New test case');
    // It begins with the sample, and nothing is run before someone says so.
    expect([(ui.find('.in textarea') as HTMLTextAreaElement).value, ui.text('.out .nothing')]).toEqual(['{"a":"1"}', ['Write or paste an input, and press Run. Then you can keep it as a test case.']]);
    await ui.type('.in textarea', '{"a":"99"}');
    await ui.type('[aria-label="Headers to try"]', '{"x-country": ');
    await ui.click('.in .btn', 'Run');
    expect(ui.text('.fault')).toEqual(['The headers have to be JSON, such as {"name": "value"}.']);
    await ui.type('[aria-label="Headers to try"]', '{"x-country": "KE"}');
    ui.find('.in textarea').dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', ctrlKey: true, bubbles: true, cancelable: true }));
    await ui.settle(5);
    expect(test.mock.calls.at(-1)![1]).toEqual([expect.objectContaining({ id: 'own', source: '{"a":"99"}', headers: { 'x-country': 'KE' }, properties: {} })]);
    expect(ui.text('.out .say')).toEqual(['Works']);
    // The whole sample of a flow template can be pasted too.
    await ui.type('.in textarea', '{"inputRequest": {"a": 7}, "inputHeaders": {"x-till": "4"}, "additionalProperties": {"code": "K"}}');
    await ui.click('.in .btn', 'Run');
    expect(test.mock.calls.at(-1)![1]).toEqual([expect.objectContaining({ source: '{\n  "a": 7\n}', headers: { 'x-country': 'KE', 'x-till': '4' }, properties: { code: 'K' } })]);
    await ui.click('.keep .btn', 'Use it as the sample');
    expect(opened.mock.calls.at(-1)![0]).toMatchObject({ source: '{\n  "a": 7\n}', headers: { 'x-country': 'KE', 'x-till': '4' }, properties: { code: 'K' } });
  });

  it('takes the request, its headers and additional properties as one JSON, and apart', async () => {
    const test = bench();
    const ui = await open(test);
    await ui.click('.in .link', 'As one JSON');
    const box = () => ui.find('.in textarea') as HTMLTextAreaElement;
    expect([JSON.parse(box().value), ui.root.querySelectorAll('.in textarea').length]).toEqual([{ inputRequest: { a: '1' }, inputHeaders: {}, additionalProperties: {} }, 1]);
    const text = '{"inputRequest": {"a": "2"},\n"inputHeaders": {"h": "x"}, "additionalProperties": {"p": 1}}';
    box().value = text;
    box().dispatchEvent(new Event('input', { bubbles: true }));
    await ui.settle();
    // It stays the way it was typed.
    expect(box().value).toBe(text);
    await ui.click('.in .main');
    expect(test.mock.lastCall![1]).toEqual([expect.objectContaining({ source: '{\n  "a": "2"\n}', headers: { h: 'x' }, properties: { p: 1 } })]);
    await ui.click('.in .link', 'Show them apart');
    expect([...ui.root.querySelectorAll<HTMLTextAreaElement>('.in textarea')].map((t) => JSON.parse(t.value))).toEqual([{ a: '2' }, { h: 'x' }, { p: 1 }]);
    await ui.click('.in .link', 'As one JSON');
    await ui.click('.in .link', 'Undo my changes');
    expect(JSON.parse(box().value).inputRequest).toEqual({ a: '1' });
  });
  it('puts one thing right, or everything at once, also where a field needs two changes', async () => {
    const template = 'é𝒳${a} ${b}';
    // b needs a second change once the first is made. Its place is counted in characters, not in pairs of bytes.
    const test = bench((id, now) => {
      if (id === '1' && now.includes('${a}')) return { ok: false, said: 'a is missing', fixes: [fix('Leave a empty', 2, 6, '${A!}')] };
      if (id === '2' && now.includes('${b}')) return { ok: false, said: 'b has quotes in it', fixes: [fix('Escape b', now.includes('A!') ? 8 : 7, now.includes('A!') ? 12 : 11, '${bb}')] };
      return id === '2' && now.includes('${bb}') ? { ok: null, said: 'b is missing', fixes: [fix('Leave b empty', 8, 13, '${B!}')] } : {};
    });
    const opened = vi.fn(async (part: View) => ({ ...view(), ...part }));
    const ui = await open(test, { open: opened }, { template });
    await ui.click('app-bench header .btn', 'Run all');
    await ui.click('nav .input', 'Without ref');
    expect(ui.text('.fix p b')).toEqual(['Leave a empty']);
    await ui.click('app-bench header .btn', 'Fix all 2');
    await ui.settle(400);
    expect(opened.mock.calls.at(-1)![0].template).toBe('é𝒳${A!} ${B!}');
    expect([ui.desk.toast()!.text, ui.text('app-bench header .state')]).toEqual(['The template is changed. All 3 are fine now.', ['All 3 are fine']]);
    // One step back is enough.
    ui.desk.toast()!.action!.run();
    await ui.settle(400);
    expect(TestBed.inject(Works).current()!.sides.request!.view.template).toBe(template);
  });

  it('tests the side that is there, and says why when nothing can be tested', async () => {
    const test = vi.fn(async () => Promise.reject(new Error('There is no template to test yet.')));
    const ui = await show(WorkPage, { test }, work(view()));
    await ui.click('.sides [role=tab]', 'Response');
    await ui.click('.sides [role=tab]', 'Test');
    await ui.settle(5);
    expect([ui.find('.in').getAttribute('aria-label'), ui.text('nav p')]).toEqual(['Input: New test case', ['There is no template to test yet.']]);
  });
});

describe('small things', () => {
  it.each([['eq', '00', '00'], ['in', '00, 000,', ['00', '000']], ['gt', '5', 5], ['exists', 'x', undefined]])('a condition with %s takes %s', (operator, text, value) => expect(valueOf(operator, text)).toEqual(value));
  it.each([['Acme Power, process transaction', 'acme-power-process-transaction'], ['Société Générale & Co', 'societe-generale-co'], ['acme-ke_Pay.v2', 'acme-ke_pay.v2']])('%s can be a template name', (name, expected) => expect(slug(name)).toBe(expected));
});
