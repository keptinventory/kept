/**
 * A brand's logo as a small mark beside its name (#556): the brands list's row, the Brand
 * picker's options, a thing's Brand row, the brand filter's options and the merge sheet. Drawn
 * only when the brand says it has one: the server sends `logoVersion` with a brand list and a
 * thing's brand, so nothing asks for a logo it would get a 404 for. The version is in the
 * image's address, so a changed logo is a new address and never the browser's stale copy (the
 * route answers with a day's private cache and an ETag).
 *
 * Decorative (empty alt): the brand's name is always beside it. On white with a hairline, as the
 * brand page's tile is (./brand-logo.household.tsx), so a dark logo still reads in dark mode. If
 * the image fails to load, the mark goes and `fallback` shows. Its own small module in the main
 * bundle: the brand page's full logo and its actions load on demand.
 */
import { type ReactNode, useState } from 'react';
import { householdPaths } from '@/api/household/paths';
import { ComboboxItem, type ComboboxOption } from '@/components/ui/combobox';
import { cn } from '@/lib/utils';

type WithLogo = { id: string; logoVersion?: string | null | undefined };

/** The logo's address at a version. */
export const brandLogoSrc = (brandId: string, version: string) =>
  `${householdPaths.brandLogo(brandId)}?v=${encodeURIComponent(version)}`;

export function BrandMark({
  brand,
  tile = false,
  fallback = null,
  className,
}: {
  brand: WithLogo | null | undefined;
  /** The list row's 40 px tile (as IconTile), rather than a mark sized to the text. */
  tile?: boolean;
  /** Shown when there's no logo, or it didn't load. */
  fallback?: ReactNode;
  className?: string;
}) {
  const src = brand?.logoVersion ? brandLogoSrc(brand.id, brand.logoVersion) : null;
  const [failed, setFailed] = useState<string | null>(null);
  if (!src || failed === src) return fallback;
  const img = (cls: string) => (
    <img
      src={src}
      alt=""
      loading="lazy"
      decoding="async"
      draggable={false}
      onError={() => setFailed(src)}
      className={cls}
    />
  );
  if (tile)
    return (
      <span
        aria-hidden="true"
        className={cn(
          'grid size-10 shrink-0 grid-cols-1 grid-rows-1 place-items-center rounded-[10px] border border-line bg-white p-1',
          className,
        )}
      >
        {img('size-full object-contain')}
      </span>
    );
  return img(
    cn(
      'inline-block size-[1.25em] shrink-0 rounded-[4px] border border-line bg-white object-contain p-px align-[-0.3em]',
      className,
    ),
  );
}

/** A combobox option that may be a brand with a logo. */
export type BrandOption = ComboboxOption & { logoVersion?: string };

/**
 * A brand (or shop, or any registry) option: a brand with a logo gets its mark before the name
 * (#556). The option's name stays its label; the mark adds nothing to it.
 */
export function BrandOptionItem({ item }: { item: BrandOption }) {
  const brand = item.logoVersion ? { id: String(item.id), logoVersion: item.logoVersion } : null;
  return (
    <ComboboxItem
      item={item}
      {...(brand
        ? {
            content: (
              <>
                <BrandMark brand={brand} className="me-2" />
                <bdi>{item.label}</bdi>
              </>
            ),
          }
        : {})}
    />
  );
}
