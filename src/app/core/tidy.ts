/**
 * A FreeMarker template with every line in its place. Only white space between the parts of the message changes, never a value, a condition or a text.
 * null: that is not certain here, so the template has to stay as it is.
 */
const LONG = 140;
/** What stays as it is, as a whole: comments, blocks that become a value, and everything that FreeMarker reads. */
const WHOLE = String.raw`<#--[\s\S]*?-->|<#noparse>[\s\S]*?</#noparse>|<#(macro|function)\b[\s\S]*?</#\2>|<#(assign|local|global)\s+[\w.]+(?:\s+in\s+[\w.]+)?\s*>[\s\S]*?</#\3>`;
const TAG = String.raw`</?[#@](?:->|[^>"']|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')*>`;
const VALUE = String.raw`[$#]\{(?:[^}"']|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')*\}`;
const JSON_PARTS = new RegExp(String.raw`(${WHOLE})|(${TAG})|(${VALUE})|("(?:${TAG}|${VALUE}|\\.|[^"\\])*")|(\n)|([ \t\r]+)|([{}\[\],])|([^\s{}\[\],"<$#]+|[<$#"])`, 'g');
const XML_PARTS = new RegExp(String.raw`(${WHOLE}|<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<[?!][^>]*>)|(${TAG})|(${VALUE})|(</?[A-Za-z_](?:"(?:${VALUE}|[^"])*"|'(?:${VALUE}|[^'])*'|[^<>"'])*>)|(\n)|([ \t\r]+)|((?!))|([^\s<$#]+|[<$#])`, 'g');
/** Blocks that end with a tag of their own. The others, such as assign and setting, are one line. */
const BLOCK = /^<#(if|list|switch|items|attempt|compress|escape|noescape|autoesc|noautoesc|outputformat|foreach)\b|^<@([\w.]+)/;
const MIDDLE = /^<#(?:else|elseif|recover)\b/;
const CLOSES: Record<string, string> = { '}': '{', ']': '[' };

interface Token { kind: 'whole' | 'tag' | 'value' | 'text' | 'mark' | 'space' | 'line'; text: string }

function tokens(text: string, xml: boolean): Token[] {
  return [...text.matchAll(xml ? XML_PARTS : JSON_PARTS)].map((found): Token => {
    const [all, whole] = found;
    // The groups of WHOLE that remember the name of a block stand in between.
    const [tag, value, quoted, line, space, mark] = found.slice(4);
    return { text: all, kind: whole ? 'whole' : tag ? 'tag' : value ? 'value' : quoted ? (xml ? 'mark' : 'text') : line ? 'line' : space ? 'space' : mark ? 'mark' : 'text' };
  });
}
const nameOf = (tag: string) => /^<\/?([A-Za-z_][\w:.-]*)/.exec(tag)?.[1] ?? '';

/** What a part opens, closes or goes on with. */
function step(token: Token, xml: boolean): { open?: string; close?: string; middle?: boolean } {
  if (token.kind === 'tag') {
    if (MIDDLE.test(token.text)) return { middle: true };
    const ends = /^<\/([#@][\w.]*)/.exec(token.text);
    if (ends) return ends[1] === '#sep' ? {} : { close: ends[1] };
    const [, block, own] = BLOCK.exec(token.text) ?? [];
    return token.text.endsWith('/>') || !(block ?? own) ? {} : { open: block ? '#' + block : '@' + own };
  }
  if (token.kind !== 'mark') return {};
  if (!xml) return CLOSES[token.text] ? { close: CLOSES[token.text] } : token.text === ',' ? {} : { open: token.text };
  return token.text.endsWith('/>') ? {} : token.text.startsWith('</') ? { close: nameOf(token.text) } : { open: nameOf(token.text) };
}

/** A very long line, with a new one after everything that opens or separates. */
function broken(line: Token[], xml: boolean): Token[][] {
  if (line.reduce((sum, t) => sum + t.text.length, 0) <= LONG) return [line];
  const lines: Token[][] = [[]];
  line.forEach((token, i) => {
    const before = line[i - 1];
    if (before) {
      const [now, was] = [step(token, xml), step(before, xml)];
      const apart = xml
        ? token.kind === 'mark' && before.kind === 'mark' && !(was.open && now.close)
        : before.kind === 'mark' && before.text !== ']' && before.text !== '}' && !now.close || token.kind === 'mark' && !!now.close && !was.open;
      if (apart && lines.at(-1)!.some((t) => t.kind !== 'space')) lines.push([]);
    }
    lines.at(-1)!.push(token);
  });
  return lines;
}

export function tidied(template: string, format: string): string | null {
  const xml = format === 'XML';
  if ((!xml && format !== 'JSON') || !template.trim() || /<#(?:t|lt|rt|nt|ftl)\b/.test(template)) return null;
  const rows: Token[][] = [[]];
  for (const token of tokens(template.replace(/\r\n/g, '\n'), xml)) token.kind === 'line' ? rows.push([]) : rows.at(-1)!.push(token);
  const open: { what: string; row: number }[] = [];
  const out: string[] = [];
  let number = 0;
  for (const row of rows.flatMap((one) => broken(one, xml))) {
    number++;
    const first = row.findIndex((t) => t.kind !== 'space');
    if (first < 0) {
      if (out.length && out.at(-1) !== '') out.push('');
      continue;
    }
    const parts = row.slice(first);
    let depth = -1;
    for (const token of parts) {
      const { open: opens, close, middle } = step(token, xml);
      if (close !== undefined) {
        if (open.at(-1)?.what !== (close === '@' ? open.at(-1)?.what : close)) return null;
        open.pop();
      }
      // What stands first in a line and closes something belongs to the line that opened it.
      if (depth < 0 && close === undefined) depth = new Set(open.map((o) => o.row)).size - (middle ? 1 : 0);
      if (middle && open.at(-1)) open.at(-1)!.row = number;
      if (opens) open.push({ what: opens, row: number });
    }
    if (depth < 0) depth = new Set(open.map((o) => o.row)).size;
    const text = parts.map((t) => t.text).join('');
    // The text of an element is a value, with the space around it.
    const words = xml && !['mark', 'whole', 'tag'].includes(parts[0].kind);
    out.push(words ? row.map((t) => t.text).join('') : '  '.repeat(Math.max(0, depth)) + text.trimEnd());
  }
  const made = out.join('\n').trim();
  const bare = (text: string) => text.replace(/\s+/g, '');
  return open.length || bare(made) !== bare(template) ? null : made + (template.endsWith('\n') ? '\n' : '');
}
