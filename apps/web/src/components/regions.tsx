/**
 * #500: the region dates, numbers and money are written for, apart from the language. Automatic
 * comes first: no region of one's own, so the app follows the browser's region in its language or
 * the language's usual one, and mail and PDFs the language's usual one. Every region is named by
 * Intl in the language being read (no names written here), A to Z in that language, each with
 * today's date and an amount written its way, so the choice shows what it does.
 */
import { REGIONS, type Region, regionTags } from '@kept/shared';
import { useLingui } from '@lingui/react/macro';
import { useMemo, useState } from 'react';
import { sep } from '@/lib/format';
import { type Digits, type Locale, regionOf } from '@/lib/prefs';
import { Combobox, type ComboboxOption } from './ui/combobox';

/** No region of one's own (`profile.region` null). */
export const AUTOMATIC = 'auto';
export type RegionChoice = Region | typeof AUTOMATIC;
export type RegionOption = ComboboxOption & { id: RegionChoice };

/** A region's name in `locale`, from Intl; the code where Intl has no names. */
export function regionName(region: Region, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: 'region' }).of(region) ?? region;
  } catch {
    return region;
  }
}

/** Today in digits and 1234.5, as a reader of `locale` in `region` sees them. */
export function regionSample(locale: Locale, region: Region, digits: Digits): string {
  const { numbers } = regionTags(locale, region, digits);
  const date = new Intl.DateTimeFormat(numbers, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());
  const amount = new Intl.NumberFormat(numbers, { minimumFractionDigits: 2 }).format(1234.5);
  const line = `${date}${sep()}${amount}`;
  // A right-to-left region's marks, for a left-to-right reader (#500): see lib/format.ts.
  return locale === 'ar' ? line : line.replace(/[\u200e\u200f\u061c]/g, '');
}

/** Automatic, then the regions, named and sorted in the language being read. */
export function useRegionOptions(locale: Locale, digits: Digits): RegionOption[] {
  const { t } = useLingui();
  const automatic = regionOf(locale, null);
  const name = regionName(automatic, locale);
  const autoLabel = t`Automatic (${name})`;
  return useMemo(() => {
    const collator = new Intl.Collator(locale);
    const auto: RegionOption = {
      id: AUTOMATIC,
      label: autoLabel,
      description: regionSample(locale, automatic, digits),
    };
    return [
      auto,
      ...REGIONS.map((id) => ({
        id,
        label: regionName(id, locale),
        description: regionSample(locale, id, digits),
      })).sort((a, b) => collator.compare(a.label, b.label)),
    ];
  }, [locale, digits, automatic, autoLabel]);
}

/**
 * The region: one choice, typed to filter (Settings → Me → Display). Like the language, typing
 * only filters; the region changes when one is chosen, and a box left with anything else goes
 * back to the current region's name.
 */
export function RegionSelect({
  label,
  description,
  locale,
  digits,
  value,
  onChange,
  className,
}: {
  label: string;
  description?: string;
  locale: Locale;
  digits: Digits;
  value: RegionChoice;
  onChange: (region: RegionChoice) => unknown;
  className?: string;
}) {
  const items = useRegionOptions(locale, digits);
  const [choosing, setChoosing] = useState<RegionChoice | null>(null);
  const shown = choosing ?? value;
  return (
    <Combobox<RegionOption>
      label={label}
      {...(description ? { description } : {})}
      items={items}
      selectedKey={shown}
      onSelectionChange={(key) => {
        if (key == null || key === value) return;
        setChoosing(key as RegionChoice);
        void Promise.resolve(onChange(key as RegionChoice)).finally(() => setChoosing(null));
      }}
      showsChoice
      choosesOnLeave={false}
      placeholder={items.find((i) => i.id === shown)?.label ?? ''}
      className={className}
    />
  );
}
