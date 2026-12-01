/**
 * #500: the region dates, numbers and money are written for, apart from the language. Every region
 * is named by Intl in the language being read (no names written here), A to Z in that language,
 * each with today's date and an amount written its way, so the choice shows what it does.
 */
import { REGIONS, type Region, regionTags } from '@kept/shared';
import { useMemo, useState } from 'react';
import type { Digits, Locale } from '@/lib/prefs';
import { Combobox, type ComboboxOption } from './ui/combobox';

export type RegionOption = ComboboxOption & { id: Region };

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
  const { words, numbers } = regionTags(locale, region, digits);
  const date = new Intl.DateTimeFormat(numbers, {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(new Date());
  const amount = new Intl.NumberFormat(numbers, { minimumFractionDigits: 2 }).format(1234.5);
  // The language's own comma between the two (Arabic's "، ").
  return `${date}${words.startsWith('ar') ? '، ' : ', '}${amount}`;
}

/** The regions, named and sorted in the language being read. */
export function useRegionOptions(locale: Locale, digits: Digits): RegionOption[] {
  return useMemo(() => {
    const collator = new Intl.Collator(locale);
    return REGIONS.map((id) => ({
      id,
      label: regionName(id, locale),
      description: regionSample(locale, id, digits),
    })).sort((a, b) => collator.compare(a.label, b.label));
  }, [locale, digits]);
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
  value: Region;
  onChange: (region: Region) => unknown;
  className?: string;
}) {
  const items = useRegionOptions(locale, digits);
  const [choosing, setChoosing] = useState<Region | null>(null);
  const shown = choosing ?? value;
  return (
    <Combobox<RegionOption>
      label={label}
      {...(description ? { description } : {})}
      items={items}
      selectedKey={shown}
      onSelectionChange={(key) => {
        if (key == null || key === value) return;
        setChoosing(key as Region);
        void Promise.resolve(onChange(key as Region)).finally(() => setChoosing(null));
      }}
      showsChoice
      placeholder={regionName(shown, locale)}
      className={className}
    />
  );
}
