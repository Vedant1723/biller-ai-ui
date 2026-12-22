import { inject, Injectable, signal } from '@angular/core';
import { Api } from './api';
import { Desk } from './desk';
import { Built, MappingRow, Note, Onboarded, Operation, Partner, Side } from './models';
import { Nav } from './nav';
import { Session } from './session';
import { SIDES, Works } from './works';

const KEY = 'biller-ai.partners.2';
const text = (payload: unknown) => (typeof payload === 'string' ? payload : JSON.stringify(payload, null, 2));

/** Documents of partners. Every API in one becomes a transformation by itself, as soon as it is read. */
@Injectable({ providedIn: 'root' })
export class Partners {
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly nav = inject(Nav);
  private readonly session = inject(Session);
  private readonly works = inject(Works);
  readonly all = signal<Partner[]>([]);
  /** Percent sent, null while the backend reads, undefined when nothing is going on. */
  readonly sending = signal<number | null | undefined>(undefined);
  readonly building = signal('');

  start() {
    try {
      this.all.set(JSON.parse(this.session.read(KEY) ?? '[]'));
    } catch {
      this.all.set([]);
    }
  }
  find(id: string) {
    return this.all().find((p) => p.id === id);
  }

  /** Read a file and build everything in it that can be built. */
  async read(file: File) {
    this.sending.set(0);
    const document = await this.desk.run(`Reading ${file.name}`, () => this.api.document(file, (percent) => this.sending.set(percent)));
    this.sending.set(undefined);
    if (!document) return;
    if (!document.operations.length) {
      this.desk.say(`No API was found in ${file.name}. Paste one of its samples instead.`, 'info');
      return;
    }
    const partner: Partner = { ...document, id: Date.now().toString(36), opco: this.desk.opco(), updated: Date.now(), operations: document.operations.map((o) => ({ ...o, planPreset: o.preset })) };
    this.keep([partner, ...this.all()]);
    this.nav.go('partner', partner.id);
    for (const operation of partner.operations) if (operation.preset && !operation.skipped) await this.build(partner.id, operation.id);
  }

  /** One API of a document, as a transformation. */
  async build(partnerId: string, operationId: string, preset?: string) {
    const operation = this.find(partnerId)?.operations.find((o) => o.id === operationId);
    const chosen = preset ?? operation?.preset;
    if (!operation || !chosen) return;
    this.building.set(operationId);
    try {
      const built = await this.api.onboard(operation, chosen);
      const work = await this.toWork(built, operation, this.find(partnerId)!);
      const problem = Object.entries(built.problems).map(([side, said]) => `The ${side}: ${said}`).join(' ');
      this.change(partnerId, operationId, { preset: chosen, work: work ?? undefined, problem: work ? problem : problem || 'The document has no sample or field table for this API. Paste a sample to build it.' });
    } catch (error) {
      this.change(partnerId, operationId, { preset: chosen, problem: (error as Error).message });
    } finally {
      this.building.set('');
    }
  }
  private async toWork(built: Onboarded, operation: Operation, partner: Partner) {
    const sides: Built['sides'] = {};
    for (const side of SIDES) {
      const made = built[side];
      if (!made) continue;
      const questions = (operation.review ?? []).filter((r) => r.field).map((r) => r.field!);
      sides[side] = await this.api.open({
        direction: side === 'request' ? 'REQUEST' : 'RESPONSE', source_format: made.source_format, target_format: made.target_format, template: made.result.template,
        source: text(made.source), headers: {}, properties: {}, target: text(made.target), notes: notesOf(made.result.mappings, questions),
      });
      if (side === 'response' && operation.errorResponse) sides[side]!.failure = text(operation.errorResponse.payload);
    }
    if (!Object.keys(sides).length) return null;
    if (operation.work) this.works.all.update((all) => all.filter((w) => w.id !== operation.work));
    return this.works.add(this.works.from({ kind: 'built', sides, url: operation.url, method: operation.method }, { partner: partner.id, name: `${operation.name}, ${partner.partner}`, who: partner.partner }));
  }

  change(partnerId: string, operationId: string, values: Partial<Operation>) {
    this.keep(this.all().map((p) => (p.id === partnerId ? { ...p, updated: Date.now(), operations: p.operations.map((o) => (o.id === operationId ? { ...o, ...values } : o)) } : p)));
  }
  rename(id: string, partner: string) {
    this.keep(this.all().map((p) => (p.id === id ? { ...p, partner } : p)));
  }
  remove(id: string) {
    const before = this.all();
    this.keep(before.filter((p) => p.id !== id));
    this.nav.go();
    this.desk.say('The document is removed from your list. What was built from it stays.', 'info', { name: 'Undo', run: () => this.keep(before) });
  }
  private keep(all: Partner[]) {
    this.all.set(all.slice(0, 20));
    for (let list = this.all(); list.length; list = list.slice(0, -1)) {
      try {
        this.session.write(KEY, JSON.stringify(list));
        return;
      } catch {
        // No room left: the oldest document goes.
      }
    }
    if (!all.length) this.session.write(KEY, '[]');
  }
}

/** What generation said about each field, for the table. What the document leaves open is for a person to look at. */
export function notesOf(rows: MappingRow[], questions: string[]): Record<string, Note> {
  return Object.fromEntries(rows.map((r) => {
    const asked = questions.some((q) => r.target_field === q || r.target_field.endsWith('.' + q));
    return [r.target_field, { confidence: r.confidence, reason: asked ? 'The document does not say what goes here' : r.reason, check: asked || !!r.check, ...(r.suggestions?.length ? { suggestions: r.suggestions } : {}) }];
  }));
}
export const sidesOf = (o: Operation): Side[] => SIDES.filter((s) => (s === 'request' ? o.request : o.response));
