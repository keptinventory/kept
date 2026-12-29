/**
 * A place's size (#484): its inside (a cupboard, a shelf, a box's place) and, for furniture and
 * racks, its outside. A compartment with no inside of its own takes one from its furniture's
 * outside, and says so ("From the size of Kallax 01"); a rack's inside width and depth are what
 * its gear is checked against. Rooms have none here: a room's size is its rectangle on the map.
 * Change opens the size sheet (components/things/size.tsx); one Undo.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { Link } from '@tanstack/react-router';
import { useState } from 'react';
import { inventoryApi } from '@/api/inventory/queries';
import type { PlaceView } from '@/api/inventory/types';
import { useOfferUndo } from '@/components/history/undo';
import { Section } from '@/components/page';
import { SizeSheet, useSizeText } from '@/components/things/size';
import { KeyValues, KV } from '@/components/things/values';
import { Button } from '@/components/ui/button';
import { isolate } from '@/lib/bidi';
import { useInvalidateBrowse } from './api';

/** Places whose size is their map rectangle, or that are no space at all. */
const NO_SIZE_KINDS = new Set(['room', 'floor']);

export function PlaceSize({ place, canEdit }: { place: PlaceView; canEdit: boolean }) {
  const { t } = useLingui();
  const text = useSizeText();
  const offerUndo = useOfferUndo();
  const invalidate = useInvalidateBrowse();
  const [open, setOpen] = useState(false);
  if (place.isUnplaced || NO_SIZE_KINDS.has(place.kindKey)) return null;
  const size = place.size ?? null;
  const inside = place.inside ?? null;
  if (!size && !inside && !canEdit) return null;
  const furniture = !!place.furniture || !!place.rack;
  const name = isolate(place.name);
  return (
    <Section
      title={<Trans>Size</Trans>}
      action={
        canEdit ? (
          <Button size="small" variant="ghost" onPress={() => setOpen(true)}>
            {size ? <Trans>Change</Trans> : <Trans>Add a size</Trans>}
          </Button>
        ) : null
      }
    >
      {size?.outside || inside ? (
        <KeyValues label={t`Size`}>
          {size?.outside ? (
            <KV label={t`Outside`}>
              <span className="tabular-nums">{text.box(size.outside)}</span>
            </KV>
          ) : null}
          {inside ? (
            <KV label={t({ message: 'Inside', context: 'size' })}>
              <span className="tabular-nums">{text.box(inside.box)}</span>
              {inside.from === 'furniture' && inside.furniture ? (
                <span className="block text-[12.5px] text-ink-3">
                  <Trans>
                    From the size of{' '}
                    <Link
                      to="/p/$id"
                      params={{ id: inside.furniture.id }}
                      className="text-info underline"
                    >
                      <bdi>{inside.furniture.name}</bdi>
                    </Link>
                  </Trans>
                </span>
              ) : null}
            </KV>
          ) : null}
        </KeyValues>
      ) : (
        <p className="m-0 text-small text-ink-3">
          <Trans>Give it a size, and Kept says whether a thing fits when you move it here.</Trans>
        </p>
      )}
      {open ? (
        <SizeSheet
          title={t`Size of ${name}`}
          value={size}
          boxes={[
            ...(furniture
              ? [{ which: 'outside' as const, label: t`Outside`, description: t`As it stands.` }]
              : []),
            {
              which: 'inside',
              label: t({ message: 'Inside', context: 'size' }),
              description: place.rack
                ? t`Between the rails and front to back: gear is checked against them.`
                : place.furniture
                  ? t`Leave it empty: each compartment takes its inside from the outside.`
                  : t`The room inside it, for the things it holds.`,
            },
          ]}
          onSave={async (next) => {
            const { auditEvents } = await inventoryApi.updatePlace(
              place.id,
              { size: next },
              place.rowVersion,
            );
            await invalidate();
            offerUndo({ title: t`Size saved` }, auditEvents);
          }}
          onClose={() => setOpen(false)}
        />
      ) : null}
    </Section>
  );
}
