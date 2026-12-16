import { fieldLabel } from './payload';
import { Branch, Condition, Rules, Scalar, Validation } from './models';

export type Outcome =
  | { kind: 'rules'; rules: Rules; message: string; said: string[]; test?: boolean }
  | { kind: 'command'; command: 'test' | 'approve' | 'undo' | 'help' | 'generate' }
  | { kind: 'problem'; text: string };

export interface Fields {
  source: string[];
  target: string[];
  /** Target fields whose sample value is a number or boolean, so rules send the right type. */
  targetTypes?: Record<string, 'number' | 'boolean' | 'string'>;
}

const COMMANDS: [RegExp, 'test' | 'approve' | 'undo' | 'help' | 'generate'][] = [
  [/^(?:please )?(?:test|run|try)(?: it| this| the (?:template|transformation))?$/i, 'test'],
  [/^(?:approve|looks good|save)(?: it| this)?$/i, 'approve'],
  [/^(?:undo|go back|revert)(?: that| it)?$/i, 'undo'],
  [/^(?:help|what can (?:you|i) do|\?)$/i, 'help'],
  [/^(?:re)?generate(?: it| again)?$/i, 'generate'],
];

const OPERATORS: [RegExp, string][] = [
  [/^(?:is not|!=|not equal to)\s+/i, 'ne'],
  [/^(?:>=|is at least|at least)\s*/i, 'gte'],
  [/^(?:<=|is at most|at most)\s*/i, 'lte'],
  [/^(?:>|is (?:greater|more) than|is over)\s*/i, 'gt'],
  [/^(?:<|is (?:less|lower) than|is under)\s*/i, 'lt'],
  [/^(?:==?|is|equals)\s+/i, 'eq'],
  [/^(?:==?)/i, 'eq'],
];

const plain = (value: string) => value.replace(/\{[^}]*\}/g, '').replace(/\[(?:0)?\]/g, '.0').replace(/[_\s-]/g, '').toLowerCase();

/** Accepts an exact path, a path in any case, or a field name that only occurs once. */
export function findField(text: string, fields: string[]): string | string[] {
  const value = text.trim().replace(/^["'`]|["'`]$/g, '');
  if (fields.includes(value)) return value;
  const whole = fields.filter((field) => plain(field) === plain(value));
  if (whole.length === 1) return whole[0];
  const last = fields.filter((field) => plain(field).split('.').pop() === plain(value));
  if (last.length === 1) return last[0];
  return last.length ? last : [];
}

function unquote(text: string): string {
  return text.trim().replace(/^(["'`])([\s\S]*)\1$/, '$2');
}

class Unknown extends Error {}

export function interpret(text: string, current: Rules, fields: Fields): Outcome {
  const whole = text.trim().replace(/[.!]+$/, '');
  for (const [pattern, command] of COMMANDS) if (pattern.test(whole)) return { kind: 'command', command };

  const rules: Rules = structuredClone(current);
  const forwarded: string[] = [];
  const said: string[] = [];
  let runs = false;

  const pick = (value: string, side: 'source' | 'target') => {
    const found = findField(value, fields[side]);
    if (typeof found === 'string') return found;
    if (found.length)
      throw new Unknown(`“${value.trim()}” matches more than one ${side} field: ${found.map(fieldLabel).join(', ')}. Use the full name.`);
    const close = fields[side].filter((f) => plain(f).includes(plain(value)) || plain(value).includes(plain(f.split('.').pop()!)));
    const options = (close.length ? close : fields[side]).slice(0, 8).map(fieldLabel).join(', ');
    throw new Unknown(`There is no ${side} field called “${value.trim()}”. ${close.length ? 'Did you mean' : 'Available fields'}: ${options}${close.length ? '?' : ''}`);
  };
  const setRule = (rule: Validation, words: string) => {
    rules.validations = [...rules.validations.filter((r) => r.field !== rule.field || r.type !== rule.type), rule];
    said.push(words);
  };

  try {
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim().replace(/^please\s+/i, '').replace(/\.$/, '');
      if (!line) continue;
      if (COMMANDS[0][0].test(line)) {
        runs = true;
        continue;
      }
      let m: RegExpMatchArray | null;

      if ((m = line.match(/^(?:map|use|connect)\s+(.+?)\s+(?:to|for|as|into|with)\s+(.+)$/i)) || (m = line.match(/^(\S+)\s*(?:->|=>|→)\s*(\S+)$/))) {
        const source = pick(m[1], 'source');
        const target = pick(m[2], 'target');
        rules.mappings[target] = source;
        rules.conditions = rules.conditions.filter((c) => c.target !== target);
        said.push(`mapped ${fieldLabel(source)} to ${fieldLabel(target)}`);
      } else if ((m = line.match(/^(?:unmap|disconnect|clear)\s+(.+)$/i))) {
        const target = pick(m[1], 'target');
        rules.mappings[target] = '';
        said.push(`disconnected ${fieldLabel(target)}`);
      } else if ((m = line.match(/^(?:remove|delete|drop)\s+(?:the\s+|all\s+)?(?:rules?|validations?|checks?|conditions?)\s+(?:on|for|from)\s+(.+)$/i))) {
        const known = [...new Set([...rules.validations.map((r) => r.field), ...rules.conditions.map((c) => c.target)])];
        const field = findField(m[1], known);
        if (typeof field !== 'string') throw new Unknown(`There is no rule on “${m[1]}”.`);
        rules.validations = rules.validations.filter((r) => r.field !== field);
        rules.conditions = rules.conditions.filter((c) => c.target !== field);
        said.push(`removed the rules on ${field}`);
      } else if ((m = line.match(/^set\s+(\S+)\s+to\s+(.+?)\s+(?:when|if)\s+(.+?)(?:,?\s+(?:otherwise|else)\s+(.+))?$/i))) {
        const target = pick(m[1], 'target');
        const kind = fields.targetTypes?.[target] ?? 'string';
        const existing = rules.conditions.find((c) => c.target === target);
        if (m[4] === undefined && !existing)
          throw new Unknown(`Say what ${target} should be when the condition is not met: add “otherwise …” to the end.`);
        const branch: Branch = { ...test(m[3], (f) => pick(f, 'source')), then: typed(m[2], kind, target) };
        const condition: Condition = {
          target,
          branches: [...(existing?.branches ?? []), branch],
          else: m[4] === undefined ? existing!.else : typed(m[4], kind, target),
        };
        rules.conditions = [...rules.conditions.filter((c) => c.target !== target), condition];
        said.push(`${fieldLabel(target)} is now set by a condition`);
      } else if ((m = line.match(/^(?:always )?(?:set|send)\s+(\S+)\s+(?:to|as)\s+(.+)$/i))) {
        const target = pick(m[1], 'target');
        const value = unquote(m[2]);
        typed(value, fields.targetTypes?.[target] ?? 'string', fieldLabel(target));
        rules.mappings[target] = '=' + value;
        rules.conditions = rules.conditions.filter((c) => c.target !== target);
        said.push(`${fieldLabel(target)} is always “${value}”`);
      } else if ((m = line.match(/^require\s+(.+)$/i)) || (m = line.match(/^make\s+(.+?)\s+(?:required|mandatory)$/i)) || (m = line.match(/^(.+?)\s+(?:(?:is|must be|should be)\s+)?(?:required|mandatory)$/i))) {
        const field = pick(m[1], 'source');
        setRule({ field, type: 'required' }, `made ${field} required`);
      } else if ((m = line.match(/^(.+?)\s+(?:(?:must|should)\s+be\s+)(at least|at most)\s+([+-]?\d+(?:\.\d+)?)(\s+(?:characters?|chars?|digits?|long).*)?$/i))) {
        const field = pick(m[1], 'source');
        const low = m[2].toLowerCase() === 'at least';
        const type = (low ? 'min' : 'max') + (m[4] ? '_length' : '');
        setRule({ field, type, value: Number(m[3]) }, `${field} must be ${m[2].toLowerCase()} ${m[3]}${m[4] ? ' characters' : ''}`);
      } else if ((m = line.match(/^(.+?)\s+(?:must|should)\s+be\s+(\d+)\s+(?:characters?|chars?|digits?)(?:\s+long)?$/i))) {
        const field = pick(m[1], 'source');
        setRule({ field, type: 'length', value: Number(m[2]) }, `${field} must be ${m[2]} characters`);
      } else if ((m = line.match(/^(.+?)\s+(?:must|should)\s+be\s+one of\s+(.+)$/i))) {
        const field = pick(m[1], 'source');
        const values = m[2].split(/,|\s+or\s+/).map(unquote).filter(Boolean).join(',');
        setRule({ field, type: 'enum', value: values }, `${field} must be one of ${values}`);
      } else if ((m = line.match(/^(.+?)\s+(?:(?:must|should)\s+be\s+)?an?\s+(number|string|boolean|email)(?:\s+address)?$/i))) {
        const field = pick(m[1], 'source');
        const type = m[2].toLowerCase();
        setRule(type === 'email' ? { field, type } : { field, type: 'type', value: type }, `${field} must be ${type === 'email' ? 'an email address' : 'a ' + type}`);
      } else if ((m = line.match(/^(\S+)\s+(min|max|min_length|max_length|length)\s+([+-]?\d+(?:\.\d+)?)$/i)) || (m = line.match(/^(\S+)\s+(regex|enum|type)\s+(.+)$/i))) {
        const field = pick(m[1], 'source');
        const type = m[2].toLowerCase();
        const numeric = !['regex', 'enum', 'type'].includes(type);
        setRule({ field, type, value: numeric ? Number(m[3]) : m[3] }, `${field} ${type} ${m[3]}`);
      } else if ((m = line.match(/^(?:only\s+)?(include only|include|keep|keep only|exclude|skip)\s+(?:items|rows|entries)\s+(?:where|when|with)\s+(.+)$/i))) {
        const mode = /^(?:exclude|skip)/i.test(m[1]) ? 'exclude' : 'include';
        const rule = test(m[2], (f) => pick(f, 'source'));
        const numeric = typeof rule.value === 'number';
        if (!numeric && rule.operator !== 'eq' && rule.operator !== 'in')
          throw new Unknown('Compare text with “is” or “in (A, B)”, and numbers with >, >=, < or <=.');
        const values = (Array.isArray(rule.value) ? rule.value : [rule.value]) as (string | number)[];
        const filter = numeric
          ? { field: rule.field, mode: mode as 'include' | 'exclude', operator: rule.operator, values }
          : { field: rule.field, mode: mode as 'include' | 'exclude', values: values.map(String) };
        rules.filters = [...rules.filters.filter((f) => f.field !== filter.field || (f.operator ?? 'in') !== (filter.operator ?? 'in')), filter];
        said.push(`${mode === 'exclude' ? 'left out' : 'kept only'} items where ${m[2]}`);
      } else {
        forwarded.push(line);
      }
    }
  } catch (error) {
    if (error instanceof Unknown) return { kind: 'problem', text: error.message };
    throw error;
  }
  return { kind: 'rules', rules, message: forwarded.join('\n'), said, test: runs };
}

/** Turns “status is 200” into a condition test. */
function test(text: string, pick: (field: string) => string): Omit<Branch, 'then'> {
  const exists = text.match(/^(\S+)\s+(?:is\s+)?(present|missing|exists|does not exist)$/i);
  if (exists) {
    const missing = /missing|not/i.test(exists[2]);
    return { field: pick(exists[1]), operator: missing ? 'not_exists' : 'exists' };
  }
  const parts = text.match(/^([^\s<>=!]+)\s*([\s\S]+)$/);
  if (!parts) throw new Unknown('Write the condition as: field is value');
  const field = pick(parts[1]);
  const list = parts[2].match(/^(?:is\s+)?(not\s+)?in\s*[([]?(.+?)[)\]]?$/i);
  if (list) {
    const value = list[2].split(',').map(unquote).filter(Boolean);
    return { field, operator: list[1] ? 'not_in' : 'in', value };
  }
  for (const [pattern, operator] of OPERATORS) {
    if (!pattern.test(parts[2])) continue;
    const text = parts[2].replace(pattern, '').trim();
    if (!text) break;
    const ordered = operator !== 'eq' && operator !== 'ne';
    if (ordered && !/^[+-]?\d+(\.\d+)?$/.test(text)) throw new Unknown(`Compare ${field} with a number, such as 100.`);
    return { field, operator, value: ordered ? Number(text) : unquote(text) };
  }
  throw new Unknown(`I could not read the condition “${text}”. Try: ${parts[1]} is 200`);
}

/** JSON targets need values of the same type as the sample. */
export function typed(text: string, kind: 'number' | 'boolean' | 'string', target: string): Scalar {
  const value = unquote(text);
  if (value === 'null') return null;
  if (kind === 'number') {
    if (value === '' || !Number.isFinite(Number(value))) throw new Unknown(`${target} is a number in your target example, so “${value}” does not fit.`);
    return Number(value);
  }
  if (kind === 'boolean') {
    if (!/^(true|false)$/i.test(value)) throw new Unknown(`${target} is true or false in your target example, so “${value}” does not fit.`);
    return value.toLowerCase() === 'true';
  }
  return value;
}
