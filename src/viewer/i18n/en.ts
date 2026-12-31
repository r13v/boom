/**
 * The English messages of the viewer, the editor and the site, in ICU MessageFormat. English is the source: `ru.ts`
 * must have every key, and TypeScript checks the IDs of `formatMessage`.
 */
export const en = {
	"locale.label": "Language",

	"viewer.dropToOpen": "Drop to open the report",
	"viewer.noDemo": "The demo report is not on this site.",

	"editor.draftNotSaved": "The draft is not saved: {reason}",
	"editor.fileNotSaved": "{name} is not saved in the draft: {reason}",
	"editor.exportFailed": "Export failed: {reason}",
	"editor.notStored":
		"This recording is no longer stored. Open the editor again from the boom popup.",

	"menu.more": "More",
	"app.theReport": "the boom report",
	"app.momentLinkText": "{time} in {file}: {url}",
	"app.momentLinkCopied": "Link to this moment copied",
	"app.editor": "Editor",
	"app.editorHint":
		"Choose the part to keep, add comments, then export one report file",
	"app.compareInput": "Report to compare with",
	"app.moreActions": "More report actions",
	"app.compare": "Compare with a report…",
	"app.compareAnother": "Compare with another report…",
	"app.compareHint": "Open a second report file and see what differs",
	"app.keysHint": "Press ? at any time",
	"app.copyDraft": "Copy bug draft",
	"app.draftCopied": "Bug draft copied",
	"app.copyDraftHint":
		"A bug description for the tracker from the facts of this report",
	"app.export": "Export report",
	"app.exportPart": "Export {from} – {to}",
	"app.keepContext": "+ requests and logs around",
	"app.keepContextHint":
		"Keep the requests, console and steps outside the part in the file, without the replay: the cause of a bug often happens before the part.",
	"app.exporting": "Exporting…",
	"app.exportHint": "Save the kept part with its comments as one report file",
	"app.compareFailed": "The second report did not open: {reason}",
	"app.copyMomentLink": "Copy link to this moment",
	"app.copyMomentLinkHint":
		"Opens this moment when the reader opens the same report file",
	"app.screenshot": "Screenshot",
	"app.screenshotHint": "Real pixels of the browser of QA at this moment",
	"app.showInspector": "Show inspector",
	"app.expandPlayer": "Expand player",
	"app.withKey": "{action} ({key})",
	"app.errorCount": "{count, plural, one {# error} other {# errors}}",
	"app.close": "Close",
	"app.tabCount": "{count, plural, one {# tab} other {# tabs}}",
	"app.notExported": "Not exported yet",
	"app.mode.instantReplay": "Instant Replay",
	"app.mode.recording": "Recording",
	"app.mockedFrom": "API answers mocked from {file}",
	"app.saved": "saved {date}",

	"tab.info": "Info",
	"tab.comments": "Comments",
	"tab.console": "Console",
	"tab.network": "Network",
	"tab.actions": "Actions",
	"tab.state": "State",
	"tab.environment": "Environment",
	"tab.diff": "Diff",

	"plugins.title": "Plugins",
	"plugins.menuHint": "Add a plugin file that teaches boom about your product",
	"plugins.intro":
		"Plugins come in a JavaScript file, one or several per file. A plugin records the state of your product in the page and describes the stand in the report. It reads everything in a report: install only a file that you trust.",
	"plugins.none": "No plugins are installed.",
	"plugins.add": "Add a plugin file",
	"plugins.remove": "Remove",
	"plugins.close": "Close",
	"plugins.failed": "{file} is not installed: {error}",
	"plugins.notStarted": "The plugins did not start ({name}): {error}",
	"plugins.link": "Link to a plugin file",
	"plugins.addLink": "Add by link",
	"plugins.update": "Check for updates",
	"plugins.notUpdated": "Not updated: {error}",
	"plugins.part.record": "records the page",
	"plugins.part.environment": "describes the stand",
	"plugins.part.tab": "has a tab",
	"plugins.inReport":
		"This report came with plugins: {name}. They are code from whoever made the file, and they read the whole report.",
	"plugins.run": "Run for now",
	"plugins.install": "Install",
	"plugins.dismiss": "Do not run",

	"keys.title": "Keyboard shortcuts",
	"keys.panel": "{tab} tab",
	"keys.expand": "Expand the player or show the inspector",
	"keys.search": "Search",
	"keys.help": "This help",

	"marker.comment": "comment",

	"app.unnamedReport": "boom report",

	"comments.emptyEditor":
		"No comments yet. Write one above, or press the comment button on a row in Console, Network or Actions.",
	"comments.empty": "No comments in this report.",
	"comments.anEvent": "an event",
	"comments.showDrawing": "Show the drawing over the replay",
	"comments.drawingChip":
		"Drawing · {count, plural, one {# shape} other {# shapes}}",
	"comments.onReport": "On the whole report",
	"comments.onMoment": "Moment of the replay",
	"comments.seekHere": "Move the replay here",
	"comments.delete": "Delete comment",
	"comments.atTime": "at {time}",
	"comments.unlink": "Unlink the event",
	"comments.unlinkHint": "Unlink the event: comment on the moment",
	"comments.commentOn": "Comment on",
	"comments.atMoment": "At {time}",
	"comments.wholeReport": "Whole report",
	"comments.comment": "Comment",
	"comments.placeholder": "What is wrong here, and what did you expect?",
	"comments.removeFile": "Remove {name}",
	"comments.drawHint":
		"Drag over the replay to draw. A drawing does not hide data: the page text under it stays in the report.",
	"comments.attachHint": "Or drop or paste files of any type and size here",
	"comments.attach": "Attach files",
	"comments.voiceHint":
		"Record a voice note; it becomes a file of this comment",
	"comments.voice": "Record voice",
	"comments.voiceStop": "Stop voice",
	"comments.drawTools": "Draw on the replay",
	"comments.toolHint": "{tool}: drag over the replay",
	"comments.clearHint": "Remove the shapes of this comment",
	"comments.clear": "Clear {count, plural, one {# shape} other {# shapes}}",
	"comments.drawHintButton":
		"Draw arrows, boxes, highlights and text over the replay at this moment",
	"comments.draw": "Draw",
	"comments.add": "Add comment",
	"comments.tool.arrow": "Arrow",
	"comments.tool.box": "Box",
	"comments.tool.highlight": "Highlight",
	"comments.tool.text": "Text",
	"comments.noMicrophone": "No microphone: {reason}",

	"attachment.download": "Download {name}",
	"attachment.missing": "This file has no bytes for it",
	"drawing.notePrompt": "Text of the note",
	"drawing.label": "Drawing over the replay",

	"player.inspectTitle": "boom: HTML at {time} · {url}",
	"player.inspect": "Inspect HTML",
	"player.inspectHint":
		"Opens the page of this moment in a new tab for DevTools; canvas is in the video only",
	"player.performance": "Show performance",
	"player.performanceHint":
		"Main thread load, JS heap and DOM nodes under the timeline",
	"player.noReplay": "This report has no DOM replay.",
	"player.browserTabs": "Browser tabs",
	"player.closedTab": "{url} (closed)",
	"player.address": "Address of the page at this moment",
	"player.tabOpensAt": "This tab opens at {time}",
	"player.tabNoReplay": "This tab has no DOM replay.",
	"player.markerLabel": "{kind} at {time}: {label}",
	"player.position": "Replay position",
	"player.play": "Play",
	"player.pause": "Pause",
	"player.back": "Back {seconds} seconds",
	"player.forward": "Forward {seconds} seconds",
	"player.previousProblem": "Previous problem",
	"player.previousProblemHint": "Previous error or signal",
	"player.nextProblem": "Next problem",
	"player.nextProblemHint": "Next error or signal",
	"player.problemCountHint":
		"Errors and signals passed so far, of all on the timeline",
	"player.problemCount":
		"{passed}/{count} {count, plural, one {problem} other {problems}}",
	"player.showKeys": "Show pressed keys",
	"player.hideKeys": "Hide pressed keys",
	"player.speed": "Playback speed",
	"player.moreOptions": "More player options",
	"player.trim": "Part to export",
	"player.startHere": "Start here",
	"player.startHereHint": "The exported report starts at the player position",
	"player.endHere": "End here",
	"player.endHereHint": "The exported report ends at the player position",
	"player.keepAll": "Keep all",
	"player.trimPartNote": "Only this part goes into the export",
	"player.trimAllNote": "The whole recording goes into the export",
	"player.trimStart": "Start of the kept part",
	"player.trimStartHint": "Drag: start of the exported part",
	"player.trimEnd": "End of the kept part",
	"player.trimEndHint": "Drag: end of the exported part",

	"keys.space": "Space",
	"keys.toggle": "Play or pause",
	"keys.skip": "Back or forward {seconds} seconds",
	"keys.steps": "Previous or next step",
	"keys.problems": "Next or previous error or signal",
	"keys.speed": "Slower or faster",

	"marker.error": "Error",
	"marker.signal": "Signal",
	"marker.action": "Step",
	"marker.navigation": "Page load",
	"marker.tab": "Tab",
	"marker.commentKind": "Comment",
	"marker.screenshot": "Screenshot",

	"tabs.name": "Tab {number}",

	"signal.deadClick": "Nothing changed after click «{label}»",
	"signal.rageClick": "{count}+ clicks on «{label}» within {seconds} s",
	"signal.cpuBusy": "Main thread busy over {share}% for {seconds} s",
	"signal.memoryGrowth": "JS heap grew from {from} to {to}",
	"signal.longFrame": "Page froze for {seconds} s",
	"signal.longFrameAfter":
		"Page froze for {seconds} s after {action} «{label}»",
	"signal.action.click": "click",
	"signal.action.input": "input",
	"signal.action.submit": "submit",
	"signal.action.keydown": "key press",
	"signal.scriptIn": "{name} in {file}",
	"signal.errorInSuccess": "{request} → {status} with {error}",
	"signal.slowRequest": "{request} took {seconds} s",
	"signal.heavyAnswer": "{request} answered {size} KB",
	"signal.heavyUncompressed": "{request} answered {size} KB uncompressed",

	"unit.megabytes": "{value} MB",

	"issues.cookieNotSent": "cookie {name} not sent: {reasons}",
	"issues.cookieRejected": "Set-Cookie {name} rejected: {reasons}",

	"step.click": "Clicked",
	"step.input": "Changed",
	"step.submit": "Submitted",
	"step.keydown": "Pressed",
	"step.withLabel": "{verb} «{label}»",
	"step.tabOpened": "Opened {tab}",
	"step.tabActivated": "Switched to {tab}",
	"step.tabClosed": "Closed {tab}",
	"step.navigated": "Navigated to",
	"marker.screenshotOf": "Screenshot ({trigger})",

	"event.key": "key {key}",
	"event.navigation": "navigation {url}",
	"event.tab": "tab {number} {action}",
	"event.pluginError": "{plugin} error: {message}",
	"event.issue": "Chrome issue {code}",
	"event.longFrame": "long frame {ms} ms",
	"event.screenshot": "screenshot ({trigger})",
	"event.video": "video",
	"event.replay": "replay",

	"unit.bytes": "{value} B",
	"unit.kilobytes": "{value} KB",
	"unit.ms": "{value} ms",
	"unit.seconds": "{value} s",

	"list.empty": "Nothing recorded.",
	"list.showEarlier":
		"↑ {count, plural, one {# row} other {# rows}} before the part",
	"list.hideEarlier":
		"↑ Hide {count, plural, one {# row} other {# rows}} before the part",
	"list.showLater":
		"↓ {count, plural, one {# row} other {# rows}} after the part",
	"list.hideLater":
		"↓ Hide {count, plural, one {# row} other {# rows}} after the part",
	"list.contextErrors": "{count, plural, one {# error} other {# errors}}",
	"list.outsideReplay": "Outside the exported part: no replay at this time",
	"list.emptyPart": "Nothing in the exported part.",
	"list.commentCount":
		"{count, plural, one {# comment on this row} other {# comments on this row}}",
	"list.commentRow": "Comment on this row",

	"frames.summary": "Frame {duration} ms, input blocked {blocking} ms",
	"frames.bar": "Scripts {scripts} ms, style and layout {layout} ms",
	"frames.forcedLayout": "forced layout {ms} ms",

	"vitals.good": "good",
	"vitals.needsImprovement": "needs improvement",
	"vitals.poor": "poor",

	"metric.cpu": "Main thread",
	"metric.heap": "JS heap",
	"metric.nodes": "DOM nodes",
	"metric.overTime": "{metric} over time",
	"metric.label": "Performance metric",
	"metric.noSample": "no sample at this time",
	"metric.busy": "{percent}% busy",
	"metric.nodeCount": "{count, plural, one {# node} other {# nodes}}",

	"info.chapters": "Chapters",
	"info.chaptersHint":
		"The report as scenes: page loads, tab switches and pauses. A row moves the player there.",
	"info.steps": "{count, plural, one {# step} other {# steps}}",
	"info.failedRequests":
		"{count, plural, one {# failed request} other {# failed requests}}",
	"info.errors": "{count, plural, one {# error} other {# errors}}",
	"info.signalCount": "{count, plural, one {# signal} other {# signals}}",
	"info.signals": "Signals",
	"info.signalsHint":
		"Suspicious moments without an error. N and Shift+N move between them. Thresholds: {clicks}+ clicks in {window} ms, no change {dead} ms after a click, answers slower than {slow} ms or above {heavy} KB, frames that block input {blocking} ms.",
	"info.screenshots": "Screenshots",
	"info.screenshotsHint":
		"Real pixels of the browser of QA. A click shows one over the stage.",
	"screenshot.at": "Screenshot at {time}",
	"info.pageLoads": "Page loads",
	"info.pageLoadsHint":
		"Web vitals of every page load, colored by the thresholds of web.dev. A click moves the player and outlines the element.",
	"info.longFrames": "Long frames",
	"info.longFramesHint":
		"The main thread did not paint and blocked input for {blocking} ms or longer; Chrome names the scripts.",
	"info.pluginErrors": "Plugin errors",
	"info.details": "Report details",
	"info.saved": "Saved",
	"info.mode": "Mode",
	"info.browser": "Browser",
	"info.window": "Window",
	"info.language": "Language",
	"info.plugins": "Plugins with data",
	"info.none": "none",
	"info.untitled": "untitled",
	"info.openedFrom": "opened from T{tab}",
	"info.closed": "closed",
	"info.savedHere": "saved here",
	"info.visited": "Visited URLs",
	"info.performance": "Performance",
	"info.performanceHint":
		"CDP metrics of the tab on the stage over the window: one report, not a benchmark.",
	"info.overWindow": "{change} over the window",
	"info.recording": "Recording",
	"info.recordingHint":
		"What the recording cost the page, and what boom gave up to protect it.",
	"info.fullSnapshot": "Full snapshot",
	"info.upTo": "up to {ms} ms",
	"info.heavy": "heavy",
	"info.batch": "Batch serialization",
	"info.degraded": "Degraded",
	"info.degradedFrom":
		"from {time}: rarer snapshots, coarser mouse and scroll, no new inlined styles",
	"info.buffer": "Buffer",
	"info.bufferFull": "full: events before {time} went away early",
	"info.machine": "Machine",
	"info.cores": "{count, plural, one {# core} other {# cores}}",
	"info.memory": "{value} GB memory",

	"player.video": "Video of the tab",

	"sentry.event": "Sentry event",
	"sentry.project": "project {project}",
	"sentry.open": "Open in Sentry",
	"sentry.unknown": "unknown Sentry",
	"sentry.maybeDropped":
		"The page sent it; Sentry may have dropped it (sampling, rate limit).",

	"console.level.all": "All levels",
	"console.level.error": "Errors",
	"console.level.warn": "Warnings",
	"console.level.info": "Info",
	"console.level.log": "Logs",
	"console.level.debug": "Debug",
	"console.filter": "Filter messages",
	"console.level": "Level",
	"console.show": "Show",
	"console.navigations": "Page navigations",
	"console.navigationsHint": "A row for every page load and in-page URL change",
	"console.issues": "Chrome issues",
	"console.issuesHint":
		"The Issues tab of DevTools: CSP, deprecations, mixed content",
	"console.issueBadge": "issue",
	"console.inPage": "(in-page, {cause})",
	"console.sentHint": "The page sent this error to Sentry",

	"common.copy": "Copy",
	"common.copied": "Copied",

	"network.filter": "Filter by URL, GraphQL operation or trace ID",
	"network.errorsOnly": "Errors only",
	"network.downloadHar": "Download HAR",
	"network.all": "All",
	"network.method": "Method",
	"network.status": "Status",
	"network.path": "Path",
	"network.type": "Type",
	"network.size": "Size",
	"network.time": "Time",
	"network.pending": "pending",
	"network.mockedHint":
		"Mock mode answered from a loaded report: the backend never saw this request",
	"network.mocked": "mocked",
	"network.blocked": "blocked",
	"network.hasTrace": "Has a trace ID",
	"network.failed": "failed",
	"network.headers": "Headers",
	"network.request": "Request",
	"network.response": "Response",
	"network.copyLink": "Copy link",
	"network.linkCopied": "Link copied",
	"network.copyCurl": "Copy cURL",
	"network.closeDetails": "Close details",
	"network.blockedByChrome": "Blocked by Chrome",
	"network.redirectTo": "Redirect to",
	"network.remoteAddress": "Remote address",
	"network.protocol": "Protocol",
	"network.answeredBy": "Answered by",
	"network.answeredByMock":
		"boom mock mode, the recorded answer of another report",
	"network.servedFrom": "Served from",
	"network.notFromServer": "{source}, not from the server",
	"network.frame": "Frame",
	"network.oopFrame": "(out-of-process frame or worker)",
	"network.responseHeaders": "Response headers",
	"network.requestHeaders": "Request headers",
	"network.noBody": "No body.",
	"network.binary": "[binary: {size, plural, one {# byte} other {# bytes}}]",
	"network.truncated": "Cut to {kept} of {size}.",

	"export.label": "Export steps",
	"export.testCase": "Test case",
	"export.testCaseHint":
		"Qase case in Markdown: title, preconditions, steps, expected result",
	"export.businessCase": "Business case",
	"export.businessCaseHint":
		"Actors, pages, happy path, error scenarios, test data",
	"export.playwright": "Playwright test",
	"export.playwrightHint":
		"Runs the steps against the stand; red until the bug is fixed",
	"export.playwrightHar": "Playwright test with recorded answers",
	"export.playwrightHarHint":
		"Also saves boom.har: the test answers first-party API requests from it",
	"export.testCaseInstructed": "Test case by your instruction",
	"export.businessCaseInstructed": "Business case by your instruction",
	"export.instructedHint":
		"Chrome rewrites the case on this computer; the instruction is under More",

	"instructions.title": "Instructions for AI",
	"instructions.menuHint":
		"Your instructions for the bug draft and the cases; Chrome applies them on this computer",
	"instructions.intro":
		"Gemini Nano in Chrome rewrites a document by your instruction on this computer; nothing leaves it. The model writes in English; in Russian, Chrome translates the result. An empty field keeps the usual document.",
	"instructions.bugDraft": "Bug draft",
	"instructions.testCase": "Test case",
	"instructions.businessCase": "Business case",
	"instructions.placeholder":
		"For example: short steps without selectors, add a Severity line",
	"instructions.save": "Save",
	"instructions.cancel": "Cancel",
	"instructions.notSaved": "The instructions were not saved: {reason}",
	"instructions.copyDraft": "Copy bug draft by your instruction",
	"instructions.copyDraftHint":
		"Chrome rewrites the bug draft on this computer, then boom copies it",
	"instructions.draftCopied": "Bug draft by your instruction copied",
	"instructions.downloading":
		"Chrome downloads the model, once: {loaded, number, percent}",
	"instructions.writing": "Chrome writes by your instruction…",
	"instructions.failed": "Chrome did not write the document: {reason}",

	"draft.summary": "Summary",
	"draft.tbd": "TBD",
	"draft.tbdExpected": "TBD: expected behavior",
	"draft.tbdActual": "TBD: actual result",
	"draft.tbdTitle": "TBD: action and wrong result",
	"draft.steps": "Steps to reproduce",
	"draft.preconditions": "Preconditions: {list}",
	"draft.open": "Open {url}",
	"draft.expected": "Expected result",
	"draft.actual": "Actual result",
	"draft.requestNoise":
		"Failed third-party requests and blocked images and fonts: {count}, see the report → Network",
	"draft.scriptNoise":
		"Console errors from third-party scripts (widgets, ads): {count}, see the report → Console",
	"draft.artifacts": "Artifacts",
	"draft.reportFile":
		"boom report: {file} (replay, console, network, application state, environment{tabs, plural, =0 {} other {; tabs: #}})",
	"draft.stand": "stand {stand}",
	"draft.checkSignal": "Check, boom signal: {label}",
	"draft.tabOpens": "The page opens a new tab {url}",
	"draft.goToTab": "Go to the tab {url}",
	"draft.type": "Type «{value}» into «{label}»",
	"draft.submit": "Submit the form «{label}»",
	"draft.click": "Click «{label}»",
	"draft.browser": "browser",
	"draft.window": "window {size}",
	"draft.mobile": "mobile {browser}",
	"draft.desktop": "desktop {browser}",
	"draft.language": "language {language}",
	"draft.identifiers": "Identifiers",
	"draft.files": "(files: {list})",
	"draft.comments": "QA comments",

	"case.anonymous": "Signed-out user",
	"case.noData": "none",

	"test.expected": "Expected: TBD",
	"test.generated":
		"Generated by boom from {url}. Review the test data before it goes into a repository.",
	"test.goToTab": "Go to tab {number}",
	"test.submit": "Submit «{label}»: the click or Enter before it sent the form",
	"test.password": "sign in: the report masks passwords",
	"test.failedAnswer": "{request} answered {status} in the report",

	"state.view": "State view",
	"state.now": "At the player time",
	"state.changes": "Changes",
	"state.title": "State at the player time",
	"state.noSnapshot": "No plugin snapshot before this moment.",
	"state.pluginEvents": "Plugin events",
	"state.noChanges":
		"No state changes: the plugins recorded one snapshot per key or none.",
	"state.watchPlaceholder": "Watch a path, for example cart.items",
	"state.watch": "Watch a path",
	"state.neverChanged": "This path never changed.",
	"state.actions": "{count, plural, one {# action} other {# actions}}: {list}",

	"env.stand": "Stand",
	"env.sentryTunnel": "tunnel",
	"env.routing": "Routing cookies",
	"env.routingNote":
		"The snippet sets these cookies on the stand and reloads the page, so a developer opens the bug with the same backend branches and experiment groups.",
	"env.copySnippet": "Copy environment snippet",
	"env.snippetCopied":
		"Snippet copied: paste it into the stand's DevTools console",
	"env.restoreStorage": "Also restore localStorage of {origin}",
	"env.noRouting": "No routing cookies: the stand serves its default branches.",
	"env.pageCookies": "Page cookies",
	"env.pageCookiesNote":
		"Cookies that change the page view or hide popups and banners.",
	"env.storage": "Storage",
	"env.storageNote":
		"Web Storage of the top document at the last arm, page load or save before the player time, by origin. JSON values are shown parsed.",
	"env.cut": "(cut, {length} characters)",
	"env.identifiers": "Identifiers",
	"env.identifiersNote":
		"Identifiers that the plugins found in the report, in time order. A click moves the player to the first request with the identifier.",
	"env.links": "Links",
	"env.linksNote":
		"Links that the plugins built from the identifiers of the report.",

	"diff.sum.environment": "Environment: {change}",
	"diff.sum.steps": "Steps differ from step {step}: {a} | {b}",
	"diff.sum.failedA": "Failed in A only: {request}",
	"diff.sum.failedB": "Failed in B only: {request}",
	"diff.sum.consoleA": "Console error in A only: {text}",
	"diff.sum.consoleB": "Console error in B only: {text}",
	"diff.sum.request": "Request {subject}: {difference}",
	"diff.sum.response": "Response {subject}: {change}",
	"diff.sum.state": "State {subject}: {change}",
	"diff.onlyInA": "{path} only in A: {value}",
	"diff.onlyInB": "{path} only in B: {value}",
	"diff.field.status": "status",
	"diff.field.failure": "failure",
	"diff.field.server": "server",
	"diff.none": "none",
	"diff.body": "(body)",
	"diff.chars": "{count} chars",

	"diff.empty": "Open a second report with Compare with….",
	"diff.stop": "Stop comparing",
	"diff.match":
		"The reports match: same environment, steps, answers and state.",
	"diff.causes": "Most likely causes first",
	"diff.steps": "Steps",
	"diff.stepsNote":
		"Matched steps side by side; a step of one run only is highlighted. The first one is where the runs diverge.",
	"diff.requests": "Requests",
	"diff.inA": "In A only",
	"diff.inB": "In B only",
	"diff.console": "Console errors",
	"diff.state": "State at the end",
	"diff.more": "{count, plural, one {# more change} other {# more changes}}",

	"search.placeholder": "Search the report",
	"search.matchCase": "Match case",
	"search.regex": "Regular expression",
	"search.results":
		"{count, plural, =0 {Nothing found} one {# result} other {# results}}",
	"search.all": "All",
	"search.indexing": "Indexing words…",
	"search.pageText": "Page text",

	"screenshot.download": "Download",
	"screenshot.downloadDrawing": "Download with drawing",
	"screenshot.back": "Back to replay",

	"landing.pageTitle": "boom: the bug is already recorded",
	"landing.reportFile": "Report file",
	"landing.drop": "Drop a report here",
	"landing.release": "Release to open",
	"landing.dropChoose": "or click to choose a .boom.zip file.",
	"landing.dropLocal": "It opens in this browser and goes nowhere.",
	"landing.eyebrow": "Open source · Chrome extension",
	"landing.title": "The bug is already recorded",
	"landing.lead":
		"boom is a dashcam for QA in Chrome. It keeps the last five minutes of a test stand tab, and one key turns a bug into a report file.",
	"landing.openDemo": "Open the demo report",
	"landing.install": "Install boom",
	"landing.demoOpening": "Opening the demo report…",
	"landing.demoLoading": "Loading the demo report… {progress}",
	"landing.cta":
		"Not sure yet? Open a real report of a promo code that a demo shop refused.",
	"landing.ctaWord": "replay",
	"landing.footerInstall": "Install and update",
	"landing.footerDemo": "Demo report",
	"landing.footerNote":
		"Reports open in this browser. The page sends them nowhere.",

	"landing.stage": "Stage",
	"landing.arm": "Arm",
	"landing.armClause": "First, arm the tab once",
	"landing.armDetail":
		"Click the boom icon on a stand page and Arm and reload. Chrome shows a yellow bar while boom records.",
	"landing.debugBar": "“boom” started debugging this browser",
	"landing.cancel": "Cancel",
	"landing.armButton": "Arm and reload",
	"landing.armNote": "Keeps the last 5 min of this tab",
	"landing.test": "Test",
	"landing.testClause": "Then test as you always do",
	"landing.testDetail":
		"No screen recorder, no steps to repeat. The last five minutes stay in your browser, ready when the bug shows up.",
	"landing.bufferNote": "of the last 5:00 kept in this browser",
	"landing.press": "Press",
	"landing.pressClause": "See a bug, press three keys",
	"landing.pressDetail":
		"The editor opens on what just happened. Keep the part that matters, comment on a request, draw over the page.",
	"landing.pressNote":
		"The editor opens with the last 5 minutes. Trim, comment, export.",
	"landing.handOver": "Hand over",
	"landing.handOverClause": "Hand over one file",
	"landing.handOverDetail":
		"One zip with the replay, console, network, state and the stand. The developer drops it here and sees what you saw.",
	"landing.handOverNote":
		"Paste the draft into the tracker and attach the file.",

	"landing.part.replay": "Replay",
	"landing.part.replayFact":
		"The video of the tab over a real DOM: open the HTML of any moment in DevTools. A tab that the page opened is in the same report.",
	"landing.part.timeline": "Timeline",
	"landing.part.timelineFact":
		"Errors, signals, steps and screenshots on one line. N goes to the next problem.",
	"landing.part.infoFact":
		"Chapters, slow answers, screenshots and the web vitals of every page load.",
	"landing.part.networkFact":
		"Every request with headers, bodies and timing. Copy cURL for one, HAR for all.",
	"landing.shotAlt":
		"The {part} of a boom report of a refused promo code in a demo shop",
	"landing.showcase": "What the developer gets",

	"landing.board": "Faster to the cause",
	"landing.tile.problems": "Problems find you",
	"landing.tile.problemsLine":
		"Failed requests, dead clicks, errors inside a 200, a frozen page.",
	"landing.tile.diff": "Two runs, one diff",
	"landing.tile.diffLine": "Record the good case and the bad one.",
	"landing.tile.diffElement":
		"{count, plural, one {# difference} other {# differences}}",
	"landing.tile.backend": "Backend in one click",
	"landing.tile.backendLine": "A request ID links to Sentry and logs.",
	"landing.tile.test": "The bug becomes a test",
	"landing.tile.testLine": "A Playwright test that stays red until the fix.",
	"landing.tile.testElement": "1 failed",
	"landing.tile.answers": "Recorded answers",
	"landing.tile.answersLine":
		"Check a frontend fix against the answers that QA saw.",
	"landing.tile.answersElement": "Mock mode",
	"landing.tile.draft": "A bug draft, written",
	"landing.tile.draftLine":
		"Steps, failures and identifiers by the QA template.",
	"landing.tile.private": "Nothing leaves the browser",
	"landing.tile.privateLine":
		"boom sends nothing over the network and masks passwords.",
	"landing.tile.privateElement": "0 requests",

	"landing.installTitle": "Install in one command",
	"landing.installLead":
		"Without administrator rights. boom updates itself every hour and restarts when no tab records.",
	"landing.unix": "macOS and Linux",
	"landing.inTerminal": "In Terminal",
	"landing.inPowerShell": "In PowerShell",
	"landing.installSteps":
		"Then, once, in <code>chrome://extensions</code>: turn on Developer mode and keep it on, drag the <b>extension</b> folder that the command opened onto the page, and pin boom.",
	"landing.updateNow": "To update now",
	"landing.sourceTitle": "Build it in one command",
	"landing.sourceLead":
		"boom is not in the Chrome Web Store yet. The command needs Git and mise.",
	"landing.sourceSteps":
		"Then, once, in <code>chrome://extensions</code>: turn on Developer mode, click <b>Load unpacked</b>, choose the folder <code>boom/.output/chrome-mv3</code>, and pin boom.",

	"file.unnamed": "The file",
	"file.notReport": "{file} is not a boom report",
	"file.newer": "{file} needs a newer boom viewer",
	"file.damaged": "{file} is damaged: the manifest names another schema",

	"file.schema": "{file} has a report schema that this viewer does not read",

	"search.navigation": "navigation",
	"search.page": "page",

	"popup.detach.canceled": "Recording stopped: the debugging bar was closed.",
	"popup.detach.closed": "Recording stopped: the tab or its renderer closed.",
	"popup.detach.other": "Recording stopped: {reason}.",
	"popup.debugExported":
		"{count, plural, one {Exported # line} other {Exported # lines}}",
	"popup.mockLoaded":
		"{answers, plural, one {# answer} other {# answers}} to replay on {hosts}; {skipped} without a full body go to the network.",
	"popup.noHost": "no host",
	"popup.chooseReport": "Choose a report file…",
	"popup.videoFailed": "The video did not start: {reason}",
	"popup.armMock": "Arm with recorded answers and reload",
	"popup.armReload": "Arm and reload",
	"popup.armReloadHint":
		"Reloads this tab and records it from the first request",
	"popup.armNow": "Arm without reload",
	"popup.armNowHint": "Records from now; the page keeps its state",
	"popup.stop": "Stop and save report",
	"popup.stopHint": "Downloads one report file of the recording",
	"popup.openLast": "Open last {minutes} min",
	"popup.openLastHint": "Trim, comment and export the report",
	"popup.quickSave": "Quick save",
	"popup.startRecording": "Start recording",
	"popup.addVideo": "Add tab video",
	"popup.disarm": "Disarm tab",
	"popup.status.paused":
		'Recording paused: another extension put its frame into this page, and Chrome does not let boom record such pages. The last minutes are kept, and boom resumes when the frame goes away. To keep recording, set that extension\'s Site access to "On click". The buttons open every extension with a frame in the browser: Chrome does not tell which one is in this tab.',
	"popup.status.mock":
		"Mock mode: API requests that the report {report} has get its recorded answers; the rest go to the network. Reports of this tab mark the mocked answers.",
	"popup.status.recording":
		"Recording this tab and the tabs it opens. Stop to save the report.",
	"popup.status.armed":
		"Like a dashcam, boom keeps the last {minutes} minutes. Saw a bug? Open them to trim, comment and export.",
	"popup.status.armedVideo":
		"Like a dashcam, boom keeps the last {minutes} minutes, with the video of this tab. Saw a bug? Open them to trim, comment and export.",
	"popup.status.idle":
		"Arm this tab to keep its replay, console, network and app state.",
	"popup.state.paused": "Paused",
	"popup.state.recording": "Recording",
	"popup.state.armed": "Armed",
	"popup.state.idle": "Not recording",
	"popup.load.large":
		"The buffer of this page is large (full snapshot {ms} ms). Network and console stay complete.",
	"popup.load.heavy":
		"Recording is heavy on this page (full snapshot {ms} ms). Network and console stay complete.",
	"popup.load.degraded":
		"Recording is heavy on this page, so boom records the replay coarser: rarer snapshots, coarser mouse and scroll, no new inlined styles (full snapshot {ms} ms). Network and console stay complete.",
	"popup.load.evicted":
		"The buffer is full: the oldest events went away before the window ended.",
	"popup.load.full":
		"Always record {host} in full (applies when the tab is armed again)",
	"popup.updateReady": "boom {version} is ready.",
	"popup.updateReadyArmed":
		"boom {version} is ready. Restarting stops the recording of this tab.",
	"popup.restart": "Restart boom to update",
	"popup.openReport": "Open a report",
	"popup.openExtension": "Open the extension {id}…",
	"popup.copyDraft": "Copy bug draft",
	"popup.draftCopied": "Bug draft copied",
	"popup.draftCopiedHint": "Attach the downloaded file to the bug.",
	"popup.keepLast": "Keep last",
	"popup.fewerMinutes": "Fewer minutes",
	"popup.moreMinutes": "More minutes",
	"popup.min": "min",
	"popup.incognitoOff": "boom cannot record incognito windows",
	"popup.incognitoAllow": "Allow…",
	"popup.openPlugins": "Manage plugins…",
	"popup.moreOptions": "More options",
	"popup.mockTitle": "Replay answers from a report",
	"popup.mockHint":
		"Arm the tab with the backend answers of a report, to check a frontend fix against them.",
	"popup.debugLog": "Debug log",
	"popup.debugHint":
		"A file that describes what boom did, to report a problem of boom itself. No page data.",
	"popup.debugExport": "Export debug log",

	"editor.pageTitle": "boom editor",
}
