import type { MouseEvent } from 'react';

/**
 * A primary-button click with no modifier: the one a link should take over. A Ctrl-, Cmd-,
 * Shift- or middle-click means "open it elsewhere", which is the browser's to do.
 */
export function isPlainClick(
  e: Pick<MouseEvent, 'button' | 'ctrlKey' | 'metaKey' | 'shiftKey' | 'altKey'>,
) {
  return e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey;
}
