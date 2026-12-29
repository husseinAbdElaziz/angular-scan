<p align="center">
  <img src="https://raw.githubusercontent.com/husseinAbdElaziz/angular-scan/main/projects/angular-scan/logo.svg" alt="angular-scan logo" width="128" height="128">
</p>

# angular-scan

Shows which Angular components re-render while you use your app, and which of these renders were wasted. It is like [react-scan](https://github.com/aidenybai/react-scan), but for Angular.

- **Yellow flash**: the DOM or a binding of the component changed, so the render was needed
- **Red flash**: Angular checked the component but nothing changed, so the render was wasted
- **Badge**: how many times the component rendered, and how many of them were wasted (`14 | 3 wasted`)
- **Toolbar**: the percent of wasted renders, and the components that waste the most

Works with **zone.js** and **zoneless** apps. It does nothing in production, so you can leave it in your app config.

![angular-scan demo](https://raw.githubusercontent.com/husseinAbdElaziz/angular-scan/main/projects/angular-scan/demo.gif)

**[Live demo](https://husseinabdelaziz.github.io/angular-scan)**

## Chrome extension

If you don't want to change your code, install the **[angular-scan Chrome extension](https://chromewebstore.google.com/detail/bgdecfngmafoiopdckbffadnjcfmcdli)**. It scans any Angular app that runs in development mode.

## Installation

```bash
npm install angular-scan --save-dev
```

## Usage

### With a provider (recommended)

```ts
// app.config.ts
import { ApplicationConfig } from '@angular/core';
import { provideAngularScan } from 'angular-scan';

export const appConfig: ApplicationConfig = {
  providers: [provideAngularScan()],
};
```

### With `scan()`

Use it when you can't change the providers, for example in micro-frontends. Call it before `bootstrapApplication`:

```ts
// main.ts
import { bootstrapApplication } from '@angular/platform-browser';
import { scan } from 'angular-scan';
import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';

scan();
bootstrapApplication(AppComponent, appConfig);
```

It shows the flashes and the badges, but not the toolbar. To stop it, call the function that it returns:

```ts
const stop = scan();
// later...
stop(); // stops the scan and removes the overlay
```

## Options

These are the defaults:

```ts
provideAngularScan({
  enabled: true, // false turns everything off
  flashDurationMs: 500, // how long a flash stays, in ms
  showBadges: true, // the render counts on the components
  showToolbar: true, // the floating toolbar
});
```

`scan()` takes the same options, except `showToolbar`.

## Interpreting the output

| What you see                          | What it means                                                                             | What to do                                                                                   |
| ------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| Yellow flash                          | The DOM or a binding changed                                                              | Nothing, this is a normal update                                                             |
| Red flash, or the red part of a badge | Angular checked the component, but nothing changed                                        | Make it `OnPush`. If it already is, look for a new input value, an event or `markForCheck()` |
| `New copy, same data: List.items`     | The input got a new object with the same content, for example from `[items]="getItems()"` | Keep the data in a signal or a `computed()`                                                  |

## Toolbar

It starts small in the bottom-right corner and shows only the wasted percent (`45% wasted`). Click the arrow to open it, and drag the header to move it.

- **Scanning**: pause or resume, the numbers stay when it is off
- **Components**: all components, most wasted first. Copies of the same component are in one row (`ProductCard ×24`)
- **New copy, same data**: the component above this line sends a new array or object with the same content, so the render is wasted. Very big data and class instances are not compared, so they count as needed
- **Options**: turn the flashes and the render counts on or off, and change the flash length (100 to 2000 ms)
- **Reset**: start all counts from zero

To hide the toolbar and keep the flashes and badges, use `showToolbar: false`.

## How it works

In development mode Angular has a profiler hook, `window.ng.ɵsetProfiler()`. Angular DevTools uses it too. In each change detection, `angular-scan`:

1. Records the DOM changes with a `MutationObserver`
2. Saves which components Angular checked, without the extra `checkNoChanges` pass of development mode
3. Compares the bindings of each component before and after
4. Counts the render as needed if the component is new, or if its DOM or bindings changed. If not, it is wasted

The flashes and badges are drawn on a canvas over the page, so nothing is added inside your components. The renders of the toolbar itself are not counted.

## Requirements

- Angular **20, 21 or 22**
- **Development mode** (`ng serve` or `ng build --configuration development`), because production builds don't have the debug APIs (`window.ng`)
