import { Component, computed, inject, signal } from '@angular/core';
import { Desk } from '../core/desk';
import { Json, Preset, Side } from '../core/models';
import { Nav } from '../core/nav';
import { Api } from '../core/api';
import { DOCUMENTS, Partners } from '../core/partners';
import { asksInUrl, curls, isPaste, kindOf, object, unwrap } from '../core/text';
import { Ours, Works } from '../core/works';
import { Icon } from '../ui/icon';
import { Sample } from '../ui/sample';
import { Settings } from '../ui/settings';

const text = (payload: unknown) => (typeof payload === 'string' ? payload : JSON.stringify(payload ?? '', null, 2));
/** The choice for our side when it is none of our APIs. */
const OWN = 'own';

/** A new template: whose it is, and what goes in and out on both sides. Ours comes from one of our APIs, or is entered here. One sample of the partner is enough to begin. */
@Component({
  selector: 'app-create-page',
  imports: [Icon, Sample, Settings],
  template: `
    <div class="page">
      <h1>New template</h1>
      <form class="card" (submit)="$event.preventDefault(); build()">
        <div class="top">
          <div><label for="t-partner">Partner</label><input #who id="t-partner" autocomplete="off" spellcheck="false" placeholder="Kilima Power" [value]="partner()" (input)="partner.set(who.value)" /></div>
          <div><label for="t-country">Country</label><select #country id="t-country" (change)="opco.set(country.value)"><option value="">Choose it when saving</option>@for (o of desk.opcos(); track o.code) { <option [value]="o.code" [selected]="o.code === opco()">{{ o.name }}</option> }</select></div>
          <div><label for="t-api">Our API</label><select #api id="t-api" (change)="choose(api.value)"><option value="" [selected]="!preset()">Work it out</option>@for (p of presets(); track p.id) { <option [value]="p.id" [selected]="p.id === preset()">{{ p.name }}</option> }<option [value]="own" [selected]="preset() === own">None of these, I enter it below</option></select></div>
        </div>
        <div class="flow">
          <app-sample class="ours" name="t-our-request" label="Our request" [hint]="hint('request')" [says]="about('request')" [text]="ours().request" (typed)="mine('request', $event)">
            @if (!extra()) { <button type="button" class="link" title="Headers and additional properties that the template can read too" (click)="extra.set(true)">Add headers</button> }
          </app-sample>
          <app-icon name="to" />
          <app-sample class="theirs" name="t-request" label="Partner’s request" hint="A sample of what the partner receives: JSON, XML, ISO lines or cURL" [says]="asked()" [text]="sent()" (typed)="sent.set($event)" />
          @if (extra()) {
            <div class="all two">
              <app-sample class="ours" name="t-headers" label="Headers that come with our request" [rows]="4" hint='{ "x-country": "KE" }' [says]="headers().trim() ? (parsed().headers ? 'Read as headers.name' : 'This is no JSON object yet') : 'Optional'" [text]="headers()" (typed)="headers.set($event)" />
              <app-sample class="ours" name="t-properties" label="Additional properties" [rows]="4" hint='{ "partnerCode": "KILIMA" }' [says]="properties().trim() ? (parsed().properties ? 'Read as addProps.name' : 'This is no JSON object yet') : 'Optional: values that are passed with every call, such as a key or a code'" [text]="properties()" (typed)="properties.set($event)" />
            </div>
          }
          <app-sample class="theirs" name="t-reply" label="Partner’s response" hint="A sample of what the partner answers. It can also come later" [says]="read(got())" [text]="got()" (typed)="got.set($event)" />
          <app-icon name="to" />
          <app-sample class="ours" name="t-our-reply" label="Our response" [hint]="hint('response')" [says]="about('response')" [text]="ours().response" (typed)="mine('response', $event)" />
          @if (got().trim()) { <app-sample class="all theirs" name="t-failed" label="What the partner answers when it fails, if you have it" [rows]="4" hint="Then the template is tested with it too" [text]="lost()" (typed)="lost.set($event)" /> }
        </div>
        <div class="end"><button type="button" class="btn plain" title="Address, headers, status and every other field of the flow template" [attr.aria-expanded]="all()" (click)="more()">All fields@if (filled(); as n) { <span class="state warn">{{ n }} filled in</span> }<app-icon name="chevron" [style.rotate]="all() ? '180deg' : null" /></button><p class="muted" [class.wide]="!missing()">{{ missing() || 'The fields are matched, the formats worked out, and both templates tested.' }}</p><button class="btn main" [disabled]="!ready() || !!desk.busy()">{{ desk.busy() ? 'Building' : 'Build it' }}</button></div>
      </form>
      @if (all()) {
        <section class="card pad" aria-label="All fields of the flow template">
          @if (works.beginning(); as record) { <app-settings [record]="record" [values]="given()" [fresh]="true" (changed)="give($event.key, $event.value)" /> } @else { <p class="muted">{{ desk.connected() ? 'Reading the fields' : 'The systems of the organisation are not connected, so the fields of a flow template are not known here.' }}</p> }
        </section>
      }
      <section class="ways">
        <h2>Other ways to begin</h2>
        <ul class="card">
          <li><button (click)="file.click()"><app-icon name="file" /><span><b>From a document of the partner</b>PDF, Word, Excel, Postman, OpenAPI, WSDL, a scan, or a ZIP of several. Every API in it is read.</span></button><input #file type="file" class="sr" tabindex="-1" aria-hidden="true" multiple [accept]="accepts" (change)="take(file.files); file.value = ''" /></li>
          <li><button (click)="copy()"><app-icon name="copy" /><span><b>From one that is live</b>Search for it at the top, open it, and press Replicate. It works for other countries, and for another name in the same one.</span></button></li>
          <li><button (click)="works.blank(partner().trim(), opco(), given(), entered(), format())"><app-icon name="template" /><span><b>From nothing</b>An empty template. You add its fields, groups and lists by hand{{ entered().request ? ', and pick them from the request above' : '' }}.</span></button><select #kind aria-label="Format of the empty template" (change)="format.set($any(kind.value))"><option>JSON</option><option>XML</option></select></li>
        </ul>
      </section>
    </div>
  `,
  styles: `
    .page { display: grid; grid-template-columns: minmax(0, 1fr); gap: 1.25rem; max-width: 76rem; align-content: start; } form { display: grid; gap: 1.25rem; padding: 1.5rem; } .top { display: grid; grid-template-columns: 2fr 1.2fr 1.4fr; gap: 1rem; } label { display: block; font-weight: 560; margin-bottom: .375rem; } form div > :is(input, select, textarea) { width: 100%; }
    .flow { display: grid; grid-template-columns: minmax(0, 1fr) 1.25rem minmax(0, 1fr); gap: 1rem .875rem; } .flow > app-icon { align-self: center; width: 1.25rem; height: 1.25rem; color: var(--muted); } .all { grid-column: 1 / -1; } .two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 1rem 3rem; } .ours { --voice: var(--ours); } .theirs { --voice: var(--theirs); }
    .end { position: sticky; bottom: 0; z-index: 2; display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin: 0 -1.5rem -1.5rem; padding: .875rem 1.5rem 1.25rem; background: var(--card); border-radius: 0 0 .875rem .875rem; } .end .plain { margin-left: -.875rem; } .end .plain app-icon { transition: rotate var(--quick); } .end p { flex: 1; text-align: right; } .pad { padding: 1.5rem; } .ways { display: grid; gap: .625rem; } .ways .card { overflow: hidden; } li { display: flex; align-items: center; } li + li { border-top: 1px solid var(--line); } li select { flex: none; margin-right: 1.25rem; } li button { display: flex; align-items: center; gap: 1rem; flex: 1; min-width: 0; padding: .875rem 1.25rem; } li button:hover { background: var(--hover); } li button:focus-visible { outline-offset: -2px; } li app-icon { color: var(--muted); } li span { display: grid; color: var(--soft); } li b { font-weight: 600; color: var(--ink); }
    @media (max-width: 720px) { .top, .flow, .two { grid-template-columns: minmax(0, 1fr); } .flow { gap: .5rem; } .flow > app-icon { rotate: 90deg; justify-self: center; } .end p { order: -1; flex-basis: 100%; text-align: left; } .end p.wide { display: none; } .end .main { margin-left: auto; } .end { flex-wrap: wrap; margin: 0 -1rem -1rem; padding: .75rem 1rem 1rem; } form { padding: 1rem; } }
  `,
})
export class CreatePage {
  private readonly api = inject(Api);
  protected readonly desk = inject(Desk);
  private readonly partners = inject(Partners);
  protected readonly works = inject(Works);
  protected readonly presets = signal<Preset[]>([]);
  protected readonly own = OWN;
  protected readonly accepts = DOCUMENTS;
  /** From a request in words, such as “new template for Kilima Power in Kenya”. */
  private readonly said = inject(Nav).parts();
  protected readonly partner = signal(this.said[2] ?? '');
  protected readonly opco = signal(this.said[1] || this.desk.opco());
  /** One of our APIs, 'own' for none of them, or nothing: then it is worked out. */
  protected readonly preset = signal('');
  /** Our side as it stands in the form: what the chosen API has, or what someone entered. */
  protected readonly ours = signal<Record<Side, string>>({ request: '', response: '' });
  /** What comes with our request. The template reads it as headers.name and addProps.name. */
  protected readonly extra = signal(false);
  protected readonly headers = signal('');
  protected readonly properties = signal('');
  protected readonly parsed = computed(() => ({ headers: object(this.headers()), properties: object(this.properties()) }));
  protected readonly sent = signal('');
  protected readonly got = signal('');
  protected readonly lost = signal('');
  protected readonly format = signal<'JSON' | 'XML'>('JSON');
  /** Every other field of the flow template, and what someone filled in there. */
  protected readonly all = signal(false);
  protected readonly given = signal<Json>({});
  protected readonly filled = computed(() => Object.keys(this.given()).length);
  private dummy?: string;
  private readonly chosen = computed(() => this.presets().find((p) => p.id === this.preset()));
  /** Only what is not simply the text of the chosen API. */
  private readonly written = computed<Ours>(() => {
    const [ours, chosen] = [this.ours(), this.chosen()];
    return Object.fromEntries((['request', 'response'] as const).filter((side) => ours[side].trim() && ours[side].trim() !== (chosen && text(chosen[side]).trim())).map((side) => [side, ours[side]]));
  });
  /** The same, with what comes along with our request, the way Sculpt keeps it. */
  protected readonly entered = computed<Ours>(() => {
    const [written, { headers, properties }] = [this.written(), this.parsed()];
    if (!Object.keys({ ...headers, ...properties }).length) return written;
    const own = unwrap(written.request ?? '');
    return { ...written, request: JSON.stringify({ inputRequest: own.source, inputHeaders: { ...own.headers, ...headers }, additionalProperties: { ...own.properties, ...properties } }) };
  });
  /** What the request of the partner looks like, and that a GET sends it in its URL. */
  protected readonly asked = computed(() => {
    const said = this.read(this.sent());
    return said && !curls(this.sent()) && asksInUrl(String(this.given()['httpMethod'] ?? '')) ? `${said}. A ${this.given()['httpMethod']} sends ${said.startsWith('JSON, 1 ') ? 'it' : 'them'} in its URL.` : said;
  });
  private readonly samples = computed(() => [this.sent(), this.got()].map((said) => isPaste(said) || said.includes('=')));
  /** What is still needed before it can be built. */
  protected readonly missing = computed(() => {
    const [[sent, got], ours, more] = [this.samples(), this.written(), this.parsed()];
    if (!more.headers || !more.properties) return `The ${more.headers ? 'additional properties' : 'headers'} have to be JSON, such as {"name": "value"}.`;
    if (!sent && !got) return ours.request || ours.response ? 'Paste a sample of the partner’s request or response too, or begin from nothing below.' : '';
    const open = this.preset() !== OWN ? [] : [sent && !ours.request && 'request', got && !ours.response && 'response'].filter(Boolean);
    return open.length ? `Enter our ${open.join(' and our ')} too, or choose one of our APIs.` : '';
  });
  protected readonly ready = computed(() => this.samples().some(Boolean) && !this.missing());

  constructor() {
    void this.api.presets().then((all) => this.presets.set(all), () => undefined);
    const seed = this.works.seed();
    if (!seed) return;
    this.works.seed.set(null);
    this.partner.set(seed.partner);
    this.opco.set(seed.opco);
    this.sent.set(seed.request);
    this.got.set(seed.response);
    this.lost.set(seed.failure);
    this.preset.set(OWN);
    // The address goes along as one of the fields, where it can be seen and changed.
    if (seed.url) this.given.set({ url: seed.url, ...(seed.method ? { httpMethod: seed.method } : {}) });
    this.dummy = seed.dummy;
  }
  /** Our side is filled with what this API has. What someone entered stays. */
  protected choose(id: string) {
    const entered = this.written();
    this.preset.set(id);
    const api = this.chosen();
    this.ours.set({ request: entered.request ?? (api ? text(api.request) : ''), response: entered.response ?? (api ? text(api.response) : '') });
    if (id === OWN) document.getElementById('t-our-request')?.focus();
  }
  protected mine(side: Side, said: string) {
    this.ours.update((now) => ({ ...now, [side]: said }));
  }
  protected hint(side: Side) {
    if (this.preset() === OWN) return side === 'request' ? 'Paste what we send: JSON or XML' : 'Paste what we return: JSON or XML';
    return `Left empty, it is taken from ${this.chosen()?.name ?? 'the one of our APIs that fits'}. Or paste your own: JSON or XML`;
  }
  protected about(side: Side) {
    const said = this.ours()[side];
    const what = said.trim() && this.read(said);
    return !what ? '' : this.written()[side] ? what : `${what}, from ${this.chosen()!.name}`;
  }
  /** What a sample looks like, as soon as it is there. */
  protected read(text: string) {
    const said = text.trim();
    if (!said) return '';
    const [kind, dots] = [kindOf(said), /\.\.|…/.test(said) ? ', with “...” for what is not shown' : ''];
    if (kind === 'cURL') return curls(said) > 1 ? `${curls(said)} cURL commands. Each of them becomes an API of its own.` : 'A cURL command. Its address and headers are used too.';
    if (kind === 'XML') return 'XML' + dots;
    if (kind === 'ISO 8583') return 'ISO 8583 message' + dots;
    if (kind === 'form') return 'Fields of a form: name=value';
    if (kind !== 'JSON') return said.includes('=') ? 'Lines of field=value' : 'This does not look like a sample.';
    try {
      const count = (value: unknown): number => (value && typeof value === 'object' ? Object.values(value).reduce((sum: number, v) => sum + count(v), 0) : 1);
      const fields = count(JSON.parse(said));
      return `JSON, ${fields} ${fields === 1 ? 'field' : 'fields'}`;
    } catch {
      return dots ? 'JSON' + dots : 'JSON with a mistake in it. It is repaired where that is clear.';
    }
  }
  protected async build() {
    if (!this.ready()) return;
    const curl = curls(this.sent());
    if (curl > 1) return void this.partners.readAll([new File([this.sent()], 'curl.txt', { type: 'text/plain' })]);
    await this.works.make({ ...(curl ? { text: this.sent() } : { request: this.sent() }), response: this.got(), failure: this.lost(), preset: this.preset() === OWN ? '' : this.preset(), ours: this.entered(), country: this.opco() }, this.partner().trim(), this.opco(), this.given(), ...(this.dummy ? [this.dummy] : []));
  }
  protected more() {
    this.all.update((now) => !now);
    void this.works.begins();
  }
  protected give(key: string, value: unknown) {
    const { [key]: _, ...rest } = this.given();
    this.given.set(JSON.stringify(value) === JSON.stringify(this.works.beginning()?.[key]) ? rest : { ...rest, [key]: value });
  }
  protected copy() {
    this.desk.seek('template');
    document.querySelector<HTMLElement>('header app-box textarea')?.focus();
  }
  protected take(files: FileList | null) {
    if (files?.length) void this.partners.readAll(Array.from(files));
  }
}
