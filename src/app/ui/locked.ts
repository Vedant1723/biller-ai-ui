import { Component, inject } from '@angular/core';
import { Desk } from '../core/desk';
import { Icon } from './icon';

/** Where saving is switched off, this is said before anybody fills something in, and not after pressing the button. */
@Component({
  selector: 'app-locked',
  imports: [Icon],
  template: `@if (desk.locked()) { <div class="say warn"><app-icon name="info" /><p>{{ LOCKED }} <ng-content /></p></div> }`,
  styles: ':host { display: contents; }',
})
export class Locked {
  protected readonly desk = inject(Desk);
  protected readonly LOCKED = LOCKED;
}

export const LOCKED = 'Saving is switched off in this environment. The setting ESB_ALLOW_WRITES switches it on.';
