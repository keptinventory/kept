/**
 * A registry row's icon: a person's initials, a tag's colour (#209), a brand's logo when it has
 * one (#556), or the kind's tile. Its own module, so the brand, person and vendor pages
 * (precached) don't pull in the account settings' list.
 */
import type { RegistryPathKind } from '@/api/inventory/paths';
import type { Brand, RegistryItem, Tag } from '@/api/inventory/types';
import { BriefcaseIcon, LinkIcon, ShieldIcon } from '@/components/icons';
import { Avatar, IconTile } from '@/components/page';
import { TagDot } from '@/components/tags/chip';
import { BrandMark } from './brand-mark';
import { registryName } from './registry-edit-sheet';

type Item = RegistryItem[RegistryPathKind];

export function RegistryIcon({ kind, item }: { kind: RegistryPathKind; item: Item }) {
  if (kind === 'people') return <Avatar name={registryName(item)} />;
  // A brand's logo, or its shield while it has none (#556).
  if (kind === 'brands')
    return (
      <BrandMark
        tile
        brand={item as Brand}
        fallback={
          <IconTile>
            <ShieldIcon />
          </IconTile>
        }
      />
    );
  // A tag's own colour (#209), or the plain tile when it has none.
  if (kind === 'tags' && (item as Tag).colour)
    return (
      <IconTile>
        <TagDot colour={(item as Tag).colour} className="size-3.5" />
      </IconTile>
    );
  return <IconTile>{kind === 'vendors' ? <BriefcaseIcon /> : <LinkIcon />}</IconTile>;
}
