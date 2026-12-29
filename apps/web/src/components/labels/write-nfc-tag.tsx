import { isShortCode } from '@kept/shared';
import { Trans, useLingui } from '@lingui/react/macro';
import { type ReactElement, useSyncExternalStore } from 'react';
import { Section } from '@/components/page';
import { ActionRow } from '@/components/places/action-row';
import { buttonClass } from '@/components/ui/button';
import { CopyButton } from '@/components/ui/copy-button';
import { Switch } from '@/components/ui/switch';
import { publicOrigin } from '@/lib/base-path';

const name = 'Prepare Kept NFC Tag';

function supportsShortcuts() {
  if (typeof navigator === 'undefined') return false;
  const { userAgent, platform, maxTouchPoints } = navigator;
  return /iPhone|iPad/.test(userAgent) || (platform === 'MacIntel' && maxTouchPoints > 1);
}

const settingKey = 'kept.labels.nfc-shortcut';
const listeners = new Set<() => void>();

function enabled(): boolean {
  try {
    return localStorage.getItem(settingKey) === '1';
  } catch {
    return false;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function useNfcShortcut() {
  return useSyncExternalStore(subscribe, enabled, () => false);
}

function setNfcShortcut(value: boolean) {
  try {
    localStorage.setItem(settingKey, value ? '1' : '0');
  } catch {
    return;
  }
  for (const listener of listeners) listener();
}

export function NfcShortcutSetting() {
  const { t } = useLingui();
  const selected = useNfcShortcut();
  if (!supportsShortcuts()) return null;
  const prefix = `${publicOrigin()}/l/`;
  return (
    <Section title={<Trans>NFC tags</Trans>}>
      <Switch isSelected={selected} onChange={setNfcShortcut}>
        <Trans>Show Write NFC tag on labels</Trans>
      </Switch>
      <ol className="m-0 grid list-decimal gap-3 ps-5 text-small text-ink-2">
        <li>
          <Trans>
            Create a shortcut named <bdi>{name}</bdi>.
          </Trans>
        </li>
        <li>
          <Trans>
            Any website can run this shortcut. If Shortcut Input does not start with the following
            prefix, stop the shortcut.
          </Trans>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <bdi dir="ltr" className="break-all">
              {prefix}
            </bdi>
            <CopyButton text={prefix} label={t`Copy prefix`} size="small" />
          </div>
        </li>
        <li>
          <Trans>
            Otherwise, in Toolbox Pro, set Scan NFC (TBP) to Write, URI, with Shortcut Input as the
            value.
          </Trans>
        </li>
      </ol>
    </Section>
  );
}

export function WriteNfcTag({ path, rowIcon }: { path: `/l/${string}`; rowIcon?: ReactElement }) {
  if (
    !useNfcShortcut() ||
    !supportsShortcuts() ||
    !path.startsWith('/l/') ||
    !isShortCode(path.slice(3))
  )
    return null;
  const text = encodeURIComponent(`${publicOrigin()}${path}`);
  // Both presentations need a direct, user-activated link for iOS Shortcuts.
  const href = `shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${text}`;
  const title = <Trans>Write NFC tag</Trans>;
  if (rowIcon) return <ActionRow icon={rowIcon} title={title} href={href} />;
  return (
    <a
      className={`${buttonClass('secondary', 'small')} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info`}
      href={href}
    >
      {title}
    </a>
  );
}
