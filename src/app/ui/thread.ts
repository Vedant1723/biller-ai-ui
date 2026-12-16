import { Component, computed, effect, ElementRef, inject, signal, untracked, viewChild } from '@angular/core';
import { Message } from '../core/models';
import { fieldLabel, sideNames } from '../core/payload';
import { Store } from '../core/store';
import { Code } from './code';
import { Icon } from './icon';
import { PayloadForm } from './payload-form';

@Component({
  selector: 'app-thread',
  imports: [Icon, PayloadForm, Code],
  template: `
    <div class="scroll" #scroll>
      <div class="column" role="log" aria-live="polite">
        @for (m of store.chat()!.messages; track m.id) {
          @if (m.role === 'user') {
            <div class="you">
              @if (m.payloads; as p) {
                <div class="sent">
                  <p>{{ m.text }}</p>
                  <button class="peek" [attr.aria-expanded]="open() === m.id" (click)="open.set(open() === m.id ? '' : m.id)">
                    <span class="s">{{ p.sourceFormat }}</span><app-icon name="right" /><span class="t">{{ p.targetFormat }}</span>
                    {{ p.direction === 'REQUEST' ? 'request' : 'response' }}<app-icon name="chevron" [style.rotate]="open() === m.id ? '180deg' : '0deg'" />
                  </button>
                  @if (open() === m.id) {
                    <div class="pair"><div><b class="s">{{ names(p.direction).source }}</b><app-code [text]="p.source" /></div><div><b class="t">{{ names(p.direction).target }}</b><app-code [text]="p.target" /></div></div>
                    <button class="quiet" (click)="store.form.set(p)"><app-icon name="edit" />Edit payloads</button>
                  }
                </div>
              } @else {
                <p class="bubble">{{ m.text }}</p>
              }
            </div>
          } @else {
            <div class="agent" [class]="m.kind">
              <p>{{ m.text }}</p>
              @if (m.kind === 'help') {
                <ul>@for (h of help; track h) { <li><button (click)="fill(h)">{{ h }}</button></li> }</ul>
              }
              @if (m.detail) { <div class="detail"><app-code [text]="m.detail" /></div> }
              <div class="acts">
                @if (m.kind === 'version') {
                  <button class="chip" (click)="show(m, 'template')">Version {{ m.version }}</button>
                  @if (latest(m)) {
                    @if (store.unmapped().length) { <button class="chip strong" (click)="store.show('mapping')">Review suggestions</button> }
                    <button class="chip" [disabled]="!!store.busy()" (click)="run()"><app-icon name="play" />Test it</button>
                  }
                }
                @if (m.kind === 'test' && latest(m)) {
                  @if (store.unmapped().length) { <button class="chip strong" (click)="store.show('mapping')">Review suggestions</button> }
                  <button class="chip" (click)="store.show('test')">{{ m.passed ? 'See result' : 'See what failed' }}</button>
                  @if (m.passed && !store.version()?.approved && !store.unmapped().length) { <button class="chip strong" (click)="store.approving.set(true)"><app-icon name="check" />Approve</button> }
                }
                @if (m.kind === 'error' && m.payloads && latest(m)) { <button class="chip" (click)="store.form.set(m.payloads)"><app-icon name="edit" />Edit payloads</button> }
              </div>
            </div>
          }
        }
        @if (store.busy(); as label) {
          <div class="agent thinking" role="status">
            <svg viewBox="0 0 56 20" aria-hidden="true"><path pathLength="1" d="M4 5h10c14 0 12 10 26 10h12" /></svg>{{ label }}
          </div>
        }
      </div>
    </div>

    <div class="dock">
      @if (store.form() || !store.version()) {
        @if (store.form() || !store.busy()) { <app-payload-form (submitted)="store.submit($event)" /> }
      } @else {
        @if (!text() && !store.busy()) {
          <div class="ideas">@for (idea of ideas(); track $index) { <button (click)="store.send(idea)">{{ idea }}</button> }</div>
        }
        <form class="composer" (submit)="$event.preventDefault(); send()">
          <button type="button" class="icon" title="Change samples, headers and other options" aria-label="Change samples and options" (click)="store.form.set(store.version()!.payloads)"><app-icon name="edit" /></button>
          <textarea #box rows="1" aria-label="Tell the agent what to change" placeholder="Ask for a change, or type help" [value]="text()" (input)="text.set(box.value); grow()" (keydown)="key($event)"></textarea>
          <button class="send" aria-label="Send" [disabled]="!text().trim() || !!store.busy()"><app-icon name="send" /></button>
        </form>
        <p class="fine">Follows specific instructions, not open questions. Always test before you approve.</p>
      }
    </div>
  `,
  styles: `
    :host { display: flex; flex-direction: column; min-height: 0; height: 100%; }
    .scroll { flex: 1; overflow-y: auto; min-height: 0; }
    .column, .dock > * { max-width: 46rem; margin-inline: auto; }
    .column { padding: 1.5rem 1.25rem 2rem; display: flex; flex-direction: column; gap: 1.5rem; }
    .you { display: flex; justify-content: flex-end; }
    .bubble, .sent { margin: 0; max-width: 85%; background: var(--active); border-radius: 1.25rem 1.25rem .375rem 1.25rem; padding: .625rem 1rem; white-space: pre-wrap; overflow-wrap: anywhere; }
    .sent > p { margin: 0 0 .25rem; } .sent { white-space: normal; min-width: 0; }
    .peek { display: inline-flex; align-items: center; gap: .375rem; color: var(--soft); font-size: .875rem; padding: .125rem 0; }
    .peek app-icon { width: .9375rem; height: .9375rem; } .s { color: var(--source); font-weight: 650; } .t { color: var(--target); font-weight: 650; }
    .pair { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; margin: .5rem 0; } .pair > div { min-width: 0; }
    .pair app-code { background: var(--paper); border-radius: .625rem; overflow: auto; max-height: 18rem; }
    .agent > p { margin: 0; line-height: 1.6; white-space: pre-line; overflow-wrap: anywhere; }
    .agent.error > p { color: var(--bad); }
    .detail { margin-top: .75rem; border-radius: .875rem; background: var(--side); max-height: 20rem; overflow: auto; }
    ul { list-style: none; padding: 0; margin: .5rem 0 0; display: grid; gap: .25rem; justify-items: start; }
    li button { font: var(--code); padding: .3125rem .625rem; border-radius: .5rem; background: var(--side); text-align: left; } li button:hover { background: var(--active); }
    .acts { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .75rem; } .acts:empty { display: none; }
    .thinking { display: flex; align-items: center; gap: .75rem; color: var(--soft); }
    .thinking svg { width: 3.5rem; height: 1.25rem; fill: none; stroke: var(--source); stroke-width: 2.5; stroke-linecap: round; }
    .thinking path { stroke-dasharray: .4 .6; animation: run 1.3s linear infinite; }
    @keyframes run { from { stroke-dashoffset: 1; } }
    @media (prefers-reduced-motion: reduce) { .thinking path { animation: none; stroke-dasharray: none; } }
    .dock { padding: 0 1.25rem .75rem; max-height: 85%; overflow-y: auto; flex: none; }
    .ideas { display: flex; gap: .5rem; overflow-x: auto; padding-bottom: .625rem; scrollbar-width: none; }
    .ideas button { flex: none; border: 1px solid var(--line); border-radius: 1rem; padding: .3125rem .75rem; font-size: .875rem; color: var(--soft); } .ideas button:hover { background: var(--hover); color: var(--ink); }
    .composer { display: flex; align-items: flex-end; gap: .375rem; padding: .5rem; border: 1px solid var(--line); border-radius: 1.625rem; background: var(--paper); box-shadow: var(--lift); }
    .composer:focus-within { border-color: var(--muted); }
    .composer textarea { flex: 1; border: 0; background: transparent; resize: none; outline: none; padding: .4375rem .25rem; max-height: 10rem; line-height: 1.5; }
    .composer .icon { border-radius: 50%; width: 2.25rem; height: 2.25rem; }
    .send { display: grid; place-items: center; width: 2.25rem; height: 2.25rem; border-radius: 50%; background: var(--ink); color: var(--paper); flex: none; } .send:disabled { background: var(--line); color: var(--muted); }
    .fine { text-align: center; color: var(--muted); font-size: .8125rem; margin: .5rem auto 0; }
    @media (max-width: 640px) { .pair { grid-template-columns: 1fr; max-height: none; } .fine { display: none; } }
  `,
})
export class Thread {
  protected readonly store = inject(Store);
  protected readonly text = signal('');
  protected readonly open = signal('');
  private readonly scroll = viewChild.required<ElementRef<HTMLElement>>('scroll');
  private readonly box = viewChild<ElementRef<HTMLTextAreaElement>>('box');

  constructor() {
    effect(() => {
      this.store.chat()?.messages.length;
      this.store.busy();
      this.store.form();
      untracked(() => requestAnimationFrame(() => (this.scroll().nativeElement.scrollTop = this.scroll().nativeElement.scrollHeight)));
    });
  }

  /** Suggestions use this payload's own field names, so each one can be sent as it is. */
  protected readonly ideas = computed(() => {
    const version = this.store.version();
    if (!version) return [];
    const name = (f: string) => fieldLabel(f).split('.').pop()!;
    const unique = version.sourceFields.filter((f) => !f.startsWith('@') && !f.startsWith('headers.') && !/\.\d/.test(f) && version.sourceFields.filter((o) => name(o) === name(f)).length === 1);
    const used = new Set(version.rules.validations.map((r) => r.field));
    const free = unique.filter((f) => !used.has(f));
    const amount = free.find((f) => /amount|total|price/i.test(name(f)));
    const ideas: string[] = [];
    if (free[0]) ideas.push(`require ${name(free[0])}`);
    if (amount) ideas.push(`${name(amount)} must be at least 1`);
    return ideas;
  });
  protected readonly help = [
    'set channel to USSD',
    'require transactionId',
    'amount must be at least 1',
    'currency must be one of KES, RWF',
    'set message to Success when status is 200, otherwise Failed',
    'keep only items where amount >= 100',
    'remove rules on amount',
    'test it',
    'undo',
  ];

  protected readonly names = sideNames;
  protected latest(message: Message) {
    const version = this.store.version()?.number;
    return message.id === this.store.chat()!.messages.filter((m) => m.role === 'agent').at(-1)?.id && (message.version === undefined || message.version === version);
  }
  protected show(message: Message, tab: 'template') {
    this.store.select(message.version!);
    this.store.show(tab);
  }
  protected run() {
    void this.store.test();
  }
  protected fill(text: string) {
    this.text.set(text);
    setTimeout(() => this.box()?.nativeElement.focus());
  }
  protected grow() {
    const box = this.box()!.nativeElement;
    box.style.height = 'auto';
    box.style.height = box.scrollHeight + 'px';
  }
  protected key(event: KeyboardEvent) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    this.send();
  }
  protected send() {
    const text = this.text();
    if (!text.trim() || this.store.busy()) return;
    this.text.set('');
    const box = this.box()?.nativeElement;
    if (box) box.style.height = 'auto';
    void this.store.send(text);
  }
}
