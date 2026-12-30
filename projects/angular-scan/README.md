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
  mcp: false, // true connects to angular-scan-mcp, see AI agents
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

## AI agents

An AI agent can read the same numbers and fix the wasted renders in your code. It needs [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp), started with one extra flag:

```json
{
  "mcpServers": {
    "chrome-devtools": {
      "command": "npx",
      "args": ["-y", "chrome-devtools-mcp@latest", "--categoryExperimentalThirdParty=true"]
    }
  }
}
```

When your app is open in that browser, the agent has two more tools:

- `angular_scan:get_report`: the components that rendered, most wasted first. It returns 20 components, or the number in `limit`
- `angular_scan:reset`: starts all counts from zero, so the agent can measure one action

For example, ask it: "Reset angular-scan, click the + button 3 times, then fix the components with wasted renders". It gets a report like this:

```json
{
  "source": "lib",
  "renders": 6,
  "wasted": 3,
  "ms": 0.8,
  "wastedMs": 0.3,
  "runs": 3,
  "triggers": [
    { "name": "click on <button> in CounterComponent", "runs": 3, "ms": 0.8, "renders": 6, "wasted": 3 }
  ],
  "components": [
    {
      "name": "App",
      "selector": "app-root",
      "onPush": false,
      "parents": [],
      "copies": 1,
      "renders": 3,
      "wasted": 3,
      "ms": 0.3,
      "wastedMs": 0.3,
      "newCopies": [],
      "why": [{ "kind": "not-on-push", "count": 3 }]
    },
    {
      "name": "CounterComponent",
      "selector": "demo-counter",
      "onPush": false,
      "parents": ["App"],
      "copies": 1,
      "renders": 3,
      "wasted": 0,
      "ms": 0.5,
      "wastedMs": 0,
      "newCopies": [],
      "why": [{ "kind": "field", "name": "count", "count": 3 }]
    }
  ],
  "moreComponents": 0
}
```

| Field | What it says |
| --- | --- |
| `renders`, `wasted` | The totals of all runs, also for components that left the page |
| `runs`, `ms` | How many times Angular ran change detection, and the time of all runs together |
| `triggers` | What started the runs: a listener in a template, or `unknown` for a timer, an HTTP answer or other code |
| `selector`, `parents` | How templates use the component, and which components have it in their template |
| `onPush` | `false` means Angular checks it in every run |
| `ms`, `wastedMs` of a component | The time Angular spent on it without its child components, and the part that the wasted renders took |
| `newCopies` | Inputs that got a new object with the same content, like `ItemList.items` |
| `why` | Why it rendered, with a count per reason |
| `paused` | `true` when you stopped a recording in the extension. The counts stay, and a reset does nothing until you press **Back to live** |

Chrome rounds its clock to 0.1 ms, so the time of a small component is rough.

The flag is experimental in chrome-devtools-mcp. Without it, the agent can run `window.__ANGULAR_SCAN__.getReport()` and `window.__ANGULAR_SCAN__.reset()` in the page.

If the [Chrome extension](#chrome-extension) scans the same page, it answers, and the report also has the source file of each component.

### With our own MCP server

[angular-scan-mcp](https://www.npmjs.com/package/angular-scan-mcp) gives the agent the same two tools without chrome-devtools-mcp, in any browser.

1. Add it to your MCP client: `npx -y angular-scan-mcp`
2. Turn on the option: `provideAngularScan({ mcp: true })` or `scan({ mcp: true })`
3. Open your app in development mode

The page then connects to the server on your own computer (`127.0.0.1:9719`). The server only accepts pages from localhost, and it can only ask for the report or a reset.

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
