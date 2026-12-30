# Development

How to build and change the Chrome extension.

## Build

```bash
pnpm install
pnpm build
```

The output is in `dist/`.

The manifest of this build has a `key`, so Chrome always gives it the id `oakknkhcgalapgeckalggjkigidbpjof`. `angular-scan-mcp` knows this id and the id of the store version, and only these two can allow a site that is not local.

For the Chrome Web Store, use `pnpm package:chrome`. It builds without the `key`, because the store version has its own.

## Load in Chrome

1. Open `chrome://extensions`
2. Turn on **Developer mode**
3. Click **Load unpacked** and select `projects/angular-scan-extension/dist`
4. Open any Angular dev app, for example `http://localhost:4200`
5. Click the extension icon, then **Start scanning**

## Develop

```bash
pnpm dev
```

`@crxjs/vite-plugin` reloads your changes. After a change in the manifest, reload the extension yourself.

## Icons

The source is `src/assets/icon-source.svg`. The PNGs are in `src/assets/icons/`, and `manifest.config.ts` uses them. To build them again after you edit the SVG, on macOS:

```bash
mkdir -p src/assets/icons
for s in 16 32 48 128; do
  qlmanage -t -s $s -o src/assets/icons src/assets/icon-source.svg >/dev/null 2>&1
  mv src/assets/icons/icon-source.svg.png src/assets/icons/$s.png
done
```

Or use `rsvg-convert -w $s -h $s icon-source.svg -o icons/$s.png` if you have it.

## Project layout

```
src/
├── background/        # service worker, tab state, icon badge
├── content/           # passes messages between the page and the background
├── main-world/        # the scanner, runs in the page and uses window.ng
├── popup/             # popup, also used as the side panel
├── reader/            # full report page
├── shared/            # message types, settings, storage, detection, shared UI
└── assets/            # icons
manifest.config.ts     # the manifest, typed by crxjs
vite.config.ts         # vite + @crxjs
```

## Messages

```
page MAIN  ──postMessage──▶  content ISOLATED  ──runtime.sendMessage──▶  background SW
              ◀──────────────                  ◀───────tabs.sendMessage────
                                                              ▲
                                                              │ popupQuery
                                                              │
                                                          popup UI
```

Messages to and from the page look like this: `{ ns: 'angular-scan', dir: 'in' | 'out', cmd, payload?, id? }`.

Chrome stops the service worker when it has no work, so the state of the tabs is also saved in `chrome.storage.session`.

## Angular versions

- The event ids in `src/main-world/scanner.ts` are for Angular **20+**. A new major version can change them, so check them when you update Angular
- The wasted check reads Angular's internal views, in `angular-scan/src/lib/utils/binding-tracker`. It is tested on Angular 20, 21 and 22. If Angular changes them, only DOM changes count
- Production builds don't have `window.ng.ɵsetProfiler`, so they can't be scanned
