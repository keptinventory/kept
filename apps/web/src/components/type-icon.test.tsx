import { render, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import {
  LIBRARY_ICONS,
  LOCATION_STATIC_ICONS,
  resolveIcon,
  STATIC_ICONS,
  TypeIcon,
} from './type-icon';

const svgOf = (el: HTMLElement) => el.querySelector('svg') as SVGElement;

describe('TypeIcon', () => {
  it('resolves a static Lucide icon', () => {
    const { container } = render(<TypeIcon icon="lucide:cable" />);
    const svg = svgOf(container);
    expect(svg).toHaveClass('lucide-cable');
    expect(svg).toHaveAttribute('aria-hidden', 'true');
    expect(svg).toHaveAttribute('data-icon', 'lucide:cable');
  });

  it('resolves a Tabler icon', () => {
    const { container } = render(<TypeIcon icon="tabler:hanger" />);
    expect(svgOf(container)).toHaveClass('tabler-icon-hanger');
  });

  it("resolves Kept's own safe", () => {
    const { container } = render(<TypeIcon icon="kept:safe" className="size-8" />);
    expect(svgOf(container)).toHaveAttribute('data-icon', 'kept:safe');
    expect(svgOf(container)).toHaveClass('size-8');
  });

  it.each([null, undefined, '', 'tabler:not-a-real-icon', 'kept:nope', 'lucide:Bad Name', 'x'])(
    'falls back to the box for %j',
    (icon) => {
      const { container } = render(<TypeIcon icon={icon} />);
      expect(svgOf(container)).toHaveClass('lucide-box');
    },
  );

  it('loads any other Lucide icon lazily, showing the box meanwhile', async () => {
    expect(resolveIcon('lucide:guitar')).toEqual({ source: 'dynamic', name: 'guitar' });
    const { container } = render(<TypeIcon icon="lucide:guitar" />);
    await waitFor(() => expect(svgOf(container)).toHaveClass('lucide-guitar'), { timeout: 3000 });
  });

  it('an unknown Lucide name settles on the box', async () => {
    const { container } = render(<TypeIcon icon="lucide:no-such-icon-anywhere" />);
    await waitFor(() => expect(svgOf(container)).not.toHaveAttribute('data-icon-loading'));
    expect(svgOf(container)).toHaveClass('lucide-box');
  });

  // #393: a location's kind icon stands in, never the generic box.
  it('shows the fallback while a Lucide icon loads, and for a name Lucide lacks', async () => {
    const standIn = <svg data-testid="stand-in" />;
    const loading = render(<TypeIcon icon="lucide:guitar" fallback={standIn} />);
    expect(loading.getByTestId('stand-in')).toBeInTheDocument();
    await waitFor(() => expect(svgOf(loading.container)).toHaveClass('lucide-guitar'), {
      timeout: 3000,
    });
    loading.unmount();
    const unknown = render(<TypeIcon icon="lucide:no-such-icon-anywhere" fallback={standIn} />);
    await waitFor(() => expect(unknown.getByTestId('stand-in')).toBeInTheDocument());
    expect(unknown.container.querySelector('.lucide-box')).toBeNull();
  });

  it("offers the library first to a type, and keeps the locations' icons static", () => {
    expect(LIBRARY_ICONS).not.toContain('lucide:warehouse');
    expect(LIBRARY_ICONS).toContain('lucide:sofa');
    for (const ref of Object.keys(LOCATION_STATIC_ICONS)) expect(STATIC_ICONS[ref]).toBeDefined();
    const { container } = render(<TypeIcon icon="lucide:house" />);
    expect(svgOf(container)).toHaveClass('lucide-house');
  });

  it('every static reference is well formed', () => {
    for (const ref of Object.keys(STATIC_ICONS))
      expect(ref).toMatch(/^(lucide|tabler|kept):[a-z0-9]+(-[a-z0-9]+)*$/);
  });
});
