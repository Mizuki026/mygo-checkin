import cloudbase from '@cloudbase/node-sdk';
import { createBusinessRpc, handleCloudRequest } from './cloud-rpc.js';

const app = cloudbase.init({ env: process.env.TCB_ENV || process.env.CLOUDBASE_ENV_ID });
const rpc = createBusinessRpc({
  envId: process.env.TCB_ENV || process.env.CLOUDBASE_ENV_ID,
  apiKey: process.env.CLOUDBASE_APIKEY,
});

export async function main(event: unknown) {
  // V2 由 SDK 从当前请求的运行时上下文读取身份，不解析旧版 SCF context。
  return handleCloudRequest(event, async () => app.auth().getUserInfo().uid, rpc);
}
