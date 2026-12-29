/**
 * Notes and descriptions in Markdown (#613): the parser. It returns plain objects (blocks and
 * inline nodes), never HTML, so the renderer only ever makes React elements from them.
 */
import { describe, expect, it } from 'vitest';
import { type Block, type Inline, inline, parse, safeHref } from './parse';

const text = (t: string): Inline => ({ type: 'text', text: t });
const para = (...children: Inline[]): Block => ({ type: 'paragraph', children });

describe('blocks', () => {
  it('reads ATX headings, one to six, and leaves "#tag" as text', () => {
    expect(parse('# One\n## Two ##\n###### Six\n#tag')).toEqual([
      { type: 'heading', level: 1, children: [text('One')] },
      { type: 'heading', level: 2, children: [text('Two')] },
      { type: 'heading', level: 6, children: [text('Six')] },
      para(text('#tag')),
    ]);
  });

  it('keeps a line break inside a paragraph, and blank lines between paragraphs', () => {
    expect(parse('Bought in 2019\nfrom the shop\n\nStill works')).toEqual([
      para(text('Bought in 2019'), { type: 'break' }, text('from the shop')),
      para(text('Still works')),
    ]);
  });

  it('reads bulleted and numbered lists, a start number, and a nested list', () => {
    const [bullets, numbers] = parse('- one\n- two\n  - inner\n\n3. three\n4. four');
    expect(bullets).toEqual({
      type: 'list',
      ordered: false,
      start: 1,
      tight: true,
      items: [
        [para(text('one'))],
        [
          para(text('two')),
          { type: 'list', ordered: false, start: 1, tight: true, items: [[para(text('inner'))]] },
        ],
      ],
    });
    expect(numbers).toMatchObject({ type: 'list', ordered: true, start: 3 });
    expect(numbers?.type === 'list' && numbers.items.length).toBe(2);
  });

  it('a numbered list interrupts a paragraph only from 1, so a year on its own line is text', () => {
    expect(parse('Steps:\n1. open\n2. close').map((b) => b.type)).toEqual(['paragraph', 'list']);
    expect(parse('Bought in\n2019. Then moved').map((b) => b.type)).toEqual(['paragraph']);
  });

  it('reads a table with its alignment, escaped pipes and ragged rows', () => {
    expect(
      parse('| Part | Size | Count |\n|:--|:-:|--:|\n| Screw \\| M4 | 4 mm | 12 |\n| Nut |'),
    ).toEqual([
      {
        type: 'table',
        align: ['start', 'center', 'end'],
        head: [[text('Part')], [text('Size')], [text('Count')]],
        rows: [
          [[text('Screw | M4')], [text('4 mm')], [text('12')]],
          [[text('Nut')], [], []],
        ],
      },
    ]);
  });

  it('reads fenced code as text, a quote, and a rule', () => {
    expect(parse('```\n**not bold** <b>\n```\n> quoted\n> *line*\n\n---')).toEqual([
      { type: 'code', text: '**not bold** <b>' },
      {
        type: 'quote',
        children: [
          para(text('quoted'), { type: 'break' }, { type: 'em', children: [text('line')] }),
        ],
      },
      { type: 'rule' },
    ]);
  });

  it('reads Windows line endings as lines', () => {
    expect(parse('a\r\nb')).toEqual([para(text('a'), { type: 'break' }, text('b'))]);
  });
});

describe('inline', () => {
  it('reads bold, italic and struck-through text, with * and _', () => {
    expect(inline('**b** *i* __B__ _I_ ~~gone~~')).toEqual([
      { type: 'strong', children: [text('b')] },
      text(' '),
      { type: 'em', children: [text('i')] },
      text(' '),
      { type: 'strong', children: [text('B')] },
      text(' '),
      { type: 'em', children: [text('I')] },
      text(' '),
      { type: 'del', children: [text('gone')] },
    ]);
    expect(inline('***both***')).toEqual([
      { type: 'strong', children: [{ type: 'em', children: [text('both')] }] },
    ]);
    expect(inline('*a **b** c*')).toEqual([
      {
        type: 'em',
        children: [text('a '), { type: 'strong', children: [text('b')] }, text(' c')],
      },
    ]);
  });

  it('leaves snake_case names, arithmetic and lone markers as text', () => {
    expect(inline('model_number_2 and 2 * 3 * 4 and a*')).toEqual([
      text('model_number_2 and 2 * 3 * 4 and a*'),
    ]);
  });

  it('reads code spans literally, and backslash escapes', () => {
    expect(inline('`**x** <i>` and \\*not\\*')).toEqual([
      { type: 'code', text: '**x** <i>' },
      text(' and *not*'),
    ]);
  });

  it('reads links to http, https and mailto, angle-bracket links and bare web addresses', () => {
    expect(inline('[Manual](https://example.com/m.pdf "PDF")')).toEqual([
      { type: 'link', href: 'https://example.com/m.pdf', children: [text('Manual')] },
    ]);
    expect(inline('[**Shop**](http://shop.example)')).toEqual([
      {
        type: 'link',
        href: 'http://shop.example/',
        children: [{ type: 'strong', children: [text('Shop')] }],
      },
    ]);
    expect(inline('[Write](mailto:bruce@example.com)')).toEqual([
      { type: 'link', href: 'mailto:bruce@example.com', children: [text('Write')] },
    ]);
    expect(inline('<https://example.com/a>')).toEqual([
      { type: 'link', href: 'https://example.com/a', children: [text('https://example.com/a')] },
    ]);
    expect(inline('See https://example.com/x_(y). Done')).toEqual([
      text('See '),
      {
        type: 'link',
        href: 'https://example.com/x_(y)',
        children: [text('https://example.com/x_(y)')],
      },
      text('. Done'),
    ]);
  });

  it('keeps an image as its alt text and address, never as something to load', () => {
    expect(inline('![Serial plate](https://example.com/p.jpg)')).toEqual([
      { type: 'image', alt: 'Serial plate', href: 'https://example.com/p.jpg' },
    ]);
    expect(inline('![x](data:image/gif;base64,R0lGOD)')).toEqual([
      { type: 'image', alt: 'x', href: null },
    ]);
  });
});

describe('safeHref', () => {
  it('lets http, https and mailto through, normalised', () => {
    expect(safeHref('https://example.com')).toBe('https://example.com/');
    expect(safeHref('HTTP://Example.com/a')).toBe('http://example.com/a');
    expect(safeHref('mailto:louis@example.com')).toBe('mailto:louis@example.com');
  });

  it.each([
    'javascript:alert(1)',
    'JaVaScRiPt:alert(1)',
    ' javascript:alert(1)',
    'java\tscript:alert(1)',
    'java\nscript:alert(1)',
    'vbscript:msgbox(1)',
    'data:text/html,<script>alert(1)</script>',
    'file:///etc/passwd',
    '/t/K7D2QX',
    '//evil.example/x',
    '/\\evil.example/x',
    'kept:thing/K7D2QX',
    'https://',
    'mailto:',
    'mailto:?to=x@evil.example',
    '',
  ])('refuses %j', (raw) => {
    expect(safeHref(raw)).toBeNull();
  });
});

describe('hostile and pathological input', () => {
  it('keeps raw HTML as text', () => {
    expect(parse('<script>alert(1)</script>')).toEqual([para(text('<script>alert(1)</script>'))]);
    expect(parse('<div onclick="alert(1)">\n<img src=x onerror=alert(1)>\n</div>')).toEqual([
      para(
        text('<div onclick="alert(1)">'),
        { type: 'break' },
        text('<img src=x onerror=alert(1)>'),
        { type: 'break' },
        text('</div>'),
      ),
    ]);
  });

  it('shows a link whose address is not allowed as the text it was written as', () => {
    for (const src of [
      '[click](javascript:alert(1))',
      '[click](data:text/html;base64,PHNjcmlwdD4=)',
      '[click](vbscript:msgbox(1))',
      '[click](file:///etc/passwd)',
      '[click](/t/K7D2QX)',
      '<javascript:alert(1)>',
    ])
      expect(inline(src)).toEqual([text(src)]);
  });

  it('survives deep nesting and long runs of markers, quickly', () => {
    const started = performance.now();
    parse('>'.repeat(5000));
    parse(`${'- '.repeat(2000)}x`);
    parse('['.repeat(5000));
    parse(`${'*a '.repeat(1700)}`);
    parse(`${'**'.repeat(2500)}`);
    parse(`${'_'.repeat(5000)}`);
    parse(`${'`'.repeat(2500)}x${'`'.repeat(2499)}`);
    parse(`${'[a]('.repeat(1250)}`);
    parse(`|${'a|'.repeat(2500)}\n|${'-|'.repeat(2500)}`);
    expect(performance.now() - started).toBeLessThan(2000);
  });
});
