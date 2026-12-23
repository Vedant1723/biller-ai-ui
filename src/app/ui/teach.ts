import { Component, computed, inject, input, signal } from '@angular/core';
import { Api } from '../core/api';
import { Desk } from '../core/desk';
import { Worth } from '../core/models';
import { Nav } from '../core/nav';
import { Icon } from './icon';

/** The live templates were not read yet, or by a version that learned less from them. One click puts that right. Otherwise there is nothing to see. */
@Component({
  selector: 'app-teach',
  imports: [Icon],
  host: { '[style.display]': "says() ? 'block' : 'none'" },
  template: `
    @if (says(); as s) {
      <div class="say"><app-icon name="book" /><p [attr.role]="found().running ? 'status' : null">{{ s[0] }}</p><button class="btn" [disabled]="busy()" (click)="go()">{{ s[1] }}</button></div>
    }
  `,
  styles: `
    .say { align-items: center; flex-wrap: wrap; padding-left: 1rem; } .say app-icon { margin: 0; } p { flex: 1 1 18rem; } .btn { background: var(--card); }
  `,
})
export class Teach {
  readonly found = input.required<Pick<Worth, 'read' | 'before' | 'running'>>();
  private readonly api = inject(Api);
  private readonly desk = inject(Desk);
  private readonly nav = inject(Nav);
  protected readonly busy = signal(false);
  protected readonly says = computed(() => {
    const f = this.found();
    if (f.running) return ['It is reading the live templates.', 'See how far it is'];
    if (!f.read) return ['It has not read the live templates yet. From them it learns what partners call our fields, and it finds what is wrong in them.', 'Read them now'];
    return f.before ? ['This version learns more from the live templates, and finds what is wrong in them. They were last read by an earlier one.', 'Read them again'] : null;
  });

  protected async go() {
    if (!this.found().running) {
      this.busy.set(true);
      const started = await this.desk.run('Starting', () => this.api.learn());
      this.busy.set(false);
      if (!started) return;
    }
    this.nav.go('knowledge', 'templates');
  }
}
