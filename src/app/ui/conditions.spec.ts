import { ApplicationRef, Type } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from '../core/api';
import { Cases } from '../core/cases';
import { Desk } from '../core/desk';
import { Idea, Operation, Row, Rule, View } from '../core/models';
import { baseOf, Partners, tidy } from '../core/partners';
import { branchOf, holds, written } from '../core/rules';
import { Session } from '../core/session';
import { Works } from '../core/works';
import { PartnerPage } from '../pages/partner';
import { WorkPage } from '../pages/work';
import { ANSWERS, toItsFields } from './testing';
import { passes } from './guard';
import { RuleForm } from './rule';
import { Save } from './save';

const row = (target_field: string, more: Partial<Row> = {}): Row => ({ target_field, source_field: '', kind: 'field', value: '1', sample: '1', input: '1', reason: '', confidence: 1, line: 1, ...more });
const view = (more: Partial<View> = {}): View => ({
  direction: 'RESPONSE', source_format: 'JSON', target_format: 'JSON', template: 'T', source: '{"code":"00"}', headers: {}, properties: {}, target: '{}', notes: {},
  rows: [row('status', { kind: 'fixed', source_field: '=SUCCESS', value: 'SUCCESS' }), row('ref', { source_field: 'id' })],
  checks: [], test: { status: 'passed', error: '', output: '{"status":"SUCCESS","ref":"R-1"}', note: '', made: false }, unreadable: '', completed: 0, said: [], not_sent: [], to_check: 0,
  sources: [{ name: 'code', value: '00', used: 1 }, { name: 'id', value: 'R-1', used: 1 }, { name: 'alt', value: null, used: 0 }, { name: 'amount', value: '1500', used: 0 }, { name: 'addProps.httpStatusCode', value: '200', used: 0, http: true }], ...more,
});
let api: Record<string, ReturnType<typeof vi.fn>>;

async function show<T>(type: Type<T>, answers: Record<string, unknown> = {}, before: () => void = () => undefined, inputs: () => Record<string, unknown> = () => ({})) {
  TestBed.resetTestingModule();
  api = Object.fromEntries(Object.entries({ ...ANSWERS, presets: async () => [], find: async () => ({ items: [] }), ...answers }).map(([name, answer]) => [name, vi.fn(answer as () => unknown)]));
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: api }] });
  TestBed.inject(Session).signIn('B0000001');
  const desk = TestBed.inject(Desk);
  desk.status.set({ connected: true, writes: true, opcos: [{ code: 'KE', name: 'Kenya', currency: 'KES' }] });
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
  const put = async (label: string, value: string, event = 'input') => {
    const box = find<HTMLInputElement>(`[aria-label="${label}"]`);
    box.value = value;
    box.dispatchEvent(new Event(event, { bubbles: true }));
    await settle();
  };
  /** A field, found by a part of its name. */
  const field = async (label: string, name: string) => {
    await put(label, name);
    await click('app-value .opt:has(.from)', name);
  };
  await settle();
  if ((type as unknown) === WorkPage) await toItsFields(root, settle);
  return { root, desk, fixture, settle, text, find, click, put, field };
}
const work = (shown: View, extra = {}) => () => {
  const works = TestBed.inject(Works);
  const made = works.add(works.from({ kind: 'built', sides: { response: shown } }, { name: 'Zuri', opco: 'KE', ...extra }));
  location.hash = `#/t/${made}`;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
};
beforeEach(() => localStorage.clear());
afterEach(() => document.querySelectorAll('body > *').forEach((e) => e.remove()));

describe('what a condition gives for the sample', () => {
  it('is worked out the way the template does it', () => {
    const is = (operator: string, value: unknown, of: string | null) => holds({ field: 'x', operator, value: value as string }, of);
    expect([is('eq', '00', '00'), is('ne', '00', '00'), is('ne', '00', null), is('in', ['1', '2'], '2'), is('not_in', ['1'], '2'), is('not_in', ['1'], '')]).toEqual([true, false, false, true, true, false]);
    expect([is('gte', 1000, '1500'), is('lt', 1000, '1500'), is('gt', 1, 'many'), is('exists', undefined, ''), is('not_exists', undefined, null), is('eq', 5, '5.0')]).toEqual([true, false, false, false, true, true]);
    const rule: Rule = { branches: [{ field: 'code', operator: 'eq', value: '07', then: 'A' }, { field: 'code', operator: 'eq', value: '9', any: true, also: [{ field: 'id', operator: 'exists' }], then: '', from: 'id' }], else: 'B' };
    expect([branchOf(rule, view()), written(rule, view())]).toEqual([1, 'R-1']);
    expect(written({ ...rule, branches: rule.branches.slice(0, 1) }, view())).toBe('B');
  });
});

describe('the condition editor', () => {
  const edit = async (inputs = {}) => {
    const made: Rule[] = [];
    const ui = await show(RuleForm, {}, undefined, () => ({ view: view(), target: 'status', now: 'id', ...inputs }));
    (ui.fixture.componentInstance as RuleForm).made.subscribe((rule) => made.push(rule));
    return { ...ui, made };
  };

  it('starts with the most usual conditions, and needs one more thing for “otherwise another field”', async () => {
    const ui = await edit();
    expect(ui.text('.way b')).toEqual(['A field that may be missing', 'The value of a field', 'The HTTP status of the partner']);
    await ui.click('.way', 'A field that may be missing');
    await ui.field('What is sent otherwise', 'alt');
    expect(ui.text('.end p')).toEqual(['With the sample: R-1']);
    await ui.click('.end .main');
    expect(ui.made).toEqual([{ branches: [{ field: 'id', operator: 'exists', then: '', from: 'id' }], else: '', else_from: 'alt' }]);
  });

  it('knows the HTTP status, in words that people use for it', async () => {
    const ui = await edit();
    await ui.click('.way', 'The HTTP status');
    expect([ui.find<HTMLSelectElement>('select').selectedOptions[0].textContent, ui.text('.end p')]).toEqual(['is an error, 400 or more', ['With the sample: SUCCESS']]);
    await ui.click('.end .main');
    expect(ui.made[0]).toEqual({ branches: [{ field: 'addProps.httpStatusCode', operator: 'gte', value: 400, then: 'FAILED' }], else: 'SUCCESS' });
  });

  it('takes several cases, each with several parts, and shows the one that counts for the sample', async () => {
    const ui = await edit();
    await ui.click('.way', 'The value of a field');
    expect(ui.find<HTMLButtonElement>('.end .main').disabled).toBe(true);
    await ui.field('Field', 'code');
    // The value of the sample is there already.
    expect(ui.find<HTMLInputElement>('[aria-label="Value"]').value).toBe('00');
    await ui.put('What is sent then', 'OK');
    await ui.click('.and-more');
    await ui.field('Field 1.2', 'amount');
    await ui.put('Comparison 1.2', 'gt', 'change');
    await ui.put('Value 1.2', '1000');
    await ui.click('.end .plain', 'Another case');
    await ui.put('Value 2', '07');
    await ui.put('What is sent then 2', 'WAIT');
    await ui.put('What is sent otherwise', 'NO');
    expect([ui.text('fieldset.now legend'), ui.text('.end p')]).toEqual([['Case 1'], ['With the sample: OK']]);
    await ui.put('Value 1.2', '2000');
    expect([ui.text('fieldset.now legend'), ui.text('.end p')]).toEqual([['Otherwise'], ['With the sample: NO']]);
    await ui.click('button.and', 'and');
    await ui.click('.end .main');
    expect(ui.made[0]).toEqual({ branches: [{ field: 'code', operator: 'eq', value: '00', also: [{ field: 'amount', operator: 'gt', value: 2000 }], any: true, then: 'OK' }, { field: 'code', operator: 'eq', value: '07', then: 'WAIT' }], else: 'NO' });
  });

  it('opens a condition as it stands, and gives back the same', async () => {
    const rule: Rule = { target: 'status', branches: [{ field: 'addProps.httpStatusCode', operator: 'gte', value: 500, then: 'RETRY' }, { field: 'code', operator: 'in', value: ['00', '01'], then: '', from: 'id', format: 'upper' }], else: '', else_from: 'alt', else_format: 'digits' };
    const ui = await edit({ rule });
    await ui.click('.end .main');
    const { target: _, ...same } = rule;
    expect(ui.made[0]).toEqual(same);
  });

  it('offers the field with exactly this name first', async () => {
    const more = (name: string) => ({ name, value: name, used: 0 });
    const ui = await edit({ view: view({ sources: ['txn.refund', 'refs.code', 'txn.ref'].map(more) }) });
    await ui.click('.way', 'The value of a field');
    await ui.put('Field', 'ref');
    expect(ui.text('app-value .from')).toEqual(['txn.ref', 'txn.refund', 'refs.code']);
  });

  it('keeps the field when someone opens it and chooses nothing', async () => {
    const ui = await edit({ rule: { branches: [{ field: 'code', operator: 'exists', then: 'A' }], else: 'B' } });
    await ui.click('.token', 'code');
    await ui.settle(5);
    ui.find('[aria-label="Field"]').dispatchEvent(new Event('blur'));
    await ui.settle();
    expect(ui.text('.token span')).toEqual(['code']);
  });
});

describe('conditions that fit', () => {
  const idea = (id: string, targets: string[], title = ''): Idea => ({ id, title, text: `${targets[0]} when it is there`, why: 'The document says it', targets, changes: targets.map((target) => ({ target, rule: { branches: [], else: id } })) });

  it('are added one by one or all at once, and never two for the same field', async () => {
    const ui = await show(WorkPage, { change: async () => view({ ideas: [] }) }, work(view({ ideas: [idea('a', ['status', 'ref'], 'Fail on an HTTP error'), idea('b', ['ref'])] })));
    expect([ui.text('.ideas .head b'), ui.text('.ideas p')]).toEqual([['2 conditions fit here'], ['status, ref Fail on an HTTP errorThe document says it', 'ref ref when it is thereThe document says it']]);
    await ui.click('.ideas .btn', 'Add all');
    expect(api['change'].mock.calls[0][1].map((c: { target: string; rule: Rule }) => [c.target, c.rule.else])).toEqual([['status', 'a'], ['ref', 'a']]);
    expect(ui.text('.ideas')).toEqual([]);
  });

  it('stand first where a field is given a condition, which is one click away on every line', async () => {
    const ui = await show(WorkPage, { change: async () => view() }, work(view({ ideas: [idea('b', ['ref'])] })));
    await ui.click('button.if', 'Add a condition to ref');
    expect([ui.text('app-field [aria-selected=true]').slice(0, 1), ui.text('.idea b')]).toEqual([['Depends on a condition'], ['ref when it is there']]);
    await ui.click('.idea');
    expect(api['change'].mock.calls[0][1]).toEqual([{ target: 'ref', rule: { branches: [], else: 'b' } }]);
  });
});

describe('checks', () => {
  const open = async (more: Partial<View> = {}, change = async () => view()) => show(WorkPage, { change }, work(view(more)));
  const sent = () => api['change'].mock.lastCall![1];

  it('can count only under a condition, and say at once whether they would stop the sample', async () => {
    const ui = await open();
    await ui.click('.foot .btn', 'Add a check');
    await ui.field('Field to check', 'alt');
    // alt is not in the sample.
    expect(ui.text('app-guard .state')).toEqual(['It would stop the sample']);
    await ui.click('app-guard .more .btn', 'Only under a condition');
    expect(ui.find<HTMLButtonElement>('app-guard .main').disabled).toBe(true);
    await ui.field('Field', 'code');
    await ui.put('Value', '07');
    expect(ui.text('app-guard .state')).toEqual(['The sample passes']);
    await ui.click('app-guard .main');
    expect(sent()).toEqual([{ check: { field: 'alt', type: 'required', when: { field: 'code', operator: 'eq', value: '07' } } }]);
    expect(ui.text('app-guard')).toEqual([]);
  });

  it('can be nothing but a condition of several parts, also the HTTP status', async () => {
    const ui = await open();
    await ui.click('.foot .btn', 'Add a check');
    await ui.click('app-guard [role=tab]', 'A condition');
    await ui.field('Field', 'HTTP status');
    await ui.click('app-guard .more .btn', 'And');
    await ui.field('Field 1.2', 'id');
    await ui.put('Comparison 1.2', 'not_exists', 'change');
    await ui.click('app-guard button.and', 'and');
    await ui.put('What it says when it stops', 'No answer that can be used');
    await ui.click('app-guard .main');
    expect(sent()).toEqual([{ check: { when: { field: 'addProps.httpStatusCode', operator: 'gte', value: 400, also: [{ field: 'id', operator: 'not_exists' }], any: true }, message: 'No answer that can be used' } }]);
  });

  it('that are there get a condition, another one, or none', async () => {
    const checks = [{ message: 'id is required', condition: 'x', line: 1 }, { message: 'No code', condition: 'y', line: 2, when: { field: 'id', operator: 'exists' }, when_text: 'id is there', whole: false }, { message: 'code is 99', condition: 'z', line: 3, when: { field: 'code', operator: 'eq', value: '99' }, when_text: 'code is 99', whole: true }];
    const ui = await open({ checks });
    expect(ui.text('.checks button.grow')).toEqual(['id is required', 'No code only when id is there', 'code is 99']);
    await ui.click('.checks button.grow', 'id is required');
    await ui.click('app-guard .more .btn', 'Only under a condition');
    await ui.field('Field', 'amount');
    await ui.put('Comparison', 'gt', 'change');
    await ui.put('Value', '1000');
    await ui.click('app-guard .main');
    expect(sent()).toEqual([{ recheck: 0, when: { field: 'amount', operator: 'gt', value: 1000 } }]);
    const again = await open({ checks });
    await again.click('.checks button.grow', 'No code');
    await again.click('app-guard .ico', 'Check it always');
    await again.put('What it says when it stops', 'code is missing');
    await again.click('app-guard .main');
    expect(sent()).toEqual([{ recheck: 1, when: null, message: 'code is missing' }]);
    const third = await open({ checks });
    await third.click('.checks button.grow', 'code is 99');
    // Without its condition nothing would be left of it.
    expect(third.root.querySelector('[aria-label="Check it always"]')).toBeNull();
  });

  it('that the document says are offered with the checks, and not above the fields', async () => {
    const check = { field: 'id', type: 'required', when: { field: 'code', operator: 'eq', value: '00' } };
    const ui = await open({ ideas: [{ id: 'check0', title: '', text: 'id is required when code is 00', why: 'The document says it', targets: ['ref'], changes: [{ check }], check: true }] });
    expect([ui.text('.ideas'), ui.text('.fits .grow')]).toEqual([[], ['id is required when code is 00The document says it']]);
    await ui.click('.fits .btn');
    expect(sent()).toEqual([{ check }]);
  });

  it('know the sample well enough to say what they do with it', () => {
    expect([passes('required', '', ''), passes('min', '1', '1500'), passes('max', '1000', '1500'), passes('length', '4', '1500'), passes('enum', '00, 01', '01'), passes('regex', '[0-9]{2}', '123'), passes('regex', '[', '1'), passes('email', '', 'a@b.c'), passes('type:number', '', 'x')]).toEqual([false, true, false, true, true, false, undefined, true, false]);
  });
});

describe('test cases of your own', () => {
  type Input = { id: string; expect: { kind?: string; checks?: unknown[] }; properties: object };
  const test = (say: (one: Input) => object = () => ({})) => vi.fn(async (_: View, inputs?: Input[]) => (inputs?.length ? { inputs: [], runs: inputs.map((i) => ({ id: i.id, status: 'passed', ok: true, said: 'Works', error: '', output: '{"status":"SUCCESS"}', values: { status: 'SUCCESS', ref: null }, fixes: [], ...say(i) })) } : { inputs: [{ id: '0', name: 'The sample', source: '{"code":"00"}', headers: {}, properties: {}, expect: {} }], runs: [] }));
  const open = async (run = test(), before = work(view())) => {
    const ui = await show(WorkPage, { test: run }, before);
    await ui.click('app-popup [role=tab]', 'Test cases');
    await ui.settle(5);
    return ui;
  };

  it('begin with what came out, are kept for the next time, and run with all the others', async () => {
    const run = test();
    const ui = await open(run);
    await ui.put('HTTP status of the answer', '502');
    await ui.click('.in .btn');
    expect(run.mock.lastCall![1]![0].properties).toEqual({ httpStatusCode: 502 });
    await ui.click('.keep .btn', 'Keep it as a test case');
    await ui.put('Name of this test case', 'Gateway error', 'change');
    const kept = () => TestBed.inject(Cases).of(TestBed.inject(Works).current()!, 'response');
    expect(kept()).toEqual([expect.objectContaining({ name: 'Gateway error', properties: { httpStatusCode: 502 }, expect: { kind: 'own', checks: [{ field: 'status', operator: 'eq', value: 'SUCCESS' }, { field: 'ref', operator: 'eq', value: '' }] } })]);
    // What is expected is changed as a sentence.
    await ui.put('Value 1', 'FAILED', 'change');
    await ui.click('app-expect .ico', 'Remove the check of ref');
    expect(run.mock.lastCall![1]![0].expect).toEqual({ kind: 'own', checks: [{ field: 'status', operator: 'eq', value: 'FAILED' }] });
    await ui.click('app-bench header .btn', 'Run all 2');
    expect(run.mock.lastCall![1]!.map((i) => i.expect.kind)).toEqual(['own', undefined]);
    // A new page finds them again.
    const cases = TestBed.inject(Cases);
    cases.start();
    expect(kept().length).toBe(1);
    await ui.click('.called .ico', 'Remove this test case');
    expect(kept()).toEqual([]);
    ui.desk.toast()!.action!.run();
    expect(kept().length).toBe(1);
  });

  it('expect a stop where a check stopped it, and that it works where the template broke', async () => {
    const ui = await open(test(() => ({ status: 'failed', ok: true, said: 'Stopped, as it should be: code is missing', output: '' })));
    await ui.click('.keep .btn', 'Keep it as a test case');
    expect(ui.find<HTMLInputElement>('[aria-label="The message it stops with"]').value).toBe('code is missing');
    const other = await open(test(() => ({ status: 'failed', ok: false, said: 'id is missing', output: '' })));
    await other.click('.keep .btn', 'Keep it as a test case');
    expect(other.text('app-expect p')).toEqual(['Any output is fine, as long as it works.']);
  });

  it('go along when the template is saved', async () => {
    const ui = await open();
    await ui.click('.keep .btn', 'Keep it as a test case');
    const works = TestBed.inject(Works);
    const before = works.current()!;
    const after = { ...before, id: 'KE-KE-zuri', opco: 'KE', live: { id: 'zuri', tenantId: 'KE' } };
    TestBed.inject(Cases).move(before, after);
    expect([TestBed.inject(Cases).of(before, 'response').length, TestBed.inject(Cases).of(after, 'response').length]).toEqual([0, 1]);
  });
});

describe('the address of the partner', () => {
  const api_ = (id: string, more: Partial<Operation> = {}): Operation => ({ id, name: id, method: 'POST', url: `https://uat.zuri.example/v1/${id}`, path: `/${id}`, page: null, preset: null, request: null, response: null, errorResponse: null, headers: [], warnings: [], review: [], skipped: { category: 'OTHER', reason: 'None of ours.' }, ...more });
  const open = async (document: object) => {
    const ui = await show(PartnerPage, { document: async () => ({ partner: 'Zuri', filename: 'zuri.pdf', warnings: [], ...document }) });
    await TestBed.inject(Partners).read(new File(['x'], 'zuri.pdf'));
    window.dispatchEvent(new HashChangeEvent('hashchange'));
    await ui.settle();
    return ui;
  };
  const addresses = () => TestBed.inject(Partners).all()[0].operations.map((o) => o.url);

  it('is one of the domains in the document, and choosing another one changes every API', async () => {
    const ui = await open({ operations: [api_('pay'), api_('far', { url: 'https://other.example/x' })], domains: [{ label: 'UAT', url: 'https://uat.zuri.example/v1' }, { label: 'Production', url: 'https://api.zuri.example/v1' }] });
    expect([ui.text('.where .tabs button'), ui.text('.where p')]).toEqual([['UAT', 'Production'], ['From the document. 1 of the APIs below is at another address.']]);
    await ui.click('.where button', 'Production');
    expect([addresses(), ui.find<HTMLInputElement>('#p-base').value]).toEqual([['https://api.zuri.example/v1/pay', 'https://other.example/x'], 'https://api.zuri.example/v1']);
  });

  it('is a dummy one when the document has none, until someone enters it', async () => {
    const ui = await open({ operations: [api_('pay', { url: 'https://dummy.partner.example/v1/pay', dummyUrl: true, addressNote: 'A dummy one.' })], domains: [] });
    expect([ui.text('.top .state'), ui.find<HTMLInputElement>('#p-base').value]).toEqual([['dummy address'], 'https://dummy.partner.example']);
    const box = ui.find<HTMLInputElement>('#p-base');
    box.value = 'no domain';
    box.dispatchEvent(new Event('change'));
    await ui.settle();
    expect([box.value, ui.desk.toast()!.tone]).toEqual(['https://dummy.partner.example', 'bad']);
    box.value = 'api.zuri.example/';
    box.dispatchEvent(new Event('change'));
    await ui.settle();
    expect([addresses(), ui.text('.top .state')]).toEqual([['https://api.zuri.example/v1/pay'], []]);
  });

  it('goes to what was built from the document, and not to a live template', async () => {
    const ui = await open({ operations: [api_('pay')], domains: [{ label: '', url: 'https://uat.zuri.example/v1' }] });
    const [works, partners] = [TestBed.inject(Works), TestBed.inject(Partners)];
    const id = works.add(works.from({ kind: 'built', sides: { response: view() }, url: 'https://uat.zuri.example/v1/pay' }));
    partners.change(partners.all()[0].id, 'pay', { work: id });
    partners.rebase(partners.all()[0].id, 'https://new.zuri.example');
    expect(works.all().find((w) => w.id === id)!.url).toBe('https://new.zuri.example/pay');
    works.patch(id, { live: { id: 'zuri', tenantId: 'KE' } });
    partners.rebase(partners.all()[0].id, 'https://later.zuri.example');
    expect(works.all().find((w) => w.id === id)!.url).toBe('https://new.zuri.example/pay');
    ui.fixture.destroy();
  });

  it('keeps what is constant behind the question mark, also when the domain changes', async () => {
    const [whole, kept] = ['https://uat.zuri.example/gw?channel=airtel&msisdn=2547', 'https://uat.zuri.example/gw?channel=airtel'];
    const ui = await open({ operations: [api_('pay', { url: whole, templateUrl: kept })], domains: [{ label: '', url: 'https://uat.zuri.example' }] });
    const [works, partners] = [TestBed.inject(Works), TestBed.inject(Partners)];
    const id = works.add(works.from({ kind: 'built', sides: { response: view() }, url: kept }));
    partners.change(partners.all()[0].id, 'pay', { work: id });
    partners.rebase(partners.all()[0].id, 'https://new.zuri.example');
    expect([addresses(), works.all().find((w) => w.id === id)!.url]).toEqual([['https://new.zuri.example/gw?channel=airtel&msisdn=2547'], 'https://new.zuri.example/gw?channel=airtel']);
    ui.fixture.destroy();
  });

  it('is saved as it is, and only one from before loses its example values', async () => {
    const draft = { action: 'create', kind: 'template', opco: 'KE', params: { id: 'zuri', tenantId: 'KE' }, body: {}, changes: [], missing: [], warnings: [], name: 'zuri' };
    const url = 'https://uat.zuri.example/gw?action=pay';
    for (const [exact, shown] of [[true, url], [undefined, 'https://uat.zuri.example/gw']] as const) {
      const ui = await show(Save, { draftTemplate: async () => draft }, work(view(), { who: 'Zuri', url, exact }), () => ({ work: TestBed.inject(Works).all()[0] }));
      await ui.settle(5);
      expect(ui.find<HTMLInputElement>('#save-url').value).toBe(shown);
      ui.fixture.destroy();
      TestBed.resetTestingModule();
    }
  });

  it('is said to be a dummy one when saving, which stays possible', async () => {
    const dummy = 'https://dummy.partner.example/v1/pay';
    const draft = { action: 'create', kind: 'template', opco: 'KE', params: { id: 'zuri', tenantId: 'KE' }, body: {}, changes: [], missing: [], warnings: [], name: 'zuri' };
    const ui = await show(Save, { draftTemplate: async () => draft }, work(view(), { who: 'Zuri', url: dummy, dummy }), () => ({ work: TestBed.inject(Works).all()[0] }));
    await ui.settle(5);
    expect([ui.text('.say.warn')[0]?.slice(0, 23), ui.find<HTMLButtonElement>('.btn.main').disabled]).toEqual(['This is a dummy address', false]);
    const box = ui.find<HTMLInputElement>('#save-url');
    box.value = 'https://api.zuri.example/v1/pay';
    box.dispatchEvent(new Event('input'));
    await ui.settle();
    expect(ui.text('.say.warn')).toEqual([]);
  });

  it('tells the backend how a live template was when it was opened, so that a change of somebody else is noticed', async () => {
    const draft = { action: 'update', kind: 'template', opco: 'KE', params: { id: 'zuri', tenantId: 'KE' }, body: {}, changes: [], missing: [], warnings: ['The response template was changed in Sculpt by somebody else after you opened it here.'], name: 'zuri', lines: {} };
    const live = { live: { id: 'zuri', tenantId: 'KE' }, record: {} };
    const ui = await show(Save, { draftTemplate: async () => draft, elsewhere: async () => ({ places: [], unclear: [] }) }, work(view(), live), () => ({ work: { ...TestBed.inject(Works).all()[0], sides: { response: { view: view({ template: 'MINE' }), first: 'T', past: [], future: [] } } } }));
    await ui.settle(5);
    const sent = api['draftTemplate'].mock.calls[0][0];
    expect([sent.was, sent.parts[0].template, ui.text('.say.warn')]).toEqual([{ response: 'T' }, 'MINE', [draft.warnings[0]]]);
  });

  it('reads what someone types as a domain', () => {
    expect(['api.x.com', 'http://10.1.1.1:8080/gw/', 'not one', 'https://x.com/a?b=1', ''].map(tidy)).toEqual(['https://api.x.com', 'http://10.1.1.1:8080/gw', '', '', '']);
    expect(baseOf({ operations: [], domains: [{ label: '', url: 'https://x.com/' }] } as never)).toBe('https://x.com');
  });
});
