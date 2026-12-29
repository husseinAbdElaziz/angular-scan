# Changelog

## [1.4.0] - 2026-12-29

### Added

- Add a warning when a component sends a new copy of the same data, for example `[items]="getItems()"`. The toolbar shows `New copy, same data: ItemList.items` under the component that makes the copy, and `ComponentStats` has it in `newCopies`

### Changed

- **The wasted numbers will be different from 1.3.1**, because the old count missed many wasted renders, and a new copy of the same data is now wasted too
- Improve the toolbar, it starts small with only the wasted percent, open it to see the components, most wasted first, with copies of the same component in one row
- Show the wasted renders in the badges too (`14 | 3 wasted`), and draw them on the overlay, so nothing is added inside your components
- Show one light flash per component, so the page stays readable when many renders happen together

### Fixed

- Fix wasted renders that were counted as needed, the badge was inside the component, so the scanner saw it as a change in the page
- Fix needed renders that were counted as wasted, for example when a component only sends a new input to its child, or a new `[value]` to an `<input>`

### Chrome extension 0.2.0

#### Added

- Add a side panel, it shows the same view as the popup but stays open while you use your app, needs the new `sidePanel` permission
- Add "Why did it render?", click a component name to see which input, field or signal changed, or why the render was wasted
- Add Record, it counts only the renders between Record and Stop, for example for one click
- Add Compare to the report page, pick a saved report to see the old numbers next to the new ones
- Open the source file in VS Code, Cursor or WebStorm when you click its path, it asks for your project folder the first time
- Add a heatmap, components with more wasted renders get a darker red, turn it on in the options
- Show the FPS now and the lowest one
- Add the `New copy, same data` warning to the popup, the report page and the saved files, old files still open
- Update the report page live while you use your app, before you had to click refresh
- Scroll to the component when you click "Show on page", and show all its copies

#### Changed

- **Breaking:** requires Chrome 123+
- **The wasted numbers will be different from 0.1.1**, because they use the same new check as the library
- Improve the popup, it shows the wasted percent first, then the components, most wasted first, with copies of the same component in one row
- Improve the report page, copies of the same component are in one row, and Save JSON and Save CSV moved here from the popup
- Use the same flashes and badges as the library

#### Fixed

- Fix needed renders that were counted as wasted, same fix as the library
- Fix production builds that showed "No Angular"
- Fix apps that were not detected after a route change or the Back button
- Fix pages with iframes, an ad iframe could hide the app, and components from different frames could mix
- Fix the change detection time, it showed the time of our own work and not of Angular

## [1.3.1] - 2026-12-29

### Fixed

- Fixed the `element.getBoundingClientRect is not a function` error when `@if (...; as x)` holds a directive on an `<ng-template>`, it also lost the other updates of that render ([#13](https://github.com/husseinAbdElaziz/angular-scan/pull/13), thanks to [@cesco69](https://github.com/cesco69))

## [1.3.0] - 2026-12-18

### Changed

- Bumped Angular to **22.3.4** (`@angular/cli`, `@angular/build`, and `@angular/ssr` to **22.3.2**); refreshed lockfile
- The library now builds with the Angular CLI library builder (`@angular/build:library`) instead of the deprecated `ng-packagr`.
- Removed the unused `tslib` dependency from the published package

## [1.2.0] - 2026-06-07

### Added

- **Angular 22 support** — verified the dev-mode profiler contract is unchanged on v22; `peerDependencies` widened to `>=20.0.0 <23.0.0` (tested on 20, 21, and 22)
- README link to the **[angular-scan Chrome extension](https://chromewebstore.google.com/detail/bgdecfngmafoiopdckbffadnjcfmcdli)**

## [1.1.0] - 2026-05-25

### Added

- Draggable **Toolbar HUD** — pause/resume, live check and wasted counts, settings (flashes, badges, flash duration 100–2000 ms, reset), and a per-component inspector; disable with `showToolbar: false`
- Viewport clamping keeps the panel on screen when dragging, resizing, or expanding sections
- Badges and inspector entries drop automatically when tracked host elements leave the DOM

## [1.0.1] - 2026-03-21

### Security

- Updated `@angular/ssr` (and related Angular workspace packages) to versions that address **CVE-2026-27738** — open redirect via insufficient sanitization of the `X-Forwarded-Prefix` header when handling internal redirects in Angular SSR ([Snyk SNYK-JS-ANGULARSSR-15357598](https://security.snyk.io/vuln/SNYK-JS-ANGULARSSR-15357598))

### Changed

- Bumped Angular dependencies to **21.2.5** (`@angular/build`, `@angular/cli`, and compiler tooling aligned with **21.2.3** / **21.2.1** where applicable); refreshed lockfile

## [1.0.0] - 2026-03-18

### Added

- SSR support: `provideAngularScan()` is now a no-op on the server — uses `isPlatformBrowser` to skip all canvas, DOM, and scanner initialization during server-side rendering
- Unit tests covering core services, overlay, scanner, and toolbar components

### Changed

- Restructured project layout for better separation of concerns between services, overlay, toolbar, and models

## [0.2.3] - 2026-03-17

### Security

- Updated Angular dependencies to fix XSS vulnerability ([XSS in i18n attribute bindings
](https://github.com/angular/angular/security/advisories/GHSA-g93w-mfhg-p222))

## [0.2.2] - 2026-03-17

### Fixed

- Added missing package metadata: description, author, license, repository, homepage, bugs, and keywords

## [0.2.1] - 2026-03-17

### Fixed

- Reduced library bundle size by removing GIF from assets

## [0.2.0] - 2026-03-17

### Added

- Initial public release with live demo
