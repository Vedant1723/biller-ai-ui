import { Component, input } from '@angular/core';

const PATHS = {
  search: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zm4.75 11.25L20 20',
  plus: 'M12 5v14M5 12h14',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  close: 'M6 6l12 12M18 6 6 18',
  copy: 'M9 9h10v11H9zM5 15V4h10',
  download: 'M12 4v11m-5-4.5 5 5 5-5M5 20h14',
  upload: 'M12 16V5m-5 4.5 5-5 5 5M5 20h14',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  trash: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10.5 11v5M13.5 11v5',
  sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 3v1.5M12 19.5V21M3 12h1.5M19.5 12H21M5.6 5.6l1.1 1.1M17.3 17.3l1.1 1.1M18.4 5.6l-1.1 1.1M6.7 17.3l-1.1 1.1',
  moon: 'M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10z',
  chevron: 'm7 10 5 5 5-5',
  right: 'm10 6 6 6-6 6',
  back: 'm14 6-6 6 6 6',
  to: 'M4 12h15.5m-5.5-5.5 5.5 5.5-5.5 5.5',
  file: 'M6 3h8l5 5v13H6zM14 3v5h5M9 13h7M9 17h5',
  alert: 'M12 8v5M12 16.5v.01M12 3.5 2.8 19.5h18.4z',
  info: 'M12 11v5.5M12 7.5v.01M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z',
  clock: 'M12 7v5l3 2M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17z',
  undo: 'M9 7 4.5 11.5 9 16M5 11.5h9a5 5 0 0 1 0 10h-2',
  redo: 'm15 7 4.5 4.5L15 16M19 11.5h-9a5 5 0 0 0 0 10h2',
  more: 'M6 12v.01M12 12v.01M18 12v.01',
  biller: 'M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6',
  route: 'M6 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M18 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4M8 17h6a4 4 0 0 0 0-8h-4a4 4 0 0 1-2-7',
  passthrough: 'M3 12h18m-5-5 5 5-5 5M9 5v4M9 15v4',
  partner: 'M4 20V9l6-4v15M10 20V9h10v11zM4 20h16M13.5 12.5h3M13.5 16h3M7 11v.01M7 14.5v.01',
  template: 'M4 8h13l-3.5-3.5M20 16H7l3.5 3.5',
  room: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  book: 'M5 4h11a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h11',
  exit: 'M10 4H5v16h5M9 12h11m-4.5-4.5L20 12l-4.5 4.5',
  save: 'M12 4v11m-5-4.5 5 5 5-5M5 20h14',
  pin: 'M9 4h6l-1 6 3 3H7l3-3zM12 13v7',
  text: 'M5 7V5h14v2M12 5v14M9.5 19h5',
  rule: 'M6 5v14M6 9h6a4 4 0 0 1 4 4v6M13 16l3 3 3-3',
  code: 'm8.5 8-4 4 4 4M15.5 8l4 4-4 4M13 5l-2 14',
  play: 'M8 5.5v13l10.5-6.5z',
  menu: 'M4 7h16M4 12h16M4 17h16',
  home: 'M4 11 12 4l8 7M6 9.5V20h4.5v-5.5h3V20H18V9.5',
  flow: 'M5 4h14v16H5zM8.5 8.5h7M8.5 12h7M8.5 15.5h4',
  person: 'M12 4a3.75 3.75 0 1 0 0 7.5A3.75 3.75 0 0 0 12 4zM4.5 20c.5-4 3.5-6 7.5-6s7 2 7.5 6z',
  globe: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM3.5 12h17M12 3.5c-5 5-5 12 0 17M12 3.5c5 5 5 12 0 17',
};
export type IconName = keyof typeof PATHS;

@Component({
  selector: 'app-icon',
  template: `<svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="path()" /></svg>`,
  styles: `
    :host { display: inline-flex; flex: none; width: 1.25rem; height: 1.25rem; }
    svg { width: 100%; height: 100%; fill: none; stroke: currentColor; stroke-width: 1.75; stroke-linecap: round; stroke-linejoin: round; }
  `,
})
export class Icon {
  readonly name = input.required<IconName>();
  protected path() {
    return PATHS[this.name()];
  }
}
