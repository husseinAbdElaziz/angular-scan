# Privacy Policy — Angular Scan

**Last updated:** 2026-12-30

Angular Scan is a developer tool. It shows which Angular components re-render on a page during development.

**It does not collect or sell any data, and it sends nothing to us or to any third party.** All the work happens in your browser.

## What it reads

### The page

The extension needs access to all sites, because an Angular dev server can run on any host and port, for example `localhost`, a LAN IP address or a staging domain.

On each page it only checks if there is an Angular app in development mode. When you turn on scanning, it reads the component names, when they render, and the values of their inputs and fields to see what changed. These values stay in memory and are never saved.

### Source files

To find the source file and line of a component, it loads the JavaScript files and **source maps** of the page, only from the page's own site. It reads them as text and **never runs them**, and they **never leave your browser**.

## What it saves

It saves these in `chrome.storage`:

- **Scan settings for each site**, with the address of the site: scanning on or off, flashes, badges, heatmap, flash length, console log and MCP server. If Chrome sync is on, Chrome copies them to your other devices with your Google account
- **Your code editor, the link of your own editor, and the project folder path**. You type the path, or the extension reads it from your local dev server. They stay on this computer, and are only used to open a source file in your editor
- **The sites you allowed to connect to the MCP server, and the port of that server**, only on this computer
- **The state of your open tabs**: the site, if it has Angular, and the last render numbers. Chrome deletes it when you close the browser

## MCP server

This is off by default. When you turn on **Connect to MCP server** for a site, the page connects to `angular-scan-mcp`, a program that you start on your own computer (`127.0.0.1`, port 9719 or the one you set). It sends the scan report there: component names, render counts and times, the names of inputs and fields that changed, and source file paths. It never sends the values.

A site that is not on your computer can connect only after you click **Allow this site** for it. The extension then tells the MCP server the address of that site.

When you click a source path and the extension doesn't know your project folder, it sends the path of that file inside the project, for example `src/app/app.ts`, to the MCP server. The server answers with the folder on your computer that has this file. Nothing leaves your computer.

The connection stays on your computer. What your AI agent does with the report depends on the agent you use.

## What it doesn't do

- No analytics, telemetry or usage tracking
- No network requests to us or to any third party
- No collection of browsing history, page content or personal information
- No remote code, all the code is inside the extension
- No ads, and no selling or sharing of data

## Permissions

| Permission              | Why it is needed                                                            |
| ----------------------- | --------------------------------------------------------------------------- |
| `storage`               | Save your settings                                                          |
| `sidePanel`             | Show the results in Chrome's side panel, so they stay open next to your app |
| Host access (all sites) | Scan the page and read its source maps on any dev host                      |

## Delete your data

Clear the storage of the extension or uninstall it. We have no copy, because nothing is sent to us.

## Contact

Questions about this policy: me@hussein.ee

## Changes

If this policy changes, the new version will be at this same URL with a new date at the top.
