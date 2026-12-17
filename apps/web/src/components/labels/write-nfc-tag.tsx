import { Trans } from '@lingui/react/macro';
import { useSyncExternalStore } from 'react';
import { Section } from '@/components/page';
import { buttonClass } from '@/components/ui/button';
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
  const selected = useNfcShortcut();
  if (!supportsShortcuts()) return null;
  const prefix = `${publicOrigin()}/l/`;
  return (
    <Section title={<Trans>NFC tags</Trans>}>
      <Switch isSelected={selected} onChange={setNfcShortcut}>
        <Trans>Show Write NFC tag on labels</Trans>
      </Switch>
      <p className="m-0 text-small text-ink-2">
        <Trans>
          Create a shortcut named <bdi>{name}</bdi>. Any website can call it. If Shortcut Input does
          not start with <bdi>{prefix}</bdi>, stop the shortcut. Otherwise, in Toolbox Pro, set Scan
          NFC (TBP) to Write, URI, with Shortcut Input as the value.
        </Trans>
      </p>
    </Section>
  );
}

export function WriteNfcTag({ path }: { path: `/l/${string}` }) {
  if (!useNfcShortcut() || !supportsShortcuts() || !/^\/l\/[a-z0-9]{6}$/i.test(path)) return null;
  const text = encodeURIComponent(`${publicOrigin()}${path}`);
  // A direct user-activated link hands off to Shortcuts from the installed web app.
  return (
    <a
      className={`${buttonClass('secondary', 'small')} focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-info`}
      href={`shortcuts://run-shortcut?name=${encodeURIComponent(name)}&input=text&text=${text}`}
    >
      <Trans>Write NFC tag</Trans>
    </a>
  );
}
