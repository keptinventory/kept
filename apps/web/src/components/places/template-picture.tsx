/**
 * The template's picture on furniture made from it (#432), until the furniture has a photo of its
 * own (the server sends `templatePicture` only then, places/view.ts). It is marked as the
 * template's, so nobody takes it for a photo of this piece; it is referenced from the template,
 * never copied, and the first real photo replaces it.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import type { TemplatePlaceholder } from '@/api/inventory/types';

export function TemplatePicture({ picture }: { picture: TemplatePlaceholder }) {
  const { t } = useLingui();
  const src = picture.displayUrl ?? picture.thumbUrl;
  if (!src) return null;
  return (
    <figure className="m-0 grid gap-1.5">
      <div className="relative overflow-hidden rounded-lg border border-line bg-sunken">
        <img
          src={src}
          alt={t`How furniture made from this template looks`}
          className="max-h-56 w-full object-contain"
        />
        <span className="absolute start-2 top-2 rounded-full bg-surface px-2 py-0.5 font-medium text-small">
          <Trans>From the template</Trans>
        </span>
      </div>
      <figcaption className="text-small text-ink-2 [overflow-wrap:anywhere]">
        <Trans>Its first photo of its own replaces this picture.</Trans>
      </figcaption>
    </figure>
  );
}
