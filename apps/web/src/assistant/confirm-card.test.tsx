/**
 * The confirmation card's layout row (#436): the size in the kind's own words, where new ones
 * go, and a change that would take compartments out marked as one, never as harmless.
 */
import { screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { renderUI } from '@/test/render';
import { LayoutView } from './confirm-card';

describe('a layout row', async () => {
  it('says the size as the kind counts it', async () => {
    const { unmount } = await renderUI(<LayoutView v={{ t: 'layout', kind: 'levels', rows: 3 }} />);
    expect(screen.getByText('3 shelves')).toBeInTheDocument();
    unmount();
    await renderUI(<LayoutView v={{ t: 'layout', kind: 'drawers', columns: 1, rows: 4 }} />);
    expect(screen.getByText('4 drawers')).toBeInTheDocument();
  });

  it('says a grid across and up, where new ones go, and Renumber or Keep the codes', async () => {
    await renderUI(
      <LayoutView
        v={{
          t: 'layout',
          kind: 'grid',
          columns: 2,
          rows: 3,
          addAt: { axis: 'rows', at: 'start' },
          renumber: false,
        }}
      />,
    );
    expect(screen.getByText('2 across, 3 up, new ones at the top, Keep the codes')).toBeVisible();
  });

  it('says the right or the left for new columns', async () => {
    await renderUI(
      <LayoutView
        v={{ t: 'layout', kind: 'grid', columns: 3, rows: 1, addAt: { axis: 'cols', at: 'end' } }}
      />,
    );
    expect(screen.getByText('3 across, 1 up, new ones at the right')).toBeVisible();
  });

  it('marks fewer compartments as taking some out', async () => {
    await renderUI(
      <LayoutView v={{ t: 'layout', kind: 'levels', rows: 2, columns: 1, fewer: true }} />,
    );
    expect(
      screen.getByText(
        'This takes compartments out, which is done on the furniture’s page, so Kept will refuse it here.',
      ),
    ).toBeVisible();
  });
});
