/** A note shown as a preview (#613): its words, without the Markdown around them. */
import { describe, expect, it } from 'vitest';
import { markdownLine, markdownText } from './plain';

const NOTE = [
  '# Drill',
  '',
  'Bought **used**, see [the manual](https://example.com/m.pdf).',
  '',
  '- 2 batteries',
  '- `18V` charger',
  '',
  '| Bit | Size |',
  '|---|---|',
  '| Wood | 6 mm |',
  '',
  '---',
  '![Serial plate](https://example.com/plate.jpg)',
].join('\n');

describe('markdownText', () => {
  it('keeps the words, one block a line, and drops the marks, addresses and rules', () => {
    expect(markdownText(NOTE, ', ')).toBe(
      [
        'Drill',
        'Bought used, see the manual.',
        '2 batteries',
        '18V charger',
        'Bit, Size',
        'Wood, 6 mm',
        'Serial plate',
      ].join('\n'),
    );
  });

  it('separates table cells with the language’s separator', () => {
    expect(markdownText('| أ | ب |\n|---|---|', '، ')).toBe('أ، ب');
  });

  it('keeps HTML and refused links as the text they are', () => {
    expect(markdownText('<b>x</b> [a](javascript:alert(1))', ', ')).toBe(
      '<b>x</b> [a](javascript:alert(1))',
    );
  });
});

describe('markdownLine', () => {
  it('is the same words on one line', () => {
    expect(markdownLine(NOTE, ', ')).toBe(
      'Drill Bought used, see the manual. 2 batteries 18V charger Bit, Size Wood, 6 mm Serial plate',
    );
  });

  it('leaves plain text as it was, but on one line', () => {
    expect(markdownLine('Serial: 1234\nWarranty: 2 years', ', ')).toBe(
      'Serial: 1234 Warranty: 2 years',
    );
  });
});
