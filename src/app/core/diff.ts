import { exactly, pretty, prettyXml, written } from './text';

/** same: both have it. value: both have the field, with another value. extra: only the response has it. missing: only the ideal response has it. */
export interface DiffLine { kind: 'same' | 'value' | 'extra' | 'missing'; text: string; ideal?: string }
export interface Diff { lines: DiffLine[]; missing: number; extra: number; values: number }

const isObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === 'object' && !Array.isArray(value);
const isTree = (value: unknown) => !!value && typeof value === 'object';
const pad = (depth: number) => '  '.repeat(depth);

/**
 * A response beside the one that is wanted. What counts is whether the fields are the same: another value is shown, and is no mistake,
 * because the ideal response is an example. The order of fields in JSON says nothing.
 */
export function compare(got: string, ideal: string): Diff {
  const trees = [got, ideal].map((text) => {
    try {
      return { value: exactly(text) };
    } catch {
      return null;
    }
  });
  const lines = trees[0] && trees[1] ? ofJson(trees[0].value, trees[1].value) : ofLines(laid(got), laid(ideal));
  const count = (kind: DiffLine['kind']) => lines.filter((line) => line.kind === kind && /[\w\p{L}]/u.test(line.text)).length;
  return { lines, missing: count('missing'), extra: count('extra'), values: count('value') };
}

function ofJson(got: unknown, ideal: unknown): DiffLine[] {
  const lines: DiffLine[] = [];
  const whole = (kind: DiffLine['kind'], name: string, value: unknown, depth: number, comma: string) =>
    (name + written(value) + comma).split('\n').forEach((text) => lines.push({ kind, text: pad(depth) + text }));
  const pair = (name: string, one: unknown, two: unknown, depth: number, comma: string) => {
    if (isObject(one) && isObject(two)) {
      const keys = [...new Set([...Object.keys(two), ...Object.keys(one)])];
      group(name, '{', '}', keys.map((key) => [`"${key}": `, key in one, one[key], key in two, two[key]]), depth, comma);
    } else if (Array.isArray(one) && Array.isArray(two)) {
      // Every item is compared with the one in its place, or with the last one that is wanted: how many there are is a value.
      const model = (i: number) => two[Math.min(i, two.length - 1)];
      group(name, '[', ']', one.length || !two.length ? one.map((item, i) => ['', true, item, two.length > 0, model(i)]) : [['', false, null, true, two[0]]], depth, comma);
    } else if (isTree(one) !== isTree(two) && one !== null && two !== null) {
      whole('missing', name, two, depth, comma);
      whole('extra', name, one, depth, comma);
    } else {
      const [text, wanted] = [written(one), written(two)];
      if (text === wanted) whole('same', name, one, depth, comma);
      else if (isTree(two)) whole('missing', name, two, depth, comma);
      else text.split('\n').forEach((line, i) => lines.push({ kind: 'value', text: pad(depth) + (i ? '' : name) + line + (i === text.split('\n').length - 1 ? comma : ''), ...(i ? {} : { ideal: wanted }) }));
    }
  };
  const group = (name: string, open: string, close: string, items: [string, boolean, unknown, boolean, unknown][], depth: number, comma: string) => {
    lines.push({ kind: 'same', text: pad(depth) + name + open });
    items.forEach(([key, has, one, wants, two], i) => {
      const end = i < items.length - 1 ? ',' : '';
      if (has && wants) pair(key, one, two, depth + 1, end);
      else whole(has ? 'extra' : 'missing', key, has ? one : two, depth + 1, end);
    });
    lines.push({ kind: 'same', text: pad(depth) + close + comma });
  };
  pair('', got, ideal, 0, '');
  return lines;
}

const laid = (text: string) => (text.trimStart().startsWith('<') ? prettyXml(text) : pretty(text)).split('\n').map((line) => line.trimEnd());
/** What a line is about, without its value: <MSISDN> of <MSISDN>256700</MSISDN>, 3 of 3=000000. */
const about = (line: string) => line.trim().replace(/>[^<]*<\//, '></').replace(/^([\w.]+)=.*/, '$1=');

/** XML and other lines: the longest row of fields that both have stays, and the rest is on one side only. */
function ofLines(got: string[], ideal: string[]): DiffLine[] {
  const [a, b] = [got.map(about), ideal.map(about)];
  if (got.length === 1 && ideal.length === 1) return got[0] === ideal[0] ? [{ kind: 'same', text: got[0] }] : [{ kind: 'value', text: got[0], ideal: ideal[0] }];
  // A message this long is no sample to compare by eye, and the table would not fit into memory.
  if (a.length * b.length > 4_000_000) return got.map((text) => ({ kind: 'same', text }));
  const best = Array.from({ length: a.length + 1 }, () => new Uint16Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) best[i][j] = a[i] === b[j] ? best[i + 1][j + 1] + 1 : Math.max(best[i + 1][j], best[i][j + 1]);
  const lines: DiffLine[] = [];
  let [i, j] = [0, 0];
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) {
      lines.push(got[i].trim() === ideal[j].trim() ? { kind: 'same', text: got[i] } : { kind: 'value', text: got[i], ideal: ideal[j].trim() });
      i++;
      j++;
    } else if (j < b.length && (i === a.length || best[i][j + 1] >= best[i + 1][j])) lines.push({ kind: 'missing', text: ideal[j++] });
    else lines.push({ kind: 'extra', text: got[i++] });
  }
  return lines;
}
