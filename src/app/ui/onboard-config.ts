import { Component, computed, inject, input, model, output, signal, viewChild } from '@angular/core';
import { Json } from '../core/models';
import { object } from '../core/text';
import { Works } from '../core/works';
import { Dialog } from './dialog';
import { Icon } from './icon';
import { JsonView } from './json';

/** Request and response of an API as one JSON, the way it is configured: address, method, headers, both templates and their samples. */
@Component({
  selector: 'app-onboard-config',
  imports: [Dialog, Icon, JsonView],
  template: `
    <app-dialog [heading]="heading()" width="58rem" (closed)="leave()">
      <div class="bar">
        <span class="state" role="status" [class]="value() ? 'good' : 'bad'">{{ value() ? 'Valid JSON' : 'Not valid yet' }}</span><span class="grow"></span>
        <button type="button" class="btn plain" [disabled]="!value()" (click)="view().format()">Format</button>
        <button type="button" class="btn plain" (click)="copy()"><app-icon [name]="copied() ? 'check' : 'copy'" />{{ copied() ? 'Copied' : 'Copy' }}</button>
      </div>
      <app-json [value]="now" [begin]="draft()" [editable]="true" height="calc(100dvh - 17rem)" label="Request and response as JSON" (typed)="draft.set($event)" />
      @if (fault()) { <p class="fault" role="alert">{{ fault() }}</p> }
      <ng-container foot>
        <button type="button" class="btn" (click)="cancel()">Cancel</button>
        <button type="button" class="btn main save" [disabled]="!value() || !changed() || saving()" (click)="save()">@if (saving()) { <span class="spin"></span>Saving } @else { Save }</button>
      </ng-container>
    </app-dialog>
  `,
  styles: `.bar { display: flex; align-items: center; gap: .5rem; } .bar .btn { min-height: 2rem; } app-json { min-height: 14rem; } .fault { color: var(--bad); }`,
})
export class OnboardConfig {
  private readonly works = inject(Works);
  readonly id = input.required<string>();
  readonly heading = input.required<string>();
  /** What someone typed and neither saved nor cancelled. It is there again when the window is opened once more. */
  readonly draft = model<string | null>(null);
  readonly closed = output<void>();
  readonly saved = output<string[]>();
  protected readonly view = viewChild.required(JsonView);
  /** As it was when the window was opened. */
  protected now: Json = {};
  protected readonly text = computed(() => this.draft() ?? JSON.stringify(this.now, null, 2));
  protected readonly value = computed(() => (this.text().trim() ? object(this.text()) : null));
  protected readonly changed = computed(() => JSON.stringify(this.value()) !== JSON.stringify(this.now));
  protected readonly saving = signal(false);
  protected readonly fault = signal('');
  protected readonly copied = signal(false);

  private work() {
    return this.works.all().find((w) => w.id === this.id());
  }
  ngOnInit() {
    const work = this.work();
    if (work) this.now = this.works.raw(work);
  }
  protected leave() {
    if (!this.changed()) this.draft.set(null);
    this.closed.emit();
  }
  protected cancel() {
    this.draft.set(null);
    this.closed.emit();
  }
  protected async save() {
    const work = this.work();
    if (!work || !this.value()) return;
    this.saving.set(true);
    this.fault.set('');
    const { fixed, failed } = await this.works.rewrite(work, this.value()!);
    this.saving.set(false);
    if (failed) return this.fault.set('It could not be saved, because the templates could not be read. What you typed is still here.');
    this.draft.set(null);
    this.saved.emit(fixed);
  }
  protected async copy() {
    await navigator.clipboard?.writeText(this.text()).catch(() => undefined);
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1500);
  }
}
