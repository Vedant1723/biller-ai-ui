/** Field names as people say them. The real key stays visible as a tooltip. */
const NAMES: Record<string, string> = {
  uri: 'Partner address', url: 'Address', id: 'ID', routeId: 'Route ID', flowName: 'Flow name', tenantId: 'Tenant ID', opcoId: 'Country',
  httpMethod: 'Method', method: 'Method', apiUrl: 'Address at the partner', requestUrl: 'Address we receive on', api_url: 'Address at the partner', request_url: 'Address we receive on',
  serviceId: 'Service IDs', service_id: 'Service IDs', serviceNames: 'Services', categoryCode: 'Category', apiMappings: 'APIs', formMappings: 'Form fields',
  passthroughId: 'Pass-through', partnerFlowName: 'Template flow', apiName: 'API', seq: 'Order', optlock: 'Version', optLock: 'Version', acceptsAdhoc: 'Accepts ad hoc payments',
  catalogSupported: 'Has a catalogue', sendForApproval: 'Needs approval', defaultCurrency: 'Default currency', supportedCurrency: 'Currencies', paymentModes: 'Payment modes',
  integrationStandard: 'Integration standard', integrationType: 'Integration type', responseTimeout: 'Response timeout', connectTimeout: 'Connect timeout',
  requestTemplate: 'Request template', responseTemplate: 'Response template', requestInput: 'Sample request', responsePayload: 'Sample response',
  idealRequestOutput: 'Expected request output', responseIdealResponse: 'Expected response output', requestTransformationType: 'Request type', responseTransformationType: 'Response type',
  'app-version': 'App version', 'connect-timeout': 'Connect timeout in ms', 'response-timeout': 'Response timeout in ms', skipReqBodyTransformation: 'Skip the request template', skipResBodyTransformation: 'Skip the response template', valid: 'Enabled', active: 'Enabled', use_rewrite_path_as_api_url: 'Use the rewritten path', useRewritePathAsApiUrl: 'Use the rewritten path', createdBy: 'Created by', createdAt: 'Created',
  updatedBy: 'Changed by', updatedAt: 'Changed', status: 'Status', name: 'Name', code: 'Code', channels: 'Channels', flows: 'Flows', flowSeq: 'Flow order',
  msisdn: 'MSISDN', nickName: 'Nickname', predicates: 'Matching rules', filters: 'Filters', metadata: 'Settings', order: 'Priority', domain: 'Partner domain', retries: 'Retries',
};

/** What our APIs do, in the order of a payment. */
export const API_NAMES: Record<string, string> = { LookupDetails: 'Look up the bill', ProcessTxn: 'Pay', TxnStatus: 'Ask for the status', ReverseTxn: 'Reverse', CreateAccount: 'Create an account', AccountStatus: 'Account status' };
export const apiName = (api: string) => API_NAMES[api] ?? nice(api);
/** ProcessTxn from kilima-power-ke-ProcessTxn, or from kilima-power-ke-process-txn. */
export function apiOf(name: string): string {
  const flat = name.toLowerCase().replace(/[^a-z0-9]/g, '');
  return Object.keys(API_NAMES).filter((api) => flat.endsWith(api.toLowerCase())).sort((a, b) => b.length - a.length)[0] ?? '';
}

/** “responseTimeout” → “Response timeout”; dotted paths name each part. */
export function nice(key: string): string {
  return key
    .split('.')
    .map((part) => NAMES[part] ?? (/^\d+$/.test(part) ? `#${Number(part) + 1}` : part.replace(/[_-]+/g, ' ').replace(/([a-z0-9])([A-Z])/g, '$1 $2').replace(/^./, (c) => c.toUpperCase()).replace(/\b([A-Z])([a-z]+)/g, (w, a, b, i) => (i ? a.toLowerCase() + b : w))))
    .join(', ');
}
