import { Component, computed, inject, output, signal } from '@angular/core';
import { ContractKind, Conversation } from '../core/models';
import { sideOf } from '../core/payload';
import { Store } from '../core/store';
import { Icon } from './icon';

@Component({
  selector: 'app-sidebar',
  imports: [Icon],
  template: `
    <div class="brand">
      <span>Transformations</span>
      <button class="icon only-small" aria-label="Close chat list" (click)="closed.emit()"><app-icon name="close" /></button>
    </div>
    <button class="new" (click)="store.newChat(); closed.emit()"><app-icon name="plus" />New transformation</button>
    <div class="pages">
      <button [class.on]="here('presets')" (click)="store.go('presets'); closed.emit()"><app-icon name="book" />Standard APIs</button>
      <button [class.on]="here('learning')" (click)="store.go('learning'); closed.emit()"><app-icon name="learn" />What it has learned</button>
    </div>

    @if (all().length > 1) {
      <div class="find">
        <input type="search" placeholder="Search transformations" aria-label="Search transformations" [value]="query()" (input)="query.set($any($event.target).value)" />
        <div class="cats" role="group" aria-label="Show">
          @for (c of categories(); track c.kind) {
            <button [class.on]="category() === c.kind" [attr.aria-pressed]="category() === c.kind" (click)="category.set(c.kind)">{{ c.name }} <span>{{ c.count }}</span></button>
          }
        </div>
      </div>
    }

    <nav aria-label="Saved chats">
      @if (store.partners().length) {
        <h2>Partners</h2>
        @for (p of store.partners(); track p.id) {
          <div class="row" [class.on]="p.id === store.partnerId()"><button class="open" [title]="p.partner" (click)="store.go('partner', p.id); closed.emit()"><span class="title">{{ p.partner }}</span></button></div>
        }
      }
      @for (group of groups(); track group.name) {
        <h2>{{ group.name }}</h2>
        @for (chat of group.chats; track chat.id) {
          <div class="row" [class.on]="active(chat)">
            @if (renaming() === chat.id) {
              <input #name [value]="chat.title" aria-label="Chat name" maxlength="80" (keydown.enter)="rename(chat.id, name.value)" (keydown.escape)="renaming.set('')" (blur)="rename(chat.id, name.value)" />
            } @else {
              <button class="open" [attr.aria-current]="active(chat) || null" (click)="store.open(chat.id); closed.emit()"><span class="title">{{ chat.title }}</span>@if (category() === 'all' && chat.contract && chat.contract.kind !== 'other') {<span class="tag">{{ chat.contract.kind === 'lookup' ? 'Lookup' : 'Payment' }}</span>}</button>
              <button class="icon small" [attr.aria-label]="'Rename ' + chat.title" (click)="renaming.set(chat.id)"><app-icon name="edit" /></button>
              <button class="icon small" [attr.aria-label]="'Delete ' + chat.title" (click)="remove(chat.id, chat.title)"><app-icon name="trash" /></button>
            }
          </div>
        }
      }
      @if (!store.partners().length && !groups().length) {
        <p class="none">{{ all().length ? 'No transformation matches. Try another word or show All.' : 'Your partners and transformations will be listed here.' }}</p>
      }
    </nav>

    <footer>
      @if (store.storageFull()) {
        <p class="full">This browser’s storage is full. Delete old chats to keep saving new ones.</p>
      }
      <p class="state" [class.off]="store.online() === false" [class.older]="store.online() && store.outdated()">
        <i></i>{{ store.online() === null ? 'Checking service' : store.online() ? (store.outdated() ? 'Older service version' : 'Service connected') : 'Service not reachable' }}
      </p>
      <div class="tools">
        @if (store.chats().length || store.partners().length) {
          <button class="quiet" (click)="clear()"><app-icon name="trash" />Clear all</button>
        }
      </div>
      <p class="note">Your work, including payloads, is saved in this browser.</p>
    </footer>
  `,
  styles: `
    :host { display: flex; flex-direction: column; height: 100%; padding: .75rem; background: var(--paper); border-right: 1px solid var(--line); min-height: 0; }
    .brand { display: flex; align-items: center; gap: .625rem; padding: .375rem .5rem 1rem; font-weight: 650; letter-spacing: -.01em; }
    .brand .icon { margin-left: auto; }
    .new { display: flex; align-items: center; gap: .5rem; width: 100%; padding: .625rem .75rem; border-radius: .75rem; background: var(--paper); border: 1px solid var(--line); font-weight: 600; }
    .new:hover { border-color: var(--muted); }
    .pages { margin-top: .75rem; } .pages button { display: flex; align-items: center; gap: .625rem; width: 100%; padding: .4375rem .5rem; border-radius: .625rem; color: var(--soft); } .pages button:hover { background: var(--hover); } .pages .on { background: var(--active); color: var(--ink); }
    nav { flex: 1; overflow-y: auto; margin: 1rem -.25rem 0; padding: 0 .25rem; min-height: 0; }
    h2 { margin: .75rem .5rem .25rem; font-size: .8125rem; font-weight: 500; color: var(--muted); }
    .row { display: flex; align-items: center; border-radius: .625rem; padding-right: .25rem; }
    .row:hover, .row:focus-within { background: var(--hover); } .row.on { background: var(--active); }
    .open { flex: 1; min-width: 0; display: flex; align-items: center; text-align: left; padding: .5rem .5rem; white-space: nowrap; }
    .open .title { flex: 0 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; }
    .row .icon { opacity: 0; } .row:hover .icon, .row:focus-within .icon, .row.on .icon { opacity: 1; }
    @media (hover: none) { .row .icon { opacity: 1; } }
    .row input { flex: 1; min-width: 0; margin: .1875rem; padding: .3125rem .375rem; }
    .none, .note, .state, .full { margin: 0; padding: .375rem .5rem; color: var(--muted); font-size: .8125rem; line-height: 1.45; }
    .full { color: var(--bad); }
    footer { border-top: 1px solid var(--line); padding-top: .5rem; margin-top: .5rem; }
    .state { display: flex; align-items: center; gap: .5rem; color: var(--soft); }
    .state i { width: .5rem; height: .5rem; border-radius: 50%; background: var(--good); } .state.off i { background: var(--bad); } .state.older i { background: var(--warn); } .state.off { color: var(--bad); }
    .tools { display: flex; gap: .25rem; }
    .find { margin-top: .75rem; display: grid; gap: .5rem; } .find input { width: 100%; padding: .4375rem .625rem; }
    .cats { display: flex; flex-wrap: wrap; gap: .25rem; }
    .cats button { padding: .1875rem .5rem; border-radius: 999px; font-size: .8125rem; color: var(--soft); border: 1px solid var(--line); }
    .cats button span { color: var(--muted); } .cats button.on { background: var(--active); color: var(--ink); border-color: transparent; }
    .tag { flex: none; margin-left: .375rem; font-size: .6875rem; color: var(--muted); border: 1px solid var(--line); border-radius: .3125rem; padding: 0 .25rem; vertical-align: 1px; }
  `,
})
export class Sidebar {
  protected readonly store = inject(Store);
  readonly closed = output<void>();
  protected readonly renaming = signal('');
  protected readonly query = signal('');
  protected readonly category = signal<'all' | ContractKind>('all');

  /** One entry per transformation: a request and its response are opened on the request. */
  protected readonly all = computed(() =>
    this.store.chats().filter((c) => !c.partnerId).sort((a, b) => b.updated - a.updated)
      .filter((c, i, all) => !c.pairId || all.findIndex((o) => o.pairId === c.pairId) === i)
      .map((c) => this.store.chats().find((o) => c.pairId && o.pairId === c.pairId && sideOf(o) === 'request') ?? c),
  );
  protected readonly categories = computed(() => {
    const count = (kind: ContractKind) => this.all().filter((c) => (c.contract?.kind ?? 'other') === kind).length;
    return [
      { kind: 'all' as const, name: 'All', count: this.all().length },
      { kind: 'lookup' as const, name: 'Lookup', count: count('lookup') },
      { kind: 'payment' as const, name: 'Process transaction', count: count('payment') },
      { kind: 'other' as const, name: 'Other', count: count('other') },
    ].filter((c) => c.kind === 'all' || c.count);
  });

  protected readonly groups = computed(() => {
    const today = new Date().setHours(0, 0, 0, 0);
    const day = 86_400_000;
    const words = this.query().trim().toLowerCase().split(/\s+/).filter(Boolean);
    const category = this.category();
    const sorted = this.all()
      .filter((c) => category === 'all' || (c.contract?.kind ?? 'other') === category)
      .filter((c) => !words.length || words.every((w) => this.haystack(c).includes(w)));
    return [
      { name: 'Today', chats: sorted.filter((c) => c.updated >= today) },
      { name: 'Previous 7 days', chats: sorted.filter((c) => c.updated < today && c.updated >= today - 7 * day) },
      { name: 'Older', chats: sorted.filter((c) => c.updated < today - 7 * day) },
    ].filter((g) => g.chats.length);
  });

  /** Title, contract type, Sculpt flow and field names: what people remember a transformation by. */
  private haystack(chat: Conversation) {
    const v = chat.versions.find((x) => x.number === chat.current);
    return [chat.title, chat.contract?.label, chat.sculpt?.flowName, chat.sculpt?.tenantId, ...(v?.sourceFields ?? []), ...(v?.targetFields ?? [])]
      .filter(Boolean).join(' ').toLowerCase();
  }

  protected active(chat: Conversation) {
    const open = this.store.chat();
    return !!open && (open.id === chat.id || (!!chat.pairId && open.pairId === chat.pairId));
  }
  protected here(page: string) {
    return !this.store.activeId() && this.store.page() === page;
  }
  protected rename(id: string, title: string) {
    if (this.renaming() !== id) return;
    this.renaming.set('');
    this.store.rename(id, title);
  }
  protected remove(id: string, title: string) {
    if (confirm(`Delete “${title}”? This removes it from this browser and cannot be undone.`)) this.store.remove(id);
  }
  protected clear() {
    if (confirm('Delete every partner and chat saved in this browser? This cannot be undone. Approved mappings stay in the service.')) this.store.clear();
  }
}
