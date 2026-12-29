# Privacy Policy — Angular Scan

**Last updated:** 2026-12-29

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

- **Scan settings for each site**, with the address of the site: scanning on or off, flashes, badges, heatmap, flash length and console log. If Chrome sync is on, Chrome copies them to your other devices with your Google account
- **Your code editor and the project folder path you type**, only on this computer, used only to open a source file in your editor
- **The state of your open tabs**: the site, if it has Angular, and the last render numbers. Chrome deletes it when you close the browser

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
