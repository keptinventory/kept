import { AppError } from '../http/errors.js';

// Which Apprise URLs a person may use while the instance doesn't allow private addresses (D128,
// D232). Apprise makes the request, not Kept, so guardedFetch() can't check where it goes: only a
// service whose address Apprise fixes itself is let through. Any other service, a new one or one
// missing here, needs the instance to allow private addresses, as every address a person types.
//
// Read in caronc/apprise's plugins at v2.0.0 (the release the docs name) and v2.5.0: each of these
// sends to its own hosts whatever the URL says. Before adding one, check that no part of its URL
// becomes the host (zulip://'s organisation can, revolt:// takes a host from 2.5 on) and that no
// setting makes Apprise read an address or a file.

const FIXED_ADDRESS = new Set(
  (
    'discord guilded slack tgram telegram pover pbul wxteams webex gchat line whatsapp ' +
    'kook groupme twist flock ryver dingtalk feishu lark wecombot wechat wxpusher schan ' +
    'pushplus wecom viber threema zoom reddit x twitter tweet strmlabs notifiarr ' +
    'prowl pushed pushme pushy psafer psafers join push ifttt onesignal chanify ' +
    'twilio vonage nexmo plivo msgbird clicksend clickatell bulksms elks freemobile ' +
    'voipms telnyx seven sinch httpsms ' +
    'pagerduty pagertree opsgenie jira splunk victorops signl4 spike ' +
    'sendgrid mailgun mailersend postmark resend brevo smtp2go sparkpost sendpulse ses sns ' +
    'azure o365'
  ).split(' '),
);

/** The services whose `template` setting is a template's name on the service. For the others it is
 * an address or a file, which Apprise reads. */
const TEMPLATE_IS_A_NAME = new Set([
  'whatsapp',
  'onesignal',
  'sendgrid',
  'sendpulse',
  'pushplus',
  'wecom',
]);

/** An Apprise URL: a service scheme, `://`, then the service's own part. */
const APPRISE_URL = /^([a-z][a-z0-9+.-]{0,31}):\/\/\S{1,480}$/i;
/** Where Apprise starts another URL inside one entry: it also splits at a semicolon and at the
 * control characters Python counts as spaces. */
const ANOTHER_URL = /[;\s\p{Cc}][a-z0-9]+:\/\//iu;

export const isAppriseUrl = (url: string) => APPRISE_URL.test(url);
export const appriseScheme = (url: string) => (APPRISE_URL.exec(url)?.[1] ?? '').toLowerCase();

/** The text with its percent-encoded ASCII decoded, however often it was encoded. */
function decoded(text: string): string {
  for (let from = text; ; ) {
    const to = from.replace(/%([0-7][0-9a-f])/gi, (_, hex) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    );
    if (to === from) return to;
    from = to;
  }
}

function hasFixedAddress(url: string): boolean {
  const scheme = appriseScheme(url);
  if (!FIXED_ADDRESS.has(scheme) || ANOTHER_URL.test(url)) return false;
  return TEMPLATE_IS_A_NAME.has(scheme) || !/template/i.test(decoded(url));
}

/** Whether these Apprise URLs need the instance to allow private addresses. */
export const appriseNeedsPrivate = (urls: readonly string[]) =>
  urls.some((url) => !hasFixedAddress(url));

/** 400 `private_address` for a channel that needs private addresses allowed. */
export const appriseRefusal = () =>
  new AppError(
    'private_address',
    400,
    'urls: only services with an address of their own, like discord://…. Others can send to any address, on this server’s own network too: an instance admin can allow private addresses in Admin → Settings.',
  );
