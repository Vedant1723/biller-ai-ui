import { Component, computed, inject, signal } from '@angular/core';
import { Desk } from '../core/desk';
import { Preset } from '../core/models';
import { Nav } from '../core/nav';
import { Api } from '../core/api';
import { Partners } from '../core/partners';
import { isPaste } from '../core/text';
import { Works } from '../core/works';
import { Icon } from '../ui/icon';

/** A new template: whose it is, and samples of what the partner receives and answers. One of the two is enough to begin. */
@Component({
  selector: 'app-create-page',
  imports: [Icon],
  template: `
    <div class="page">
      <h1>New template</h1>
      <form class="card" (submit)="$event.preventDefault(); build()">
        <div class="top">
          <div><label for="t-partner">Partner</label><input #who id="t-partner" autocomplete="off" spellcheck="false" placeholder="Kilima Power" [value]="partner()" (input)="partner.set(who.value)" /></div>
          <div><label for="t-country">Country</label><select #country id="t-country" (change)="opco.set(country.value)"><option value="">Choose it when saving</option>@for (o of desk.opcos(); track o.code) { <option [value]="o.code" [selected]="o.code === opco()">{{ o.name }}</option> }</select></div>
          <div><label for="t-api">Our API</label><select #api id="t-api" (change)="preset.set(api.value)"><option value="">Work it out</option>@for (p of presets(); track p.id) { <option [value]="p.id">{{ p.name }}</option> }</select></div>
        </div>
        <div class="two">
          <div><label for="t-request">What the partner receives</label><textarea #request id="t-request" class="mono" spellcheck="false" placeholder="A sample of its request: JSON, XML, ISO lines or cURL" [value]="sent()" (input)="sent.set(request.value)"></textarea>@if (read(sent()); as r) { <p>{{ r }}</p> }</div>
          <div><label for="t-reply">What the partner answers</label><textarea #reply id="t-reply" class="mono" spellcheck="false" placeholder="A sample of its reply. It can also come later" [value]="got()" (input)="got.set(reply.value)"></textarea>@if (read(got()); as r) { <p>{{ r }}</p> }</div>
          @if (got().trim()) { <div class="all"><label for="t-failed">What it answers when it fails, if you have it</label><textarea #failed id="t-failed" class="mono small" rows="3" spellcheck="false" placeholder="Then the template is tested with it too" [value]="lost()" (input)="lost.set(failed.value)"></textarea></div> }
        </div>
        <div class="end"><p class="muted">The fields are matched, the formats worked out, and both templates tested.</p><button class="btn main" [disabled]="!ready() || !!desk.busy()">{{ desk.busy() ? 'Building' : 'Build it' }}</button></div>
      </form>
      <section class="ways">
        <h2>Other ways to begin</h2>
        <ul class="card">
          <li><button (click)="file.click()"><app-icon name="file" /><span><b>From a document of the partner</b>PDF, Word, Excel, Postman or OpenAPI. Every API in it is built.</span></button><input #file type="file" class="sr" tabindex="-1" aria-hidden="true" accept=".pdf,.docx,.xlsx,.xls,.html,.htm,.txt,.md,.json,.yaml,.yml,.xml,.csv,.postman_collection" (change)="take(file.files); file.value = ''" /></li>
          <li><button (click)="copy()"><app-icon name="copy" /><span><b>From one that is live</b>Search for it at the top, open it, and press Replicate. It works for other countries, and for another name in the same one.</span></button></li>
          <li><button (click)="works.blank()"><app-icon name="template" /><span><b>From nothing</b>An empty template, to be filled in by hand.</span></button></li>
        </ul>
      </section>
    </div>
  `,
  styles: `
    .page { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.25rem; max-width: 72rem; align-content: start; } form { display: grid; gap: 1.25rem; padding: 1.5rem; } .top { display: grid; grid-template-columns: 2fr 1.2fr 1.2fr; gap: 1rem; } .two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; } .all { grid-column: 1 / -1; } form div > :is(input, select, textarea) { width: 100%; } label { display: block; font-weight: 560; margin-bottom: .375rem; } textarea { min-height: 15rem; resize: vertical; } textarea.small { min-height: 5rem; } .two p { color: var(--muted); font-size: .875rem; margin-top: .25rem; }
    .end { display: flex; align-items: center; justify-content: space-between; gap: 1rem; } .ways { display: grid; gap: .625rem; } .ways .card { overflow: hidden; } li + li { border-top: 1px solid var(--line); } li button { display: flex; align-items: center; gap: 1rem; width: 100%; padding: .875rem 1.25rem; } li button:hover { background: var(--hover); } li button:focus-visible { outline-offset: -2px; } li app-icon { color: var(--muted); } li span { display: grid; color: var(--soft); } li b { font-weight: 600; color: var(--ink); }
    @media (max-width: 720px) { .top, .two { grid-template-columns: minmax(0, 1fr); } textarea { min-height: 9rem; } .end { flex-wrap: wrap; } form { padding: 1rem; } }
  `,
})
export class CreatePage {
  private readonly api = inject(Api);
  protected readonly desk = inject(Desk);
  private readonly partners = inject(Partners);
  protected readonly works = inject(Works);
  protected readonly presets = signal<Preset[]>([]);
  /** From a request in words, such as “new template for Kilima Power in Kenya”. */
  private readonly said = inject(Nav).parts();
  protected readonly partner = signal(this.said[2] ?? '');
  protected readonly opco = signal(this.said[1] || this.desk.opco());
  protected readonly preset = signal('');
  protected readonly sent = signal('');
  protected readonly got = signal('');
  protected readonly lost = signal('');
  protected readonly ready = computed(() => [this.sent(), this.got()].some((text) => isPaste(text) || text.includes('=')));

  constructor() {
    void this.api.presets().then((all) => this.presets.set(all), () => undefined);
  }
  /** What a sample looks like, as soon as it is there. */
  protected read(text: string) {
    const said = text.trim();
    if (!said) return '';
    if (/^curl\s/i.test(said)) return 'A cURL command. Its address and headers are used too.';
    if (said[0] === '<') return 'XML';
    if (said[0] === '{' || said[0] === '[') {
      try {
        const count = (value: unknown): number => (value && typeof value === 'object' ? Object.values(value).reduce((sum: number, v) => sum + count(v), 0) : 1);
        const fields = count(JSON.parse(said));
        return `JSON, ${fields} ${fields === 1 ? 'field' : 'fields'}`;
      } catch {
        return 'JSON with a mistake in it. It is repaired where that is clear.';
      }
    }
    return said.includes('=') ? 'Lines of field=value' : 'This does not look like a sample.';
  }
  protected async build() {
    if (!this.ready()) return;
    const curl = /^curl\s/i.test(this.sent().trim());
    await this.works.make({ ...(curl ? { text: this.sent() } : { request: this.sent() }), response: this.got(), failure: this.lost(), preset: this.preset(), country: this.opco() }, this.partner().trim(), this.opco());
  }
  protected copy() {
    this.desk.seek('template');
    document.querySelector<HTMLElement>('header app-box textarea')?.focus();
  }
  protected take(files: FileList | null) {
    if (files?.[0]) void this.partners.read(files[0]);
  }
}
