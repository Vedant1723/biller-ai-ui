import { parseObject } from './api';
import { Conversation, Direction, Format, Payloads, Side } from './models';

export function detect(text: string): Format | null {
  const value = text.trimStart();
  if (!value) return null;
  if (value.startsWith('<')) return 'XML';
  if (value.startsWith('{') || value.startsWith('[')) return 'JSON';
  const lines = value.split(/\r?\n/).filter((line) => line.trim());
  return lines.every((line) => /^\s*\d{1,3}\s*=/.test(line)) ? 'ISO' : null;
}

/** A problem the person can fix before sending, or null. */
export function problem(text: string, format: Format): string | null {
  if (!text.trim()) return null;
  if (format === 'JSON') {
    try {
      const value: unknown = JSON.parse(text);
      return value && typeof value === 'object' && !Array.isArray(value)
        ? null
        : 'The outermost value must be an object: { … }';
    } catch (error) {
      return 'Not valid JSON: ' + (error as Error).message;
    }
  }
  if (format === 'XML') {
    const parsed = new DOMParser().parseFromString(text, 'application/xml').querySelector('parsererror');
    return parsed ? 'Not valid XML. Check for unclosed or mismatched tags.' : null;
  }
  return detect(text) === 'ISO' ? null : 'Write one field per line, such as 4=1250';
}

/**
 * Indents JSON without parsing numbers, because JSON.parse would round long
 * account and transaction numbers.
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

export function pretty(text: string, format: Format): string {
  if (format === 'XML') return prettyXml(text.trim());
  if (format === 'ISO') return text.trim();
  try {
    JSON.parse(text);
    return prettyJson(text);
  } catch {
    return text;
  }
}

export function inputText(input: unknown): string {
  return typeof input === 'string' ? input : JSON.stringify(input, null, 2);
}

/** The example value a target field has in the pasted or documented sample. */
export function sampleValue(payloads: Payloads, target: string): string {
  return valueAt(payloads.target, payloads.targetFormat, target);
}

/** The value at one field of a sample, or an empty string. */
export function valueAt(text: string, format: Format, field: string): string {
  const parts: string[] = field.match(/(?:\{[^}]*\})?[^.{}]+/g) ?? [];
  if (format === 'ISO') return text.match(new RegExp(`^\\s*0*${field.replace(/^0+(?=\d)/, '')}\\s*=(.*)$`, 'm'))?.[1].trim() ?? '';
  if (format === 'JSON') {
    try {
      const value = parts.reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], JSON.parse(text));
      return value === null || value === undefined || typeof value === 'object' ? '' : String(value);
    } catch {
      return '';
    }
  }
  let node: Element | undefined = new DOMParser().parseFromString(text, 'application/xml').documentElement;
  for (const part of parts.slice(1)) {
    if (/^\d+$/.test(part)) continue;
    const name = part.replace(/^\{[^}]*\}/, '');
    node = [...(node?.children ?? [])].find((child) => child.localName === name);
  }
  return node && !node.children.length ? (node.textContent ?? '').trim() : '';
}

export function asText(payload: unknown): string {
  return typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2);
}

export function xmlRoot(payloads: Payloads): string {
  if (payloads.sourceFormat !== 'XML') return 'root';
  const root = new DOMParser().parseFromString(payloads.source, 'application/xml').documentElement;
  return root?.nodeName.includes(':') ? 'root' : (root?.nodeName ?? 'root');
}

/** Shows {urn:x}Body.{urn:y}Amount as Body.Amount, and @fullname:first|last as first + last. */
export function fieldLabel(path: string): string {
  if (path.startsWith('@')) {
    const [kind, parts] = path.slice(1).split(/:(.*)/s);
    return parts.split('|').map(fieldLabel).join(kind === 'fullname' ? ' + ' : ' × ');
  }
  return path.replace(/\{[^}]*\}/g, '').replace(/\.0(?=\.|$)/g, '[]');
}

/** The service names test inputs with raw FreeMarker conditions; say what each one tries instead. */
export function inputName(name: string): string {
  const [, kind, rest] = name.match(/^(If condition|Else-if condition|Else branch): ([\s\S]*)$/) ?? [];
  const field = (text: string) => {
    const path = text.match(/body((?:\.\w+|\["[^"]*"\]|\[\d+\])+)/)?.[1] ?? '';
    return fieldLabel(path.replace(/\["([^"]*)"\]/g, '.$1').replace(/\[(\d+)\]/g, '.$1').replace(/^\./, '').replace(/^request\./, ''));
  };
  if (!kind) {
    const list = name.match(/^(body\S*): (.+)$/);
    if (!list) return name;
    return `${field(list[1])}: ${list[2] === 'empty' ? 'empty list' : list[2] === 'multiple items' ? 'several items' : list[2]}`;
  }
  if (kind === 'Else branch') return 'No condition matches';
  const equal = rest.match(/\?string == "([^"]*)"|\?number == (-?[\d.]+)/);
  if (equal && !rest.startsWith('!')) return `${field(rest)} is ${equal[1] ?? equal[2]}`;
  return rest.startsWith('!') ? `${field(rest)} is missing or breaks its check` : `${field(rest)} meets its condition`;
}

/** Labels without the XML document element, which would repeat on every field. */
export function shortLabels(fields: string[], format: Format): string[] {
  const labels = fields.map(fieldLabel);
  const own = labels.filter((_, i) => !fields[i].startsWith('@') && !/^(headers|addProps)\./.test(fields[i]));
  const root = own[0]?.split('.')[0] + '.';
  if (format !== 'XML' || !own.length || !own.every((l) => l.startsWith(root))) return labels;
  return labels.map((l) => (l.startsWith(root) ? l.slice(root.length) : l));
}

/** Indents XML for reading. Anything with mixed text is left exactly as it is. */
export function prettyXml(text: string): string {
  const document = new DOMParser().parseFromString(text, 'application/xml');
  if (document.querySelector('parsererror')) return text;
  const all = [...document.querySelectorAll('*')];
  if (all.some((e) => e.children.length && [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent!.trim()))) return text;
  for (const element of all)
    if (element.children.length) [...element.childNodes].filter((n) => n.nodeType === 3).forEach((n) => n.remove());
  const serializer = new XMLSerializer();
  const indent = (element: Element, depth: number) => {
    if (!element.children.length) return;
    for (const child of [...element.children]) {
      element.insertBefore(document.createTextNode('\n' + '  '.repeat(depth + 1)), child);
      indent(child, depth + 1);
    }
    element.append('\n' + '  '.repeat(depth));
  };
  indent(document.documentElement, 0);
  return serializer.serializeToString(document.documentElement);
}

export function emptyPayloads(direction: Direction = 'REQUEST'): Payloads {
  return {
    direction,
    sourceFormat: 'JSON',
    targetFormat: 'JSON',
    source: '',
    target: '',
    headers: '',
    properties: '',
    useLearned: true,
  };
}

/** What the four payloads are called everywhere on screen. */
export function sideNames(direction: Direction) {
  return direction === 'REQUEST' ? { source: 'Source request', target: 'Target request' } : { source: 'Source response', target: 'Target response' };
}

export function sideOf(chat: Conversation): Side {
  const direction = chat.versions[0]?.payloads.direction ?? chat.messages.find((m) => m.payloads)?.payloads?.direction;
  return chat.side ?? (direction === 'RESPONSE' ? 'response' : 'request');
}

/** A problem in an optional field, or an empty string. */
export function extraProblem(p: Payloads, key: 'headers' | 'properties' | 'failure'): string {
  if (key === 'failure') return (p.direction === 'RESPONSE' && problem(p.failure ?? '', p.sourceFormat)) || '';
  if (p.direction === 'RESPONSE') return '';
  try {
    parseObject(p[key]);
    return '';
  } catch {
    return 'Use a JSON object, such as { "channel": "USSD" }';
  }
}

/** Whether a side was left out, still needs something, or can be generated. */
export function progress(p: Payloads): 'empty' | 'incomplete' | 'ready' {
  if (![p.source, p.target, p.headers, p.properties, p.failure].some((text) => text?.trim())) return 'empty';
  const good = p.source.trim() && p.target.trim() && !problem(p.source, p.sourceFormat) && !problem(p.target, p.targetFormat);
  return good && (['headers', 'properties', 'failure'] as const).every((key) => !extraProblem(p, key)) ? 'ready' : 'incomplete';
}

export interface Example {
  name: string;
  hint: string;
  request: Payloads;
  response: Payloads;
}

const REQUEST = prettyJson(
  '{"transactionId":"TXN-10023","msisdn":"250788000111","amount":1500.5,"currencyCode":"RWF","customer":{"firstName":"Asha","lastName":"Rao"},"items":[{"code":"ELEC","qty":1},{"code":"WATER","qty":2}]}',
);
const SMALL = prettyJson('{"transactionId":"TXN-10023","msisdn":"250788000111","amount":1500}');
const RESULT = '{\n  "referenceId": "",\n  "amount": 0,\n  "message": ""\n}';
const soap = (body: string) =>
  `<soapenv:Envelope xmlns:soapenv="http://schemas.xmlsoap.org/soap/envelope/">\n  <soapenv:Body>\n${body}\n  </soapenv:Body>\n</soapenv:Envelope>`;
const billed = (status: string) =>
  soap(`    <p:BillResponse xmlns:p="urn:biller">\n      <p:status>${status}</p:status>\n      <p:transactionId>TXN-10023</p:transactionId>\n      <p:amount>1500</p:amount>\n    </p:BillResponse>`);
const paid = (status: string) => `<PaymentResult>\n  <status>${status}</status>\n  <referenceId>TXN-10023</referenceId>\n  <amount>1500.5</amount>\n</PaymentResult>`;

export const EXAMPLES: Example[] = [
  {
    name: 'XML biller',
    hint: 'JSON to XML, and XML back to JSON',
    request: {
      ...emptyPayloads('REQUEST'),
      targetFormat: 'XML',
      source: REQUEST,
      target:
        '<Payment>\n  <referenceId/>\n  <mobileNumber/>\n  <fullName/>\n  <amount>0</amount>\n  <currency/>\n  <channel/>\n  <items>\n    <item>\n      <code/>\n      <qty>0</qty>\n    </item>\n  </items>\n</Payment>',
      headers: '{\n  "channel": "USSD"\n}',
    },
    response: {
      ...emptyPayloads('RESPONSE'),
      sourceFormat: 'XML',
      source: paid('200'),
      target: RESULT,
      failure: paid('500'),
    },
  },
  {
    name: 'SOAP biller',
    hint: 'JSON to SOAP, and SOAP back to JSON',
    request: {
      ...emptyPayloads('REQUEST'),
      targetFormat: 'XML',
      source: SMALL,
      target: soap('    <p:BillRequest xmlns:p="urn:biller">\n      <p:transactionId/>\n      <p:mobileNumber/>\n      <p:amount>0</p:amount>\n    </p:BillRequest>'),
    },
    response: {
      ...emptyPayloads('RESPONSE'),
      sourceFormat: 'XML',
      source: billed('200'),
      target: RESULT,
      failure: billed('500'),
    },
  },
  {
    name: 'ISO switch',
    hint: 'JSON to ISO fields, and ISO back to JSON',
    request: {
      ...emptyPayloads('REQUEST'),
      targetFormat: 'ISO',
      source: prettyJson('{"amount":1250,"stan":"004512","currency":"646"}'),
      target: '4=0\n11=000000\n49=000',
    },
    response: {
      ...emptyPayloads('RESPONSE'),
      sourceFormat: 'ISO',
      source: '4=1250\n11=004512\n39=00\n49=646',
      target: '{\n  "amount": 0,\n  "currency": "",\n  "stan": "",\n  "status": ""\n}',
      failure: '4=1250\n11=004512\n39=05\n49=646',
    },
  },
];
