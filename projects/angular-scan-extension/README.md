# angular-scan-extension

Chrome and Edge extension that shows which Angular components re-render, and which of these renders were wasted. It works on any Angular app in development mode, **without changing the app**. To add it to your code, use the [`angular-scan`](../../README.md) library.

> **v0.3.0, still experimental.** Requires Chrome 123+.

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

They also stay on top of the dialogs in your app. You can turn each one on or off in the settings.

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
- **Settings**, behind the icon on top: flashes, render counts, heatmap, flash length, MCP server and its port, your editor and project folder, console log. It also shows the time of Angular's last change detection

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

Click the source path of a component to open the file in VS Code, Cursor or WebStorm.

For another editor, choose **Other editor** in the settings and add its link. Use `{path}` for the full path of the file and `{line}` for the line, for example:

- IntelliJ IDEA: `idea://open?file={path}&line={line}`
- Zed: `zed://file{path}:{line}`

The link must start with the name of the editor, a web link (`https://`) is refused.

The extension finds your project folder by itself:

- With `ng serve` (Angular 17 or newer), it reads the folder from the dev server
- With the webpack dev server, the browser can't see the folder. Turn on **Connect to MCP server**, then `angular-scan-mcp` says which folder has the file. It looks in the project that your agent has open

If both fail, it asks for the full path the first time. You can always type another one in the settings, it wins. It is saved for each site, only on your computer.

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

## AI agents

While the scan is on, an AI agent can read the numbers with [chrome-devtools-mcp](https://github.com/ChromeDevTools/chrome-devtools-mcp). It gets [the same report as with the library](../../README.md#ai-agents), and also the source file of each component.

1. Start chrome-devtools-mcp with `--autoConnect` and `--categoryExperimentalThirdParty=true`. The first flag makes it use the Chrome you have open (144 or newer), because the Chrome it starts itself doesn't have your extensions
2. Open your app and start scanning
3. The agent now has the tools `angular_scan:get_report` and `angular_scan:reset`

After you press **Stop** on a recording, the agent gets the numbers of that recording. Its reset does nothing until you press **Back to live**.

The second flag is experimental in chrome-devtools-mcp. Without it, the agent can run `window.__ANGULAR_SCAN__.getReport()` and `window.__ANGULAR_SCAN__.reset()` in the page.

### With our own MCP server

[angular-scan-mcp](https://www.npmjs.com/package/angular-scan-mcp) gives the agent the same two tools without chrome-devtools-mcp.

1. Add it to your MCP client: `npx -y angular-scan-mcp`
2. Open your app, start scanning and turn on **Connect to MCP server** in the settings

The page then connects to the server on your own computer (`127.0.0.1:9719`). If the server uses another port, set the same one in **Port**, right under that setting.

If the site is not on localhost, for example a LAN address or a staging site, the extension says so on top. Click **Allow this site** and it connects, you do this once per site.

When the extension can't reach the server, it says so in the same place, with a button that copies the config for your agent and a link to the setup. A site with a strict Content Security Policy can block the connection.

## Not yet

- DevTools panel
- Firefox (the manifest needs `browser_specific_settings`)
- Badge for slow interactions

## More

- [Development](DEVELOPMENT.md): build, load and change the extension
- [Privacy policy](PRIVACY.md)

## License

Same as the parent project.
