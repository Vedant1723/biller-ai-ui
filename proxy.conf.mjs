/**
 * Development only (npm start). Forwards API calls to the backend and adds the identity headers
 * that the gateway or ingress adds in a real deployment, so no secret reaches the browser.
 *
 * Settings come from proxy.local.json (copy proxy.local.example.json; Git ignores it).
 * An environment variable with the same meaning wins over the file.
 *
 *   backend      TA_BACKEND       backend host only, such as https://uat-host. Default http://127.0.0.1:8020
 *   serviceId    TA_SERVICE_ID    ingress mode: x-service-id
 *   channelName  TA_CHANNEL_NAME  ingress mode: x-channel-name
 *   tlsVerify    TA_TLS_VERIFY    false accepts a certificate this computer does not trust
 *
 * Without serviceId or channelName, gateway mode is used with the local backend's key
 * (TA_LOCAL_CONFIG, TA_GATEWAY_KEY, TA_USER).
 */
import { existsSync, readFileSync } from 'node:fs';

const file = JSON.parse(existsSync('proxy.local.json') ? readFileSync('proxy.local.json', 'utf8') : '{}');
const pick = (name, key) => process.env[name] ?? (file[key] === undefined || file[key] === '' ? undefined : String(file[key]));
const env = {
  ...process.env,
  TA_BACKEND: pick('TA_BACKEND', 'backend'),
  TA_SERVICE_ID: pick('TA_SERVICE_ID', 'serviceId'),
  TA_CHANNEL_NAME: pick('TA_CHANNEL_NAME', 'channelName'),
  TA_TLS_VERIFY: pick('TA_TLS_VERIFY', 'tlsVerify'),
};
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

if (env.TA_BACKEND) console.log(`API calls go to ${env.TA_BACKEND.replace(/\/+$/, '')}/transformation-agent${env.TA_TLS_VERIFY === 'false' ? ', without checking its certificate' : ''}`);

export default {
  '/transformation-agent': { target: (env.TA_BACKEND ?? 'http://127.0.0.1:8020').replace(/\/+$/, ''), changeOrigin: true, secure: env.TA_TLS_VERIFY !== 'false', headers },
};
