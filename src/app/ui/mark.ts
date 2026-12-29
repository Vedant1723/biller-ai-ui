import { Component, inject } from '@angular/core';
import { Brand } from '../core/brand';

/** The logo beside the name: the organisation's own, or ours. */
@Component({
  selector: 'app-mark',
  host: { '[class.own]': '!!brand.logo()' },
  template: `
    @if (brand.logo(); as logo) { <img [src]="logo" alt="" (error)="brand.logo.set('')" /> }
    @else if (brand.logo() === '') { <svg viewBox="0 0 32 32" aria-hidden="true"><path d="M3 11h20l-5.5-5.5" /><path class="in" d="M29 21H9l5.5 5.5" /></svg> }
  `,
  styles: `
    :host { --size: 1.75rem; display: inline-flex; align-items: center; min-height: var(--size); flex: none; }
    svg { width: var(--size); height: var(--size); fill: none; stroke: var(--ours); stroke-width: 3.25; stroke-linecap: round; stroke-linejoin: round; } .in { stroke: var(--theirs); }
    :host(.own) { --size: 2.25rem; } img { display: block; height: var(--size); max-width: calc(var(--size) * 5); object-fit: contain; }
    /* Most logos are made for a light ground. */
    :host-context([data-theme='dark']) img { box-sizing: content-box; padding: .1875rem .4375rem; border-radius: var(--round); background: #fff; }
  `,
})
export class Mark {
  protected readonly brand = inject(Brand);
}
