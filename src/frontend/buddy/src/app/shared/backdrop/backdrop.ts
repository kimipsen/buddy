import { Component, output } from '@angular/core';

// The pointer-only dismiss target behind a menu, dropdown or dialog. Keyboard users never reach
// it (it is aria-hidden and not focusable); the keyboard equivalent is Escape, which every owner
// handles itself, so this component only reports the click.
@Component({
  selector: 'app-backdrop',
  template: '',
  host: { 'aria-hidden': 'true', '(click)': 'dismissed.emit()' },
})
export class Backdrop {
  readonly dismissed = output<void>();
}
