# boom

boom records a bug that QA finds on a test stand and saves everything a developer needs to reproduce it in one report file.

## Language

**Report**: One zip archive with the replay, console, network, actions, environment and plugin data of one bug; the viewer on the boom site opens it.
_Avoid_: Jam, artifact, recording

**Recording**: The capture that QA starts and stops in one tab; a recording becomes a report when QA saves it.
_Avoid_: Session, capture

**Instant Replay**: A recording of the last minutes before QA pressed the button, taken from a local rolling buffer, like a dashcam.
_Avoid_: Rewind, buffer

**Tab group**: The armed tab and every tab opened from a tab of the group; one report holds them all with the switches between them.
_Avoid_: Session, window

**Editor**: The page where QA keeps a part of an Instant Replay, adds comments and exports the report.
_Avoid_: Trimmer, studio

**Context**: The requests, console entries and steps of an exported report outside the part that QA kept in the editor, stored without the replay.
_Avoid_: Surroundings, extra events

**Comment**: A note of QA in a report, on the whole report, a moment of the replay or one event, with any files attached, a voice note, or a drawing over the replay.
_Avoid_: Annotation, note

**Event**: One timestamped item in a recording: a DOM change, a console entry, a request, an action or a plugin entry.
_Avoid_: Log, record

**Action**: A user step in a recording that the viewer shows in words: a click, an input, a navigation.
_Avoid_: User event, interaction

**Plugin**: A module that teaches boom about a library or a product: it records events and snapshots in the page and tells the viewer what the stand of a report is.
_Avoid_: Tracker, integration, adapter

**Runtime plugin**: A plugin that QA adds in a JavaScript file, alone or with other plugins, without a build of boom; a report carries the files of the runtime plugins installed at save.
_Avoid_: User script, extension, add-on

**Plugin frame**: The isolated page where boom runs the viewer part of a runtime plugin.
_Avoid_: Sandbox, worker

**Environment**: The stand configuration that changes behavior: the cookies that route to a backend or change the page, and what the plugins know about the stand, such as the build and the experiment groups.
_Avoid_: Context, config

**Mock mode**: Arming a tab so that its API requests get the recorded answers of a loaded report instead of the backend's.
_Avoid_: Replay mode, stub, fake backend

**Signal**: A suspicious moment that leaves no error, computed from the report: a rage click, a dead click, an error inside a successful answer, a slow or heavy answer, a cookie or answer that Chrome blocked, a frozen page, a busy main thread, a growing JS heap.
_Avoid_: Warning, issue, problem

**Chapter**: A part of a report between two page loads, tab switches or long pauses, titled by its page or first step.
_Avoid_: Segment, scene, section

**Debug log**: boom's own record of what it did in the tabs (arming, debugger sessions, plugins, saves) that QA turns on and exports as a separate file to debug boom; it holds no page data.
_Avoid_: Trace, diagnostics, log

**Demo report**: A sample report of a hotel search on a test stand that the start page of the boom site opens for people who have no report of their own.
_Avoid_: Example, sample, showcase

**Bug draft**: Text for a bug description in a tracker that boom builds from the facts of a report.
_Avoid_: Ticket, summary

**Instruction**: Text of QA that tells the on-device model of Chrome how to rewrite one kind of document: the bug draft, the test case or the business case.
_Avoid_: Prompt, template, preset
