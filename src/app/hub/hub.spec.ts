import { changed, getAt, groups, HIDDEN, leaves, parse, setAt } from './fields';
import { buildGraph } from './graph';
import { Json } from './hub-models';

const route: Json = { routeId: 'a', active: true, names: ['x', 'y'], metadata: { 'connect-timeout': '5000' }, filters: [{ name: 'Auth', args: { password: HIDDEN } }, { name: 'Auth', args: { q: 1 } }], config: {} };

describe('record fields', () => {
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

describe('payment path', () => {
  const api = (apiName: string, extra: Json) => ({ apiName, seq: 0, status: 'ENABLED', integrationType: 'ARCHWAY', ...extra });
  const trace = {
    biller: { code: 'b', name: 'B', routeId: 'r', apiMappings: [api('Pay', { passthroughId: 'p1', url: '/pay' }), api('Lost', { passthroughId: 'p9' }), api('Old', { passthroughId: 'p1', status: 'DISABLED' }), api('Open', { integrationType: 'BACKBONE', partnerFlowName: 'f' })] },
    route: { routeId: 'r', uri: 'https://x.example/api', active: true }, passthroughs: [{ id: 'p1' }], templates: [{ flowName: 'f' }], findings: [], problems: [],
  };
  it('shows every API and marks broken and disabled ones', () => {
    const { nodes, links } = buildGraph(trace);
    expect(nodes.filter((n) => n.id.startsWith('api')).map((n) => n.state)).toEqual(['ok', 'bad', 'off', 'ok']);
    expect(nodes.find((n) => n.kind === 'partner')?.title).toBe('x.example');
    expect(nodes.find((n) => n.title === 'Open')?.open).toEqual({ kind: 'template', id: 'f' });
    expect(links.filter((l) => l.to === 'route')).toHaveLength(3);
  });
  it('copes with a biller that has nothing connected', () => expect(buildGraph({ ...trace, biller: { code: 'b' }, route: null }).nodes).toHaveLength(1));
});
