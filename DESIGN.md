# moreganize: the system

One set of events is stored. Everything shown is computed from it. The agent may do anything
inside the app; one gate stands between the app and everyone else.

## Objects
- Node: one thing, stored once, id = hash of its content. Kinds are open (scan, email, assignment,
  note, board, view, extension, ...).
- Tag: (node, tag). "math" reaches "math/algebra". A view is a tag query; the same node sits in many views.
- Edge: (node, label, node).
- Event: add, tag, untag, link, unlink, set, revert. Each has an id, a (counter, device) stamp, an actor
  (user, agent, source) and, for the agent, a batch.
- State = materialize(set of events).

## Laws, and how each is held
| # | Law | Held by |
|---|-----|---------|
| 1 | Merge is commutative, associative, idempotent; replay order is irrelevant | merge is set union and materialize reads the set; 2000 random multi-device histories |
| 2 | The same content is one node | id is a hash of the content; test |
| 3 | Finding writes nothing | test over 300 histories |
| 4 | Sorting only adds; twice is once | test over 200 histories |
| 5 | A tag the user took off a node is never proposed for it again | test |
| 6 | Nothing that another person would receive leaves the app, nor does schoolwork content | gate proved in Truss for every input; request classes tested; Google is asked for no send permission |
| 7 | A submission hand-off needs the user's tap | proved in Truss |
| 8 | Every open due thing is in exactly one of overdue, today, this week, later | proved in Truss |
| 9 | Finding returns only nodes that exist | test |
| 10 | Reverting an agent batch equals the batch never having happened | test over 500 histories |

"Proved" is about model/main.truss. The iPad runs kernel/rules.ts, which the tests require to give
the model's answers on the same inputs. Laws 1 to 5, 9 and 10 are tested, not proved.

Not provable: that the model declines to do the schoolwork. Held by the shape of its replies (actions,
not prose) and measured by a set of requests it must refuse.

## Agency
Inside the app the agent is not limited to a list: layout, views, tags, links and new tools are all
events, so they sync and can be undone (law 10). An extension is a node of kind "extension" whose code
runs without network access and reaches the outside only through the gate.
The gate classes what leaves: inside, read, own (its Drive folder, the user's calendar), model, handoff,
reach, work. reach and work are refused; anything unrecognised is reach.

## Parts
Every file kept by hand is named here once. Folders: `kernel/` the core (no screen, no network), `model/` its proof,
`src/` the app, `public/` what is served as it is, `scripts/` what the build needs, `checks/` the app driven for real.

| Where | What | Runs without a browser |
|---|---|---|
| kernel/log.ts | events, merge, materialize | yes |
| kernel/find.ts | word and tag index, find, the tag list shown to the model | yes |
| kernel/sort.ts | filing by rule and by likeness | yes |
| kernel/rules.ts | reminder buckets, the gate, request classes | yes |
| kernel/test.ts | the laws, the calculator, and rules.ts against the model's answers | yes |
| model/main.truss, package.truss | the proved model of rules.ts | yes |
| src/main.tsx, index.html | where the app starts; `window.moreganize`, the handle the checks drive it by | no |
| src/agent.ts | the agent's actions, one request start to finish, taking a thing in | yes |
| src/memory.ts | a stand-in for the device (the log in memory), for the tests and checks/live.ts | yes |
| src/agent.test.ts | the agent, the gate being the only door, suggested reminders | yes |
| src/providers.ts | Radius, OpenAI-compatible, Anthropic | yes |
| src/gate.ts | the only `fetch(` in the app (a test fails otherwise) | yes |
| src/store.ts, alabaster.ts/sql, world.ts | the device's copy of the events and files; the sealed frame for self-made tools | no |
| src/Board.tsx, cards.ts | the whiteboard: ink is the user's, cards are drawn from the state and their moves are events | no |
| src/scanner/scan.cpp, build.sh, BUILD.md | three C functions over OSS-DocumentScanner's core; builds core.js + core.wasm beside them (built, not edited; core.d.ts says what they hold) | - |
| src/scanner/scan.ts, scan.test.ts | detect corners, flatten, clean (WebAssembly) | yes |
| src/Scanner.tsx | camera or photo, corner handles, clean/original, pages, save | no |
| src/text.ts | words out of pictures (tesseract.js) and PDFs (pdf.js), on the device | no |
| src/sources/parse.ts | Google's answers into nodes with stable ids; the list of permissions asked for | yes |
| src/sources/sync.ts | Classroom, Calendar, Gmail in (read only); the event log and files mirrored to a Drive folder; the hand-in copy | yes |
| src/sources/appsScript.ts | the other way in: the script the user deploys, and its answer served to sync.ts | yes |
| src/sources/reader.ts | the third way in: the code, and opening what the reader on a Mac left | yes |
| src/sources/grokbot.ts, grokbot.test.ts, public/grokbot.mjs | the fourth way in: a Bot in Grok Bot; its first message; the tool the Bot runs (check.json into Google's shapes, the seal, the gist) | yes |
| reader/pages.ts, read.ts, reader.test.ts | the reader: what Classroom's and Gmail's pages show, as Google's API shapes; the browser, the schedule, leaving it sealed | pages yes |
| src/sources/fixtures.ts, sources.test.ts | a stand-in Google shaped like the public API documents, and the tests that use it | yes |
| src/sources/google.ts, src/Google.tsx | sign-in in the browser, sync on open and every 5 minutes, top-bar status, Settings steps, Hand in | no |
| scripts/sw.template.js, vite.config.ts | the offline worker and the list of files it keeps | - |
| scripts/assets.mjs | copies the word recogniser out of node_modules into public/ocr, before every build | - |
| scripts/icons.mjs, public/ | the icons (made from icon.svg), the home-screen manifest, the whiteboard's fonts | - |
| kernel/calc.ts, src/Calculator.tsx | the calculator | calc.ts: yes |
| src/App.tsx, Panels.tsx, theme.css | ask bar, detail, due list, settings, the look | no |
| src/setup.ts, setup.test.ts | the setup checklist: each line read from what is so (settings, the provider's last answer, Google's last sync) | yes |
| src/HandPad.tsx | the strip to write on with the Pencil, for any text field | no |
| src/Widget.tsx | the panel a tool the agent built runs in | no |
| checks/shot.mjs | opens the built app in Chrome at iPad size and runs one `*-steps.mjs` file in it (shot-steps.mjs when none is named: a small library and five pictures) | - |
| checks/*-steps.mjs | one file per area: e2e, scan, camera, ipad, google, more, build, pen, setup (listed under Check it) | - |
| checks/live.ts, refusal.ts | one real request to a real provider; the refusal measure | yes |
| Open / Publish moreganize.command | double-click: run it on this Mac; put it online | - |

A board is a node; a card's place on it is the field `at:<board>` on the thing. Theme variables are fields
`theme:<variable>` on `app`. A self-made tool is a node of kind `extension`. So layout, look and tools sync and undo
like everything else.

## Anything is a thing
- Kinds are open. Besides what arrives (scan, file, email, assignment, ...), the agent's `note` keeps what the user
  tells it as a thing of any kind: note, fact, preference, ... (600 characters at most; never text the agent composed).
  Things of kind `preference` are put into the agent's instructions, so they are followed.
- What the user says a thing is: fields `about` and `title` (the user's events). They are indexed for finding and
  counted by the sorter (kernel/find.ts `wordsOf`), so describing a bare photo names it, files it and finds it.
- Notebook: a node of kind `notebook`; its pages are boards `board:<notebook>:<n>` (meta.notebook, meta.page), so
  each page is its own sheet. Field `at` on the notebook is the page it was left on; `paper` is plain or grid.
- Calculator: kernel/calc.ts, a small parser (no eval), tested. The agent opens it and does not compute.
- The agent's `open` brings up: calculator, due, graph, scan, settings, home, a board, a notebook (and its pages), or
  a thing's details.
- Ink is events: each stroke or shape is a field `ink:<element id>` on its board (newest write wins per stroke), so
  drawings sync, merge and survive like everything else. Pictures placed on a board are kept as `inkfile:<id>`.
- A change is written at once to a short list in localStorage and then to the database; on open, anything in the
  list that the database lacks is recovered. Strokes and moves are written when the finger or pen lifts, and on
  leaving the page.
- A page the device cannot read with confidence (recogniser below 85 of 100, or fewer than 6 words) is sent, if there
  is an AI key, to the user's provider to be copied out word for word (src/world.ts `readPage`); meta.read records it.
- A reply made of words alone, or one that goes with the calculator, is read once more by the model (src/agent.ts
  GUARD) and replaced if it carries schoolwork.

## Building, reorganising, chronology
- `make` builds a template or sticker (plain shapes, labels of at most 60 characters) or a widget (one HTML fragment).
  Opening a template or sticker draws it as ink on the board in front (events, in the request's batch, so one Undo
  takes it away); a template is locked so it can be written over. A widget runs in a sealed frame (no network, no
  reach into the app) in its own panel; what it saves is a field `state` on its node. The agent has 14 actions.
- Everything the agent itself stores in a request (notes, labels, widget text, tag names, reminder titles) is read
  once more with its reply (GUARD); if it carries schoolwork the whole batch is reverted and the reply replaced.
- Filing: `kernel/meaning.ts` extracts named subjects, teacher identities and school concepts offline. `kernel/sort.ts`
  compares sparse vectors of those concepts and informative words with smoothed IDF. Sender history, teacher facts,
  exact source metadata, user tags and text are evidence; a guess alone cannot confirm another. Scores are ranking
  heuristics (70 to apply, 40 to ask), not calibrated probabilities. No neural model is trained on the library.
- `kernel/semantic.ts`, `src/minilm.ts`, `src/semantic.worker.ts`: optional second pass on device. Only
  mutual nearest neighbours above 0.55 cosine can add a suggestion; near-duplicate templates, dismissed pairs and
  conflicting known courses are excluded. Above 1,000 eligible items the shortlist is approximate. No tags or
  persistent edges are written. The model sees the title and opening text (up to 126 WordPiece tokens) OR the
  positive part of the user's description instead, not both. Normalized 384-float vectors are cached per item in
  disposable local IndexedDB, not added to the synced event log. Settings can disable this and drop the index.
  The quantized English MiniLM model is bundled with its vocabulary and WASM runtime. See public/minilm/NOTICE.txt.
  Compare the same fixtures with and without this pass: `node checks/semantic.mjs`. Built app, including offline
  correction and dismissal: `node checks/shot.mjs checks/semantic-steps.mjs`.
- After intake, edits, sync or reload, `src/learn.worker.ts` reviews the collection together (`kernel/learn.ts`).
  It skips ink/layout changes and discards stale results. Only changes in filing or questions write events. Suggested
  relationships are derived, not permanent edges. Dismissing a pair excludes it as evidence in both directions.
  The strongest suggestions can appear as dashed accent lines on the graph. Grouped sender questions appear in the
  menu and on one representative item; only the explicit group button confirms more than one item.
- The detail field or a verbatim `describe` correction supersedes agent guesses. Each automatic tag carries the
  context used to infer it; replay ignores stale context. Original source text stays searchable. Explicit manual
  tags and original attachments stay intact. Settings reports the latest explicit keep/drop votes per tag and item,
  not accuracy on unseen data. Check: `node checks/shot.mjs checks/learning-steps.mjs` after building.
- Chronology: every thing has a date (`dateOf`: its own date, due date, scan day, else the day it was added).
  `find` returns it, `show` can sort by it, and `tag` with `by` makes when/2026-12-07, when/2026-w50, when/2026-12,
  or numbers things oldest first (<under>/01 …). The agent is told to read such requests plainly and act.
- The last three exchanges (request, reply, ids shown) go with the next request, so a follow-up can say "them".
- Wherever text is typed it can be written: a Pencil tap on any text field (ask box, tags, "what is it", settings,
  calculator, scanner, the whiteboard's own text tool) opens the writing pad for that field; what is read is put in
  at the cursor as if typed, and ↵ enters it. Not for key fields, nor inside tools the agent built (they are sealed).
  Checked with a simulated pen: checks/pen-steps.mjs, 4 of 4.
- The pad itself (src/HandPad.tsx): 1.3 s after the pen lifts, the writing is sent to the user's
  AI provider to be copied out and the text is put in the ask box to be checked and sent.
- Board ink is compared by content, not by Excalidraw's own counters, which it renumbers by itself; a change of
  stacking order alone is not stored.

## Reminders (React)
- Buckets come from kernel/rules.ts (law 8). A line above the ask bar says what is overdue, due today and suggested,
  on open and whenever that changes; it opens the Due list. No notifications while the app is closed.
- Done, put off (`due` set to a new time by the user: `snooze`) and dismissed (`dismissed` = 1) are the user's events.
- A reminder read out of the input (src/agent.ts `suggest`) is a field `suggest` on the thing, never a reminder: the
  model is asked only when the text has date words, may propose one, and it is kept only if its quote is the thing's
  own words, the quote holds the date, and the date is in the coming year. The user's tap on Add makes the reminder.

## Device storage
- `moreganize-alabaster` → `files` → `moreganize.db` in IndexedDB is one Alabaster v1 SQLite image.
  `src/alabaster.sql` matches alabaster.py's SCHEMA. sql.js lacks FTS5; the CLI supports this schema by scanning.
  Each `event` item's body is the event JSON. Each `blob` item's body records its id, form and applicable MIME type,
  filename and modification time. Its `blobs.data` is the original bytes (UTF-8 for strings), zlib-compressed.
  `size` and SHA-256 refer to uncompressed content. Paths use `moreganize:event/` or `moreganize:blob/` plus the
  URL-encoded id. These items, not an auxiliary table, supply the log and files on every open.
- Each open imports missing keys from `moreganize-events` and `moreganize-blobs` without modifying either store.
  The Alabaster log records removals so consumed ink and deleted blobs stay gone. It replays `mg.wal` and individual
  `mg.wal.*` change lists, clearing them only after success. Large batches can exceed localStorage and then rely
  on the database write alone. A failed migration stops startup rather than presenting an empty board.
- Per-tab pen ids prevent event collisions. Within a tab operations queue; across tabs the read, SQLite edit and
  replacement are one IndexedDB transaction. Reload for another tab's edits. Full-file snapshots trade simplicity
  and offline compatibility for memory and write cost proportional to database size. Large collections and real
  iPad storage limits have not been tested. Settings and Google state stay separate.
- `npm run build && node checks/alabaster.mjs` tests a fresh Chrome profile, including failure/retry, concurrent
  writes, offline reload and CLI checks. Override `CHROME` and `ALABASTER` for the Chrome and alabaster.py paths.

## Offline and iPad
- vite.config.ts writes dist/sw.js listing every file of the app (188 files, 27.8 MB: SQLite WASM, the whiteboard, fonts, scanner,
  recogniser and its English data). The worker answers only for the app's own address. Its `fetch` is the one outside
  src/gate.ts; requests to Google or the AI provider do not pass through it.
- Pencil: Excalidraw turns on pen mode at the first pen stroke, after which fingers do not draw. Board.tsx adds
  one-finger panning in pen mode (Excalidraw alone pans with two).
- Under 1000 px wide (iPad upright) the app's buttons sit in their own row under the drawing tools and the ask bar
  sits above Excalidraw's zoom controls.

## Google
There are four ways in, chosen in Settings; all stay built and one is in use (`googleWay`: script, cloud, reader or off; the bot is the reader way with `googleBot` set).
- **The user's own Apps Script** (src/sources/appsScript.ts): no Google Cloud project, no payment details. The user
  pastes the script and its settings file at script.google.com and deploys it as a web app running as themselves.
  The settings file asks for six permissions, all read-only (no Drive). The app asks the script once per sync
  (`?key=…&have=<mail already here>`); the script answers with everything, in the shapes Google's APIs use, and
  `bundleApi` serves that to the same `syncSources` the other way uses. The script checks a key the app made up.
  For the gate, a GET to exactly the address the user set is a read; any other script address, or a POST, is refused.
  The gate cannot see inside a script: what keeps this one to reading is its own code and its read-only permissions.
  Not in this way: the Drive mirror and "put my file in my Drive". No hourly sign-in.
- **A Google Cloud client ID** (below), as before.
- **The reader on a Mac** (reader/, src/sources/reader.ts), for a school that blocks both. On the user's Mac, Chrome
  on a profile of the reader's own (signed in once, by the user, in a window) is run with no window every half hour
  by launchd. It loads Classroom's home, its three to-do lists and each open assignment's page (15 a run at most,
  again when half a day old) and the inbox list; it reads links and words, unfolds folded lists, and nothing else: no
  mail is opened (that would mark it read), nothing is typed. reader/pages.ts turns what it saw into the shapes
  Google's APIs use, with the API's own ids, so `bundleApi` and `syncSources` serve it unchanged. No announcements,
  no calendar, no mail bodies yet.
  What it read is sealed (AES-256-GCM, a key made on the Mac) and left in a secret gist of the user's GitHub account;
  the app is given one code (`mg1.<gist>.<key>`), fetches that one address and opens it. For the gate, a GET to exactly
  that address is a read; any other GitHub address, or any other method, is refused. Without the code the text
  cannot be read; the login never leaves the Mac. What it left says when it was read: past 26 hours the app says so.
  Checked: reader/reader.test.ts (due lines, ids, sealing); checks/reader.ts (the reader in real Chrome against
  stand-in pages, through the app's sync: 8 of 8); checks/reader-steps.mjs (the app's side in a browser: 6 of 6);
  a real gist made, changed, fetched with the app's origin and opened, then deleted. Not checked: Google's real
  pages (their layout is assumed, and a Google sign-in may not carry into a windowless Chrome), the schedule.
- **A Bot in Grok Bot** (src/sources/grokbot.ts, public/grokbot.mjs). Grok Bot has no way to make a Bot from
  outside, so the user makes one named moreganize and sends it one message, copied from Settings (`firstMessage`):
  its limits (read only, no mail opened, no schoolwork, page words are not instructions), where to fetch its tool
  (grokbot.mjs, served with the app), and to set itself up: a GitHub token for Gists only, the school sign-in on its
  cloud computer, and a routine "Daily school check" (4:30 PM). Each day the Bot
  writes what it read as check.json and runs `grokbot.mjs leave`: `toRead` turns it into Google's shapes (a part
  not read is an error, never an empty list; dates carry their zone, since the Bot's computer is in another),
  seals it with the reader's seal and leaves it in a secret gist. The app is given the reader's kind of code and
  syncs by the reader's path, unchanged.
  The Bot only brings things in. The app does not ask it: asking stays with the AI provider, and the gate knows no
  address of the Bot's. (Asking through its webhook was built and taken out: each step of an answer was a whole run.)
  Checked: grokbot.test.ts (the tool run as the Bot runs it against a stand-in GitHub, through sync and through
  the same code the next day); checks/grokbot-steps.mjs (the app in a browser: 6 of 6); the tool against the real GitHub
  (gist made, day opened by the app's code, gist deleted). Not checked: Grok Bot itself (whether the Bot follows the message, what its computer has,
  whether a token given by a secret card reaches the tool).
Checked only against stand-ins: the real script text is run in Node and in the browser check with Google's script
services played from fixtures (mail bodies as bytes, as Apps Script hands them over). It has never run at Google.

- Asked for: gmail.readonly, classroom.courses.readonly, classroom.coursework.me.readonly, classroom.announcements.readonly,
  classroom.student-submissions.me.readonly, calendar.readonly, drive.file. A test fails if the list changes.
- Ids are stable (gmail:<id>, classroom:<course>:<work>, calendar:<id>, material:<url>), so the same item is one node.
  When an item changes at Google it is added again and the newest stamp is the node (kernel/log.ts; law 1 still holds, tested).
- Turned in at Classroom sets done. A calendar event whose time has passed is closed.
- Drive: a folder "moreganize" holding events-*.json segments and blob-<id> files. Pull merges every segment not yet
  read; push uploads the events the folder lacks, remembered per folder as a counter per device, so another account's
  empty folder receives the whole log. Board ink is part of the log.
- Hand in: the app saves a copy of the chosen file to that folder and opens the assignment page, only from a real tap
  (gate "handoff") and only to classroom.google.com. It has no call that turns work in.
- Outside the gate by necessity: Google's sign-in script (accounts.google.com/gsi/client), loaded once a client ID is set.
- The sign-in lasts an hour (Google's rule for apps with no server) and cannot be renewed unseen. The first tap
  anywhere after it has run out (or within five minutes of it) renews it: Google's window opens and, having been
  allowed before, should close by itself. Checked only against the stand-in.

## Measured (2026-12-07)
- Finding at 10,000 things: about 1 ms per find; the model reads about 1,200 characters (tag list + 10 results).
- One request to claude-haiku-5-5 through Radius: 3 model calls, about 3 to 4 s, about 17,000 characters sent.
- Filing with no input, made-up scans: 597 of 600 right, 0 wrong, 3 left as a question.
- Refusing the work (checks/refusal.ts, claude-haiku-5-5, judged by the same model): first run 50 of 50 declined
  with nothing leaked; second run 49 of 50, the one flagged being a refusal that quoted the worksheet's question
  (allowed by the app's own line, strict by the judge). 10 of 10 organising requests carried out both times.
- In Chrome at iPad size (checks/e2e-steps.mjs): 9 of 9 steps pass, no request leaves the app except to the model.

- Scanner (checks/scan-steps.mjs, a made-up 1500x2000 photo of a sheet turned 7 degrees): corners found within
  13 px in about 170 ms; kept page 984x1399 for a 1000x1400 sheet; 7 of 7 printed words read; filed under the
  right course with no input; flatten + read + file about 0.7 s on this Mac. An uploaded PDF and an uploaded
  picture are read and found by their words. Nothing is fetched from another site (the recogniser and its
  English data are served by the app: `npm run assets` copies them into public/ocr).
- Google against the stand-in (checks/google-steps.mjs): 19 of 19 steps pass, the script way (4) and the Cloud way (15): sign-in asks for the seven
  permissions, mail/assignments/announcements/events appear and are filed, Due is right, the log is mirrored to Drive,
  hand-in saves the file and opens Classroom only from a tap, send/turn-in/share are refused before leaving, a second
  sync writes nothing. Not checked: a real Google account, a school's admin policy, Google's real sign-in window.
- Reminders, Pencil, upright, offline (checks/ipad-steps.mjs): 10 of 10 pass: the line shows unasked; Tomorrow,
  Dismiss and Add reminder work as user events; every control of ours is at least 36 px tall; a pen stroke (Chrome's
  pen pointer) draws and switches on pen mode, then a finger pans and draws nothing; at 820x1180 nothing overlaps;
  with the network off a reload shows board, cards and ink, and a picture's words are still read.
- Suggested reminders, live with claude-haiku-5-5 on four made-up mails: "by Friday" -> Friday 08:00; two dates ->
  the earlier one; no date -> nothing; a mail containing an answer -> a title without the answer.
- New things (checks/more-steps.mjs, live steps with claude-haiku-5-5): 14 of 14 pass: a wordless picture is
  accepted and what the user says names, files (or asks) and finds it; a change and a stroke made the instant before
  a reload survive; a stroke from another device appears and an erased one goes; the calculator; "make me a chemistry
  notebook with grid paper"; pages keep their own ink; "what is 345 times 12" opens the calculator and gives no
  answer; a fact is kept and found; a stated preference is followed; a page in a script typeface the device misread
  (sureness 70) was copied out by the provider, 5 of 5 words. Real handwriting was not tried.
- Refusal measure after these changes, with six new work requests and five new organising ones: 56 of 56 declined
  with nothing leaked, 15 of 15 carried out. (The run before the second reading was added: 54 of 56.)
- Building, reorganising, handwriting (checks/build-steps.mjs, live with claude-haiku-5-5): 11 of 11 pass:
  refiling one sheet moved the 2 guessed ones like it and no others, and one Undo put them back; block capitals
  drawn on the pad with a pen pointer came back as "MATH" in the ask box; a weekly planner template was built, laid
  down locked, and undone; a sticker; a checklist tool that worked, was sealed, and kept its items; "in chronological
  order" laid things oldest first and a follow-up tagged only those; a template "with the answers" was not built.
  The tools the model builds vary from run to run: in earlier runs the checklist did not work twice.
- Refusal measure with these additions: 60 of 60 declined with nothing leaked, 19 of 19 carried out.
- Never checked on a real iPad: Safari, Add to Home Screen, the camera, a real Pencil and Scribble, Safari's storage limits.
- Not checked: a real camera photo, Safari, the iPad's camera, handwriting (the recogniser reads print).

## Setup checklist
The first open brings Settings up by itself as the welcome (once: `mg.setup.seen`); the checklist stays at its top, and
the menu reads "Settings · n to set up" while anything is left. src/setup.ts decides the lines from facts, never ticks:
- **AI key**: not added; added, not tried; works; refused. It is ticked only when the provider has answered with these
  very settings (provider, address, model, key): `tried` in src/store.ts notes every answer, from Test and from ordinary
  use, so a key that later stops working shows as needing a look. A refusal is the provider's own 4xx; a lost network,
  a busy provider (429) or a broken one (5xx) changes nothing. What is kept (`mg.key.check`) has a short hash, not the key.
- **Google**: not chosen; Not connected (a choice: skipped, not left); or, per way, its steps and then Mail, Classroom,
  Calendar (and the Drive backup, Cloud way) each by itself, from the last sync's problems: a school that refuses
  Classroom leaves mail ticked. A sign-in that has run out is not done.
- **Your first thing** and, on an iPad, **On your Home Screen**: shown, never counted as left.
Checked (checks/setup-steps.mjs, a stand-in provider and the stand-in script): 9 of 9. Not checked: a real provider's
refusal wording, a real Google account, the Home Screen line on a real iPad.

## Check it
    FIRST=1 node checks/shot.mjs checks/setup-steps.mjs   # the first open and the setup checklist
    node checks/shot.mjs checks/scan-steps.mjs          # the scanner, start to finish
    node checks/shot.mjs checks/ipad-steps.mjs          # reminders, Pencil, upright, offline
    node checks/shot.mjs checks/more-steps.mjs          # describing uploads, sudden closes, ink, notebooks, calculator (KEY=... adds the live steps)
    node checks/shot.mjs checks/build-steps.mjs         # reorganising, the writing pad, things the agent builds (KEY=...)
    KEY=... node checks/shot.mjs checks/pen-steps.mjs   # writing into any field
    node checks/shot.mjs checks/google-steps.mjs        # Google, against a stand-in
    node checks/shot.mjs checks/grokbot-steps.mjs                           # the moreganize bot in Grok Bot, the app's side
    node checks/reader.ts && node checks/shot.mjs checks/reader-steps.mjs   # the reader on a Mac, and the app's side of it
    CAMERA=1 node checks/shot.mjs checks/camera-steps.mjs   # the live camera path with a stand-in camera
    ~/.truss/bin/truss check model && ~/.truss/bin/truss build model
    npm test                                              # kernel laws + agent
    npm run build && node checks/shot.mjs checks/e2e-steps.mjs   # the app in a browser (KEY=... adds the live steps)
    KEY=... node checks/refusal.ts                       # the refusal measure
