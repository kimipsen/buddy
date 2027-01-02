// Fixture pages and screens for the self-tests of the accessibility check. The "site" is served
// by a Playwright route, so no API, dev server or Keycloak is needed.

import type { Page } from '@playwright/test';

import type { DemoFamily, ScreenshotPage } from '../../screenshots/pages';
import type { Overlay } from '../overlays';
import type { Screen } from '../screens';

export const ORIGIN = 'https://selftest.local';

export const DEMO = {} as DemoFamily;

const doc = (body: string, htmlClass = ''): string =>
  `<!doctype html><html lang="en" class="${htmlClass}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Fixture</title></head><body><main>${body}</main></body></html>`;

// An unlabelled input and light grey text on white.
export const BROKEN = doc(
  '<h1>Fixture</h1><input id="name"><p style="color:#ccc;background:#fff">Low contrast text</p>',
);

// The same page, fixed.
export const CLEAN = doc(
  '<h1>Fixture</h1><label for="name">Name</label><input id="name"><p style="color:#222;background:#fff">Readable text</p>',
);

export const CLEAN_DARK = doc(
  '<h1>Fixture</h1><label for="name">Name</label><input id="name"><p style="color:#222;background:#fff">Readable text</p>',
  'dark',
);

// Two 10 px targets side by side: too small, and too close for the spacing exception.
export const TINY_TARGETS = doc(
  '<h1>Fixture</h1><button aria-label="One" style="width:10px;height:10px;padding:0;margin:0"></button><button aria-label="Two" style="width:10px;height:10px;padding:0;margin:0"></button>',
);

// A menu button that does nothing.
export const DEAD_TRIGGER = doc(
  `<h1>Fixture</h1><button>Menu</button><div id="dlg" role="dialog" aria-label="Fixture dialog" hidden>Text</div>`,
);

// A page with low contrast text whose dialog first loads, then shows an unlabelled input.
export const SLOW_OVERLAY = doc(
  `<h1>Fixture</h1><p style="color:#ccc;background:#fff">Low contrast behind</p>
   <button onclick="document.getElementById('dlg').hidden = false; setTimeout(() => { document.getElementById('dlg').innerHTML = '<input id=late>'; }, 400)">Menu</button>
   <div id="dlg" role="dialog" aria-label="Fixture dialog" hidden><p>Loading things</p></div>`,
);

// A button that opens a dialog with a field, and a search box that has to be filled first.
export const WITH_OVERLAY = doc(
  `<h1>Fixture</h1>
   <label for="q">Search</label><input id="q" oninput="document.getElementById('open').hidden = !this.value">
   <button id="open" hidden onclick="document.getElementById('dlg').hidden = false">Open dialog</button>
   <button id="menu" onclick="document.getElementById('dlg').hidden = false">Menu</button>
   <div id="dlg" role="dialog" aria-label="Fixture dialog" hidden><label for="x">Field</label><input id="x"></div>`,
);

// Serves `html` at `path` (default the page itself); other paths of the fixture origin come from
// `others` (path to status), as an empty 200 unless given.
export async function serve(
  page: Page,
  html: string,
  others: Readonly<Record<string, number>> = {},
): Promise<void> {
  await page.route(`${ORIGIN}/**`, async (route) => {
    const path = new URL(route.request().url()).pathname;
    const status = others[path];

    if (status !== undefined) {
      return route.fulfill({ status, contentType: 'text/plain', body: 'fixture' });
    }

    return route.fulfill({ status: 200, contentType: 'text/html', body: html });
  });
}

export function pageScreen(route: string, extra: Partial<ScreenshotPage> = {}): Screen {
  const entry: ScreenshotPage = {
    name: 'fixture',
    title: 'Fixture',
    description: 'A fixture page',
    as: 'anonymous',
    route,
    ...extra,
  };

  return { name: entry.name, kind: 'page', as: 'anonymous', page: entry };
}

export function overlayScreen(
  route: string,
  overlay: Pick<Overlay, 'steps'> & Partial<Overlay>,
): Screen {
  const base = pageScreen(route);

  return {
    ...base,
    name: 'overlay-fixture',
    kind: 'overlay',
    overlay: {
      name: 'overlay-fixture',
      page: 'fixture',
      covers: 'app-fixture',
      panel: '#dlg',
      ...overlay,
    },
  };
}

// A trigger that opens a panel right over itself, with an item that turns grey on hover: the
// pointer the click left behind would hover that item while axe reads its colour.
export const HOVER_OVERLAY = doc(
  `<style>#item:hover { color: #ccc; background: #fff } #dlg { position: fixed; top: 0; left: 0 } #menu { position: fixed; top: 0; left: 0; width: 100px; height: 40px }</style>
   <h1 style="margin-top:80px">Fixture</h1>
   <button id="menu" onclick="document.getElementById('dlg').hidden = false">Menu</button>
   <div id="dlg" role="dialog" aria-label="Fixture dialog" hidden><button id="item" style="width:100px;height:40px;color:#222;background:#fff">Item</button></div>`,
);
