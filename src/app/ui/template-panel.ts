import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { Store } from '../core/store';
import { HubStore } from '../hub/hub-store';
import { Code } from './code';
import { Icon } from './icon';

const SETUP = /^(?:(?:<#setting |<#assign body |<#-- control-room|<#if !\(body\.request\)).*\n)+/;

/** Sculpt keeps a request sample as {inputRequest, inputHeaders, additionalProperties}. */
export function sculptInput(p: { source: string; headers: string; properties: string; sourceFormat: string }) {
  const parse = (text: string, fallback: unknown) => {
    try {
      return text.trim() ? JSON.parse(text) : fallback;
    } catch {
      return fallback;
    }
  };
  const request = p.sourceFormat === 'XML' ? p.source : parse(p.source, p.source);
  const object = (text: string) => {
    const value = parse(text, {});
    return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
  };
  return JSON.stringify({ inputRequest: request, inputHeaders: object(p.headers), additionalProperties: object(p.properties) }, null, 2);
}

@Component({
  selector: 'app-template-panel',
  imports: [Code, Icon],
  template: `
    <div class="bar">
      @if (editing()) {
        <span>Editing creates a new version.</span>
        <button class="quiet" (click)="editing.set(false)">Cancel</button>
        <button class="chip strong" [disabled]="text() === version().template || !text().trim()" (click)="save()">Save as new version</button>
      } @else {
        <span>{{ version().fromSculpt ? 'Live template from Sculpt' : version().edited ? 'Edited by hand' : 'FreeMarker template' }}</span>
        <button class="quiet" (click)="copy()"><app-icon [name]="copied() ? 'check' : 'copy'" />{{ copied() ? 'Copied' : 'Copy' }}</button>
        <button class="quiet" (click)="download()"><app-icon name="download" />Download</button>
        <button class="quiet" (click)="editing.set(true)"><app-icon name="edit" />Edit</button>
        @if (linked(); as l) { <button class="quiet" [disabled]="!!hub.busy()" (click)="hub.editTemplate(l)" title="Address, method, tenant and status of this flow"><app-icon name="edit" />Settings in Sculpt</button> }
        <button class="chip strong" [attr.aria-expanded]="sending()" (click)="sending.set(!sending())"><app-icon name="template" />Send to Sculpt</button>
      }
    </div>
    @if (sending() && !editing()) {
      <form class="send" (submit)="$event.preventDefault(); send(flow.value, country.value)">
        <label>Flow name<input #flow required maxlength="120" pattern="[A-Za-z0-9._\\-]+" placeholder="acme-tz-ProcessTxn" autocomplete="off" spellcheck="false" [value]="linked()?.flowName ?? ''" /></label>
        <label>Country<select #country>@for (o of hub.opcos(); track o.code) { <option [value]="o.code" [selected]="o.code === (linked()?.opco ?? hub.opco())">{{ o.name }}</option> }</select></label>
        <button class="primary" [disabled]="!!hub.busy()">{{ hub.busy() || 'Prepare' }}</button>
        <p>{{ contents() }} {{ linked() ? 'It came from this flow, so it updates it.' : 'If the flow exists, it is updated; otherwise it is created.' }} Both templates are tested, and you see the differences before anything is saved.</p>
        @if (problem()) { <p class="bad" role="alert">{{ problem() }}</p> }
      </form>
    }
    @if (editing()) {
      <textarea aria-label="Template" spellcheck="false" [value]="text()" (input)="text.set($any($event.target).value)"></textarea>
    } @else {
      @if (parts().setup) {
        <button class="setup" [attr.aria-expanded]="open()" (click)="open.set(!open())"><app-icon name="chevron" [style.rotate]="open() ? '0deg' : '-90deg'" />Standard setup, {{ parts().lines }} lines</button>
        @if (open()) { <app-code [text]="parts().setup" /> }
      }
      <app-code [text]="parts().main" />
    }
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 100%; }
    .bar { display: flex; align-items: center; gap: .25rem; padding: .625rem 1.25rem; flex-wrap: wrap; } .bar span { flex: 1; color: var(--muted); min-width: 8rem; }
    textarea { flex: 1; min-height: 24rem; margin: 0 1.25rem 1.25rem; font: var(--code); border-radius: .875rem; padding: 1rem; resize: vertical; }
    .send { display: grid; grid-template-columns: 1fr 1fr auto; gap: .5rem .75rem; align-items: end; margin: 0 1.25rem 1rem; padding: .875rem 1rem; border-radius: .875rem; background: var(--side); } .send label { display: grid; gap: .1875rem; color: var(--soft); font-size: .875rem; min-width: 0; } .send input, .send select { color: var(--ink); width: 100%; } .send p { grid-column: 1 / -1; margin: 0; color: var(--soft); font-size: .875rem; } .send .bad { color: var(--bad); }
    @media (max-width: 480px) { .send { grid-template-columns: 1fr; } }
    .setup { display: flex; align-items: center; gap: .25rem; padding: .25rem 1rem; color: var(--muted); font-size: .875rem; }
  `,
})
export class TemplatePanel {
  private readonly store = inject(Store);
  protected readonly version = computed(() => this.store.version()!);
  protected readonly editing = linkedSignal({ source: () => this.version().number, computation: () => false });
  protected readonly text = linkedSignal(() => this.version().template);
  protected readonly copied = signal(false);
  protected readonly open = signal(false);
  protected readonly parts = computed(() => {
    const template = this.version().template;
    const setup = template.match(SETUP)?.[0] ?? '';
    return { setup: setup.trimEnd(), lines: setup.split('\n').length - 1, main: template.slice(setup.length).trim() };
  });
  protected readonly hub = inject(HubStore);
  protected readonly sending = linkedSignal({ source: () => this.store.activeId(), computation: () => false });
  protected readonly problem = signal('');
  protected readonly linked = computed(() => this.store.chat()?.sculpt ?? null);
  private readonly both = computed(() => {
    const current = (side: 'request' | 'response') => {
      const chat = this.store.sides()[side];
      return chat?.versions.find((v) => v.number === chat.current);
    };
    return { request: current('request'), response: current('response') };
  });
  protected readonly contents = computed(() => {
    const { request, response } = this.both();
    const waiting = [request && !request.approved && 'request', response && !response.approved && 'response'].filter(Boolean);
    const sent = request && response ? 'Sends the request and response templates together.' : `Sends the ${request ? 'request' : 'response'} template only.`;
    return sent + (waiting.length ? ` The ${waiting.join(' and ')} ${waiting.length > 1 ? 'are' : 'is'} not approved yet.` : '');
  });
  protected async send(flowName: string, opco: string) {
    const { request, response } = this.both();
    this.problem.set(
      await this.hub.publish(flowName.trim(), opco, {
        ...(request ? { requestTransformationType: `${request.payloads.sourceFormat}TO${request.payloads.targetFormat}`, requestTemplate: request.template, requestInput: sculptInput(request.payloads), idealRequestOutput: request.payloads.target } : {}),
        ...(response ? { responseTransformationType: `${response.payloads.sourceFormat}TO${response.payloads.targetFormat}`, responseTemplate: response.template, responsePayload: response.payloads.source, responseIdealResponse: response.payloads.target } : {}),
      }),
    );
    // Opening Transform again later prepares a change to the same flow.
    if (!this.problem()) this.store.link(Object.values(this.store.sides()).filter((c) => !!c).map((c) => c!.id), { opco, flowName: flowName.trim() });
  }

  protected save() {
    this.store.saveTemplate(this.text());
  }
  protected async copy() {
    const text = this.version().template;
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // Clipboard access needs HTTPS; internal hosts are often plain HTTP.
      const area = Object.assign(document.createElement('textarea'), { value: text });
      document.body.append(area);
      area.select();
      document.execCommand('copy');
      area.remove();
    }
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1600);
  }
  protected download() {
    const url = URL.createObjectURL(new Blob([this.version().template], { type: 'text/plain' }));
    const side = this.store.side();
    const title = this.store.chat()!.title;
    const name = (title.endsWith(' ' + side) ? title : `${title} ${side}`).replace(/[^\w-]+/g, '-').toLowerCase();
    Object.assign(document.createElement('a'), { href: url, download: `${name}-v${this.version().number}.ftl` }).click();
    setTimeout(() => URL.revokeObjectURL(url));
  }
}
