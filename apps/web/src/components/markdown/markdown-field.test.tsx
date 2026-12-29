/** Notes in Markdown (#613): the field to write them in, with a preview. */
import { screen } from '@testing-library/react';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import { expectLogicalOnly, renderUI } from '@/test/render';
import { MarkdownField } from './markdown-field';

function Field({ initial = '' }: { initial?: string }) {
  const [value, setValue] = useState(initial);
  return <MarkdownField id="notes" label="Notes" value={value} onChange={setValue} />;
}

describe('<MarkdownField>', () => {
  it('is a labelled text area that says Markdown works', async () => {
    await renderUI(<Field />);
    const box = screen.getByRole('textbox', { name: 'Notes' });
    expect(box.tagName).toBe('TEXTAREA');
    expect(box).toHaveAttribute('dir', 'auto');
    expect(box).toHaveAccessibleDescription(/Markdown/);
  });

  it('previews what was typed, rendered, and goes back to writing with the text kept', async () => {
    const { user } = await renderUI(<Field />);
    await user.type(
      screen.getByRole('textbox', { name: 'Notes' }),
      '# Drill{Enter}{Enter}- **2** batteries',
    );
    await user.click(screen.getByRole('tab', { name: 'Preview' }));
    expect(screen.queryByRole('textbox')).toBeNull();
    expect(screen.getByRole('heading', { name: 'Drill' })).toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveTextContent('2 batteries');
    expect(screen.getByText('2').tagName).toBe('STRONG');
    await user.click(screen.getByRole('tab', { name: 'Write' }));
    expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue(
      '# Drill\n\n- **2** batteries',
    );
  });

  it('says so when there is nothing to preview', async () => {
    const { user } = await renderUI(<Field />);
    await user.click(screen.getByRole('tab', { name: 'Preview' }));
    expect(screen.getByText('Nothing to preview yet.')).toBeInTheDocument();
  });

  it('keeps HTML as text in the preview too', async () => {
    const { user } = await renderUI(<Field initial={'<img src=x onerror="alert(1)">'} />);
    await user.click(screen.getByRole('tab', { name: 'Preview' }));
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText('<img src=x onerror="alert(1)">')).toBeInTheDocument();
  });

  it('works right to left with logical CSS only', async () => {
    const { user } = await renderUI(<Field initial={'# ملاحظات\n\n- شاحن'} />, { locale: 'ar' });
    expectLogicalOnly();
    await user.click(screen.getAllByRole('tab')[1] as HTMLElement);
    expect(screen.getByRole('heading', { name: 'ملاحظات' })).toHaveAttribute('dir', 'auto');
    expectLogicalOnly();
  });
});
