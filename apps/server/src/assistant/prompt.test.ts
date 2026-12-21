import { TOOL_DEFS, type ToolName } from '@kept/mcp';
import { describe, expect, it } from 'vitest';
import { compactSchema, instructionsFor, languageOf, toolSpecOf } from './prompt.js';

const NAMES = Object.keys(TOOL_DEFS) as ToolName[];
/** The tools the assistant may be offered (the moving tools are MCP's only). */
const ASSISTANT = NAMES.filter((n) => TOOL_DEFS[n].doors.includes('assistant'));
const sizeOf = (opts: { oneLocation?: boolean } = {}) =>
  JSON.stringify(ASSISTANT.map((n) => toolSpecOf(n, opts).inputSchema)).length;

describe('the tools as the model sees them', () => {
  it('leave out $schema and long patterns, and keep formats and short patterns', () => {
    expect(
      compactSchema({
        $schema: 'https://json-schema.org/draft/2020-12/schema',
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid', pattern: `^${'[0-9a-f]'.repeat(10)}$` },
          code: { type: 'string', pattern: '^[0-9A-Z]{6}$' },
        },
      }),
    ).toEqual({
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid' },
        code: { type: 'string', pattern: '^[0-9A-Z]{6}$' },
      },
    });
    for (const n of NAMES) {
      const s = JSON.stringify(toolSpecOf(n).inputSchema);
      expect(s).not.toContain('$schema');
    }
  });

  it('leave out lengths, counts and ranges: the validator checks them, and they cost tokens', () => {
    expect(
      compactSchema({
        type: 'object',
        properties: {
          name: { type: 'string', minLength: 1, maxLength: 200 },
          n: { type: 'integer', minimum: 1, maximum: 100000 },
          list: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'string' } },
          custom: { type: 'object', propertyNames: { type: 'string', maxLength: 64 } },
        },
      }),
    ).toEqual({
      type: 'object',
      properties: {
        name: { type: 'string' },
        n: { type: 'integer' },
        list: { type: 'array', items: { type: 'string' } },
        custom: { type: 'object' },
      },
    });
    const spec = toolSpecOf('add_thing' as ToolName);
    expect(spec.validate?.({ items: [{ name: 'x'.repeat(201) }] }).success).toBe(false);
  });

  it('with one location, offer no optional location_id; a required one stays', () => {
    for (const n of NAMES) {
      const full = toolSpecOf(n).inputSchema as {
        properties?: Record<string, unknown>;
        required?: string[];
      };
      const one = toolSpecOf(n, { oneLocation: true }).inputSchema as typeof full;
      const required = full.required?.includes('location_id') ?? false;
      expect(Object.hasOwn(one.properties ?? {}, 'location_id')).toBe(
        required && Object.hasOwn(full.properties ?? {}, 'location_id'),
      );
    }
  });

  it('every tool together stays under 21,800 characters (a step offers fewer, select.ts)', () => {
    // Groq's free tier allows 8,000 tokens a minute for openai/gpt-oss-120b, the output
    // allowance included.
    // 15,400 since 1.14.4: update_thing's `purchase` (#348, #215), its schema kept to plain
    // strings, took the one-location set from 14,972 to 15,286 characters, and create_place's
    // room size (#372) to 15,347. Since 1.14.7: return_thing's damaged, note and taken_back_by
    // (#374, the return dialog's fields, #215), and racks (#373): update_thing's `rack_units` and
    // `rack_at` and create_place's rack `units` and `numbering`, ranges left to the service: 15,977,
    // so 16,100. Since 1.14.9: list_place_templates at the assistant's door (#432, the template
    // list it offers in the app), and create_place's template by name: 16,181, so 16,300. Then
    // real sizes (#484, #215: the thing page's and the place page's Size): add_thing's and
    // update_thing's `size` and `inside` and update_place's `inside` and `outside`, each a bare
    // `[w, d, h]` array with the ranges left to the service: 16,734, so 16,800; every tool
    // together 20,724, so 20,800. Then the rest of racks (#484): update_place's `rack` (the rack
    // page's Change rack and Set up as a rack) and a rack layout in the template tools, their
    // ranges left to the service: 16,932, so 17,000; every tool together 20,922, so 21,000. Then
    // move_thing's `rack_units` and `rack_at` (#547: into a rack at a unit, update_thing's two
    // fields): 17,259, so 17,300; every tool together 21,249, so 21,300. Then "Markdown works" on
    // add_thing's and update_thing's notes (#613: the app renders them): 17,306, so 17,400; every
    // tool together under 21,400. Then update_place's `layout` (#436, the furniture page's Change
    // layout, adding only: no tool takes compartments out), its counts left to the service:
    // 17,664, so 17,700; every tool together 21,654, so 21,700. Then log_fuel's `vendor`,
    // `taken_at` and `missed_before` (#745, #746: the fill form's station, time and missed fill),
    // with no descriptions: 17,776, so 17,800; every tool together 21,766, so 21,800. Then its
    // `note` (the fill form's): 17,801, so 17,900; every tool together 21,791, still under 21,800.
    // Then update_place's `template` (#436, the place page's Add compartments, with no
    // descriptions): 18,036, so 18,100; every tool together 22,026, so 22,100. Written flat as
    // create_place's is (`template` a string, `orientation`, `count` with its range and
    // `code_pattern` beside it), it is 17,976, still under both.
    // A step still sends only what fits the provider's limit (select.ts).
    expect(sizeOf({ oneLocation: true })).toBeLessThan(18_100);
    expect(sizeOf()).toBeLessThan(22_100);
  });

  it('still validate with the full contract', () => {
    const spec = toolSpecOf('where_is' as ToolName, { oneLocation: true });
    expect(spec.validate?.({ location_id: 'not-a-uuid', query: 'drill' }).success).toBe(false);
  });
});

describe('the instructions', () => {
  it("answer in each of Kept's languages", () => {
    expect(
      ['ar', 'de', 'en', 'es', 'fr', 'it', 'pl', 'ru', 'uk', 'vi', 'zh'].map(languageOf),
    ).toEqual([
      'Arabic',
      'German',
      'English',
      'Spanish',
      'French',
      'Italian',
      'Polish',
      'Russian',
      'Ukrainian',
      'Vietnamese',
      'Simplified Chinese',
    ]);
  });

  it("writes dates and numbers the way the person's region does, when they chose one (#500)", () => {
    const de = instructionsFor({ locale: 'en-DE', locations: [], context: null, writes: false });
    expect(de).toContain('Reply in English.');
    expect(de).toContain('Germany');
    expect(de).toContain('10.11.2026');
    expect(de).toContain('1.234,5');
    const plain = instructionsFor({ locale: 'en', locations: [], context: null, writes: false });
    expect(plain).not.toContain('10.11.2026');
  });

  it('say a search by name only was by name only, with its note (#368)', () => {
    const text = instructionsFor({ locale: 'en', locations: [], context: null, writes: false });
    expect(text).toContain('search_mode.meaning is false');
    expect(text).toContain('search_mode.note');
  });
});
