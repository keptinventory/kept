/** Account → Labels (#389): the account's own sheet templates and printer profiles, a sub-tab
 * each (`show`), on the list standard: search, filters, grouping, sort and pages in the URL. */
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import * as z from 'zod/mini';
import { LabelSetup, type LabelSetupTab } from '@/components/labels/label-setup';
import { LoadingRows } from '@/components/page';
import { useRequestedAccountScope } from '@/components/registries/api';
import { listSearch } from '@/lib/url-state';

export const Route = createFileRoute('/_app/settings/account/labels')({
  validateSearch: listSearch(['content', 'page', 'corrected'], {
    show: z.optional(z.enum(['sheets', 'printers'])),
  }),
  component: LabelsTab,
});

function LabelsTab() {
  const scope = useRequestedAccountScope();
  const search = Route.useSearch() as { show?: LabelSetupTab };
  const navigate = useNavigate();
  if (scope.isPending || !scope.accountId) return <LoadingRows rows={3} />;
  return (
    <LabelSetup
      key={scope.accountId}
      scope={scope}
      show={search.show ?? 'sheets'}
      onShow={(next) =>
        // Each sub-tab's list state is its own: switching keeps only the account.
        void navigate({
          to: '.',
          search: ((prev: Record<string, unknown>) => ({
            ...(prev.account ? { account: prev.account } : {}),
            ...(next === 'printers' ? { show: 'printers' } : {}),
          })) as never,
        })
      }
    />
  );
}
