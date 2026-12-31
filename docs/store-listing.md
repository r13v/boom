# Chrome Web Store listing

What the developer console of the Chrome Web Store holds for boom, item `pnmdefhhdjmgaakgiaacbjkgbpbgbeii`. The console is the copy; this file is the owner. The package is the output of `npm run zip` (`.output/boom-<version>-chrome.zip`), built without `BOOM_UPDATES_URL`: the store updates the extension. The store refuses a version that it already has, so raise `version` in `package.json` before each upload. The pictures are in `docs/store`; `e2e/store-shots.spec.ts` retakes them.

## Store listing

- Title and summary: `name` and `description` of the manifest (`wxt.config.ts`).
- Category: Developer Tools. Language: English.
- Store icon: `src/public/icon/128.png`. Screenshots: `docs/store/1-report.png` to `docs/store/5-start-page.png`. Small promo tile: `docs/store/promo-tile.png`.
- Homepage: https://r13v.github.io/boom/. Support: https://github.com/r13v/boom/issues. Privacy policy: https://r13v.github.io/boom/privacy.html (`src/viewer/public/privacy.html`).
- Distribution: free, public, all regions; the store publishes a version when its review passes.

Description:

```text
boom is a dashcam for QA in Chrome. It keeps the last minutes of a tab. When something breaks, press one key and get one report file. Attach the file to the bug. The developer opens it and sees what you saw.

WHAT A REPORT HOLDS
• A replay of the page: the DOM, the pointer, your clicks and typing.
• The console with errors and stack traces.
• Every network request with its headers, cookies, body and timing.
• The state of the app: Redux, zustand, MobX and TanStack Query.
• Screenshots, page load metrics and, when you want it, a video of the tab.
• The steps that you made, ready to export as a Playwright test.

HOW IT WORKS
1. Open the page and arm the tab in the boom popup (Alt+Shift+B). Chrome shows its debugging bar while the tab is armed.
2. Work as usual. boom keeps only the last minutes.
3. When a bug shows up, press Alt+Shift+X. Cut the record, add comments and save the report file.
4. Anyone opens the file at https://r13v.github.io/boom/ . The file opens in the browser and goes nowhere.

PRIVATE BY DESIGN
boom has no server, no account and no analytics. The record stays on your computer until you save a report file, and you decide who gets that file.

PLUGINS
A plugin in plain JavaScript adds what your product needs: its own data in the record and its own tab in the report. Add a plugin as a file or as a link.

OPEN SOURCE
MIT license. Source code and documentation: https://github.com/r13v/boom
```

## Privacy practices

Single purpose:

```text
boom records what happens in a browser tab that the user arms (the page, the console, the network and the app state) and saves it as one bug report file on the user's computer.
```

Permission justifications:

- `debugger`: `boom records an armed tab through the Chrome DevTools Protocol: network requests with bodies, console messages, exceptions, screenshots, and it injects its page recorder with Page.addScriptToEvaluateOnNewDocument. The user arms each tab in the popup, and Chrome shows the debugging bar for the whole time.`
- `tabs`: `boom reads the URL and the title of the armed tab for the report, follows the tabs that an armed tab opens, and opens its editor page next to the recorded tab.`
- `tabCapture`: `Optional video of the armed tab for the report. It starts only from the user's click in the popup on that tab.`
- `offscreen`: `The service worker has no MediaRecorder and no DOM. The offscreen document records the tab video and builds the report archive for the download.`
- `downloads`: `boom saves the report file to the user's computer.`
- `storage`: `Settings of the user and the plugin files that the user installed.`
- `unlimitedStorage`: `The record of the last minutes (DOM replay, request bodies, screenshots, video segments) lives in the origin private file system of the extension and can pass the default quota.`
- `alarms`: `Periodic refresh of the plugin files that the user linked, and a periodic check whether an unpacked install has a newer build on disk.`
- Host permission `<all_urls>`: `The user can link a plugin file by URL on any host, including a private one (a company source code server). boom requests that file with the user's cookies for that host. boom has no content scripts and does not read or change pages through this permission; recording goes only through the debugger on tabs that the user arms.`

Testing instructions, which also say where the file of a plugin runs, because the console has no question about remote code:

```text
No account needed. Open any page, click boom and arm the tab (Chrome shows the debugging bar). Use the page, press Alt+Shift+X, save the report file and open it at https://r13v.github.io/boom/. Plugins (Manage plugins…) are JS files that the user adds. They run only in a sandboxed page (manifest sandbox, no extension APIs) and, through the Debugger API, in the page of an armed tab. boom itself loads no remote code.
```

Data usage: boom handles these kinds of data in the record of an armed tab and does not transmit them: personally identifiable information, authentication information, personal communications, web history, user activity, website content. All three certifications hold: no sale or transfer to third parties, no use unrelated to the single purpose, no use for creditworthiness or lending.
