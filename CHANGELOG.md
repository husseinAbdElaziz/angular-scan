# Changelog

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
