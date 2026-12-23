import cloudbase from '@cloudbase/node-sdk';
import { createBusinessRpc, handleCloudRequest } from './cloud-rpc.js';

const app = cloudbase.init({ env: process.env.TCB_ENV || process.env.CLOUDBASE_ENV_ID });
const rpc = createBusinessRpc({
  envId: process.env.TCB_ENV || process.env.CLOUDBASE_ENV_ID,
  apiKey: process.env.CLOUDBASE_APIKEY,
});

export async function main(
  event: unknown,
  context: Parameters<ReturnType<typeof app.auth>['getAuthContext']>[0],
) {
  return handleCloudRequest(event, async () => (await app.auth().getAuthContext(context)).uid, rpc);
}
