/**
 * D197, D392 (#558): with mail configured, an account whose address isn't confirmed can't add a
 * passkey or turn on two-factor (403 EMAIL_UNVERIFIED). Confirming it is a sign-in link asked for
 * here, while signed in, and opened in this same browser: that only confirms the address, and the
 * password, passkeys and sessions stay. A link opened anywhere else claims the account: the server
 * removes its password, passkeys and other sessions, so whoever set them up before the owner
 * arrived keeps nothing. The notice says which is which before the link is sent.
 */
import { Trans, useLingui } from '@lingui/react/macro';
import { useMutation } from '@tanstack/react-query';
import { requestMagicLink } from '@/api/auth';
import { useMe } from '@/api/queries';
import { Notice, useErrorText } from '@/components/page';
import { Button } from '@/components/ui/button';
import { toast } from '@/components/ui/toast';

export function ConfirmAddressFirst() {
  const { t } = useLingui();
  const errorText = useErrorText();
  const me = useMe();
  const email = me.data?.user.email ?? null;
  const send = useMutation({
    mutationFn: () => requestMagicLink(email ?? ''),
    onSuccess: () =>
      toast({ title: t`Sign-in link sent. It works once, for 15 minutes.`, tone: 'ok' }),
    onError: (e) => toast({ title: errorText(e), tone: 'danger' }),
  });
  return (
    <Notice tone="warn" title={<Trans>Confirm your email address first</Trans>}>
      <div className="grid gap-3">
        <p className="m-0">
          <Trans>
            Kept emails you a sign-in link. Open it in this same browser, while you're signed in
            here: that confirms the address and keeps your password. Opened anywhere else, it also
            removes this account's password, passkeys and other sessions, so nobody who set them up
            before you keeps a way in. Then come back here.
          </Trans>
        </p>
        {email ? (
          <div>
            <Button
              size="small"
              variant="secondary"
              isPending={send.isPending}
              isDisabled={send.isSuccess}
              onPress={() => send.mutate()}
            >
              {send.isSuccess ? <Trans>Link sent</Trans> : <Trans>Email me a sign-in link</Trans>}
            </Button>
          </div>
        ) : null}
      </div>
    </Notice>
  );
}
