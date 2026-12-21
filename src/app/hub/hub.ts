import { afterRenderEffect, Component, computed, ElementRef, HostListener, inject, input, signal, viewChild } from '@angular/core';
import { Icon, IconName } from '../ui/icon';
import { AgentForm } from './agent-form';
import { Changes } from './changes';
import { show } from './fields';
import { agentOf, AGENTS, Answer, HistoryItem, Json, Kind, Turn } from './hub-models';
import { HubStore } from './hub-store';
import { RecordPanel } from './record-panel';
import { Stage } from './stage';

export type HubView = 'talk' | 'history' | Kind;

@Component({
  selector: 'app-hub',
  imports: [Stage, RecordPanel, AgentForm, Changes, Icon],
  template: `
    <section class="talk" aria-label="Conversation">
      <div class="scroll" #scroll>
        @for (v of [view()]; track v) {
        <div class="view">
        @if (view() === 'history') {
          <h1>Your changes</h1>
          @if (store.history(); as items) {
            @if (items.length) {
              <div class="filters" role="radiogroup" aria-label="Show changes by">
                <button role="radio" [attr.aria-checked]="!only()" (click)="only.set(null)">All <span>{{ items.length }}</span></button>
                @for (a of agents; track a.kind) {
                  @if (count(items, a.kind)) { <button role="radio" [class]="a.kind" [attr.aria-checked]="only() === a.kind" (click)="only.set(a.kind)">{{ a.name }} <span>{{ count(items, a.kind) }}</span></button> }
                }
              </div>
            }
            @for (h of shownHistory(); track h.id) {
              <article class="past" [class]="h.kind" [class.bad]="!h.ok">
                <div class="row"><b>{{ h.summary }}</b>@if (h.ok && h.params?.id) { <button class="chip small" [disabled]="!!store.busy()" (click)="reopen(h)">Open</button> }</div>
                <p><time [attr.datetime]="h.at" [title]="when(h)">{{ ago(h.at) }}</time>, {{ h.agent }}</p>
                @if (h.changes?.length) { <details><summary>{{ h.changes.length }} {{ h.changes.length === 1 ? 'value' : 'values' }}</summary><app-changes [changes]="h.changes" left="Before" /></details> }
              </article>
            } @empty { <p class="soft">You have not changed anything yet. Changes you save from any agent are listed here.</p> }
          } @else { <p class="thinking" role="status"><i></i>Loading your changes</p> }
        } @else {
          @if (store.status()?.simulated && !turns().length) { <p class="demo">Simulated data on this computer. Nothing reaches your organisation's systems.</p> }
          @if (agent(); as a) {
            <h1>{{ a.name }} agent</h1><p class="soft">{{ a.about }}.</p>
            <app-agent-form [kind]="a.kind" />
            @if (recentFor(a.kind).length) {
              <h2 class="label">Opened recently</h2>
              <div class="recent">@for (r of recentFor(a.kind); track $index) { <button [class]="r.kind" [disabled]="!!store.busy()" (click)="store.reopen(r)"><b>{{ r.title }}</b><span>{{ r.opco }}{{ r.params.tenantId && r.params.tenantId !== r.opco ? ', tenant ' + r.params.tenantId : '' }}, {{ ago(r.at) }}</span></button> }</div>
            }
          } @else if (!turns().length) {
            <h1>What do you need in {{ store.country() }}?</h1>
            <p class="soft">Ask in your own words, or pick a country on the globe.</p>
          }
          @if (store.problem()) { <p class="alert" role="alert">{{ store.problem() }} <button class="link" (click)="store.load()">Try again</button></p> }
          @if (store.status()?.missing?.length) {
            <details class="alert"><summary>{{ store.status()!.missing!.length }} {{ store.status()!.missing!.length === 1 ? 'address is' : 'addresses are' }} not set on the backend. Some requests will not work.</summary><ul>@for (m of store.status()!.missing; track m) { <li>{{ m }}</li> }</ul></details>
          }
          @if (!turns().length) {
            @if (!agent() && store.recent().length) {
              <h2 class="label">Pick up where you left off</h2>
              <div class="recent">@for (r of store.recent().slice(0, 4); track $index) { <button [class]="r.kind" [disabled]="!!store.busy()" (click)="store.reopen(r)"><app-icon [name]="icons[r.kind]" /><b>{{ r.title }}</b><span>{{ store.name(r.opco) }}, {{ ago(r.at) }}</span></button> }</div>
              <h2 class="label">Or try</h2>
            }
            <div class="ideas">@for (idea of ideas(); track $index) { <button [class]="toneOf(idea)" (click)="suggest(idea)"><app-icon [name]="icons[toneOf(idea) || 'biller']" />{{ idea }}</button> }</div>
            <p class="keys">Press <kbd>/</kbd> to ask from anywhere, <kbd>Esc</kbd> to close a record.</p>
          }
          @if (agent() && turns().length) { <h2 class="label">This session</h2> }
          @for (t of turns(); track t.id) {
            @if (t.you) { <p class="you">{{ t.you }}</p> }
            @if (t.answer; as a) {
              <article class="agent" [class]="tone(a)">
                <p class="reply" [attr.role]="a.kind === 'error' ? 'alert' : null">{{ a.reply }}</p>
                @switch (a.kind) {
                  @case ('trace') {
                    @if (a.findings?.length || a.problems?.length) {
                      <ul class="findings">
                        @for (f of a.findings; track f.text) { <li [class]="f.level"><app-icon name="alert" />{{ f.text }}</li> }
                        @for (p of a.problems; track p) { <li class="warn"><app-icon name="alert" />{{ p }}</li> }
                      </ul>
                    }
                    @if (path(a).length) {
                      <details class="path" [open]="path(a).length <= 10">
                        <summary>Payment path <span>{{ path(a).length }} {{ path(a).length === 1 ? 'API' : 'APIs' }}</span></summary>
                        <ol>
                          @for (p of path(a); track $index) {
                            <li [class.off]="p.off">
                              <b>{{ p.name }}</b>@if (p.off) { <em>disabled</em> }
                              <span class="url">{{ p.url }}</span>
                              <span class="links">
                                @if (p.passthrough) { <button class="link" [disabled]="!!store.busy()" (click)="store.view('passthrough', a.opco!, { id: p.passthrough.id, routeId: routeOf(a) }, p.passthrough.record)">Pass-through</button> }
                                @else if (p.missingPassthrough) { <span class="gap">Pass-through missing</span> }
                                @if (p.flow) { <button class="link" [disabled]="!!store.busy()" (click)="store.findTemplate(a.opco!, { id: p.flow })">Template {{ p.flow }}</button> }
                              </span>
                            </li>
                          }
                        </ol>
                      </details>
                    }
                    <div class="actions">
                      <button class="chip" (click)="store.view('biller', a.opco!, a.params!, a.biller!)">Open biller</button>
                      @if (a.route) { <button class="chip" (click)="store.view('route', a.opco!, { id: text(a.route['routeId']) }, a.route)">Open route</button> }
                    </div>
                  }
                  @case ('record') { <div class="actions"><button class="chip" (click)="store.view(a.agent!, a.opco!, a.params!, a.record!)">Open {{ noun(a.agent!) }}</button></div> }
                  @case ('list') {
                    <ul class="items">
                      @for (item of a.items; track $index) { <li><button (click)="choose(a, item)"><b>{{ label(a, item) }}</b><span>{{ detail(a, item) }}</span></button></li> }
                    </ul>
                  }
                  @case ('compare') { @if (a.changes?.length) { <app-changes [changes]="a.changes!" [left]="store.name(a.opcos![0])" [right]="store.name(a.opcos![1])" /> } }
                  @case ('question') {
                    @if (a.options?.length && !t.done) { <div class="actions">@for (o of a.options; track o) { <button class="chip" (click)="ask(o)">{{ o }}</button> }</div> }
                  }
                  @case ('draft') {
                    @if (a.draft!.action === 'update') {
                      <app-changes [changes]="a.draft!.changes" />
                      @for (w of a.draft!.warnings; track w) { <p class="warned"><app-icon name="alert" />{{ w }}</p> }
                      @if (!t.done) {
                        @if (failed()[t.id]) { <p class="alert" role="alert">{{ failed()[t.id] }}</p> }
                        @if (a.draft!.missing.length) { <p class="alert">{{ a.draft!.missing.join(' ') }}</p> }
                        <div class="actions">
                          <button class="primary" [disabled]="!!store.busy() || !store.status()?.writes || !!a.draft!.missing.length" (click)="confirm(t)">Save to {{ store.name(a.draft!.opco) }}</button>
                          <button class="chip" (click)="store.edit(a.draft!, a.record)">Edit first</button>
                          <button class="quiet" (click)="store.discard(t)">Discard</button>
                        </div>
                        @if (!store.status()?.writes) { <p class="soft">Changes are switched off in this environment.</p> }
                      }
                    } @else if (!t.done) { <div class="actions"><button class="chip" (click)="store.edit(a.draft!)">Open the form</button></div> }
                  }
                  @case ('saved') { @if (a.record) { <div class="actions"><button class="chip" (click)="store.view(a.agent!, a.opco!, a.params!, a.record!)">Open {{ noun(a.agent!) }}</button></div> } }
                  @case ('help') { <div class="ideas">@for (idea of ideas(); track $index) { <button [class]="toneOf(idea)" (click)="suggest(idea)"><app-icon [name]="icons[toneOf(idea) || 'biller']" />{{ idea }}</button> }</div> }
                }
              </article>
            }
          }
          @if (store.busy()) { <p class="thinking" role="status"><i></i>{{ store.busy() }}</p> }
        }
        </div>
        }
      </div>
      @if (view() !== 'history') {
        <form class="ask" (submit)="$event.preventDefault(); ask(box.value); box.value = ''">
          <select aria-label="Country" [value]="store.opco()" (change)="store.choose($any($event.target).value)">
            @for (o of store.opcos(); track o.code) { <option [value]="o.code" [selected]="o.code === store.opco()">{{ o.code }}</option> }
          </select>
          <input #box type="text" autocomplete="off" maxlength="2000" [placeholder]="'Fetch biller acme from ' + (store.country() || 'Tanzania')" aria-label="Ask the agents" />
          <button class="send" aria-label="Send" [disabled]="!!store.busy()"><app-icon name="send" /></button>
        </form>
      }
    </section>
    <aside class="context" [class.open]="!!store.panel()" [class.wide]="store.panel()?.kind === 'template'" aria-label="Details">
      <app-stage [paused]="!!store.panel()" />
      @if (store.panel()) { <app-record-panel /> }
    </aside>
  `,
  styles: `
    :host { display: grid; grid-template-columns: minmax(22rem, 1fr) minmax(24rem, 1.1fr); height: 100%; min-height: 0; position: relative; overflow: hidden; }
    .talk { grid-area: 1 / 1; display: flex; flex-direction: column; min-height: 0; background: var(--paper); }
    .context { grid-area: 1 / 2; position: relative; min-height: 0; min-width: 0; border-left: 1px solid var(--line); background: radial-gradient(120% 90% at 60% 45%, var(--glow) 0%, var(--rail) 70%); }
    .context app-stage { position: absolute; inset: 0; } .context.wide { grid-area: 1 / 1 / 2 / 3; z-index: 5; border-left: 0; } .context.wide app-record-panel { animation: none; }
    .context app-record-panel { position: absolute; inset: 0; z-index: 2; animation: dock .18s ease-out; } @keyframes dock { from { opacity: 0; translate: 1.5rem 0; } }
    .scroll { flex: 1; overflow-y: auto; min-height: 0; padding: 2.5rem 2rem 1rem; scrollbar-gutter: stable; }
    .view { max-width: 38rem; margin: 0 auto; animation: enter .18s ease-out; } @keyframes enter { from { opacity: 0; } }
    h1 { margin: 0; font-size: 1.75rem; font-weight: 620; font-stretch: 112%; letter-spacing: -.02em; line-height: 1.15; text-wrap: balance; }
    .soft { color: var(--soft); margin: .5rem 0 1.5rem; } .actions + .soft { margin-bottom: 0; }
    .label { margin: 2rem 0 .625rem; font-size: .8125rem; font-weight: 600; color: var(--muted); } .label + .ideas { margin-top: 0; }

    .ideas { display: grid; margin: 0; border-top: 1px solid var(--line); }
    .ideas button { --tone: var(--muted); display: flex; align-items: center; gap: .75rem; text-align: left; padding: .75rem .25rem; border-bottom: 1px solid var(--line); color: var(--soft); transition: color .15s; }
    .ideas button:hover { color: var(--ink); } .ideas app-icon { flex: none; width: 1.125rem; height: 1.125rem; color: var(--tone); }
    .recent { display: grid; border-top: 1px solid var(--line); }
    .recent button { --tone: var(--biller); display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: baseline; column-gap: .75rem; text-align: left; padding: .6875rem .25rem; border-bottom: 1px solid var(--line); transition: background .15s; }
    .recent button:hover { background: var(--side); } .recent app-icon { align-self: center; width: 1.125rem; height: 1.125rem; color: var(--tone); }
    .recent b { font-weight: 550; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .recent span { color: var(--muted); font-size: .8125rem; white-space: nowrap; }
    .recent button:not(:has(app-icon)) { grid-template-columns: minmax(0, 1fr) auto; } .recent button:not(:has(app-icon))::before { content: none; }
    :is(.ideas, .recent) button.biller, .past.biller { --tone: var(--biller); } :is(.ideas, .recent) button.route, .past.route { --tone: var(--route); } :is(.ideas, .recent) button.passthrough, .past.passthrough { --tone: var(--passthrough); } :is(.ideas, .recent) button.template, .past.template { --tone: var(--template); }
    .keys { margin: 1.5rem 0 0; color: var(--muted); font-size: .8125rem; } @media (hover: none) { .keys { display: none; } }
    kbd { font: inherit; font-weight: 600; padding: 0 .375rem; border-radius: .3125rem; border: 1px solid var(--line); color: var(--soft); }
    .demo { margin: 0 0 1.5rem; padding: .5rem .75rem; border-radius: .5rem; border: 1px solid var(--warn-line); color: var(--warn); font-size: .875rem; } app-agent-form + .demo { margin-top: 1rem; }

    .you { margin: 2rem 0 .75rem auto; width: fit-content; max-width: 85%; padding: .5rem .875rem; border-radius: .75rem .75rem .25rem .75rem; background: var(--active); overflow-wrap: anywhere; }
    .agent { --tone: var(--muted); margin: 0 0 1rem; padding-left: 1rem; border-left: 2px solid var(--tone); } .agent.biller { --tone: var(--biller); } .agent.route { --tone: var(--route); } .agent.passthrough { --tone: var(--passthrough); } .agent.template { --tone: var(--template); } .agent.error { --tone: var(--bad); }
    .reply { margin: 0; overflow-wrap: anywhere; line-height: 1.55; } .error .reply { color: var(--bad); } .agent app-changes { margin-top: .75rem; }
    .actions { display: flex; flex-wrap: wrap; gap: .5rem; margin-top: .75rem; }
    .path { margin-top: .75rem; } .path summary { cursor: pointer; font-weight: 600; font-size: .9375rem; } .path summary span { color: var(--muted); font-weight: 400; margin-left: .25rem; }
    .path ol { list-style: none; margin: .5rem 0 0; padding: 0; border-top: 1px solid var(--line); counter-reset: api; }
    .path li { display: grid; grid-template-columns: 1.5rem minmax(0, 1fr) auto; column-gap: .5rem; row-gap: .125rem; padding: .5rem 0; border-bottom: 1px solid var(--line); counter-increment: api; font-size: .9375rem; }
    .path li::before { content: counter(api); grid-row: span 2; color: var(--muted); font-size: .8125rem; padding-top: .125rem; } .path li b { font-weight: 550; } .path em { justify-self: end; font-style: normal; font-size: .75rem; color: var(--muted); }
    .path .url { grid-column: 2 / -1; color: var(--muted); font: var(--code); font-size: .8125rem; overflow-wrap: anywhere; } .path .links { grid-column: 2 / -1; display: flex; flex-wrap: wrap; gap: .25rem 1rem; }
    .path li.off b, .path li.off .url { opacity: .55; } .link { padding: 0; color: var(--source); font-size: .875rem; text-decoration: underline; text-underline-offset: .2em; text-decoration-color: color-mix(in srgb, currentColor 40%, transparent); } .link:hover { text-decoration-color: currentColor; } .gap { color: var(--warn); font-size: .875rem; }
    .findings { list-style: none; margin: .75rem 0 0; padding: 0; display: grid; gap: .375rem; font-size: .875rem; color: var(--soft); } .findings li, .warned { display: flex; gap: .5rem; } .findings app-icon, .warned app-icon { width: 1rem; height: 1rem; margin-top: .125rem; flex: none; color: var(--warn); } .findings .bad app-icon { color: var(--bad); } .findings .info app-icon { color: var(--muted); } .warned { margin: .5rem 0 0; font-size: .875rem; }
    .items { list-style: none; margin: .75rem 0 0; padding: 0; border-top: 1px solid var(--line); } .items button { width: 100%; text-align: left; padding: .5rem .25rem; border-bottom: 1px solid var(--line); } .items button:hover { background: var(--side); } .items b { display: block; font-weight: 550; overflow-wrap: anywhere; } .items span { color: var(--muted); font-size: .875rem; overflow-wrap: anywhere; }
    .alert { margin: .75rem 0; padding: .625rem .75rem; border-radius: .5rem; border: 1px solid var(--bad-line); background: var(--bad-soft); overflow-wrap: anywhere; } .alert summary { cursor: pointer; }
    .thinking { display: flex; align-items: center; gap: .625rem; color: var(--soft); } .thinking i { width: .625rem; height: .625rem; border-radius: 50%; background: var(--biller); animation: beat 1s ease-in-out infinite; } @keyframes beat { 50% { opacity: .25; scale: .7; } }

    .filters { display: flex; flex-wrap: wrap; gap: .375rem; margin: 1.5rem 0 .25rem; } .filters button { --tone: var(--ink); padding: .25rem .75rem; border-radius: 1rem; border: 1px solid var(--line); font-size: .875rem; color: var(--soft); } .filters button[aria-checked='true'] { background: var(--active); border-color: var(--tone); color: var(--ink); } .filters span { color: var(--muted); margin-left: .25rem; }
    .past { padding: .875rem 0 .875rem .875rem; border-bottom: 1px solid var(--line); border-left: 2px solid var(--tone, transparent); } .past p { margin: .25rem 0; color: var(--muted); font-size: .875rem; } .past.bad b { color: var(--bad); } .past summary { cursor: pointer; color: var(--soft); font-size: .875rem; }
    .past .row { display: flex; align-items: start; gap: .75rem; justify-content: space-between; } .past b { font-weight: 550; } .chip.small { padding: .125rem .625rem; font-size: .8125rem; flex: none; }

    .ask { display: flex; align-items: center; gap: .375rem; width: min(38rem, calc(100% - 2rem)); margin: .5rem auto 1.25rem; padding: .3125rem; border-radius: .875rem; background: var(--side); border: 1px solid var(--line); transition: border-color .15s; } .ask:focus-within { border-color: var(--soft); }
    .ask select { border: 0; background: var(--active); font-weight: 650; border-radius: .625rem; padding: .5rem; } .ask input { flex: 1; border: 0; background: none; outline: none; padding: .5rem; }
    .send { display: grid; place-items: center; width: 2.375rem; height: 2.375rem; flex: none; border-radius: .625rem; background: var(--ink); color: var(--rail); }
    @media (max-width: 860px) {
      :host { grid-template-columns: minmax(0, 1fr); grid-template-rows: minmax(10rem, 30dvh) minmax(0, 1fr); }
      .context { grid-area: 1 / 1; border-left: 0; border-bottom: 1px solid var(--line); } .talk { grid-area: 2 / 1; }
      .context.open { position: fixed; inset: 0; z-index: 20; } .scroll { padding: 1.25rem 1rem .5rem; } .ask { width: auto; margin: .25rem .75rem .75rem; } h1 { font-size: 1.375rem; }
    }
    @media (prefers-reduced-motion: reduce) { .context app-record-panel, .thinking i, .view { animation: none; } }
  `,
})
export class Hub {
  protected readonly store = inject(HubStore);
  readonly view = input<HubView>('talk');
  protected readonly failed = signal<Record<number, string>>({});
  protected readonly agent = computed(() => AGENTS.find((a) => a.kind === this.view()));
  /** Ask shows the whole conversation; an agent page shows only what was asked there. */
  protected readonly turns = computed(() => {
    const view = this.view();
    const all = this.store.turns();
    return view === 'talk' ? all : all.filter((t) => t.where === view);
  });
  private readonly box = viewChild<ElementRef<HTMLInputElement>>('box');
  private readonly scroll = viewChild<ElementRef<HTMLElement>>('scroll');

  /** On real systems the name is left open, marked by “…”, because we cannot guess which records exist. */
  protected readonly ideas = computed(() => {
    const name = this.store.country() || 'Tanzania';
    const code = this.store.opco().toLowerCase();
    const demo = (id: string) => (this.store.status()?.simulated ? `${id}-${code}` : '…');
    const other = this.store.opcos().find((o) => o.code !== this.store.opco() && ['UG', 'KE'].includes(o.code))?.name ?? 'Uganda';
    const all: Record<string, string[]> = {
      talk: [`Show biller ${demo('demo-power')} in ${name}`, `Show biller categories in ${name}`, `Change response timeout to 20 seconds on route ${demo('demo-power')} in ${name}`],
      biller: [`Show biller ${demo('demo-power')} in ${name}`, `Copy biller ${demo('demo-power')} from ${name} to ${other}`],
      route: [`Show route ${demo('demo-power')} in ${name}`, `Disable route ${demo('demo-power')} in ${name}`],
      passthrough: [`Show pass-throughs on route ${demo('demo-power')} in ${name}`],
      template: [`Find templates in ${name}`],
    };
    return all[this.view()] ?? all['talk'];
  });

  constructor() {
    afterRenderEffect(() => {
      this.store.turns();
      this.store.busy();
      const box = this.scroll()?.nativeElement;
      if (box && this.view() !== 'history' && this.store.turns().length) box.scrollTo({ top: box.scrollHeight, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    });
  }

  protected readonly agents = AGENTS;
  protected readonly icons: Record<Kind, IconName> = { biller: 'biller', route: 'route', passthrough: 'pass', template: 'template' };
  protected readonly only = signal<Kind | null>(null);
  protected readonly shownHistory = computed(() => (this.store.history() ?? []).filter((h) => !this.only() || h.kind === this.only()));
  protected count(items: HistoryItem[], kind: Kind) {
    return items.filter((h) => h.kind === kind).length;
  }
  protected recentFor(kind: Kind) {
    return this.store.recent().filter((r) => r.kind === kind).slice(0, 6);
  }
  protected toneOf(idea: string): Kind | '' {
    return /\btemplate\b/i.test(idea) ? 'template' : /\bpass-?throughs?\b/i.test(idea) ? 'passthrough' : /\broute\b/i.test(idea) ? 'route' : /\b(biller|categor)/i.test(idea) ? 'biller' : '';
  }
  protected reopen(h: HistoryItem) {
    void this.store.reopen({ kind: h.kind, opco: h.opco, params: h.params });
  }
  /** “5 min ago”; the exact time is in the tooltip. */
  protected ago(at: string | number) {
    const minutes = Math.round((Date.now() - new Date(at).getTime()) / 60000);
    if (minutes < 1) return 'just now';
    if (minutes < 60) return `${minutes} min ago`;
    if (minutes < 1440) return `${Math.round(minutes / 60)} h ago`;
    return new Date(at).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
  }

  /** “/” or Ctrl+K puts the cursor in the ask box from anywhere on this page. */
  @HostListener('document:keydown', ['$event'])
  protected keys(event: KeyboardEvent) {
    const typing = event.target instanceof HTMLElement && (event.target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(event.target.tagName));
    if ((event.key === '/' && !typing) || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k')) {
      const box = this.box()?.nativeElement;
      if (!box) return;
      event.preventDefault();
      box.focus();
    }
  }

  /** A biller's APIs in order, each with what it goes through, readable without the graph. */
  protected path(a: Answer) {
    const passthroughs = new Map((a.passthroughs ?? []).map((p) => [show(p['id']), p]));
    const rows = ((a.biller?.['apiMappings'] as Json[] | undefined) ?? []).filter((m) => m && typeof m === 'object');
    return [...rows]
      .sort((x, y) => Number(x['seq'] ?? 0) - Number(y['seq'] ?? 0))
      .map((m) => {
        const id = show(m['passthroughId']);
        const found = id ? passthroughs.get(id) : undefined;
        return {
          name: show(m['apiName']) || 'API', url: show(m['url']), off: show(m['status']) === 'DISABLED', flow: show(m['partnerFlowName']),
          passthrough: found ? { id, record: found } : null, missingPassthrough: !!id && !found,
        };
      });
  }
  protected routeOf(a: Answer) {
    return show(a.route?.['routeId'] ?? a.biller?.['routeId'] ?? '');
  }

  protected readonly noun = (kind: Kind) => agentOf(kind).noun;
  protected readonly text = show;
  protected tone(a: Answer) {
    return a.kind === 'error' ? 'error' : (a.agent ?? '');
  }
  protected suggest(idea: string) {
    const gap = idea.indexOf('…');
    if (gap < 0) return this.ask(idea);
    const box = this.box()!.nativeElement;
    box.value = idea;
    box.focus();
    box.setSelectionRange(gap, gap + 1);
  }
  protected ask(text: string) {
    void this.store.ask(text);
  }
  protected async confirm(turn: Turn) {
    const problem = await this.store.confirm(turn.answer!.draft!);
    this.failed.update((all) => ({ ...all, [turn.id]: problem }));
  }
  protected label(a: Answer, item: Json) {
    if (a.of === 'template') return show(item['flowName']);
    return show(item['name'] ?? item['categoryName'] ?? item['code'] ?? item['id']);
  }
  protected detail(a: Answer, item: Json) {
    if (a.of === 'passthrough') return [item['method'], item['apiUrl'] ?? item['api_url']].filter(Boolean).map(show).join(' ');
    if (a.of === 'template') return [item['tenantId'] !== a.opco ? `tenant ${show(item['tenantId'])}` : '', item['hasRequest'] ? 'request' : '', item['hasResponse'] ? 'response' : '', item['status'] === 'DISABLED' ? 'disabled' : ''].filter(Boolean).join(', ');
    return show(item['code'] ?? item['categoryCode']);
  }
  protected choose(a: Answer, item: Json) {
    if (a.of === 'category') return this.ask(`list billers in category "${show(item['code'] ?? item['categoryCode'] ?? item['name'])}" in ${a.opco}`);
    if (a.of === 'biller') return void this.store.open('biller', a.opco!, { id: show(item['code']) });
    if (a.of === 'template') return void this.store.findTemplate(a.opco!, { id: show(item['flowName']), ...(item['tenantId'] && item['tenantId'] !== a.opco ? { tenantId: show(item['tenantId']) } : {}) });
    this.store.view('passthrough', a.opco!, { id: show(item['id']), routeId: a.routeId }, item);
  }
  protected when(h: HistoryItem) {
    return new Date(h.at).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
  }
}
