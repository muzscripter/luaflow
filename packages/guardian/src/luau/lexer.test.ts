import { describe, expect, it } from 'vitest';
import { lex } from './lexer.js';

const values = (source: string) => lex(source).tokens.map((t) => `${t.kind}:${t.value}`);

describe('lex', () => {
  it('skips line and block comments, including leveled ones', () => {
    const { tokens, commentChars } = lex(
      '-- loadstring(x)\n--[[ require(123) ]]\n--[==[ ]] still comment ]==]\nprint(1)',
    );
    expect(tokens.map((t) => t.value)).toEqual(['print', '(', '1', ')']);
    expect(tokens[0]?.line).toBe(4);
    expect(commentChars).toBeGreaterThan(40);
  });

  it('decodes quoted strings and keeps code inside them out of the token stream', () => {
    expect(values(`local s = "loadstring(\\"x\\")" .. 'a\\tb'`)).toEqual([
      'keyword:local',
      'name:s',
      'symbol:=',
      'string:loadstring("x")',
      'symbol:..',
      'string:a\tb',
    ]);
  });

  it('reads long strings and tracks lines across them', () => {
    const { tokens } = lex('local s = [[\nline one\nline two]]\nreturn s');
    expect(tokens[3]).toMatchObject({ kind: 'string', value: 'line one\nline two' });
    expect(tokens.find((t) => t.value === 'return')?.line).toBe(4);
  });

  it('decodes numeric, hex and unicode escapes', () => {
    expect(lex(String.raw`x = "\72\105\x21\u{48}"`).tokens[2]?.value).toBe('Hi!H');
  });

  it('handles compound operators, numbers and interpolated strings', () => {
    expect(values('a += 0x1F; b //= 1e-3; c = `hi {a}`')).toEqual([
      'name:a',
      'symbol:+=',
      'number:0x1F',
      'symbol:;',
      'name:b',
      'symbol://=',
      'number:1e-3',
      'symbol:;',
      'name:c',
      'symbol:=',
      'string:hi {a}',
    ]);
  });

  it('reports columns and never throws on unterminated input', () => {
    const { tokens } = lex('  local x = "open\nnext');
    expect(tokens[0]).toMatchObject({ value: 'local', line: 1, column: 3 });
    expect(tokens.at(-1)).toMatchObject({ value: 'next', line: 2 });
    expect(() => lex('--[[ never closed')).not.toThrow();
    expect(() => lex('x = [==[ never closed')).not.toThrow();
  });
});
