/** Sheets and dialogs, for the specs that open a page of their own after one. */
import type { Page } from '@playwright/test';

/**
 * Waits until a sheet that was just closed has left the browser's history. It holds an entry at
 * the page's own address and goes back over it as it closes (components/ui/close-on-back.tsx); a
 * `page.goto` before that is cancelled (net::ERR_ABORTED). Neither the sheet being gone nor the
 * address says so, only the entry's own state.
 */
export async function sheetLeftHistory(page: Page): Promise<void> {
  await page.waitForFunction(
    () => !(window.history.state as { keptSheet?: number } | null)?.keptSheet,
  );
}
