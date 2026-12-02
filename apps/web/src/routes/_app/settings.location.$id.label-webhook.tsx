/**
 * Location settings → Label webhook (kept#624): where "Print label" sends a label. Owners and
 * admins only (the tab is hidden for others; the frame says so if they come by link).
 */
import { useLingui } from '@lingui/react/macro';
import { createFileRoute } from '@tanstack/react-router';
import { LabelWebhookSettings } from '@/components/label-webhook/connection-settings';
import { LocationSettingsPage } from '@/components/location-settings';
import { SettingsRouteError } from '@/components/on-demand-route-error';

export const Route = createFileRoute('/_app/settings/location/$id/label-webhook')({
  component: LabelWebhookPage,
  errorComponent: SettingsRouteError,
});

function LabelWebhookPage() {
  const { id } = Route.useParams();
  const { t } = useLingui();
  return (
    <LocationSettingsPage id={id} section="label-webhook" title={() => t`Label webhook`}>
      {() => <LabelWebhookSettings locationId={id} />}
    </LocationSettingsPage>
  );
}
