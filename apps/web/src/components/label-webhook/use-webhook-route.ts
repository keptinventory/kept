/**
 * Where a "Print" goes: to the label webhook when the location has one, else the batch builder
 * (kept#624). Whether it has one is the status every member may read (`useLabelWebhookStatus`),
 * not the admin's configuration.
 *
 * A press can land before the status has arrived (a page that has only just opened). It must not
 * take the old way by default then, so `decide` waits for the answer, which is the same request
 * already on its way (`fetchQuery` joins it), and a status that cannot be read counts as "no
 * webhook". With no connection the read is still made (`STATUS_NETWORK_MODE`), so it fails
 * at once instead of waiting for the network to come back.
 */
import { useQueryClient } from '@tanstack/react-query';
import {
  labelWebhookApi,
  labelWebhookKeys,
  STATUS_NETWORK_MODE,
  useLabelWebhookStatus,
} from '@/api/label-webhook/queries';

export function useWebhookRoute(locationId: string, enabled = true) {
  const qc = useQueryClient();
  const status = useLabelWebhookStatus(locationId, enabled);
  const ask = async (): Promise<boolean> => {
    // Not asked for here (the module is off, or the person may not print): never a webhook.
    if (!enabled) return false;
    if (status.data) return status.data.configured;
    try {
      const s = await qc.fetchQuery({
        queryKey: labelWebhookKeys.status(locationId),
        queryFn: () => labelWebhookApi.status(locationId),
        staleTime: 60_000,
        networkMode: STATUS_NETWORK_MODE,
      });
      return s.configured;
    } catch {
      return false;
    }
  };
  return {
    /** A webhook is set up (known). */
    configured: enabled && status.data?.configured === true,
    /** The answer has not arrived yet. */
    pending: enabled && status.isPending,
    /** Run `webhook` or `browser`, after the answer when it is still on its way. */
    decide: (webhook: () => void, browser: () => void) => {
      if (!enabled) {
        browser();
        return;
      }
      if (status.data) {
        (status.data.configured ? webhook : browser)();
        return;
      }
      void ask().then((configured) => (configured ? webhook : browser)());
    },
  };
}
