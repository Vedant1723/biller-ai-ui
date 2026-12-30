import { describe, expect, it } from 'vitest';
import { tidied } from './tidy';

const GENERATED = `<#setting number_format="computer">
<#assign body = JsonUtils.getJsonAsMap(input)>
{
  "st": <#if ((body.items[0].name)?has_content)>true<#else>false</#if>,
  "additionalInfo": {
    "fullName": "",
    "items": [<#list (body.items)![] as row0>
      {
        "name": "\${(row0.name?json_string)!}"
      }<#sep>,</#sep></#list>
    ]
  }
}`;

describe('Formatting a template', () => {
  it('leaves what is generated as it is, and is the same when it is done twice', () => {
    expect(tidied(GENERATED, 'JSON')).toBe(GENERATED);
    const messy = GENERATED.split('\n').map((line, i) => ' '.repeat((i * 5) % 7) + line.trim() + '  ').join('\n');
    expect(tidied(messy, 'JSON')).toBe(GENERATED);
  });
  it('breaks a message that is one long line, and keeps texts together', () => {
    const line = '<#assign b = JsonUtils.getJsonAsMap(input)>{"a": "x, {y} [z]", "list": [1, 2], "n": {"m": "${b.m!"a, b"}", "e": {}, "f": "' + 'w'.repeat(120) + '"}}';
    const made = tidied(line, 'JSON')!;
    expect(made.split('\n').slice(0, 7)).toEqual(['<#assign b = JsonUtils.getJsonAsMap(input)>{', '  "a": "x, {y} [z]",', '  "list": [', '    1,', '    2', '  ],', '  "n": {']);
    expect(made).toContain('    "m": "${b.m!"a, b"}",\n    "e": {},');
    expect(tidied(made, 'JSON')).toBe(made);
  });
  it('puts conditions around the lines that they are about', () => {
    expect(tidied('{\n<#if a??>\n"a": 1,\n<#else>\n"a": 2,\n</#if>\n"b": 3\n}', 'JSON')).toBe('{\n  <#if a??>\n    "a": 1,\n  <#else>\n    "a": 2,\n  </#if>\n  "b": 3\n}');
  });
  it('never touches the text of an XML element or a block that becomes a value', () => {
    expect(tidied('<a>\n<b x="${v!"1 > 0"}">  one  </b>\n<c/>\n<d>\n   two\n</d>\n</a>', 'XML')).toBe('<a>\n  <b x="${v!"1 > 0"}">  one  </b>\n  <c/>\n  <d>\n   two\n  </d>\n</a>');
    const long = '<Envelope><Body><Pay><Ref></Ref><Note>' + 'n'.repeat(120) + '</Note></Pay></Body></Envelope>';
    expect(tidied(long, 'XML')!.split('\n').slice(0, 4)).toEqual(['<Envelope>', '  <Body>', '    <Pay>', '      <Ref></Ref>']);
    expect(tidied('{\n"a": "${x}"\n}\n<#assign x>\n  kept\n     as it is</#assign>', 'JSON')).toContain('<#assign x>\n  kept\n     as it is</#assign>');
  });
  it('says no when it cannot be sure', () => {
    for (const [text, format] of [['{ "a": <#if x>[1<#else>2</#if>] }', 'JSON'], ['{ "a": 1', 'JSON'], ['<a><b></a>', 'XML'], ['{<#lt> }', 'JSON'], ['0200|1', 'ISO'], ['', 'JSON']]) expect([text, tidied(text, format)]).toEqual([text, null]);
  });
});
