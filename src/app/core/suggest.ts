import { parseObject } from './api';
import { Condition, Format, Payloads } from './models';
import { fieldLabel, valueAt } from './payload';

/** Common ISO 8583 names, because “4” or “39” means nothing on its own. */
const ISO: Record<string, string> = {
  0: 'Message type', 2: 'Card number', 3: 'Processing code', 4: 'Amount', 5: 'Settlement amount', 7: 'Transmission date and time', 11: 'Trace number, STAN', 12: 'Local time',
  13: 'Local date', 14: 'Expiry date', 15: 'Settlement date', 18: 'Merchant type', 22: 'Entry mode', 24: 'Function code', 32: 'Acquirer ID', 33: 'Forwarder ID', 37: 'Retrieval reference',
  38: 'Approval code', 39: 'Response status code', 41: 'Terminal ID', 42: 'Merchant ID', 43: 'Merchant name', 48: 'Additional data', 49: 'Currency', 54: 'Additional amounts', 102: 'From account', 103: 'To account',
};
export function isoName(field: string, format: Format): string {
  return format === 'ISO' ? (ISO[String(Number(field))] ?? '') : '';
}

const ALIKE = [
  ['reference', 'ref', 'transaction', 'txn', 'trx', 'trans', 'request', 'receipt', 'stan', 'trace', 'rrn', 'retrieval', 'order'],
  ['msisdn', 'mobile', 'phone', 'telephone', 'tel', 'contact', 'subscriber'],
  ['amount', 'amt', 'total', 'value', 'price', 'paid', 'payable', 'due', 'balance', 'outstanding'],
  ['message', 'msg', 'description', 'desc', 'narration', 'remark', 'reason', 'text', 'detail'],
  ['status', 'result', 'response', 'state', 'outcome'],
  ['account', 'acct', 'acc', 'meter', 'customer', 'consumer', 'client', 'payer', 'subscriber'],
  ['currency', 'ccy', 'curr', 'cur'],
  ['date', 'time', 'timestamp', 'datetime', 'created'],
  ['channel', 'medium', 'origin'],
  ['biller', 'merchant', 'partner', 'provider', 'vendor'],
  ['quantity', 'qty', 'count', 'units'],
  ['product', 'service', 'item', 'package'],
];
/** Opposite parties of one payment: their names are a letter apart, but they are never the same field. */
const OPPOSITE: Record<string, string> = { payer: 'payee', payee: 'payer', sender: 'receiver', receiver: 'sender', debit: 'credit', credit: 'debit', debtor: 'creditor', creditor: 'debtor', source: 'destination', destination: 'source' };
function roles(field: string): Set<string> {
  return new Set(fieldLabel(field).split('.').map((p) => p.replace(/[^a-z]/gi, '').toLowerCase()).filter((p) => p in OPPOSITE));
}
/** True when the target belongs to one party and the source to the other, such as payer and payee. */
export function opposite(target: string, source: string): boolean {
  const theirs = roles(source);
  return [...roles(target)].some((role) => theirs.has(OPPOSITE[role]) && !theirs.has(role));
}
const WEAK = new Set(['id', 'number', 'no', 'num', 'code', 'key', 'type', 'data', 'info', 'field']);

function words(text: string): string[] {
  return (text.replace(/([a-z\d])([A-Z])/g, '$1 $2').match(/[A-Za-z]+|\d+/g) ?? []).map((w) => w.toLowerCase()).map((w) => (w.length > 4 && w.endsWith('s') && !w.endsWith('ss') && w !== 'status' ? w.slice(0, -1) : w));
}
function alike(a: string, b: string): number {
  if (a === b) return 1;
  if (ALIKE.some((group) => group.includes(a) && group.includes(b))) return 0.7;
  return a.length > 2 && b.length > 2 && (a.startsWith(b) || b.startsWith(a)) ? 0.6 : 0;
}
function kind(value: string): string {
  if (!value.trim()) return '';
  if (/^[A-Z]{3}$/.test(value)) return 'short code';
  if (/^\d{4}-\d\d-\d\d/.test(value)) return 'date';
  if (/^\+?\d{10,15}$/.test(value)) return 'long number';
  return /^-?\d+(\.\d+)?$/.test(value) ? 'number' : 'text';
}

/** The sample value of a source field, wherever it comes from. */
export function sourceSample(p: Payloads, field: string): string {
  if (field.startsWith('@')) {
    const [type, parts] = field.slice(1).split(/:(.*)/s);
    return type === 'fullname' ? parts.split('|').map((part) => sourceSample(p, part)).filter(Boolean).join(' ') : '';
  }
  const [, place, rest] = field.match(/^(headers?|addProps|additionalProperties)\.(.+)$/) ?? [];
  if (place) {
    try {
      const value = parseObject(place.startsWith('header') ? p.headers : p.properties)[rest];
      if (value !== undefined) return typeof value === 'object' ? '' : String(value);
    } catch {
      return '';
    }
  }
  return valueAt(p.source, p.sourceFormat, field);
}

export interface Suggestion {
  field: string;
  score: number;
}
/** Good enough to accept without opening the list. */
export const STRONG = 0.55;

/** Every source field, best match first. Uses names, common billing words and the sample values. */
export function rank(target: string, sources: string[], p: Payloads, used: ReadonlySet<string> = new Set()): Suggestion[] {
  const name = (field: string, format: Format) => isoName(field, format) || (field.startsWith('@') ? fieldLabel(field).replace(/.*[.]/, '') : (fieldLabel(field).split('.').pop() ?? ''));
  const parent = (field: string) => words(fieldLabel(field).split('.').slice(-2, -1)[0] ?? '');
  const wanted = words(name(target, p.targetFormat));
  const value = valueAt(p.target, p.targetFormat, target);
  const weigh = (word: string) => (WEAK.has(word) ? 0.3 : 1);
  return sources
    .filter((field) => !opposite(target, field))
    .map((field) => {
      const have = words(name(field, p.sourceFormat));
      const cover = (from: string[], to: string[]) => {
        const total = from.reduce((sum, w) => sum + weigh(w), 0);
        return total ? from.reduce((sum, w) => sum + weigh(w) * Math.max(0, ...to.map((o) => alike(w, o))), 0) / total : 0;
      };
      let score = 0.65 * cover(wanted, have) + 0.2 * cover(have, wanted);
      if (parent(target).some((w) => [...parent(field), ...have].some((o) => alike(w, o)))) score += 0.08;
      const sample = sourceSample(p, field);
      const [a, b] = [kind(value), kind(sample)];
      if (a && b && value !== '0') score += a === b ? 0.1 : [a, b].includes('number') || [a, b].includes('date') ? -0.2 : 0;
      if (value.length > 3 && value === sample) score += 0.4;
      if (used.has(field)) score -= 0.12;
      return { field, score: Math.max(0, Math.min(score, 1)) };
    })
    .sort((a, b) => b.score - a.score);
}

/** A ready-made rule for “message” or “status” fields that depend on the partner's result code. */
export function statusRule(target: string, sources: string[], p: Payloads): Condition | null {
  if (p.direction !== 'RESPONSE') return null;
  const last = words(isoName(target, p.targetFormat) || (fieldLabel(target).split('.').pop() ?? ''));
  if (!last.some((w) => ['message', 'msg', 'status', 'description', 'result', 'state'].includes(w)) || last.includes('code')) return null;
  if (['number', 'long number'].includes(kind(valueAt(p.target, p.targetFormat, target)))) return null;
  const codes = sources
    .map((field) => ({ field, value: sourceSample(p, field), names: words(isoName(field, p.sourceFormat) || (fieldLabel(field).split('.').pop() ?? '')) }))
    .filter((s) => s.value && s.value.length < 12 && s.names.some((w) => ['status', 'code', 'result', 'state'].includes(w)) && !s.names.some((w) => ['currency', 'approval', 'processing', 'function'].includes(w)));
  const best = codes.find((c) => c.names.includes('status') || c.names.includes('response')) ?? codes[0];
  return best ? { target, branches: [{ field: best.field, operator: 'eq', value: best.value, then: 'Success' }], else: 'Failed' } : null;
}
