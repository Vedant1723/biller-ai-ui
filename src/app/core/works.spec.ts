import { TestBed } from '@angular/core/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Api, partOf } from './api';
import { Desk } from './desk';
import { Built, Draft, Remark, Row, Side, View } from './models';
import { Nav } from './nav';
import { Session } from './session';
import { titled, Works } from './works';

const row = (target_field: string, source_field: string): Row => ({ target_field, source_field, kind: 'field', value: '1', sample: '1', input: '1', reason: '', confidence: 1 });
export const side = (template: string, more: Partial<View> = {}): View => ({
  direction: 'REQUEST', source_format: 'JSON', target_format: 'JSON', template, source: '{"a": 1}', headers: {}, properties: {}, target: '{"x": 1}', notes: {}, rows: [row('x', 'a')], checks: [], sources: [{ name: 'a', value: '1', used: 1 }],
  test: { status: 'passed', error: '', output: '{"x": 1}', note: '', made: false }, unreadable: '', completed: 0, said: [], not_sent: [], to_check: 0, ...more,
});
const built = (more: Partial<Built> = {}): Built => ({ kind: 'built', sides: { request: side('one') }, preset: { id: 'ProcessTxn', name: 'Process transaction' }, name: '', url: '', method: 'POST', ...more });

/** The store with a backend that answers what a test says. */
function start(answers: Partial<Record<keyof Api, (...args: never[]) => unknown>> = {}, who = 'B0000001') {
  TestBed.resetTestingModule();
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: { find: async () => ({ items: [] }), ...answers } }] });
  TestBed.inject(Session).signIn(who);
  const works = TestBed.inject(Works);
  works.start();
  return { works, desk: TestBed.inject(Desk), nav: TestBed.inject(Nav), now: () => works.current()!, template: (s: Side = 'request') => works.current()!.sides[s]!.view.template };
}

describe('what someone works on', () => {
  beforeEach(() => {
    localStorage.clear();
    location.hash = '';
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  });

  it('is built from a paste and opened at once', async () => {
    const build = vi.fn(async () => built());
    const t = start({ build });
    t.desk.opco.set('KE');
    await t.works.begin('{"x": 1}');
    expect(build).toHaveBeenCalledWith({ text: '{"x": 1}', country: 'KE' });
    expect([t.nav.page(), t.now().opco, t.now().side, t.works.dirty(t.now())]).toEqual(['t', 'KE', 'request', false]);
  });

  it('keeps our own request until the sample of the partner comes', async () => {
    const build = vi.fn(async (request: { text: string; ours?: object }) => (request.ours ? built() : { kind: 'ours', ours: request.text }));
    const t = start({ build });
    await t.works.begin('{"payer": 1}');
    expect([t.nav.page(), t.works.ours()]).toEqual(['home', '{"payer": 1}']);
    await t.works.begin('{"x": 1}');
    expect(build).toHaveBeenLastCalledWith({ text: '{"x": 1}', country: '', ours: { request: '{"payer": 1}' } });
    expect([t.nav.page(), t.works.ours()]).toEqual(['t', '']);
  });

  it('is built from our own request and response when someone entered them, also when it is built again', async () => {
    const build = vi.fn(async (_: { ours?: object }) => built({ preset: null, sides: { request: side('one', { source: '{"id": 1}', headers: { 'x-till': '4' } }), response: side('two', { direction: 'RESPONSE', source: '{"ok": 1}', target: '{"state": 1}' }) } }));
    const open = vi.fn(async (part: View) => ({ ...side(part.template), ...part }));
    const t = start({ build, open });
    const ours = { request: '{"inputRequest": {"id": 1}, "inputHeaders": {"x-till": "4"}}', response: '{"state": 1}' };
    await t.works.make({ request: '{"x": 1}', response: '{"ok": 1}', ours: { ...ours, failure: ' ' } as never }, 'Zuri', 'KE', { url: 'https://zuri.example', httpMethod: 'PUT', status: 'DISABLED' });
    expect(build).toHaveBeenLastCalledWith({ request: '{"x": 1}', response: '{"ok": 1}', url: 'https://zuri.example', method: 'PUT', ours });
    expect([t.now().ours, t.now().preset, t.now().url, t.now().method, t.now().settings, t.now().who]).toEqual([ours, null, 'https://zuri.example', 'PUT', { status: 'DISABLED' }, 'Zuri']);
    // Headers go along, and what someone changed on the page is what counts.
    await t.works.edit(t.now(), 'response', { target: '{"state": 1, "kwh": 2}' });
    await t.works.rebuild(t.now());
    expect(build.mock.lastCall![0].ours).toEqual({ request: '{"inputRequest":"{\\"id\\": 1}","inputHeaders":{"x-till":"4"},"additionalProperties":{}}', response: '{"state": 1, "kwh": 2}' });
    // One of our APIs that someone chooses takes its place.
    build.mockResolvedValue(built());
    await t.works.rebuild(t.now(), 'ProcessTxn');
    expect([build.mock.lastCall![0], t.now().ours, t.now().preset!.id]).toEqual([expect.objectContaining({ preset: 'ProcessTxn', ours: {} }), undefined, 'ProcessTxn']);
  });

  it('keeps our request once someone changed it, and leaves it to one of our APIs until then', async () => {
    const build = vi.fn(async (_: { ours?: object }) => built());
    const t = start({ build, open: async (part: View) => ({ ...side(part.template), ...part }), change: async (part: View) => side(part.template, { source: '{"a": 1, "orderDetails": {"plan": "GOLD"}}', said: [] }) });
    await t.works.begin('x');
    await t.works.rebuild(t.now());
    expect(build.mock.lastCall![0].ours).toEqual({});
    // One more field in our request, asked for with a click.
    await t.works.change(t.now(), 'request', [{ target: 'x', ask: 'orderDetails.plan' }]);
    await t.works.rebuild(t.now());
    expect(build.mock.lastCall![0].ours).toEqual({ request: '{"a": 1, "orderDetails": {"plan": "GOLD"}}' });
    // The other side, with a response of our own.
    build.mockResolvedValue(built({ sides: { response: side('r', { direction: 'RESPONSE' }) } }));
    await t.works.addSide(t.now(), 'response', '{"ok": 1}', '{"state": 1}');
    expect([build.mock.lastCall![0], t.now().ours!.response, t.now().side]).toEqual([{ response: '{"ok": 1}', preset: 'ProcessTxn', ours: { response: '{"state": 1}' }, country: '' }, '{"state": 1}', 'response']);
  });

  it('builds a live template again from what it has itself, and still knows that its sample was made up', async () => {
    const build = vi.fn(async (_: { ours?: object }) => built({ preset: null }));
    const t = start({ build, live: async () => ({ kind: 'live', name: 'acme-ke-Pay', params: { id: 'acme-ke-Pay', tenantId: 'KE' }, record: {}, sides: { request: side('live', { made: true }) } }) });
    await t.works.openLive('KE', 'acme-ke-Pay', 'KE');
    await t.works.rebuild(t.now());
    expect([build.mock.lastCall![0].ours, t.now().sides.request!.view.made]).toEqual([{ request: '{"a": 1}' }, true]);
  });

  it('starts from nothing with a template that is ready for its first field', async () => {
    const open = vi.fn(async (part: View) => ({ ...side(part.template, { rows: [] }), ...part }));
    const t = start({ open });
    await t.works.blank('Zuri', 'KE', { flowName: 'zuri-ke-Pay', headers: { a: '1' } });
    expect([t.now().name, t.now().opco, t.now().flow, t.now().headers, t.template()]).toEqual(['Zuri', 'KE', 'zuri-ke-Pay', { a: '1' }, '<#assign body = JsonUtils.getJsonAsMap(input)>\n{\n}']);
    await t.works.blank('', 'KE', {}, { request: '<Pay><id>1</id></Pay>', response: '' }, 'XML');
    expect([open.mock.lastCall![0], t.now().ours]).toEqual([expect.objectContaining({ source_format: 'XML', target_format: 'XML', source: '<Pay><id>1</id></Pay>', template: "<#assign body = xml['child::node()']>\n" }), { request: '<Pay><id>1</id></Pay>' }]);
  });

  it('keeps every other field of the flow template with it, but never a key in this browser', async () => {
    const record = { url: 'https://a.example', status: 'ENABLED', headers: { 'x-api-key': '••••••' }, requestTemplate: 'live' };
    const draft = vi.fn(async (_: object) => ({}));
    const t = start({ live: async () => ({ kind: 'live', name: 'acme-ke-Pay', params: { id: 'acme-ke-Pay', tenantId: 'KE' }, record, sides: { request: side('live') } }), draftTemplate: draft });
    await t.works.openLive('KE', 'acme-ke-Pay', 'KE');
    t.works.set(t.now(), 'status', 'DISABLED');
    t.works.set(t.now(), 'headers', { 'x-api-key': 'demo-key-not-real', 'x-till': '4' });
    expect([t.works.dirty(t.now()), t.now().settings]).toEqual([true, { status: 'DISABLED', headers: { 'x-api-key': 'demo-key-not-real', 'x-till': '4' } }]);
    const kept = Object.values({ ...localStorage }).join();
    expect([kept.includes('DISABLED'), kept.includes('demo-key-not-real')]).toEqual([true, false]);
    // What is as it was is no change any more.
    t.works.set(t.now(), 'status', 'ENABLED');
    t.works.set(t.now(), 'headers', { 'x-api-key': '••••••' });
    expect([t.works.dirty(t.now()), t.now().settings]).toEqual([false, undefined]);
  });

  it('is one record as JSON, exactly as it is live where nobody changed it', async () => {
    const sample = '{"inputRequest":{"a":1},"inputHeaders":{},"additionalProperties":{}}';
    const record = { id: 'x', flowName: 'acme-ke-Pay', tenantId: 'KE', url: 'https://a.example', requestTemplate: 'live $body.x', requestInput: sample, idealRequestOutput: '{ "x": 1 }', requestTransformationType: 'jsonToJson', responseTemplate: 'back', responsePayload: null, responseTransformationType: null };
    const sides = { request: side('live ${body.x}'), response: side('back', { direction: 'RESPONSE', source: '{"made": "up"}', made: true, target: '' }) };
    const open = vi.fn(async (part: View) => ({ ...side(part.template), ...part }));
    const t = start({ live: async () => ({ kind: 'live', name: 'acme-ke-Pay', params: { id: 'acme-ke-Pay', tenantId: 'KE' }, record, sides }), open });
    await t.works.openLive('KE', 'acme-ke-Pay', 'KE');
    // Braces that the page completes, a sample that was made up and another layout are no change.
    expect([t.works.raw(t.now()), t.works.dirty(t.now())]).toEqual([record, false]);
    await t.works.edit(t.now(), 'request', { source: '{"a": 2}' });
    expect([JSON.parse(t.works.raw(t.now())['requestInput'] as string).inputRequest, t.works.dirty(t.now())]).toEqual([{ a: 2 }, true]);
    t.works.undo(t.now().id, 'request');
    expect([t.works.raw(t.now()), t.works.dirty(t.now())]).toEqual([record, false]);
  });

  it('takes a record that someone wrote as JSON apart, and says what cannot be changed', async () => {
    const record = { id: 'x', flowName: 'acme-ke-Pay', tenantId: 'KE', url: 'https://a.example', requestTemplate: 'live', requestInput: '{"a": 1}', requestTransformationType: 'JSONTOJSON' };
    const open = vi.fn(async (part: View) => ({ ...side(part.template), ...part }));
    const t = start({ live: async () => ({ kind: 'live', name: 'acme-ke-Pay', params: { id: 'acme-ke-Pay', tenantId: 'KE' }, record, sides: { request: side('live', { target: '' }) } }), open });
    await t.works.openLive('KE', 'acme-ke-Pay', 'KE');
    const { url: _, ...others } = record;
    expect(await t.works.rewrite(t.now(), { ...others, id: 'y', flowName: 'z', namespace: 'n', requestTemplate: 'NEW', responseTemplate: 'BACK', responsePayload: '<a/>', responseTransformationType: 'XMLTOJSON' })).toEqual({ fixed: ['id', 'flowName'], failed: false });
    expect([t.template(), t.template('response'), t.now().sides.response!.view.source_format, t.now().settings]).toEqual(['NEW', 'BACK', 'XML', { url: null, namespace: 'n' }]);
    // Only what is different is read again, and nothing else is changed when that fails.
    open.mockClear();
    open.mockRejectedValueOnce(new Error('This is no template.'));
    expect(await t.works.rewrite(t.now(), { ...t.works.raw(t.now()), status: 'DISABLED', requestTemplate: 'BAD' })).toEqual({ fixed: [], failed: true });
    expect([open.mock.calls.length, t.template(), t.now().settings, t.desk.toast()!.text]).toEqual([1, 'NEW', { url: null, namespace: 'n' }, 'This is no template.']);
  });

  it('goes back and forward through every change, and says what is not saved', async () => {
    const change = vi.fn(async (part: View, changes: object[]) => side(part.template + '+' + Object.values(changes[0])[0], { said: ['x now comes from b'] }));
    const t = start({ build: async () => built(), change });
    await t.works.begin('x');
    expect(await t.works.change(t.now(), 'request', [{ target: 'x', source: 'b' }])).toBe('done');
    await t.works.change(t.now(), 'request', [{ target: 'y', source: 'c' }]);
    expect([t.template(), t.works.dirty(t.now()), t.desk.toast()!.text]).toEqual(['one+x+y', true, 'x now comes from b.']);
    // The backend gets only what it needs.
    expect(Object.keys(change.mock.calls[0][0])).toContain('rows');
    t.desk.toast()!.action!.run();
    expect(t.template()).toBe('one+x');
    t.works.undo(t.now().id, 'request');
    expect([t.template(), t.works.dirty(t.now())]).toEqual(['one', false]);
    t.works.undo(t.now().id, 'request');
    t.works.redo(t.now().id, 'request');
    t.works.redo(t.now().id, 'request');
    expect(t.template()).toBe('one+x+y');
    // A new change after going back starts from there.
    t.works.undo(t.now().id, 'request');
    await t.works.change(t.now(), 'request', [{ target: 'z', source: 'c' }]);
    expect([t.template(), t.now().sides.request!.future]).toEqual(['one+x+z', []]);
  });

  it('asks back when words can mean several fields, and says when a change is not possible', async () => {
    const question = { text: 'Which one?', options: ['a', 'b'], sentence: 'set {} to 1' };
    const t = start({ build: async () => built(), change: vi.fn().mockResolvedValueOnce({ question }).mockRejectedValueOnce(new Error('The template has no field q.')) });
    await t.works.begin('x');
    expect(await t.works.change(t.now(), 'request', [], 'set ref to 1')).toEqual({ question });
    expect(await t.works.change(t.now(), 'request', [], 'set q to 1')).toBeUndefined();
    expect([t.template(), t.desk.toast()]).toEqual(['one', expect.objectContaining({ text: 'The template has no field q.', tone: 'bad' })]);
  });

  it('is there again after a reload, for this person only', async () => {
    const open = vi.fn(async (part: { template: string }) => side(part.template));
    const first = start({ build: async () => built({ sides: { request: side('one'), response: side('two', { direction: 'RESPONSE', failure: 'no' }) } }), change: async () => side('one!'), open });
    await first.works.begin('x');
    await first.works.change(first.now(), 'request', [{ target: 'x', source: 'b' }]);
    const id = first.now().id;
    const again = start({ open });
    expect([again.works.all().length, again.works.asleep(id), again.now().sides]).toEqual([1, true, {}]);
    await again.works.wake(id);
    expect([again.template(), again.template('response'), again.now().sides.response!.view.failure, again.works.dirty(again.now()), again.works.asleep(id)]).toEqual(['one!', 'two', 'no', true, false]);
    // Only the texts are kept. Tables and outputs are read again, so the browser has room for many.
    expect(localStorage.getItem('biller-ai.works.B0000001')).not.toContain('"rows"');
    expect(start({}, 'B0000002').works.all()).toEqual([]);
  });

  it('opens a live template, and keeps changes that were not saved when it is opened again', async () => {
    const live = vi.fn(async (opco: string, flow: string) => built({ kind: 'live', name: flow, opco, params: { id: flow, tenantId: opco }, record: { flowName: flow } }));
    const t = start({ live, change: async () => side('changed') });
    await t.works.openLive('KE', 'acme-pay');
    expect([t.now().id, t.now().name, t.now().live]).toEqual(['KE-KE-acme-pay', 'acme-pay', { id: 'acme-pay', tenantId: 'KE' }]);
    await t.works.change(t.now(), 'request', [{ target: 'x', source: 'b' }]);
    t.nav.go();
    await t.works.openLive('KE', 'acme-pay');
    expect([live.mock.calls.length, t.template()]).toEqual([1, 'changed']);
    await t.works.openLive('KE', 'acme-pay', 'KE', true);
    expect([live.mock.calls.length, t.template(), t.works.all().length]).toEqual([2, 'one', 1]);
  });

  it('says whether the input was made up, until someone writes a real one', async () => {
    const open = vi.fn(async (part: View) => side(part.template, { made: part.made }));
    const change = vi.fn(async (part: View) => side('changed', { made: part.made }));
    const t = start({ build: async () => built({ sides: { request: side('one', { made: true }) } }), open, change });
    await t.works.begin('x');
    await t.works.change(t.now(), 'request', [{ target: 'x', source: 'b' }]);
    await t.works.edit(t.now(), 'request', { target: '{"x": 2}' });
    expect([partOf(t.now().sides.request!.view).made, open.mock.lastCall![0].made]).toEqual([true, true]);
    await t.works.edit(t.now(), 'request', { source: '{"a": 2}' });
    expect(partOf(t.now().sides.request!.view).made).toBe(false);
  });

  it('becomes a live template when it is saved', async () => {
    const draft = { action: 'create', kind: 'template', opco: 'KE', params: { id: 'acme-ke' }, body: { tenantId: 'KE', url: 'https://acme.example' }, changes: [], fingerprint: '', missing: [], warnings: [] } as Draft;
    const t = start({ build: async () => built(), change: async () => side('two'), apply: async () => ({ kind: 'saved', reply: 'Saved.', record: { flowName: 'acme-ke' } }) });
    await t.works.begin('x');
    await t.works.change(t.now(), 'request', [{ target: 'x', source: 'b' }]);
    await t.works.apply(t.now(), draft);
    expect([t.nav.parts(), t.now().live, t.now().name, t.now().url, t.works.dirty(t.now()), t.works.all().length]).toEqual([['KE-KE-acme-ke'], { id: 'acme-ke', tenantId: 'KE' }, 'acme-ke', 'https://acme.example', false, 1]);
  });

  it('can be taken off the list, and put back', async () => {
    const t = start({ build: async () => built() });
    await t.works.begin('x');
    t.works.remove(t.now().id);
    expect([t.works.all().length, t.nav.page()]).toEqual([0, 'home']);
    t.desk.toast()!.action!.run();
    expect(t.works.all().length).toBe(1);
  });

  it('goes on when the browser has no room left: the oldest work makes way', async () => {
    let n = 0;
    const t = start({ build: async () => built({ sides: { request: side('template ' + n++) } }) });
    for (let i = 0; i < 4; i++) {
      await t.works.begin('x');
      t.works.patch(t.now().id, { updated: i }, false);
    }
    const write = vi.spyOn(Session.prototype, 'write').mockImplementation((_key, value) => {
      if (JSON.parse(value).length > 2) throw new DOMException('full', 'QuotaExceededError');
      expect(JSON.parse(value).map((w: { sides: { request: { part: View } } }) => w.sides.request.part.template)).toEqual(['template 3', 'template 2']);
    });
    t.works.patch(t.now().id, { name: 'Newest' }, false);
    expect(write).toHaveBeenCalled();
    write.mockRestore();
  });

  it.each([
    [{ url: 'https://api.acme-power.example/pay' }, ['Acme power', 'Acme power', undefined]],
    // The path of an address says what is called, and not who.
    [{ url: 'https://uat.payments.acme.co.ke/v1/pay', name: 'pay' }, ['Acme', 'Acme', undefined]],
    [{ url: 'https://10.0.0.7/pay' }, ['New partner', '', undefined]],
    [{ name: 'acme-ke-Pay', kind: 'opened' as const }, ['acme-ke-Pay', '', 'acme-ke-Pay']],
    [{ sides: { response: side('') } }, ['New partner', '', undefined]],
  ])('is called after the partner, as far as that is known: %#', (more, expected) => {
    const work = start().works.from(built(more));
    expect([titled(work), work.who, work.flow]).toEqual(expected);
  });

  it('is told from others by its fields until someone names it', async () => {
    const t = start({ build: async () => built({ sides: { request: side('', { rows: ['body.meter_no', 'amount', 'ref', 'phone'].map((n) => row(n, 'a')) }) } }) });
    await t.works.begin('x');
    expect([t.now().name, t.now().about]).toEqual(['', 'meter_no, amount, ref']);
    t.works.rename(t.now(), 'Kilima Power');
    expect([t.now().name, t.now().who]).toEqual(['Kilima Power', 'Kilima Power']);
  });

  it('shows what is worth a look in a live template until it is put right', async () => {
    const always: Remark = { side: 'response', kind: 'always', field: 'status', text: 'It always says SUCCESS.', fix: { label: 'Make it depend on code', changes: [{ target: 'status', rule: { branches: [], else: 'FAILED' } }] } };
    const bare: Remark = { side: 'request', kind: 'bare', field: 'body.a', text: '3 references have no braces.', fix: { label: 'Add the braces', changes: [], complete: true } };
    const fixed = { ...row('status', '=SUCCESS'), kind: 'fixed' as const };
    const change = vi.fn(async () => side('two', { rows: [{ ...fixed, kind: 'rule' }] }));
    const live = async () => built({ kind: 'live', name: 'acme', params: { id: 'acme', tenantId: 'KE' }, found: [always, bare], sides: { request: side('one'), response: side('one', { rows: [fixed] }) } });
    const t = start({ live, change, apply: async () => ({ kind: 'saved', reply: 'Saved.' }) });
    await t.works.openLive('KE', 'acme');
    // It opens where the more serious one is.
    expect([t.now().side, t.works.remarks(t.now(), 'response'), t.works.remarks(t.now(), 'request')]).toEqual(['response', [always], [bare]]);
    await t.works.fix(t.now(), always);
    expect([change.mock.calls[0].slice(1), t.works.remarks(t.now(), 'response')]).toEqual([[always.fix!.changes, ''], []]);
    t.works.undo(t.now().id, 'response');
    expect([t.works.remarks(t.now(), 'response'), t.works.dirty(t.now())]).toEqual([[always], false]);
    // Braces are written when it is saved.
    await t.works.fix(t.now(), bare);
    expect([t.works.dirty(t.now()), t.works.remarks(t.now(), 'request')]).toEqual([true, []]);
    await t.works.apply(t.now(), { action: 'update', opco: 'KE', params: { id: 'acme' }, body: {} } as Draft);
    expect([t.works.dirty(t.now()), t.works.remarks(t.now(), 'request')]).toEqual([false, []]);
    t.works.leave(t.now(), always);
    expect(t.now().found).toEqual([]);
  });

  it('shows a meter number that is written like a phone number until it is sent as it is', async () => {
    const number: Remark = { side: 'request', kind: 'number', field: 'meterNo', text: 'It is written like a phone number.', fix: { label: 'Send it as it is', changes: [{ target: 'meterNo', source: 'order.account', format: 'none' }] } };
    const meter = { ...row('meterNo', 'order.account'), format: 'phone:0/1' };
    const change = vi.fn(async () => side('two', { rows: [{ ...meter, format: undefined }] }));
    const t = start({ live: async () => built({ kind: 'live', name: 'acme', params: { id: 'acme', tenantId: 'KE' }, found: [number], sides: { request: side('one', { rows: [meter] }), response: side('one') } }), change });
    await t.works.openLive('KE', 'acme');
    expect([t.now().side, t.works.remarks(t.now(), 'request'), t.works.remarks(t.now(), 'response')]).toEqual(['request', [number], []]);
    await t.works.fix(t.now(), number);
    expect([change.mock.calls[0].slice(1), t.works.remarks(t.now(), 'request')]).toEqual([[number.fix!.changes, ''], []]);
  });

  it('reads a template again that got the same change from another country', async () => {
    const live = vi.fn(async (opco: string, flow: string) => built({ kind: 'live', name: flow, opco, params: { id: flow, tenantId: opco } }));
    const t = start({ live, change: async () => side('mine'), apply: async () => ({ kind: 'saved', reply: '' }) });
    const there = { action: 'update', opco: 'UG', params: { id: 'acme-ug', tenantId: 'UG' }, body: {} } as Draft;
    await t.works.openLive('UG', 'acme-ug');
    await t.works.applyThere(there);
    expect(t.works.all()).toEqual([]);
    // Changes that someone has not saved yet are not thrown away for it.
    await t.works.openLive('UG', 'acme-ug');
    await t.works.change(t.now(), 'request', [{ target: 'x', source: 'b' }]);
    await t.works.applyThere(there);
    expect(t.works.all().length).toBe(1);
  });
});
