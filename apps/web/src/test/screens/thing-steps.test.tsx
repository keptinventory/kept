/**
 * Previous and next on a thing's page (#550): the things of the same place or container, in the
 * order its list shows them (A to Z), off at either end; `[` and `]` step too, unless a field
 * has the keys; the edit form's "Save and next" saves and opens the next thing's form.
 */
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { INV_IDS } from '@/api/inventory/mock/fixtures';
import { stepKeyOf, stepsAround } from '@/components/things/steps';
import { findHeading, renderApp } from '@/test/app';

vi.setConfig({ testTimeout: 15_000 });

const T = INV_IDS.thing;

describe('stepsAround', () => {
  const rows = ['a', 'b', 'c'].map((id) => ({ id, address: id.toUpperCase() }));
  it('names the neighbours and the position', () => {
    expect(stepsAround(rows, 'b')).toEqual({
      position: 2,
      total: 3,
      previous: { id: 'a', address: 'A' },
      next: { id: 'c', address: 'C' },
    });
  });
  it('has no previous at the first and no next at the last', () => {
    expect(stepsAround(rows, 'a')?.previous).toBeNull();
    expect(stepsAround(rows, 'c')?.next).toBeNull();
  });
  it('is null for a thing not in the list', () => {
    expect(stepsAround(rows, 'x')).toBeNull();
  });
});

describe('stepKeyOf', () => {
  const key = (k: string, more: Partial<KeyboardEvent> = {}) =>
    stepKeyOf({
      key: k,
      metaKey: false,
      ctrlKey: false,
      altKey: false,
      target: document.body,
      ...more,
    });
  it('[ is previous and ] is next', () => {
    expect(key('[')).toBe('previous');
    expect(key(']')).toBe('next');
    expect(key('j')).toBeNull();
  });
  it('leaves the keys to a field and to the browser', () => {
    const input = document.createElement('input');
    expect(key(']', { target: input })).toBeNull();
    expect(key(']', { metaKey: true })).toBeNull();
    expect(key(']', { ctrlKey: true })).toBeNull();
  });
  it('works where [ and ] are typed with Option or AltGr (German, French, Italian, Spanish)', () => {
    // Option on a Mac sets altKey; AltGr on Windows reports ctrlKey and altKey together.
    expect(key(']', { altKey: true })).toBe('next');
    expect(key('[', { ctrlKey: true, altKey: true })).toBe('previous');
    expect(key(']', { metaKey: true, altKey: true })).toBeNull();
  });
});

describe('the thing page', () => {
  it('steps through a box: 1 of 2, Next, then Next is off at the last', async () => {
    const { user } = await renderApp(`/t/${T.lights}`);
    await findHeading('Christmas lights');
    expect(await screen.findByText('1 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Previous thing' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Next thing' }));
    await findHeading('Winter scarves');
    expect(await screen.findByText('2 of 2')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next thing' })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: 'Previous thing' }));
    await findHeading('Christmas lights');
  });

  it('[ and ] step on the page', async () => {
    await renderApp(`/t/${T.lights}`);
    await findHeading('Christmas lights');
    await screen.findByText('1 of 2');
    fireEvent.keyDown(window, { key: ']' });
    await findHeading('Winter scarves');
    await screen.findByText('2 of 2');
    fireEvent.keyDown(window, { key: '[' });
    await findHeading('Christmas lights');
  });

  it('a thing alone in its place has no buttons', async () => {
    const { mock } = await renderApp(`/t/${T.tv}`);
    await findHeading('Samsung TV, 55″');
    // Wait until its place's things have been read, so the absence below means something.
    await waitFor(() =>
      expect(
        mock.calls.some((c) => c.method === 'GET' && /\/places\/[^/]+\/contents$/.test(c.path)),
      ).toBe(true),
    );
    await act(async () => {});
    expect(screen.queryByText(/ of 1$/)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Next thing' })).toBeNull();
  });

  it('Save and next saves and opens the next thing in its form', async () => {
    const { user, mock } = await renderApp(`/t/${T.lights}`);
    await findHeading('Christmas lights');
    await screen.findByText('1 of 2');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    // While the form is open the page's own buttons are off: a step would drop the changes.
    expect(screen.getByRole('button', { name: 'Next thing' })).toBeDisabled();
    const notes = screen.getByRole('textbox', { name: 'Notes' });
    await user.type(notes, 'Tangled');
    await user.click(screen.getByRole('button', { name: 'Save and next' }));
    await findHeading('Winter scarves');
    expect(await screen.findByRole('form', { name: 'Edit Winter scarves' })).toBeInTheDocument();
    expect(mock.calls.some((c) => c.method === 'PATCH' && c.path.endsWith(T.lights))).toBe(true);
  });

  it('the last thing has no Save and next', async () => {
    const { user } = await renderApp(`/t/${T.scarves}`);
    await findHeading('Winter scarves');
    await screen.findByText('2 of 2');
    await user.click(screen.getByRole('button', { name: 'Edit' }));
    await screen.findByRole('form', { name: 'Edit Winter scarves' });
    expect(screen.queryByRole('button', { name: 'Save and next' })).toBeNull();
  });
});
