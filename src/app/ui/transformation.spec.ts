import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { compare } from '../core/diff';
import { Part, Row, TestInput, View } from '../core/models';
import { Session } from '../core/session';
import { Works } from '../core/works';
import { WorkPage } from '../pages/work';
import { ANSWERS, toTransformation } from './testing';

const row = (target_field: string): Row => ({ target_field, source_field: 'x', kind: 'field', value: '1', sample: '1', input: '1', reason: '', confidence: 1, line: 1 });
const view = (direction: 'REQUEST' | 'RESPONSE', more: Partial<View> = {}): View => ({
  direction, source_format: 'JSON', target_format: 'JSON', template: 'T', source: '{"a":"1"}', headers: { h: 'x' }, properties: {}, target: '{"ref":"1"}', notes: {}, rows: [row('ref')], checks: [], sources: [],
  test: { status: 'passed', error: '', output: '{"ref":"9"}', note: '', made: false }, unreadable: '', completed: 0, said: [], not_sent: [], to_check: 0, ...(direction === 'REQUEST' ? { url: 'https://bank.example/pay' } : { failure: '{"code":"91"}' }), ...more,
});
let api: Record<string, ReturnType<typeof vi.fn>>;
const now = () => TestBed.inject(Works).current()!;

/** The window of one transformation, over its flow template. */
async function edit(kind: string, answers: Record<string, unknown> = {}, sides: Partial<Record<'request' | 'response', View>> = { request: view('REQUEST'), response: view('RESPONSE') }, extra = {}) {
  TestBed.resetTestingModule();
  const ran = async (part: Part, inputs: TestInput[] = []) => (inputs.length ? { inputs: [], runs: inputs.map(({ id }) => ({ id, status: 'passed', ok: true, said: 'Works', error: '', output: `{"ref":"${part.template}"}`, fixes: [] })) } : ANSWERS.test(part));
  api = Object.fromEntries(Object.entries({ ...ANSWERS, test: ran, presets: async () => [], open: async (part: View) => ({ ...view(part.direction), ...part }), ...answers }).map(([name, answer]) => [name, vi.fn(answer as () => unknown)]));
  TestBed.configureTestingModule({ providers: [{ provide: Api, useValue: api }] });
  TestBed.inject(Session).signIn('B0000001');
  const desk = TestBed.inject(Desk);
  desk.status.set({ connected: true, writes: true, opcos: [{ code: 'UG', name: 'Uganda', currency: 'UGX' }] });
  desk.online.set(true);
  const works = TestBed.inject(Works);
  location.hash = `#/t/${works.add(works.from({ kind: 'built', sides, url: 'https://bank.example/pay', method: 'POST' }, { name: 'Bank', who: 'Bank', opco: 'UG', ...extra }))}`;
  window.dispatchEvent(new HashChangeEvent('hashchange'));
  const fixture = TestBed.createComponent(WorkPage);
  const root = fixture.nativeElement as HTMLElement;
  document.body.append(root);
  const settle = async () => {
    for (let i = 0; i < 4; i++) {
      TestBed.inject(ApplicationRef).tick();
      fixture.detectChanges();
      await new Promise((done) => setTimeout(done));
    }
    fixture.detectChanges();
  };
  const text = (selector: string) => [...root.querySelectorAll(selector)].map((e) => e.textContent!.replace(/\s+/g, ' ').trim());
  const box = (pane: string) => root.querySelector<HTMLTextAreaElement>(`.${pane} textarea`)!;
  const type = async (pane: string, value: string) => {
    box(pane).value = value;
    box(pane).dispatchEvent(new Event('input', { bubbles: true }));
    await settle();
  };
  const click = async (selector: string, words = '') => {
    const found = [...root.querySelectorAll<HTMLElement>(selector)].find((e) => e.textContent!.includes(words));
    if (!found) throw new Error(`No ${selector} with “${words}”`);
    found.click();
    await settle();
  };
  await settle();
  await toTransformation(root, settle, kind);
  return { root, desk, settle, text, box, type, click };
}

beforeEach(() => {
  localStorage.clear();
  location.hash = '';
});
afterEach(() => document.querySelectorAll('body > *').forEach((e) => e.remove()));

describe('the window of a transformation', () => {
  it('has the editor, the payload, what comes out, what is wanted and how they differ', async () => {
    const ui = await edit('Request');
    expect([ui.text('app-popup h2'), ui.text('.pane h3'), ui.text('app-popup .acts .btn')]).toEqual([['Request Transformation'], ['FreeMarker Editor', 'Payload', 'Response', 'Ideal Response', 'Response Diff'], ['Submit', 'Cancel', 'Reset', 'Test']]);
    // Our request stands there with its headers, the way Sculpt keeps it.
    expect([ui.box('code').value, JSON.parse(ui.box('payload').value), JSON.parse(ui.box('ideal').value), ui.text('.response app-code pre')]).toEqual(['T', { inputRequest: { a: '1' }, inputHeaders: { h: 'x' }, additionalProperties: {} }, { ref: '1' }, ['{ "ref": "9" }']]);
    expect([ui.text('.diff .state'), ui.text('.diff .value em')]).toEqual([['Same fields, 1 other value'], ['ideal: "1"']]);
    // The page behind it cannot be reached meanwhile.
    expect(ui.root.querySelector('app-details')!.hasAttribute('inert')).toBe(true);
  });

  it('runs what was typed with the payload when Test is pressed, and not before', async () => {
    const ui = await edit('Response');
    await ui.type('code', 'NEW');
    await ui.type('payload', '{"a": "2"}');
    expect([api['open'].mock.calls.length, ui.text('.acts .muted')]).toEqual([0, ['Changed. Press Test to see what comes out.']]);
    await ui.click('.test');
    expect(api['open'].mock.lastCall![0]).toMatchObject({ direction: 'RESPONSE', template: 'NEW', source: '{"a": "2"}' });
    expect(api['test'].mock.lastCall!.slice(0, 2)).toMatchObject([{ template: 'NEW' }, [{ source: '{"a": "2"}' }]]);
    expect([ui.text('.response .state'), ui.text('.response app-code pre')]).toEqual([['Works'], ['{ "ref": "NEW" }']]);
  });

  it('keeps everything with Submit, as one step', async () => {
    const ui = await edit('Request');
    await ui.type('code', 'NEW');
    await ui.type('payload', '{"inputRequest": {"a": "5"}, "inputHeaders": {"h": "y"}, "additionalProperties": {"p": "1"}}');
    await ui.type('ideal', '{"ref":"3"}');
    await ui.click('.submit');
    const side = now().sides.request!;
    expect([ui.root.querySelector('app-popup'), side.view.template, JSON.parse(side.view.source), side.view.headers, side.view.properties, side.view.target, side.past.length]).toEqual([null, 'NEW', { a: '5' }, { h: 'y' }, { p: '1' }, '{"ref":"3"}', 1]);
    expect(ui.desk.toast()!.text).toBe('Request Transformation is submitted. Create saves it to Sculpt.');
    expect(ui.root.querySelector('app-details')!.hasAttribute('inert')).toBe(false);
  });

  it('takes everything back with Reset and with Cancel, also what was tested', async () => {
    const ui = await edit('Request');
    const before = now().sides;
    await ui.type('code', 'NEW');
    await ui.click('.test');
    expect(now().sides.request!.view.template).toBe('NEW');
    await ui.click('.reset');
    expect([ui.box('code').value, now().sides]).toEqual(['T', before]);
    await ui.type('code', 'OTHER');
    await ui.click('.test');
    await ui.click('app-popup .cancel');
    expect([ui.root.querySelector('app-popup'), now().sides.request!.view.template]).toEqual([null, 'T']);
    // And one click has it back.
    ui.desk.toast()!.action!.run();
    expect(now().sides.request!.view.template).toBe('OTHER');
  });

  it('does not take a payload with a mistake in it', async () => {
    const ui = await edit('Response');
    await ui.type('payload', '{"a": ');
    await ui.click('.submit');
    expect([ui.text('.fault')[0].startsWith('The payload is not valid JSON'), api['open'].mock.calls.length, !!ui.root.querySelector('app-popup')]).toEqual([true, 0, true]);
  });

  it('marks the line of a mistake, and says what is wrong', async () => {
    const wrong = async (_: Part, inputs: TestInput[] = []) => ({ inputs: [], runs: inputs.map(({ id }) => ({ id, status: 'failed', ok: false, said: 'There is no such function.', error: 'Unknown function in line 2, column 1', output: '', fixes: [] })) });
    const ui = await edit('Request', { test: wrong });
    await ui.type('code', 'a\nb\nc');
    await ui.click('.test');
    expect([ui.text('.response .state'), ui.text('.told > p'), ui.root.querySelector('.code .row.mark')!.getAttribute('data-line')]).toEqual([['Failed'], ['There is no such function.'], '2']);
  });

  it('tries the reply of a partner that refuses, too', async () => {
    const ui = await edit('Response');
    await ui.click('.which button', 'Failed reply');
    expect([JSON.parse(ui.box('payload').value), api['test'].mock.lastCall![1][0].source]).toEqual([{ code: '91' }, '{"code":"91"}']);
    await ui.type('payload', '{"code":"92"}');
    await ui.click('.submit');
    expect([now().sides.response!.view.failure, now().sides.response!.view.source]).toEqual(['{"code":"92"}', '{"a":"1"}']);
  });

  it('closes with Escape, unless something was changed or something inside it is open', async () => {
    const ui = await edit('Request', { create: async () => ({ body: {} }) });
    const escape = async () => {
      (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
      await ui.settle();
    };
    await ui.click('app-popup [role=tab]', 'Field mapping');
    await ui.click('app-table .line', 'ref');
    expect(ui.root.querySelector('app-field')).not.toBeNull();
    await escape();
    expect([ui.root.querySelector('app-field'), !!ui.root.querySelector('app-popup')]).toEqual([null, true]);
    await ui.click('app-popup [role=tab]', 'FreeMarker Editor');
    await ui.type('code', 'NEW');
    await escape();
    expect(ui.root.querySelector('app-popup')).not.toBeNull();
    await ui.click('.reset');
    await escape();
    expect(ui.root.querySelector('app-popup')).toBeNull();
  });

  it('puts what is typed most around the selection', async () => {
    const ui = await edit('Request');
    ui.box('code').setSelectionRange(0, 1);
    await ui.click('.put .chip', '?has_content');
    expect(ui.box('code').value).toBe('(T)?has_content');
  });

  it('writes the header template into the field that Sculpt has for it, and tests it with our request', async () => {
    const live = { live: { id: 'bank-ug-Pay', tenantId: 'UG' }, record: { headerTemplate: '{"x": "1"}', status: 'ENABLED' }, name: 'bank-ug-Pay' };
    const ui = await edit('Header', {}, undefined, live);
    expect([ui.box('code').value, ui.text('.ideal .note')]).toEqual(['{"x": "1"}', ['Sculpt has no field for it, so it is only compared here and not saved.']]);
    await ui.type('code', '{"x": "2"}');
    await ui.click('.test');
    expect(api['test'].mock.lastCall!.slice(0, 2)).toMatchObject([{ template: '{"x": "2"}', url: '', target: '' }, [{ source: '{"a":"1"}', headers: { h: 'x' } }]]);
    await ui.click('.submit');
    expect([now().settings, TestBed.inject(Works).raw(now())['headerTemplate']]).toEqual([{ headerTemplate: '{"x": "2"}' }, '{"x": "2"}']);
  });

  it('asks for a sample when a side is not there yet', async () => {
    const build = vi.fn(async () => ({ kind: 'built', sides: { response: view('RESPONSE') } }));
    const ui = await edit('Response', { build }, { request: view('REQUEST') });
    const box = ui.root.querySelector<HTMLTextAreaElement>('#side-theirs')!;
    box.value = '{"code": "00"}';
    box.dispatchEvent(new Event('input', { bubbles: true }));
    await ui.settle();
    await ui.click('.empty .btn', 'Generate the template');
    expect([build.mock.calls.length, ui.text('.pane h3').length]).toEqual([1, 5]);
  });
});

describe('a response beside the ideal one', () => {
  const kinds = (got: string, ideal: string) => compare(got, ideal).lines.filter((line) => line.kind !== 'same').map((line) => `${line.kind} ${line.text.trim()}${line.ideal === undefined ? '' : ' / ' + line.ideal}`);
  it('says which fields are missing and which are not wanted, whatever their order', () => {
    expect(kinds('{"b":1,"a":2,"x":{"y":1}}', '{"a":2,"b":1}')).toEqual(['extra "x": {', 'extra "y": 1', 'extra }']);
    expect(compare('{"a":1}', '{"a":1,"c":{"d":2}}')).toMatchObject({ missing: 2, extra: 0, values: 0 });
  });
  it('shows another value, and counts it as no mistake', () => {
    expect([kinds('{"a":"1","n":null}', '{"a":"2","n":"x"}'), compare('{"a":"1"}', '{"a":"2"}')]).toMatchObject([['value "a": "1", / "2"', 'value "n": null / "x"'], { missing: 0, extra: 0, values: 1 }]);
  });
  it('compares every item of a list with what an item should have', () => {
    expect(kinds('[{"a":1,"b":2},{"a":3}]', '[{"a":1,"b":2}]')).toEqual(['value "a": 3, / 1', 'missing "b": 2']);
    expect([kinds('[]', '[]'), kinds('[]', '[{"a":1}]')]).toEqual([[], ['missing {', 'missing "a": 1', 'missing }']]);
  });
  it('keeps every digit of a long number', () => {
    expect(kinds('{"a":12345678901234567890}', '{"a":12345678901234567891}')).toEqual(['value "a": 12345678901234567890 / 12345678901234567891']);
  });
  it('does the same for XML and for lines', () => {
    expect(kinds('<C><A>1</A><B>2</B></C>', '<C><A>7</A><D>2</D></C>')).toEqual(['value <A>1</A> / <A>7</A>', 'missing <D>2</D>', 'extra <B>2</B>']);
    expect(kinds('3=000000\n4=100', '3=000000\n4=200\n11=1')).toEqual(['value 4=100 / 4=200', 'missing 11=1']);
    expect(kinds('https://a.example/1', 'https://a.example/2')).toEqual(['value https://a.example/1 / https://a.example/2']);
  });
});
