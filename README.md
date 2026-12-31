<img src="src/public/icon.svg" width="96" height="96" alt="boom logo" />

# boom

**The bug is already recorded.**

boom is a dashcam for QA in Chrome. It keeps the last minutes of a test stand tab. When something breaks, press one key. You get one report file with the replay of the page, the console, every request with its body, the app state and the stand context. Attach the file to the bug. The developer drops it on the [boom site](https://r13v.github.io/boom/) and sees what you saw, down to the cookies that chose the backend.

![A boom report of a promo code that a demo shop refused: the replay of the page on the left; the chapters, the screenshots and the web vitals of the page load on the right](docs/readme-report.png)

## Three steps

1. Click the boom icon on a stand page and click **Arm and reload**.
2. Test as usual. boom keeps the last 5 minutes in your browser.
3. See a bug? Press **Alt+Shift+X**. Trim the recording, add a comment and export the report.

## Why boom

- **No more "cannot reproduce".** You do not repeat the steps with a screen recorder on. The last minutes are already in the buffer.
- **Frontend or backend in one look.** Every request has its headers, bodies, status and timing. A request ID links to Sentry and to your logs.
- **The stand travels with the bug.** The report holds the routing cookies, Web Storage and what your plugins know about the stand, such as the build and the experiment groups. One snippet gives the developer the same cookies and localStorage.
- **Problems find you.** The timeline marks failed requests, console errors and quiet failures: dead clicks, errors inside a 200 answer, slow answers, a frozen page, cookies that Chrome did not send, a growing JS heap. Press **N** to go to the next one.
- **Real pixels when the DOM is not enough.** boom takes a screenshot of the tab at every save and when the page fails. The player shows the video of the tab, so maps, canvas and video players look as you saw them.
- **The bug becomes a test.** Export the steps as a Playwright test that stays red until the fix, or as a Qase case.
- **One file, and nothing leaves your browser.** The report is a zip archive. The viewer reads it in your browser and sends it nowhere. boom sends no report data over the network, and it masks passwords. An AI agent reads the archive with any zip tool: `AGENTS.md` inside tells it what is where.

## What a report holds

- **Replay** of each tab: the video of the tab over a real DOM. **Inspect HTML** in the More menu of the player opens the page of that moment in a new tab for DevTools. A tab that the page opens, such as a product page from a search result, is in the same report, with its DOM replay.
- **Console**: errors and warnings with stack traces, unhandled rejections, the Chrome issues of CSP and deprecations, and a link to the Sentry event of each error that the page sent to Sentry.
- **Network**: requests and responses with headers and bodies, GraphQL operation names, WebSocket messages, trace IDs and the reason when Chrome blocked a cookie or an answer. **Copy cURL** for one request, **Download HAR** for all.
- **Actions**: clicks, inputs, form submits and navigation on one timeline, with the test ID of each element.
- **State**: Redux, MobX, zustand, TanStack Query, `dataLayer` events, the data of your plugins and Web Storage. **Changes** shows what each step changed.
- **Environment**: the stand, its cookies, the browser and the device, and the facts, identifiers and links that your plugins add, such as the build, the experiment groups and the order in the admin page.
- **Info**: chapters of the report, signals, screenshots, the web vitals of each page load (TTFB, FCP, LCP, CLS, INP), long frames with the scripts that caused them, and the cost of the recording.

![The Network tab of the same report: the failed promo request with status, size and time, and its response body](docs/readme-network.png)

## Find the cause faster

- **Search everything** with `/` or ⌘K: bodies, headers, console, state, comments and the text that the page showed. A result moves the replay to that moment and opens the row.
- **Compare two reports.** Record the good case and the bad case and open both. The Diff tab lists the differences in environment, steps, answers, console and state, most likely cause first.
- **Replay the answers of a report.** Load a report in the popup and arm a tab with its recorded answers. The developer checks a frontend fix against the backend answers that QA saw, on any stand or on localhost.
- **See the performance.** Turn on **Show performance** under the timeline to see the main thread load, the JS heap and the DOM nodes over time. Click a web vital to outline its element in the replay.
- **Share a moment.** **Copy link to this moment** gives a link that opens the same moment, or the same request, when the reader opens the report file.

## Teach it your product

Plugins come in one plain JavaScript file: no build, no fork. It records the state of your application in the page, adds the facts of your stand and links to your logs to the Environment tab and the bug draft, and can add a tab of its own to the report. Add the file, or a link to it that the whole team shares, under **Manage plugins…** in the popup; boom keeps a linked plugin up to date; the report carries it, so the reader sees the same tab after one click of consent. See [docs/plugin-api.md](docs/plugin-api.md) and the example [shop.boom.js](e2e/fixtures/plugins/shop.boom.js).

## Hand it over

- **Trim** the recording to the part that matters.
- **Comment** on a moment, a request, a step or the whole report. **Draw** arrows, boxes, highlights and text over the replay, record a voice note, and attach screenshots, videos and logs.
- **Copy bug draft**: text in the QA bug template with the preconditions, steps, failures, identifiers and your comments. Paste it into your tracker.
- **Export steps** in the Actions tab: a Playwright test, a Qase case in Markdown or a business case.

## Install

boom is not in the Chrome Web Store yet. Build it and load it as an unpacked extension:

1. `mise install && mise run install && npm run build` builds the extension into `.output/chrome-mv3`.
2. Open `chrome://extensions` and turn on **Developer mode** (top right).
3. Click **Load unpacked** and choose `.output/chrome-mv3`.
4. Click **Details** on the boom card and turn on **Allow in Incognito**, so boom can record incognito windows. Until then, the boom popup shows a reminder.
5. Click the puzzle icon and pin boom.

## For QA

1. Open the stand page and click the boom icon (Alt+Shift+B).
2. Click **Arm and reload**. While boom records the tab, Chrome shows a yellow "started debugging" bar.
3. Test as usual. boom keeps the last 5 minutes. You can change the minutes in the popup.
4. When you see a bug, press **Alt+Shift+X** or click **Open last 5 min** in the popup. The editor opens.
5. Trim the recording: drag the start and end handles, or click **Start here** and **End here**.
6. Add comments. To comment on a request or a step, click 💬 on its row. To point at something, click **Draw**, pick a tool and drag over the replay.
7. Click **Export report**. boom downloads `boom-<host>-<date>.boom.zip` with the kept part, the comments and their files.
8. Click **Copy bug draft** and paste the text into the bug of your tracker. Attach the report file.

More in the popup:

- **Quick save**: download a report without the editor.
- **Screenshot** (Alt+Shift+S): add a screenshot of the tab to the recording.
- **Start recording**: record from now. When you finish, click **Stop and save report**.
- **Add tab video**: start the video of the tab again after it ended, such as after Stop sharing.

## Development

```bash
mise install     # Node.js and hk from mise.toml; installs the hk Git hooks
mise run dev     # npm ci when package-lock.json changes, then WXT dev mode; `npm run dev:viewer` serves the viewer with hot reload
mise run verify  # typecheck, unit tests, Biome, Knip, build
mise run e2e     # build, then Playwright with the built extension
npm run build    # viewer site in dist/viewer + extension in .output/chrome-mv3
BOOM_SHOTS=1 npx playwright test e2e/ui-shots.spec.ts  # screenshots of every screen, light and dark, in test-results/ui-shots
BOOM_DEMO=1 npx playwright test e2e/demo-report.spec.ts  # the demo report of the site, recorded on the demo shop in e2e/fixtures/demo
BOOM_README_SHOTS=1 npx playwright test e2e/readme-shots.spec.ts  # the README screenshots, from the demo report
```

A push to `main` runs the checks and publishes the viewer to GitHub Pages (`.github/workflows`).

boom is under the [MIT license](LICENSE).

Agents: see [AGENTS.md](AGENTS.md); documents are in [docs](docs).
