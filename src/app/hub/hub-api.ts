import { inject, Injectable } from '@angular/core';
import { Api } from '../core/api';
import { Answer, Draft, HistoryItem, HubStatus, Json, Kind, OpenedSide, Params, TemplateSummary, TemplateTest } from './hub-models';

@Injectable({ providedIn: 'root' })
export class HubApi {
  private readonly api = inject(Api);

  async templateTest(body: Json) {
    return (await this.api.call<{ tests: TemplateTest[] }>('biller-ai/template-test', { body })).tests;
  }
  templates(opco: string, query: string, page = 0, size = 10) {
    return this.api.call<{ items: TemplateSummary[]; total: number; page: number; pages: number; last: boolean; query: string }>('biller-ai/templates', { opco, query, page, size });
  }
  async templateOpen(body: Json) {
    return (await this.api.call<{ sides: OpenedSide[] }>('biller-ai/template-open', { body })).sides;
  }
  status() {
    return this.api.call<HubStatus>('biller-ai/status');
  }
  ask(prompt: string, opco: string, context: unknown, pending: unknown) {
    return this.api.call<Answer>('biller-ai/ask', { prompt, opco, context: context ?? null, pending: pending ?? null });
  }
  read(kind: Kind, opco: string, params: Params) {
    return this.api.call<Answer>('biller-ai/read', { kind, opco, id: params.id, routeId: params.routeId ?? '', tenantId: params.tenantId ?? '' });
  }
  create(kind: Kind, opco: string, values: Json) {
    return this.api.call<Draft>('biller-ai/new', { kind, opco, values });
  }
  draft(action: Draft['action'], kind: Kind, opco: string, params: Params, body: Json) {
    return this.api.call<Draft>('biller-ai/draft', { action, kind, opco, params, body });
  }
  apply({ action, kind, opco, params, body, fingerprint }: Draft) {
    return this.api.call<Answer>('biller-ai/apply', { action, kind, opco, params, body, fingerprint, confirmed: true });
  }
  async history() {
    return (await this.api.call<{ changes: HistoryItem[] }>('biller-ai/history')).changes;
  }
}
