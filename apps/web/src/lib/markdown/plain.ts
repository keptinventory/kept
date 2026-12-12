/**
 * A note's words without its Markdown (#613), for the places that show it as a preview rather
 * than in full: a card, a row of a list. Links keep their words (not the address), images their
 * alt text, table cells are joined with the language's separator, and rules are dropped. Text
 * the renderer would show as typed (HTML, a refused link) stays as typed.
 */
import { type Block, inlineText, parse } from './parse';

function lines(blocks: Block[], separator: string): string[] {
  return blocks.flatMap((b): string[] => {
    switch (b.type) {
      case 'paragraph':
      case 'heading':
        return [inlineText(b.children)];
      case 'code':
        return [b.text];
      case 'quote':
        return lines(b.children, separator);
      case 'list':
        return b.items.flatMap((item) => lines(item, separator));
      case 'table':
        return [b.head, ...b.rows].map((row) => row.map(inlineText).join(separator));
      case 'rule':
        return [];
    }
    return [];
  });
}

/** The note's words, a line for each block. */
export function markdownText(source: string, separator: string): string {
  return lines(parse(source), separator)
    .filter((l) => l.trim() !== '')
    .join('\n');
}

/** The note's words on one line. */
export function markdownLine(source: string, separator: string): string {
  return markdownText(source, separator).replace(/\s+/g, ' ').trim();
}
