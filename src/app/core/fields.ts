import { Json } from './models';

export const HIDDEN = '••••••';
export type Path = (string | number)[];
export interface Field {
  path: Path;
  key: string;
  label: string;
  value: unknown;
}
export interface Group {
  name: string;
  fields: Field[];
}

const isObject = (value: unknown): value is Json => !!value && typeof value === 'object' && !Array.isArray(value);

/** Every editable value. Empty lists and objects are values too, shown as JSON. */
export function leaves(value: unknown, path: Path = []): { path: Path; value: unknown }[] {
  const entries: [string | number, unknown][] = Array.isArray(value) ? value.map((v, i) => [i, v]) : isObject(value) ? Object.entries(value) : [];
  if (!entries.length) return [{ path, value }];
  // A list of plain values is edited as one field.
  if (Array.isArray(value) && value.every((v) => v === null || typeof v !== 'object')) return [{ path, value }];
  return entries.flatMap(([key, child]) => leaves(child, [...path, key]));
}

/** Fields grouped the way people read a record: main values first, then one group per object or list item. */
export function groups(record: Json): Group[] {
  const found = new Map<string, Field[]>();
  for (const { path, value } of leaves(record)) {
    let name = '';
    let rest = path;
    if (path.length > 1) {
      const second = path[1];
      if (typeof second === 'number') {
        const item = (record[path[0]] as Json[])[second];
        const title = isObject(item) ? (item['apiName'] ?? item['name']) : '';
        name = `${path[0]}: ${title ? title + (item['seq'] ? `, call ${Number(item['seq']) + 1}` : '') : second + 1}`;
        rest = path.slice(2);
      } else {
        name = String(path[0]);
        rest = path.slice(1);
      }
      // Two filters can have the same name.
      if (typeof second === 'number') name = name + '\0' + second;
    }
    const field = { path, key: path.join('\u0001'), label: rest.length ? rest.join('.') : 'value', value };
    found.set(name, [...(found.get(name) ?? []), field]);
  }
  return [...found].map(([name, fields]) => ({ name: name.split('\0')[0] || 'Main', fields }));
}

export function setAt<T>(record: T, path: Path, value: unknown): T {
  if (!path.length) return value as T;
  const [key, ...rest] = path;
  const copy = (Array.isArray(record) ? [...record] : { ...(record as object) }) as Record<string | number, unknown>;
  copy[key] = setAt(copy[key], rest, value);
  return copy as T;
}
export function getAt(record: unknown, path: Path): unknown {
  return path.reduce<unknown>((node, key) => (node as Record<string | number, unknown> | undefined)?.[key], record);
}

export const show = (value: unknown) => (value === null || value === undefined ? '' : typeof value === 'object' ? JSON.stringify(value) : String(value));

/** The text of an input as the type the field had. Throws with a message the person can act on. */
export function parse(text: string, before: unknown): unknown {
  if (typeof before === 'number') {
    if (!text.trim() || Number.isNaN(Number(text))) throw new Error('Enter a number.');
    return Number(text);
  }
  if (Array.isArray(before) && !text.trim().startsWith('[')) return text.trim() ? text.split(',').map((part) => part.trim()) : [];
  if (before && typeof before === 'object') {
    let value: unknown;
    try {
      value = JSON.parse(text);
    } catch {
      throw new Error('This is not valid JSON.');
    }
    if (Array.isArray(value) !== Array.isArray(before) || !value || typeof value !== 'object') throw new Error(`Enter a JSON ${Array.isArray(before) ? 'list' : 'object'}.`);
    return value;
  }
  return before === null && !text ? null : text;
}

const flat = (record: unknown) => new Map(leaves(record).map((l) => [l.path.join('\u0001'), l.value]));
const other = (a: unknown, b: unknown) => JSON.stringify(a) !== JSON.stringify(b);
/** Which API of a biller this is. IDs are only there once it is saved. */
export const linkOf = (row: Json) => JSON.stringify(['apiName', 'seq', 'passthroughId', 'partnerFlowName'].map((key) => row[key] ?? null));
const links = (record: Json) => (Array.isArray(record['apiMappings']) ? (record['apiMappings'] as Json[]) : []).filter(isObject);

/** The APIs of a biller that were added, taken off or changed. By position, one that is taken off would change all that follow. */
export function relinked(before: Json, after: Json): { row: Json; key: string; before: unknown; after: unknown }[] {
  const [old, now] = [links(before), links(after)];
  const was = (row: Json) => old.find((o) => (row['id'] !== undefined && o['id'] === row['id']) || linkOf(o) === linkOf(row));
  const stays = new Set(now.map(was));
  return [
    ...old.filter((o) => !stays.has(o)).map((row) => ({ row, key: '', before: row, after: null })),
    ...now.flatMap((row) => {
      const saved = was(row);
      if (!saved) return [{ row, key: '', before: null, after: row }];
      const [a, b] = [flat(saved), flat(row)];
      return [...new Set([...a.keys(), ...b.keys()])].filter((key) => other(a.get(key), b.get(key))).map((key) => ({ row, key, before: a.get(key), after: b.get(key) }));
    }),
  ];
}

export function changed(before: Json, after: Json): number {
  // An API of a biller is one change, and its name in the list of flows belongs to it.
  const rest = ({ apiMappings, flows, ...others }: Json) => others;
  const linked = relinked(before, after).length;
  const [old, now] = linked ? [flat(rest(before)), flat(rest(after))] : [flat(before), flat(after)];
  return linked + [...new Set([...old.keys(), ...now.keys()])].filter((key) => other(old.get(key), now.get(key))).length;
}
