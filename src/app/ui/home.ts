import { Component, inject, signal } from '@angular/core';
import { Store } from '../core/store';
import { Icon } from './icon';
import { PairForm } from './pair-form';

@Component({
  selector: 'app-home',
  imports: [Icon, PairForm],
  template: `
    <div class="inner">
      <h2>What are we transforming?</h2>
      <div class="seg" role="radiogroup" aria-label="How to start">
        <button role="radio" [attr.aria-checked]="!paste()" (click)="paste.set(false)">Upload a document</button>
        <button role="radio" [attr.aria-checked]="paste()" (click)="paste.set(true)">Enter request and response</button>
      </div>
      @if (!paste()) {
        <p>Upload the partner’s document. You get a request and a response transformation for every API in it, each with its own mappings, checks, template and tests.</p>
        <button class="drop" [class.over]="over()" [disabled]="!!reading()" (click)="file.click()" (dragover)="$event.preventDefault(); over.set(true)" (dragleave)="over.set(false)" (drop)="drop($event)">
          @if (reading()) {
            <svg class="wire" viewBox="0 0 120 40" aria-hidden="true"><path pathLength="1" d="M6 8h22c34 0 26 24 60 24h26" /></svg>
            <b role="status">{{ sent() === null ? 'Reading' : 'Sending' }} {{ reading() }}</b>
            <span>{{ sent() === null ? 'Finding requests, responses and field rules' : sent() + '% sent' }}</span>
          } @else {
            <app-icon name="file" /><b>Choose a document or drop it here</b>
            <span>PDF, Word, Excel, Postman or OpenAPI, up to 10 MB</span>
          }
        </button>
        <input #file type="file" hidden accept=".pdf,.docx,.docm,.xlsx,.xlsm,.json,.yaml,.yml,.xml,.wsdl,.md,.txt" (change)="read($any($event.target).files?.[0]); file.value = ''" />
        @if (problem()) { <p class="bad" role="alert">{{ problem() }}</p> }
        <div class="other">
          <button class="chip" [disabled]="!!reading()" (click)="sample()">Try a sample document</button>
        </div>
        <p class="note">Your own backend reads the document and deletes it afterwards. No outside AI service sees it.</p>
      } @else {
        <p>The request and the response are built separately. Fill in both, or start with one and add the other later.</p>
        <app-pair-form />
      }
    </div>
  `,
  styles: `
    :host { flex: 1; overflow-y: auto; display: grid; padding: 1rem 1.25rem 3rem; } .inner { width: 100%; max-width: 56rem; margin: auto; }
    h2 { font-size: 1.75rem; font-weight: 620; font-stretch: 112%; letter-spacing: -.02em; line-height: 1.15; margin: 0; }
    .inner > p { color: var(--soft); font-size: 1.0625rem; margin: .625rem 0 1.5rem; max-width: 60ch; }
    .seg { margin-top: 1.25rem; }
    .drop { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .25rem; width: 100%; min-height: 17rem; padding: 2rem 1rem; border-radius: 1.375rem; border: 2px dashed var(--line); background: var(--side); text-align: center; }
    .drop:hover:not(:disabled), .drop.over { border-color: var(--source); background: var(--hover); } .drop:disabled { opacity: 1; cursor: progress; }
    .drop app-icon { width: 2.5rem; height: 2.5rem; color: var(--source); margin-bottom: .75rem; } .drop b { font-size: 1.1875rem; font-weight: 600; overflow-wrap: anywhere; } .drop span { color: var(--muted); }
    .wire { width: 7.5rem; height: 2.5rem; fill: none; stroke: var(--source); stroke-width: 3; stroke-linecap: round; margin-bottom: .75rem; } .wire path { stroke-dasharray: .35 .65; animation: run 1.3s linear infinite; } @keyframes run { from { stroke-dashoffset: 1; } }
    @media (prefers-reduced-motion: reduce) { .wire path { animation: none; stroke-dasharray: none; } }
    .other { display: flex; align-items: center; gap: .5rem; margin-top: 1rem; flex-wrap: wrap; } .inner > .note { font-size: .875rem; margin: 1rem 0 0; color: var(--muted); } .inner > .bad { color: var(--bad); margin: 1rem 0 0; font-size: 1rem; }
  `,
})
export class Home {
  protected readonly store = inject(Store);
  protected readonly paste = signal(false);
  protected readonly over = signal(false);
  protected readonly reading = signal('');
  /** Percent sent while a large document is on its way; null while it is being read. */
  protected readonly sent = signal<number | null>(null);
  protected readonly problem = signal('');

  protected drop(event: DragEvent) {
    event.preventDefault();
    this.over.set(false);
    void this.read(event.dataTransfer?.files[0]);
  }
  protected async sample() {
    const response = await fetch('sample-partner.pdf');
    if (response.ok) await this.read(new File([await response.blob()], 'demo-power.pdf'));
  }
  protected async read(file?: File) {
    if (!file || this.reading()) return;
    this.problem.set('');
    if (file.size > 10_000_000) return this.problem.set('That file is larger than 10 MB. Upload only the API sections.');
    this.sent.set(null);
    this.reading.set(file.name);
    try {
      await this.store.upload(file, (percent) => this.sent.set(percent));
    } catch (error) {
      this.problem.set((error as Error).message);
    } finally {
      this.reading.set('');
    }
  }
}
