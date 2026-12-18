/**
 * Development only. Forwards API calls to the backend and adds the identity headers
 * that the gateway or ingress adds in a real deployment, so no secret reaches the browser.
 *
 *   TA_BACKEND       backend origin, default http://127.0.0.1:8020 (scripts.run_local)
 *   TA_LOCAL_CONFIG  path to the backend's runtime-private/local-config.json
 *   TA_GATEWAY_KEY, TA_USER              gateway mode, instead of the file
 *   TA_CHANNEL_NAME, TA_SERVICE_ID       ingress mode
 *   TA_TLS_VERIFY=false                  accept a UAT certificate your computer does not trust
 *
 * For a deployed backend, TA_BACKEND is its host only, such as https://uat-host; /transformation-agent is kept.
 */
import { existsSync, readFileSync } from 'node:fs';

const env = process.env;
const headers = {};
if (env.TA_CHANNEL_NAME || env.TA_SERVICE_ID) {
  headers['x-channel-name'] = env.TA_CHANNEL_NAME ?? '';
  headers['x-service-id'] = env.TA_SERVICE_ID ?? '';
} else {
  const file = [env.TA_LOCAL_CONFIG, '../runtime-private/local-config.json', '../transformatio-agent/runtime-private/local-config.json'].find((path) => path && existsSync(path));
  const local = file ? JSON.parse(readFileSync(file, 'utf8')) : {};
  const key = env.TA_GATEWAY_KEY ?? local.gateway_key;
  if (key) {
    headers['X-Gateway-Key'] = key;
    headers['X-Authenticated-User'] = env.TA_USER ?? local.subject;
  } else {
    console.warn('No gateway key found. Start the backend once with scripts.run_local, or set TA_LOCAL_CONFIG.');
  }
}

if (env.TA_BACKEND) console.log(`API calls go to ${env.TA_BACKEND}/transformation-agent`);

export default {
  '/transformation-agent': { target: env.TA_BACKEND ?? 'http://127.0.0.1:8020', changeOrigin: true, secure: env.TA_TLS_VERIFY !== 'false', headers },
};
