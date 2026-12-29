/**
 * A location's label webhook paths (kept#624; `apps/server/src/label-webhook/routes.ts`): the
 * configuration (owners and admins), the sample send, the status every member may ask, and the
 * print itself. A path the server names differently is fixed here and nowhere else.
 */

const V1 = '/api/v1';
const seg = (value: string) => encodeURIComponent(value);

export const labelWebhookPaths = {
  config: (locationId: string) => `${V1}/locations/${seg(locationId)}/label-webhook`,
  status: (locationId: string) => `${V1}/locations/${seg(locationId)}/label-webhook/status`,
  test: (locationId: string) => `${V1}/locations/${seg(locationId)}/label-webhook/test`,
  print: (locationId: string) => `${V1}/locations/${seg(locationId)}/label-webhook/print`,
};

export const LABEL_WEBHOOK_METHODS: Record<keyof typeof labelWebhookPaths, readonly string[]> = {
  config: ['GET', 'PUT', 'DELETE'],
  status: ['GET'],
  test: ['POST'],
  print: ['POST'],
};
