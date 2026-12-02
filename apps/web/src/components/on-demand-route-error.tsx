/**
 * The error screens of the settings, admin and history routes that load on demand (vite.config.ts,
 * assets/household/): Instance admin, Account, AI, Personal AI key, Import, Locations and a
 * location's settings, two-factor, Activity, Trash and Insights. They all need the server
 * ("settings, admin", "imports"), so their chunks stay out of the precache and are cached by the
 * service worker once used. Offline before that first load the chunk can't arrive, and the
 * reason says so: "Needs a connection". Any other error is the usual error state.
 *
 * A layout's error screen also catches its children's (TanStack renders no boundary for a route
 * without an errorComponent), so /admin covers every admin tab, /settings/account every account
 * tab and /settings/ai its usage page.
 */
import { useLingui } from '@lingui/react/macro';
import type { ErrorComponentProps } from '@tanstack/react-router';
import { needsConnection } from '@/components/notifications/route-error';
import { ErrorState, Notice, Page } from '@/components/page';

function OnDemandError({ title, error, reset }: ErrorComponentProps & { title: string }) {
  const { t } = useLingui();
  const offline = needsConnection(
    error,
    typeof navigator === 'undefined' || navigator.onLine !== false,
  );
  return (
    <Page title={title}>
      {offline ? (
        <Notice tone="warn" title={t`Needs a connection`} />
      ) : (
        <ErrorState error={error} onRetry={reset} />
      )}
    </Page>
  );
}

export function AdminRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Instance admin`} />;
}

export function AccountRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Account`} />;
}

/** The printer test page (#389), which reads the account's sheets and printers. */
export function LabelTestRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Test page`} />;
}

export function AiRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`AI`} />;
}

export function PersonalAiRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Personal AI key`} />;
}

export function ImportRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Import`} />;
}

/** Settings → Locations and a location's settings pages (whose title is the location's name). */
export function SettingsRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Settings`} />;
}

export function TwoFactorRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Turn on two-factor`} />;
}

export function ActivityRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Activity`} />;
}

export function TrashRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Trash`} />;
}

/** 1.x (D235): condition reports and one report. */
export function ConditionRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Condition reports`} />;
}

/** Insights (1.x, D234): it reads the server. */
export function InsightsRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Insights`} />;
}

/** A scan session (#168): on demand, cached once used; offline before that it needs a connection. */
export function ScanSessionRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Scan session`} />;
}

/** A tag's page (#209): it reads the server, so it loads on demand. */
export function TagRouteError(props: ErrorComponentProps) {
  const { t } = useLingui();
  return <OnDemandError {...props} title={t`Tag`} />;
}
