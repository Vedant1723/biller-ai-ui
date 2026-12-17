import { Json, Kind, Trace } from './hub-models';

export interface Node3D {
  id: string;
  kind: Kind | 'partner';
  title: string;
  detail: string;
  state: 'ok' | 'off' | 'bad';
  x: number;
  y: number;
  z: number;
  /** Opens this record when chosen. */
  open?: { kind: Kind; id: string; routeId?: string };
}
export interface Graph {
  nodes: Node3D[];
  links: { from: string; to: string; state: 'ok' | 'off' | 'bad' }[];
}

const text = (value: unknown) => (value === null || value === undefined ? '' : String(value));

/** The path a payment takes: biller, its APIs, the route, then the partner. Flows without a pass-through go to their template. */
export function buildGraph(trace: Trace): Graph {
  const { biller, route, passthroughs, templates } = trace;
  const nodes: Node3D[] = [];
  const links: Graph['links'] = [];
  const mappings = ((biller['apiMappings'] as Json[]) ?? []).slice(0, 40);
  nodes.push({ id: 'biller', kind: 'biller', title: text(biller['name'] || biller['code']), detail: text(biller['code']), state: biller['status'] === 'DISABLED' ? 'off' : 'ok', x: -5.7, y: 0, z: 0, open: { kind: 'biller', id: text(biller['code']) } });

  // APIs stand on a curved wall so a long list stays readable.
  const rows = mappings.length <= 8 ? Math.max(mappings.length, 1) : Math.ceil(mappings.length / Math.ceil(mappings.length / 9));
  const columns = Math.ceil(mappings.length / rows) || 1;
  const routeId = text(biller['routeId']);
  const host = text(route?.['uri']).replace(/^https?:\/\//, '').split('/')[0];
  if (routeId) {
    const active = route?.['active'] !== false;
    nodes.push({ id: 'route', kind: 'route', title: routeId, detail: route ? (active ? 'Route' : 'Switched off') : 'Route not found', state: !route ? 'bad' : active ? 'ok' : 'off', x: 3.1, y: 0, z: 0, open: route ? { kind: 'route', id: routeId } : undefined });
    if (host) {
      nodes.push({ id: 'partner', kind: 'partner', title: host, detail: 'Partner', state: 'ok', x: 6.5, y: 0, z: -0.6 });
      links.push({ from: 'route', to: 'partner', state: active ? 'ok' : 'off' });
    }
  }
  mappings.forEach((m, i) => {
    const column = Math.floor(i / rows);
    const inColumn = Math.min(rows, mappings.length - column * rows);
    const y = ((inColumn - 1) / 2 - (i % rows)) * 1.02;
    const x = -1.3 + (column - (columns - 1) / 2) * 2.75;
    const z = 1.2 - Math.abs(y) * 0.28 - column * 0.5;
    const id = 'api' + i;
    const through = passthroughs.find((p) => text(p['id']) === text(m['passthroughId']));
    const flow = text(m['partnerFlowName']);
    const template = templates.find((t) => t['flowName'] === flow);
    const off = m['status'] === 'DISABLED';
    const missing = flow ? !template : m['integrationType'] === 'ARCHWAY' && !through && passthroughs.length > 0;
    const state = off ? 'off' : missing ? 'bad' : 'ok';
    const seq = Number(m['seq']) > 0 ? `, call ${Number(m['seq']) + 1}` : '';
    nodes.push({
      id, kind: flow ? 'template' : 'passthrough', title: text(m['apiName']) + seq, detail: off ? 'Disabled' : missing ? 'Link is broken' : text(m['url'] || flow), state, x, y, z,
      open: template ? { kind: 'template', id: flow } : through ? { kind: 'passthrough', id: text(through['id']), routeId } : undefined,
    });
    links.push({ from: 'biller', to: id, state });
    if (!flow && routeId) links.push({ from: id, to: 'route', state });
  });
  return { nodes, links };
}
