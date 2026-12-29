import { Component, DOCUMENT, ElementRef, inject, input, OnDestroy, OnInit, output } from '@angular/core';

/** A large window over the page, for work that needs room. What is said meanwhile stays in sight above it, so it is no modal <dialog>. */
@Component({
  selector: 'app-popup',
  template: `
    <section role="dialog" aria-modal="true" tabindex="-1" [attr.aria-label]="heading()">
      <header><h2>{{ heading() }}</h2><ng-content select="[views]" /><span class="grow"></span><ng-content select="[tools]" /></header>
      <div class="acts"><ng-content select="[acts]" /></div>
      <div class="content"><ng-content /></div>
    </section>
  `,
  styles: `
    :host { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 1.25rem; background: var(--shade); animation: dim var(--quick); } @keyframes dim { from { opacity: 0; } }
    section { display: flex; flex-direction: column; width: 100%; max-width: 108rem; height: 100%; border-radius: var(--round); background: var(--paper); box-shadow: var(--float); overflow: hidden; outline: none; }
    header { flex: none; display: flex; align-items: center; gap: .5rem 1.25rem; min-height: 3.25rem; padding: 0 1rem; background: var(--card); } h2 { font-size: 1.1875rem; white-space: nowrap; }
    .acts { flex: none; display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; padding: .5rem 1rem; background: var(--card); border-bottom: 1px solid var(--line); } .content { flex: 1; min-height: 0; overflow: auto; padding: .75rem 1rem 1rem; }
    @media (max-width: 720px) { :host { padding: 0; } section { border-radius: 0; } header { flex-wrap: wrap; padding: .5rem .75rem 0; } .acts, .content { padding-inline: .75rem; } }
  `,
  // On the window, so that whatever is open inside it hears Escape first.
  host: { '(window:keydown.escape)': 'escape($event)' },
})
export class Popup implements OnInit, OnDestroy {
  readonly heading = input.required<string>();
  /** Escape was pressed, and nothing inside it used that. */
  readonly escaped = output<void>();
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly document = inject(DOCUMENT);
  private before: Element | null = null;
  private readonly behind: Element[] = [];

  ngOnInit() {
    this.before = this.document.activeElement;
    // What lies behind it can neither be clicked nor reached with the keyboard.
    for (let node: Element | null = this.host.nativeElement; node && node !== this.document.body; node = node.parentElement)
      for (const other of node.parentElement?.children ?? []) if (other !== node && !other.matches('.toast, script, style') && !other.hasAttribute('inert')) this.behind.push(other);
    for (const node of this.behind) node.setAttribute('inert', '');
    this.document.documentElement.style.overflow = 'hidden';
    setTimeout(() => this.host.nativeElement.contains(this.document.activeElement) || this.host.nativeElement.querySelector<HTMLElement>('section')?.focus());
  }
  ngOnDestroy() {
    for (const node of this.behind) node.removeAttribute('inert');
    this.document.documentElement.style.overflow = '';
    (this.before as HTMLElement | null)?.focus?.();
  }
  protected escape(event: Event) {
    if (!event.defaultPrevented && !this.document.querySelector('dialog[open]')) this.escaped.emit();
  }
}
