/**
 * The template's picture on furniture made from it (#432), while the furniture has no cover of
 * its own (#435): the server sends it only then (`templatePicture` on its page, `thumbUrl` with
 * `thumbFromTemplate` on its tile, row, tree node and search hit). It is always marked as the
 * template's, so nobody takes it for a photo of this piece; it is referenced from the template,
 * never copied, and the first real photo replaces it.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import type { TemplatePlaceholder } from '@/api/inventory/types';
import { CopyIcon } from '@/components/icons';
import { cn } from '@/lib/utils';

/** The corner mark on a thumbnail that is the template's picture; `label` spells it out. */
export function TemplateMark({ label = false }: { label?: boolean }) {
  const { t } = useLingui();
  return (
    <span
      title={t`From the template`}
      className={cn(
        'absolute bottom-1 end-1 inline-flex items-center gap-1 rounded-full border border-line bg-surface text-ink-2 [&_svg]:size-3',
        label ? 'px-2 py-0.5 font-medium text-small' : 'p-0.5',
      )}
    >
      <CopyIcon aria-hidden="true" />
      {label ? <Trans>From the template</Trans> : null}
    </span>
  );
}

/** On the furniture's page, where its cover would be. */
export function TemplatePicture({ picture }: { picture: TemplatePlaceholder }) {
  const { t } = useLingui();
  const src = picture.displayUrl ?? picture.thumbUrl;
  if (!src) return null;
  return (
    <figure className="m-0 grid max-w-md gap-1.5">
      <div className="relative aspect-[4/3] max-h-64 w-full overflow-hidden rounded-[10px] border border-line bg-sunken">
        <img
          src={src}
          alt={t`How furniture made from this template looks`}
          className="size-full object-contain"
        />
        <TemplateMark label />
      </div>
      <figcaption className="text-small text-ink-2 [overflow-wrap:anywhere]">
        <Trans>Its first photo of its own replaces this picture.</Trans>
      </figcaption>
    </figure>
  );
}
