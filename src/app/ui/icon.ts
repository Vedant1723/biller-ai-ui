import { Component, input } from '@angular/core';

const PATHS = {
  plus: 'M12 5v14M5 12h14',
  send: 'M12 19V5M5.5 11.5 12 5l6.5 6.5',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  download: 'M12 4v11m-5-4.5 5 5 5-5M5 20h14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5',
  play: 'M8 5.5v13l10.5-6.5z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  panel: 'M4 5h16v14H4zM14 5v14',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M18.4 5.6l-1.1 1.1M6.7 17.3l-1.1 1.1',
  moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z',
  unlink: 'M9 12H7a3 3 0 0 1 0-6h3M15 12h2a3 3 0 0 1 0 6h-3M5 19 19 5',
  rule: 'M6 5v14M6 9h6a4 4 0 0 1 4 4v6M13 16l3 3 3-3',
  chevron: 'm7 10 5 5 5-5',
  upload: 'M12 16V5m-5 4.5 5-5 5 5M5 20h14',
  file: 'M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h5',
  back: 'm14 6-6 6 6 6',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  learn: 'M4 19V9M10 19V5M16 19v-7M21 19H3',
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zm4.75 11.25L20 20',
  clock: 'M12 7v5l3 2M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z',
  alert: 'M12 8v5M12 16.5v.01M12 3.5 2.8 19.5h18.4z',
  right: 'M5 12h14m-5-5 5 5-5 5',
  tidy: 'M4 6h16M8 10h12M8 14h9M4 18h16',
  ask: 'M4 5h16v11H11l-5 4v-4H4zM8 9.5h8M8 12.5h5',
  biller: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4M8 17h6a4 4 0 0 0 0-8h-4a4 4 0 0 1-2-7',
  pass: 'M3 12h18m-5-5 5 5-5 5M9 5v4M9 15v4',
  template: 'M5 4h14v16H5zM5 9h14M10 9v11',
  transform: 'M4 8h13l-3.5-3.5M20 16H7l3.5 3.5',
  exit: 'M10 4H5v16h5M9 12h11m-4.5-4.5L20 12l-4.5 4.5',
  history: 'M4.5 12a7.5 7.5 0 1 0 2.5-5.6L4.5 8.5M4.5 4v4.5H9M12 8v4.5l3 1.8',
};
export type IconName = keyof typeof PATHS;

@Component({
  selector: 'app-icon',
  template: `<svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="path()" /></svg>`,
  styles: `
    :host { display: inline-flex; flex: none; width: 1.125rem; height: 1.125rem; }
    svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  protected path() {
    return PATHS[this.name()];
  }
}
