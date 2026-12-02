/** Account → Labels (#389): the account's own sheet templates and printer profiles. The search
 * (`q`) is in the URL. */
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { LabelSetup } from '@/components/labels/label-setup';
import { LoadingRows } from '@/components/page';
import { useRequestedAccountScope } from '@/components/registries/api';
import { listSearch } from '@/lib/url-state';

export const Route = createFileRoute('/_app/settings/account/labels')({
  validateSearch: listSearch([]),
  component: LabelsTab,
});

function LabelsTab() {
  const scope = useRequestedAccountScope();
  const search = Route.useSearch() as { q?: string };
  const navigate = useNavigate();
  if (scope.isPending || !scope.accountId) return <LoadingRows rows={3} />;
  return (
    <LabelSetup
      key={scope.accountId}
      scope={scope}
      q={search.q ?? ''}
      onSearch={(q) =>
        void navigate({
          to: '.',
          replace: true,
          search: ((prev: Record<string, unknown>) => ({
            ...(prev.account ? { account: prev.account } : {}),
            ...(q ? { q } : {}),
          })) as never,
        })
      }
    />
  );
}
