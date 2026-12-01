/**
 * What a label's QR holds (qr.ts): the link by default, or the code alone, remembered on this
 * browser; the code alone is the smallest QR there is, and the app's scanner reads it as a label.
 * A label cell draws whichever the choice is.
 */
import { labelStock, parseScan } from '@kept/shared';
import { act, render, renderHook } from '@testing-library/react';
import { encode } from 'uqr';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { LabelCellContent } from '@/api/capture/types';
import { canvasMeasure } from './fit';
import { LabelCell } from './label-cell';
import { currentQrContent, QUIET_ZONE, qrMatrix, qrValue, setQrContent, useQrContent } from './qr';

const label = { code: '7KQ4MZ', url: 'https://kept.example.org/l/7KQ4MZ' };

afterEach(() => {
  setQrContent('link');
  localStorage.clear();
  vi.restoreAllMocks();
});

describe('qrValue', () => {
  it('is the link, or the code alone', () => {
    expect(qrValue(label, 'link')).toBe(label.url);
    expect(qrValue(label, 'code')).toBe('7KQ4MZ');
  });

  it('the code alone is the smallest QR (version 1), the link a larger one', () => {
    const side = (value: string) => qrMatrix(encode, value).length - 2 * QUIET_ZONE;
    expect(side(qrValue(label, 'code'))).toBe(21);
    expect(side(qrValue(label, 'link'))).toBeGreaterThan(21);
  });

  it('the scanner reads the code alone as a Kept label', () => {
    expect(parseScan(qrValue(label, 'code'), 'qr_code')).toEqual({ kind: 'kept', code: '7KQ4MZ' });
  });
});

describe('the choice', () => {
  it('is the link until another is picked, then remembered on this browser', () => {
    expect(currentQrContent()).toBe('link');
    setQrContent('code');
    expect(currentQrContent()).toBe('code');
    expect(localStorage.getItem('kept.labels.qr')).toBe('code');
  });

  it('redraws every label using it when it changes', () => {
    const { result } = renderHook(() => useQrContent());
    expect(result.current).toBe('link');
    act(() => setQrContent('code'));
    expect(result.current).toBe('code');
  });

  it('is still followed on this page when storage is blocked', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    setQrContent('code');
    expect(currentQrContent()).toBe('code');
  });

  it('is the code when this browser remembered the code, before anything is picked', async () => {
    localStorage.setItem('kept.labels.qr', 'code');
    vi.resetModules();
    const fresh = await import('./qr');
    expect(fresh.currentQrContent()).toBe('code');
    const { result } = renderHook(() => fresh.useQrContent());
    expect(result.current).toBe('code');
  });
});

describe('a label cell', () => {
  const cell: LabelCellContent = { ...label, kind: 'thing', name: 'HDMI cable' };
  const side = (container: HTMLElement) =>
    Number(
      container.querySelector('[data-slot="label-qr"]')?.getAttribute('viewBox')?.split(' ')[2],
    );

  it('draws the 21-module QR when the code alone is chosen, a larger one for the link', () => {
    const stock = labelStock('a4_24_70x37');
    const { container, rerender } = render(
      <LabelCell label={cell} stock={stock} encode={encode} measure={canvasMeasure} />,
    );
    expect(side(container)).toBeGreaterThan(21 + 2 * QUIET_ZONE);
    act(() => setQrContent('code'));
    rerender(<LabelCell label={cell} stock={stock} encode={encode} measure={canvasMeasure} />);
    expect(side(container)).toBe(21 + 2 * QUIET_ZONE);
  });
});
