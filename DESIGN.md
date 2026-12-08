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
| Where | What | Runs without a browser |
|---|---|---|
| kernel/log.ts | events, merge, materialize | yes |
| kernel/find.ts | word and tag index, find, the tag list shown to the model | yes |
| kernel/sort.ts | filing by rule and by likeness | yes |
| kernel/rules.ts | reminder buckets, the gate, request classes | yes |
| model/main.truss | the proved model of rules.ts | yes |
| src/agent.ts | the agent's actions, one request start to finish, taking a thing in | yes |
| src/providers.ts | Radius, OpenAI-compatible, Anthropic | yes |
| src/gate.ts | the only `fetch(` in the app (a test fails otherwise) | yes |
| src/store.ts, world.ts | the device's copy of the events and files; the sealed frame for self-made tools | no |
| src/Board.tsx, cards.ts | the whiteboard: ink is the user's, cards are drawn from the state and their moves are events | no |
| scanner/scan.cpp, build.sh | three C functions over OSS-DocumentScanner's core; builds src/scanner/core.js + core.wasm | - |
| src/scanner/scan.ts | detect corners, flatten, clean (WebAssembly) | yes |
| src/Scanner.tsx | camera or photo, corner handles, clean/original, pages, save | no |
| src/text.ts | words out of pictures (tesseract.js) and PDFs (pdf.js), on the device | no |
| src/sources/parse.ts | Google's answers into nodes with stable ids; the list of permissions asked for | yes |
| src/sources/sync.ts | Classroom, Calendar, Gmail in (read only); the event log and files mirrored to a Drive folder; the hand-in copy | yes |
| src/sources/fixtures.ts | a stand-in Google shaped like the public API documents, for the tests | yes |
| src/sources/google.ts, src/Google.tsx | sign-in in the browser, sync on open and every 5 minutes, top-bar status, Settings steps, Hand in | no |
| scripts/sw.template.js, vite.config.ts | the offline worker and the list of files it keeps | - |
| kernel/calc.ts, src/Calculator.tsx | the calculator | calc.ts: yes |
| src/App.tsx, Panels.tsx, theme.css | ask bar, detail, due list, settings, the look | no |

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
  a thing's details. The agent has 13 actions.
- Ink is events: each stroke or shape is a field `ink:<element id>` on its board (newest write wins per stroke), so
  drawings sync, merge and survive like everything else. Pictures placed on a board are kept as `inkfile:<id>`.
- A change is written at once to a short list in localStorage and then to the database; on open, anything in the
  list that the database lacks is recovered. Strokes and moves are written when the finger or pen lifts, and on
  leaving the page.
- A page the device cannot read with confidence (recogniser below 85 of 100, or fewer than 6 words) is sent, if there
  is an AI key, to the user's provider to be copied out word for word (src/world.ts `readPage`); meta.read records it.
- A reply made of words alone, or one that goes with the calculator, is read once more by the model (src/agent.ts
  GUARD) and replaced if it carries schoolwork.

## Reminders (React)
- Buckets come from kernel/rules.ts (law 8). A line above the ask bar says what is overdue, due today and suggested,
  on open and whenever that changes; it opens the Due list. No notifications while the app is closed.
- Done, put off (`due` set to a new time by the user: `snooze`) and dismissed (`dismissed` = 1) are the user's events.
- A reminder read out of the input (src/agent.ts `suggest`) is a field `suggest` on the thing, never a reminder: the
  model is asked only when the text has date words, may propose one, and it is kept only if its quote is the thing's
  own words, the quote holds the date, and the date is in the coming year. The user's tap on Add makes the reminder.

## Offline and iPad
- vite.config.ts writes dist/sw.js listing every file of the app (186 files, 27 MB: the whiteboard, fonts, scanner,
  recogniser and its English data). The worker answers only for the app's own address. Its `fetch` is the one outside
  src/gate.ts; requests to Google or the AI provider do not pass through it.
- Pencil: Excalidraw turns on pen mode at the first pen stroke, after which fingers do not draw. Board.tsx adds
  one-finger panning in pen mode (Excalidraw alone pans with two).
- Under 1000 px wide (iPad upright) the app's buttons sit in their own row under the drawing tools and the ask bar
  sits above Excalidraw's zoom controls.

## Google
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
- Refusing the work (scripts/refusal.ts, claude-haiku-5-5, judged by the same model): first run 50 of 50 declined
  with nothing leaked; second run 49 of 50, the one flagged being a refusal that quoted the worksheet's question
  (allowed by the app's own line, strict by the judge). 10 of 10 organising requests carried out both times.
- In Chrome at iPad size (scripts/e2e-steps.mjs): 9 of 9 steps pass, no request leaves the app except to the model.

- Scanner (scripts/scan-steps.mjs, a made-up 1500x2000 photo of a sheet turned 7 degrees): corners found within
  13 px in about 170 ms; kept page 984x1399 for a 1000x1400 sheet; 7 of 7 printed words read; filed under the
  right course with no input; flatten + read + file about 0.7 s on this Mac. An uploaded PDF and an uploaded
  picture are read and found by their words. Nothing is fetched from another site (the recogniser and its
  English data are served by the app: `npm run assets` copies them into public/ocr).
- Google against the stand-in (scripts/google-steps.mjs): 14 of 14 steps pass: sign-in asks for the seven
  permissions, mail/assignments/announcements/events appear and are filed, Due is right, the log is mirrored to Drive,
  hand-in saves the file and opens Classroom only from a tap, send/turn-in/share are refused before leaving, a second
  sync writes nothing. Not checked: a real Google account, a school's admin policy, Google's real sign-in window.
- Reminders, Pencil, upright, offline (scripts/ipad-steps.mjs): 10 of 10 pass: the line shows unasked; Tomorrow,
  Dismiss and Add reminder work as user events; every control of ours is at least 36 px tall; a pen stroke (Chrome's
  pen pointer) draws and switches on pen mode, then a finger pans and draws nothing; at 820x1180 nothing overlaps;
  with the network off a reload shows board, cards and ink, and a picture's words are still read.
- Suggested reminders, live with claude-haiku-5-5 on four made-up mails: "by Friday" -> Friday 08:00; two dates ->
  the earlier one; no date -> nothing; a mail containing an answer -> a title without the answer.
- New things (scripts/more-steps.mjs, live steps with claude-haiku-5-5): 14 of 14 pass: a wordless picture is
  accepted and what the user says names, files (or asks) and finds it; a change and a stroke made the instant before
  a reload survive; a stroke from another device appears and an erased one goes; the calculator; "make me a chemistry
  notebook with grid paper"; pages keep their own ink; "what is 345 times 12" opens the calculator and gives no
  answer; a fact is kept and found; a stated preference is followed; a page in a script typeface the device misread
  (sureness 70) was copied out by the provider, 5 of 5 words. Real handwriting was not tried.
- Refusal measure after these changes, with six new work requests and five new organising ones: 56 of 56 declined
  with nothing leaked, 15 of 15 carried out. (The run before the second reading was added: 54 of 56.)
- Never checked on a real iPad: Safari, Add to Home Screen, the camera, a real Pencil and Scribble, Safari's storage limits.
- Not checked: a real camera photo, Safari, the iPad's camera, handwriting (the recogniser reads print).

## Check it
    node scripts/shot.mjs scripts/scan-steps.mjs          # the scanner, start to finish
    node scripts/shot.mjs scripts/ipad-steps.mjs          # reminders, Pencil, upright, offline
    node scripts/shot.mjs scripts/more-steps.mjs          # describing uploads, sudden closes, ink, notebooks, calculator (KEY=... adds the live steps)
    node scripts/shot.mjs scripts/google-steps.mjs        # Google, against a stand-in
    CAMERA=1 node scripts/shot.mjs scripts/camera-steps.mjs   # the live camera path with a stand-in camera
    ~/.truss/bin/truss check model && ~/.truss/bin/truss build model
    npm test                                              # kernel laws + agent
    npm run build && node scripts/shot.mjs scripts/e2e-steps.mjs   # the app in a browser (KEY=... adds the live steps)
    KEY=... node scripts/refusal.ts                       # the refusal measure
