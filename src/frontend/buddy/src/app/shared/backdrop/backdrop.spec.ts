import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it, vi } from 'vitest';

import { Backdrop } from './backdrop';

@Component({
  selector: 'app-backdrop-host',
  imports: [Backdrop],
  template: '<app-backdrop class="fixed inset-0" (dismissed)="onDismissed()" />',
})
class Host {
  readonly onDismissed = vi.fn();
}

describe('Backdrop', () => {
  function setup(): { host: Host; backdrop: HTMLElement } {
    const fixture = TestBed.createComponent(Host);
    fixture.detectChanges();

    return {
      host: fixture.componentInstance,
      backdrop: (fixture.nativeElement as HTMLElement).querySelector('app-backdrop')!,
    };
  }

  it('emits dismissed once per click on the host', () => {
    const { host, backdrop } = setup();

    backdrop.click();
    expect(host.onDismissed).toHaveBeenCalledTimes(1);

    backdrop.click();
    expect(host.onDismissed).toHaveBeenCalledTimes(2);
  });

  it('is hidden from assistive technology and out of the tab order', () => {
    const { backdrop } = setup();

    expect(backdrop.getAttribute('aria-hidden')).toBe('true');
    expect(backdrop.hasAttribute('tabindex')).toBe(false);
    expect(backdrop.tagName).not.toBe('BUTTON');
    expect(backdrop.children.length).toBe(0);
  });

  it('emits nothing on a keyboard event', () => {
    const { host, backdrop } = setup();

    backdrop.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    backdrop.dispatchEvent(new KeyboardEvent('keydown', { key: ' ', bubbles: true }));
    backdrop.dispatchEvent(new KeyboardEvent('keyup', { key: ' ', bubbles: true }));

    expect(host.onDismissed).not.toHaveBeenCalled();
  });
});
