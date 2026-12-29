import { Format, Json, Row, View } from './models';

/** {urn:x}Body.{urn:y}Amount as Body.Amount. A namespace says nothing to a person. */
export const bare = (path: string) => path.replace(/\{[^}]*\}/g, '');
/** The name of a field as people read it: items[].code is the code of each item. */
export const spoken = (path: string) => /^addProps\.http_?status/i.test(path) ? 'HTTP status' : bare(path).replace(/(?<=.)\.0(?=\.|$)/g, '[]');
/** How well a name fits what is typed: the whole name, its last part, or only some of it. “ref” is txn.ref before txn.refund. */
export function nearness(name: string, typed: string): number {
  const [full, said] = [spoken(name).toLowerCase(), typed.trim().toLowerCase()];
  return full === said ? 0 : full.endsWith('.' + said) ? 1 : 2;
}
const partsOf = (path: string) => bare(path).split('.').filter(Boolean);

/** The last name of a field, and what stands around it. The first item of a list is the list itself. */
export function leaf(path: string): string {
  const parts = partsOf(path);
  const last = parts.at(-1) ?? '';
  return /^\d+$/.test(last) && parts.length > 1 ? parts.at(-2)! + '[]' : last;
}
export function parent(path: string): string {
  return partsOf(path).slice(0, -1).join('.').replace(/\.0(?=\.|$)/g, '[]').replace(/^0(?=\.|$)/, '[]');
}

/** Every group and list of the output that a field can be added to: its path, and what people call it. */
export function places(rows: Row[]): { path: string; name: string }[] {
  const found = new Set<string>();
  for (const row of rows) {
    const parts = partsOf(row.target_field);
    // What is empty holds nothing yet, but it can. A list is reached through its items.
    const whole = row.kind !== 'empty' ? parts : [...parts, ...(row.source_field === '=[]' ? ['0'] : []), ''];
    whole.slice(1).forEach((next, n) => /^\d+$/.test(next) || found.add(whole.slice(0, n + 1).join('.')));
  }
  return [...found].map((path) => ({ path, name: path.replace(/\.0(?=\.|$)/g, '[]').replace(/\.(\d+)(?=\.|$)/g, '[$1]') }));
}
/** The path of the object that a field stands in. */
export const holder = (path: string) => partsOf(path).slice(0, -1).join('.');

/** Rows under the object they belong to, in the order of the output. XML envelopes that hold everything are left out of the names. */
export function grouped(rows: Row[], format: Format): { name: string; rows: Row[] }[] {
  const found: { name: string; rows: Row[] }[] = [];
  for (const row of rows) {
    const name = parent(row.target_field);
    if (found.at(-1)?.name === name) found.at(-1)!.rows.push(row);
    else found.push({ name, rows: [row] });
  }
  if (format !== 'XML') return found;
  const paths = found.filter((g) => g.name).map((g) => g.name.split('.'));
  let shared = 0;
  // The last part always stays, or a message with one element would have no name.
  while (paths.length && paths.every((p) => p.length > shared + 1 && p[shared] === paths[0][shared])) shared++;
  return found.map((g) => ({ ...g, name: g.name.split('.').slice(shared).join('.') }));
}

/** An address in pieces, to show what changes in it: https://partner.example/customers/ and {accountNumber}. */
export function pieces(url: string): { text: string; changes: boolean }[] {
  return url.split(/(\{[^{}]+\})/).filter(Boolean).map((text) => ({ text, changes: /^\{[^{}]+\}$/.test(text) }));
}
/** APIs that send no message: everything that they ask is in their address. */
export const asksInUrl = (method: string) => /^(?:GET|DELETE|HEAD)$/i.test(method);

/** In one line, what a person should know about a side. */
export function verdict(view: View): { tone: 'good' | 'warn' | 'bad' | 'off'; text: string } {
  if (view.test.status === 'failed') return { tone: 'bad', text: 'Does not work yet' };
  if (view.to_check) return { tone: 'warn', text: view.to_check === 1 ? '1 field to look at' : `${view.to_check} fields to look at` };
  if (view.test.status === 'untested') return { tone: 'off', text: 'Not tested' };
  const compared = view.rows.filter((r) => typeof r.same === 'boolean');
  if (compared.length && compared.every((r) => r.same) && !view.not_sent.length) return { tone: 'good', text: "Matches the partner's sample" };
  return { tone: 'good', text: 'Works' };
}

/** FreeMarker says where and what in many lines. The first one is for people. */
export function firstLine(error: string): string {
  const said = error.replace(/\r/g, '').split('\n').map((l) => l.trim()).filter(Boolean);
  const missing = error.match(/evaluated to null or missing:\s*==>\s*([^\s[]+)/);
  if (missing) return `The input has no ${missing[1].replace(/^body\.(request\.)?/, '')}, and the template needs it.`;
  return (said[0] ?? '').replace(/\s*\[in template .*$/, '').slice(0, 300);
}

export function ago(at: number | string, now = Date.now()): string {
  const seconds = Math.max(0, (now - (typeof at === 'number' ? at : Date.parse(at))) / 1000);
  if (seconds < 60) return 'just now';
  for (const [size, one, more] of [[60, 'minute', 'minutes'], [3600, 'hour', 'hours'], [86400, 'day', 'days']] as const) {
    const count = Math.floor(seconds / size);
    if (count < (size === 60 ? 60 : size === 3600 ? 24 : 30)) return count === 1 ? `1 ${one} ago` : `${count} ${more} ago`;
  }
  return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

/**
 * Indents JSON without parsing numbers, because JSON.parse would round long account and transaction numbers.
 */
export function prettyJson(text: string): string {
  const tokens = text.match(/"(?:\\.|[^"\\])*"|[{}[\],:]|[^\s{}[\],:"]+/g) ?? [];
  let out = '';
  let depth = 0;
  const line = () => '\n' + '  '.repeat(depth);
  tokens.forEach((token, i) => {
    const previous = tokens[i - 1];
    if (token === '}' || token === ']') {
      depth--;
      out += (previous === '{' || previous === '[' ? '' : line()) + token;
      return;
    }
    if (previous === '{' || previous === '[' || previous === ',') out += line();
    out += token === ':' ? ': ' : token;
    if (token === '{' || token === '[') depth++;
  });
  return out;
}
export function pretty(text: string): string {
  try {
    JSON.parse(text);
    return prettyJson(text);
  } catch {
    return text.trim();
  }
}

/** XML that stands on one line, with a line for each element. */
export function prettyXml(text: string): string {
  if (/>\s*\n\s*</.test(text)) return text.trim();
  const parts = text.trim().match(/<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[^>]+>|[^<]+/g) ?? [];
  const kind = (part: string) => (/^<(?:!--|!\[|[^/])/.test(part) ? (/^<[?!]|\/>$/.test(part) ? 'alone' : 'begin') : part.startsWith('</') ? 'end' : 'text');
  let [out, depth, before] = ['', 0, 'alone'];
  for (const part of parts) {
    const is = /^<!\[CDATA/.test(part) ? 'text' : kind(part);
    if (is === 'text' && !part.trim()) continue;
    if (is === 'end') depth = Math.max(0, depth - 1);
    const goesOn = is === 'text' || (is === 'end' && before !== 'end' && before !== 'alone');
    out += (goesOn || !out ? '' : '\n' + '  '.repeat(depth)) + part;
    if (is === 'begin') depth++;
    before = is;
  }
  return out;
}

/** JSON.parse rounds numbers with many digits, such as an account number. In between they are texts, so that every digit stays. */
const LONG = /"(?:\\.|[^"\\])*"|-?\d[\d.eE+-]{15,}/g;
export const exactly = (text: string) => JSON.parse(text.replace(LONG, (token) => (token.startsWith('"') ? token : `"\\u0000${token}"`))) as unknown;
export const written = (value: unknown) => JSON.stringify(value, null, 2).replace(/"\\u0000([^"]*)"/g, '$1');

/** A request with its headers and additional properties, the way Sculpt keeps a sample, taken apart. Anything else is the request itself. */
export function unwrap(text: string): { source: string; headers: Json; properties: Json } {
  try {
    const whole = /"inputRequest"/.test(text) ? (exactly(text) as Json) : null;
    if (whole && 'inputRequest' in whole) {
      const body = whole['inputRequest'];
      return { source: typeof body === 'string' ? body : written(body ?? {}), headers: JSON.parse(written(whole['inputHeaders'] ?? {})) as Json, properties: JSON.parse(written(whole['additionalProperties'] ?? {})) as Json };
    }
  } catch {
    // It is no JSON, so it is a request in another format, or has a mistake that is reported elsewhere.
  }
  return { source: text, headers: {}, properties: {} };
}
/** The other way round: a request with what comes along with it, as one JSON the way Sculpt keeps it. */
export function wrap(source: string, headers: Json, properties: Json): string {
  let body: unknown = source;
  try {
    body = exactly(source.trim() || '{}');
  } catch {
    // XML, ISO lines, or JSON with a mistake in it: it stays a text.
  }
  return written({ inputRequest: body, inputHeaders: headers, additionalProperties: properties });
}
/** {"name": "value"} as someone typed it. null: it is something else. */
export function object(text: string): Json | null {
  if (!text.trim()) return {};
  try {
    const value: unknown = JSON.parse(text);
    return value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : null;
  } catch {
    return null;
  }
}

const CURL = /(?:^|\n)[ \t]*(?:[$#>%][ \t]*)?curl(?:\.exe)?[ \t]+[^\s]/gi;
/** How many cURL commands a text has. */
export const curls = (text: string) => text.match(CURL)?.length ?? 0;
// "3=000000", "DE3: 000000", "[003] 000000" and "MTI: 0200" on a line, or the message as it is sent: type, bitmap, values.
const ISO_LINE = /^[ \t]*(?:\d{1,3}[ \t]*[=:|]|\[\d{1,3}\]|(?:DE|F|Bit|Field)[ \t]*[-.#]?[ \t]*\d{1,3}\b|\[?MTI\b)[ \t]*(?:\([^)\n]*\))?[ \t]*[=:|-]?[ \t]*\S/i;
const ISO_WIRE = /^(?:ISO\d{9}|\d{4})?[012][1-8]\d[0-5][0-9A-F]{16}/i;
/** Which type a sample has, as soon as it is there. '' when it looks like none. The backend reads it again, with its mistakes. */
export function kindOf(text: string): 'JSON' | 'XML' | 'ISO 8583' | 'cURL' | 'form' | '' {
  const said = text.trim();
  if (curls(said)) return 'cURL';
  if (/^<isomsg\b|^<(?:field|bit|de)\s[^>]*\bid\s*=/i.test(said)) return 'ISO 8583';
  if (said[0] === '<') return 'XML';
  if (said[0] === '{') return /^\{\s*"(?:MTI|0{1,3}|DE0{1,3})"\s*:\s*"?[012]\d{3}"?/i.test(said) ? 'ISO 8583' : 'JSON';
  const lines = said.split('\n').filter((line) => line.trim() && !/^\s*[.…]{2,}\s*$/.test(line));
  if (ISO_WIRE.test(said) || (lines.length > 1 && lines.every((line) => ISO_LINE.test(line)))) return 'ISO 8583';
  if (said[0] === '[') return 'JSON';
  return /^[\w.[\]-]+=[^\n]*(?:&|$)/.test(said) ? 'form' : '';
}

/** Is this something to build from, and not words to search for? */
export function isPaste(text: string): boolean {
  const said = text.trim();
  return /^[{[<]/.test(said) || ['cURL', 'ISO 8583'].includes(kindOf(said)) || /<#|\$\{/.test(said) || (said.includes('\n') && /[{<]/.test(said)) || said.length > 400;
}

/** The first words of a request in plain language, which is no name to search for. */
const DOES = /^(?:create|add|new|make|onboard|register|update|change|set|edit|increase|decrease|raise|lower|enable|activate|disable|deactivate|switch|turn|compare|copy|clone|duplicate|replicate|rename|delete|remove|list|help)\b/i;
export function isRequest(text: string): boolean {
  return DOES.test(text.trim()) && text.trim().split(/\s+/).length > 1;
}

/** Is this a question about the template? “why is status FAILED”, and not “can you remove remarks?”. */
export function asks(text: string): boolean {
  const said = text.trim();
  if (/^(?:can|could|would) you\b|^please\b/i.test(said)) return false;
  return /^(?:why|what(?:'s|s)?|where|which|how|who|does|is|are|will|would|explain|describe|tell me|show me (?:why|where|how|what)|when (?:does|do|will|is it|would)|any (?:mistakes?|problems?|errors?)|(?:check|review) (?:this|the|it|my|for)\b)(?:\s|$)/i.test(said) || (said.endsWith('?') && !/^(?:set|send|use|remove|add|rename|make|fill)\b/i.test(said));
}
