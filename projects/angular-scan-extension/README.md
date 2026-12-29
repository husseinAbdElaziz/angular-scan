# angular-scan-extension

Chrome and Edge extension that shows which Angular components re-render, and which of these renders were wasted. It works on any Angular app in development mode, **without changing the app**. To add it to your code, use the [`angular-scan`](../../README.md) library.

> **v0.2.0, still experimental.** Requires Chrome 123+.

**[Install it from the Chrome Web Store](https://chromewebstore.google.com/detail/bgdecfngmafoiopdckbffadnjcfmcdli)**

## How to use it

1. Open your Angular app, for example `http://localhost:4200`
2. Click the extension icon, then **Start scanning**
3. Use your app, and look at the flashes on the page and the numbers in the popup

Scanning is off by default. You turn it on for each site, and it stays on after a reload. If Chrome sync is on, your other devices get it too.

## On the page

- **Flashes**: yellow = needed (the DOM or a binding changed), red = wasted (nothing changed). The flash length is 500 ms, and you can change it from 100 to 2000 ms
- **Badges**: how many times each component rendered, and how many were wasted (`14 | 2 wasted`, or only the numbers on small components). A component without renders or without room has no badge, but the popup always has the numbers
- **Heatmap** (off by default): components with more wasted renders get a darker red. Components without wasted renders have no color

They also stay on top of the dialogs in your app. You can turn each one on or off in the options.

## Extension icon

| Text         | Meaning                                                          |
| ------------ | ---------------------------------------------------------------- |
| empty        | No Angular on this page                                          |
| `PROD`       | Production build, it can't be scanned                            |
| `OFF`        | Angular found, but scanning is off                               |
| `ON`         | Scanning, and the last change detection had no wasted renders    |
| a red number | Wasted renders in the last change detection (999 is the maximum) |

## Popup

- **Summary**: how many renders were wasted, in percent and as a bar
- **Components**: most wasted first. Copies of the same component are in one row (`ProductCardComponent ×24`)
- **New copy, same data**: the component above this line sends a new array or object with the same content (`ItemListComponent.items`), so the render is wasted. To fix it, keep the data in a signal or a `computed()`
- **FPS**: now and the lowest one. A hidden tab draws no frames, so it is not counted
- **Options**: flashes, render counts, heatmap, console log, flash length, your editor and project folder. It also shows the time of Angular's last change detection

Each row has a button to **show the component on the page** (blue flash, and it scrolls there if needed) and a button to **copy its source path**.

### Side panel

The popup closes when you click on the page. Click the panel icon at the top to keep the same view open next to your app. It follows the tab you are on.

### Why did it render?

Click the name of a component to see the reasons, the most common first:

- `Input “items” changed` or `“count” changed`: this input, field or signal has a new value. It also looks one level into services, like `store.user`
- `Something outside it changed`: the value is not in the component or its services, for example an async pipe
- `Wasted: it is not OnPush`: Angular checks it every time, so add `OnPush`
- `Wasted: input “items” got a new value, but the page is the same`: often a new copy of the same data
- `Wasted: an event, a signal or markForCheck() asked for it`: it is `OnPush`, but nothing changed

### Record one action

1. Press **Record**, the counts start from zero
2. Use your app, for example open a dialog
3. Press **Stop**, the numbers stay until you press **Back to live**

A page reload ends the recording.

### Open in your editor

Click the source path of a component to open the file in VS Code, Cursor or WebStorm. The first time, it asks for the full path of your project folder. It is saved for each site, only on your computer.

### Copy the source path

The copy button gives you a path like `apps/os/shell/src/app/header/header.component.ts:12`. Paste it in the Quick Open of your editor (`Cmd/Ctrl-P`) to go to the file.

The path comes from Angular's debug info or from the **source maps** of the page, so it works with Angular CLI, webpack and Nx. If there is no source info, for example in library components, it copies the class name.

## Full report

It opens in its own page, on the tab you came from.

- **Live updates** every 1.5 s while the page is visible. Turn the switch off to freeze the numbers
- Pick another tab, search by name, show **only wasted**, and sort by any column
- **Save JSON** or **Save CSV**, then **Open file** (or drop it on the page) to see it again later
- **Compare**: pick a saved file to see the old numbers next to the new ones (`was 40`). Save a report, fix your code, do the same clicks again, then compare

### Saved files

Each copy of a component has its own row.

- **JSON**: `{ generatedAt, tabId, report: [...] }`. Only JSON has the reasons of the renders
- **CSV**: `id,name,renders,wasted,rps5s,rpsPeak,sourceFile,sourceLine,newCopies`. Text that starts with `=`, `+`, `-` or `@` gets a tab before it, so Excel doesn't run it as a formula

## Not yet

- DevTools panel
- Firefox (the manifest needs `browser_specific_settings`)
- Badge for slow interactions

## More

- [Development](DEVELOPMENT.md): build, load and change the extension
- [Privacy policy](PRIVACY.md)

## License

Same as the parent project.
