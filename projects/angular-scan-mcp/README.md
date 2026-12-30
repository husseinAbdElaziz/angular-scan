# angular-scan-mcp

An MCP server for [angular-scan](https://github.com/husseinAbdElaziz/angular-scan). It gives your AI agent the render report of your running Angular app, so it can find the wasted renders and fix them in your code.

It works with Claude Code, Cursor and any other MCP client, in any browser.

## Setup

1. Add the server to your MCP client:

```json
{
  "mcpServers": {
    "angular-scan": {
      "command": "npx",
      "args": ["-y", "angular-scan-mcp"]
    }
  }
}
```

2. Turn on the MCP option of angular-scan. It is off by default.
   - With the lib: `provideAngularScan({ mcp: true })` or `scan({ mcp: true })`
   - With the Chrome extension: turn on scanning, then "Connect to MCP server" in the settings

3. Open your app in the browser, in development mode.

Then ask the agent, for example: "Reset angular-scan, click the + button 3 times, then fix the components with wasted renders".

## Tools

- `get_report`: the components that rendered, most wasted first. Each one has its time in ms, the reasons of its renders, its parents and its selector. The report also says what started the renders, for example `click on <button> in App`. It returns 20 components, or the number in `limit`
- `reset`: starts all counts from zero, so the agent can measure one action

If more than one page is connected, the last one answers. To ask another one, the agent sends a part of its address in `page`, for example `4300`.

## Options

| Option                | What it does                                                                                                                                              |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--port <number>`     | The port that the pages connect to. Default: `9719`                                                                                                       |
| `--origin <url>`      | Allow a page that is not on localhost, like `https://staging.example.com`. You can use it more than once. With the extension you don't need it, see below |
| `--extension-id <id>` | Trust a fork of the angular-scan extension that has its own id. The store version and a build from this repo work without it                              |

With another port, set the same one in angular-scan:

- In the lib: `provideAngularScan({ mcp: { port: 9800 } })`
- In the Chrome extension: **Port**, under "Connect to MCP server" in the settings. It is one value for all sites

```json
{
  "mcpServers": {
    "angular-scan": {
      "command": "npx",
      "args": ["-y", "angular-scan-mcp", "--port", "9800"]
    }
  }
}
```

## A page that is not on localhost

A LAN address like `http://192.168.1.10:4200` or a staging site can't connect by default.

- **With the Chrome extension**: turn on "Connect to MCP server". The extension shows on top that the site is not on this computer, and you click **Allow this site**. You do this once per site, and the server config stays the same
- **With the lib**: start the server with `--origin <page address>`

## Open in your editor

The Chrome extension opens the file of a component in your editor, and for this it needs the folder of your project. With the webpack dev server the browser can't see it, so the extension asks this server.

The server looks for the file in the folders that your agent has open, then in the folder it was started in. It answers with the first folder that has the file, so start your agent in the project of your app.

## Security

The page opens a WebSocket to this server, and the server only listens on `127.0.0.1`, so nothing on your network can reach it.

- **Only your pages can connect.** The server checks the `Origin` that the browser sends. Pages on localhost are allowed, other sites only with `--origin` or after you click Allow in the extension
- **A page can't allow itself.** The Allow click goes from the extension to the server, and the server knows the extension by its id. A web page or another extension can't send it
- **The agent can't run code in your page.** The server can ask the page for two things: the report, and a reset
- **The report is cleaned before the agent reads it.** Only the known fields are kept, and long texts are cut, because component names come from the page
- **Only the extension can ask for your project folder.** It sends a path inside the project, like `src/app/app.ts`. A path with `..` or a full path is refused, and a page gets no answer
- **Nothing leaves your computer.** The server makes no other network requests

The page can't check who listens on the port. If another program on your computer uses it, that program gets the report: component names, render counts and source paths.

## When the page can't connect

The browser console shows `WebSocket connection to 'ws://127.0.0.1:9719/' failed`, with no reason. The extension says the reason on top of its popup. It is one of these:

- **The server is not running.** The page tries again by itself, first after 2 seconds, then it waits longer, up to 30 seconds
- **The page is not on localhost**, for example `http://192.168.1.10:4200` or a staging site. See [A page that is not on localhost](#a-page-that-is-not-on-localhost). The `get_report` error also names the pages that were refused
- **Another copy of the server holds the port**, for example one you started by hand, or one of a second agent. Close it. The other one takes the port by itself when it is free
- **The server uses another port.** The port of the server and the port in angular-scan must be the same. The `get_report` error says which port the server uses

## Requirements

- Node 20 or newer
- angular-scan 1.5.0 or newer, or the Chrome extension 0.3.0 or newer
