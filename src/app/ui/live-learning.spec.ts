import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Api } from '../core/api';
import { CountryLearning, LearningStatus } from '../core/models';
import { Session } from '../core/session';
import { Store } from '../core/store';
import { LearningPage } from './learning-page';

const country = (opco: string, name: string, change: Partial<CountryLearning> = {}): CountryLearning => ({
  opco, name, state: 'never', problem: '', total: 0, read: 0, learned: 0, changed: 0, removed: 0, skipped: [], started_at: null, finished_at: null, ...change,
});
const status = (countries: CountryLearning[], change: Partial<LearningStatus> = {}): LearningStatus => ({
  running: countries.some((c) => ['waiting', 'running', 'stopping'].includes(c.state)), building: false, problem: '', every_hours: 0, countries, learned: null, ...change,
});
const learned = { templates: 28, patterns: 20, fields: 61, check: { tested: 40, correct: 38, correct_by_name_only: 21 }, updated_at: '2026-12-22T10:00:00Z' };

/** The page with a backend that gives these answers, one for each call. The last one stays. */
async function open(...answers: (LearningStatus | Error)[]) {
  const calls: string[] = [];
  const next = (call: string) => async () => {
    calls.push(call);
    const answer = answers.length > 1 ? answers.shift()! : answers[0];
    if (answer instanceof Error) throw answer;
    return answer;
  };
  const model = vi.fn(async () => ({ version: null, approved_payloads: 0, learned_mappings: 0, check: null }));
  const presets = vi.fn(async () => ({ presets: [] }));
  TestBed.configureTestingModule({
    providers: [{ provide: Api, useValue: { model, fieldPresets: presets, learning: next('look'), learn: (opcos: string[]) => next('learn ' + opcos.join())(), stopLearning: next('stop') } }],
  });
  TestBed.inject(Session).signIn('B0000001');
  const page = TestBed.createComponent(LearningPage);
  const settle = async (ms = 0) => {
    await vi.advanceTimersByTimeAsync(ms);
    page.detectChanges();
    await vi.advanceTimersByTimeAsync(0);
    page.detectChanges();
  };
  page.detectChanges();
  await settle();
  const root = page.nativeElement as HTMLElement;
  return {
    page, calls, model, presets, settle,
    line: () => root.querySelector('[role=status]')?.textContent?.trim(),
    text: () => root.textContent!.replace(/\s+/g, ' '),
    names: () => [...root.querySelectorAll('.countries > li > b')].map((b) => b.textContent),
    rows: () => [...root.querySelectorAll('.countries > li')].map((li) => li.textContent!.replace(/\s+/g, ' ').trim()),
    press: async (label: string) => {
      const button = [...root.querySelectorAll('button')].find((b) => (b.getAttribute('aria-label') ?? b.textContent!).trim() === label);
      if (!button) throw new Error(`No button “${label}”`);
      button.click();
      await settle();
    },
  };
}

describe('learning from live templates', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    TestBed.resetTestingModule();
    vi.useRealTimers();
  });

  it('starts all countries, follows them and then shows what was learned', async () => {
    const ui = await open(
      status([country('UG', 'Uganda'), country('KE', 'Kenya')]),
      status([country('UG', 'Uganda', { state: 'waiting' }), country('KE', 'Kenya', { state: 'waiting' })]),
      status([country('UG', 'Uganda', { state: 'waiting' }), country('KE', 'Kenya', { state: 'running', read: 48, total: 60 })]),
      status([country('UG', 'Uganda', { state: 'done', read: 10, learned: 10, total: 10 }), country('KE', 'Kenya', { state: 'done', read: 60, learned: 55, total: 60 })], { running: true, building: true }),
      status([country('UG', 'Uganda', { state: 'done', read: 10, learned: 10, total: 10, finished_at: '2026-12-22T10:00:00Z' }),
        country('KE', 'Kenya', { state: 'done', read: 60, learned: 55, total: 60, finished_at: '2026-12-22T09:59:00Z', skipped: [
          { reason: 'No request or response template', count: 3, example: 'a', examples: ['a', 'b', 'c'], unread: false },
          { reason: 'Could not be read: its output is not JSON', count: 1, example: 'acme-ke-Odd', examples: ['acme-ke-Odd'], unread: true },
          { reason: 'Disabled in Sculpt', count: 1, example: 'acme-ke-TxnStatus' }] })], { learned, every_hours: 24 }),
    );
    // By name, not in the order they are read.
    expect(ui.names()).toEqual(['Kenya', 'Uganda']);
    expect(ui.rows()[0]).toContain('Not read yet');
    expect(ui.line()).toBe('No country has been read yet.');
    await ui.press('Learn from all countries');
    expect(ui.calls).toEqual(['look', 'learn ']);
    expect(ui.line()).toBe('2 countries are waiting.');
    await ui.settle(1500);
    expect(ui.line()).toBe('Reading Kenya. 1 more is waiting.');
    expect(ui.rows()[0]).toContain('Reading, 48 of 60');
    await ui.settle(1500);
    expect(ui.line()).toBe('Putting together what was read.');
    expect(ui.model).toHaveBeenCalledTimes(1);
    await ui.settle(1500);
    expect(ui.line()).toMatch(/^Last read .+ It reads them again every 24 hours\.$/);
    expect(ui.text()).toContain('It knows 61 field matches from 28 live templates.');
    expect(ui.text()).toContain('On 40 field matches of partners it was not shown, it chose the right field 38 times. Matching by name alone got 21.');
    expect(ui.rows()[0]).toContain('55 of 60 templates used');
    // What has nothing to learn from is told apart from what is worth a look. The last one is as an older backend gives it.
    expect(ui.rows()[0]).toContain('4 have nothing to learn from:3 × No request or response template, such as a, b and c1 × Disabled in Sculpt, such as acme-ke-TxnStatus');
    expect(ui.rows()[0]).toContain('1 could not be read:1 × Its output is not JSON, such as acme-ke-Odd');
    // The model and the presets are different now. And nothing asks any more.
    expect(ui.model).toHaveBeenCalledTimes(2);
    expect(ui.presets).toHaveBeenCalledTimes(1);
    const asked = ui.calls.length;
    await ui.settle(20_000);
    expect(ui.calls).toHaveLength(asked);
  });

  it('says why a country failed and tries only that one again', async () => {
    const problem = 'The Uganda API refused this call (401).';
    const failed = status([country('KE', 'Kenya', { state: 'done', read: 1, learned: 1, total: 1 }), country('UG', 'Uganda', { state: 'failed', problem })], { learned });
    const ui = await open(failed, status([failed.countries[0], country('UG', 'Uganda', { state: 'running' })], { learned }));
    expect(ui.rows()[1]).toContain(problem);
    await ui.press('Try again: Uganda');
    expect(ui.calls).toEqual(['look', 'learn UG']);
    expect(ui.line()).toBe('Reading Uganda.');
  });

  it('stops, and goes on later', async () => {
    const ui = await open(
      status([country('KE', 'Kenya', { state: 'running', read: 48, total: 90 })]),
      status([country('KE', 'Kenya', { state: 'stopping', read: 48, total: 90 })]),
      status([country('KE', 'Kenya', { state: 'stopped', read: 48, total: 90 })]),
      status([country('KE', 'Kenya', { state: 'waiting', read: 48, total: 90 })]),
    );
    await ui.press('Stop');
    expect(ui.line()).toBe('Stopping after the current page.');
    await ui.settle(1500);
    expect(ui.rows()[0]).toContain('Stopped after 48 of 90');
    await ui.press('Go on: Kenya');
    expect(ui.calls).toEqual(['look', 'stop', 'look', 'learn KE']);
  });

  it('shows what is missing, and keeps following when one answer does not come', async () => {
    const ui = await open(status([country('KE', 'Kenya')]), new Error('Set ESB_PATH_TEMPLATE_LIST first.'), status([country('KE', 'Kenya', { state: 'running' })]), new Error('gone'), status([country('KE', 'Kenya', { state: 'done' })]));
    await ui.press('Learn from all countries');
    expect(ui.text()).toContain('Set ESB_PATH_TEMPLATE_LIST first.');
    await ui.press('Learn: Kenya');
    expect(ui.text()).not.toContain('Set ESB_PATH_TEMPLATE_LIST first.');
    await ui.settle(1500);
    expect(ui.line()).toBe('Reading Kenya.');
    await ui.settle(6000);
    expect(ui.rows()[0]).toContain('No templates');
  });

  it('stops asking when someone leaves the page', async () => {
    const ui = await open(status([country('KE', 'Kenya', { state: 'running' })]));
    await ui.settle(1500);
    const asked = ui.calls.length;
    ui.page.destroy();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(ui.calls).toHaveLength(asked);
  });
});

describe('a transformation that uses what was learned', () => {
  it('says which live template the mappings are from', async () => {
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({});
    TestBed.inject(Session).signIn('B0000001');
    const store = TestBed.inject(Store);
    const row = (target_field: string, source_field: string, reason: string) => ({ target_field, source_field, confidence: 0.95, reason });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ st: true, data: {
      template: 't', mappings: [row('a', 'x', 'Used in a live template'), row('b', 'y', 'Used in a live template'), row('c', 'z', 'Matched by the model from approved mappings and live templates')],
      validations: [], conditions: [], filters: [], source_fields: ['x', 'y', 'z'], target_fields: ['a', 'b', 'c'], warnings: [], learned_match: 'none', learned_mapping_count: 0, model_mapping_count: 1,
      live_mapping_count: 2, live_template: { flow: 'acme-ke-ProcessTxn', country: 'KE', uses: 3 },
    } }))));
    await store.create('Acme', [{ direction: 'REQUEST', sourceFormat: 'JSON', targetFormat: 'JSON', source: '{"x":1,"y":2,"z":3}', target: '{"a":1,"b":2,"c":3}', headers: '', properties: '', useLearned: true }] as never);
    expect(store.chat()!.messages.map((m) => ('text' in m ? m.text : '')).join(' ')).toContain('2 mappings are as in acme-ke-ProcessTxn, a live template with the same output. The model matched 1 more from what it learned. All 3 fields are connected.');
    vi.unstubAllGlobals();
  });
});
