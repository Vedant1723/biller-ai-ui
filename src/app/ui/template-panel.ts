import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { Store } from '../core/store';
import { Code } from './code';
import { Icon } from './icon';

const SETUP = /^(?:(?:<#setting |<#assign body |<#-- control-room|<#if !\(body\.request\)).*\n)+/;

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
        <span>{{ version().edited ? 'Edited by hand' : 'FreeMarker template' }}</span>
        <button class="quiet" (click)="copy()"><app-icon [name]="copied() ? 'check' : 'copy'" />{{ copied() ? 'Copied' : 'Copy' }}</button>
        <button class="quiet" (click)="download()"><app-icon name="download" />Download</button>
        <button class="quiet" (click)="editing.set(true)"><app-icon name="edit" />Edit</button>
      }
    </div>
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
