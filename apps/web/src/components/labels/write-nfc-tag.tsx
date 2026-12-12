import { Trans } from '@lingui/react/macro';
import { useSyncExternalStore } from 'react';
import { buttonClass } from '@/components/ui/button';
import { Switch } from '@/components/ui/switch';
import { publicOrigin } from '@/lib/base-path';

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
  return (
    <div>
      <Switch isSelected={useNfcShortcut()} onChange={setNfcShortcut}>
        <Trans>Show Write NFC tag</Trans>
      </Switch>
      <p className="m-0 text-small text-ink-2">
        <Trans>Requires the Prepare Kept NFC Tag shortcut on your iPhone.</Trans>
      </p>
    </div>
  );
}

export function WriteNfcTag({
  path,
}: {
  path: `/l/${string}` | `/p/${string}` | `/loc/${string}`;
}) {
  if (!useNfcShortcut()) return null;
  const name = encodeURIComponent('Prepare Kept NFC Tag');
  const text = encodeURIComponent(`${publicOrigin()}${path}`);
  // A direct user-activated link hands off to Shortcuts from the installed web app.
  return (
    <a
      className={`${buttonClass('secondary', 'small')} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info`}
      href={`shortcuts://run-shortcut?name=${name}&input=text&text=${text}`}
    >
      <Trans>Write NFC tag</Trans>
    </a>
  );
}
