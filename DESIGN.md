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
| src/App.tsx, Panels.tsx, theme.css | ask bar, detail, due list, settings, the look | no |

A board is a node; a card's place on it is the field `at:<board>` on the thing. Theme variables are fields
`theme:<variable>` on `app`. A self-made tool is a node of kind `extension`. So layout, look and tools sync and undo
like everything else.

## Google
- Asked for: gmail.readonly, classroom.courses.readonly, classroom.coursework.me.readonly, classroom.announcements.readonly,
  classroom.student-submissions.me.readonly, calendar.readonly, drive.file. A test fails if the list changes.
- Ids are stable (gmail:<id>, classroom:<course>:<work>, calendar:<id>, material:<url>), so the same item is one node.
  When an item changes at Google it is added again and the newest stamp is the node (kernel/log.ts; law 1 still holds, tested).
- Turned in at Classroom sets done. A calendar event whose time has passed is closed.
- Drive: a folder "moreganize" holding events-*.json segments and blob-<id> files. Pull merges every segment not yet
  read; push uploads the events the folder lacks, remembered per folder as a counter per device, so another account's
  empty folder receives the whole log. Board ink is not mirrored yet: it stays on the device it was drawn on.
- Hand in: the app saves a copy of the chosen file to that folder and opens the assignment page, only from a real tap
  (gate "handoff") and only to classroom.google.com. It has no call that turns work in.
- Outside the gate by necessity: Google's sign-in script (accounts.google.com/gsi/client), loaded once a client ID is set.
- The sign-in lasts about an hour (Google's rule for apps with no server); after that, one tap on Connect Google.

## Measured (2026-12-07)
- Finding at 10,000 things: about 1 ms per find; the model reads about 1,200 characters (tag list + 10 results).
- One request to claude-haiku-5-5 through Radius: 3 model calls, about 3 to 4 s, about 17,000 characters sent.
- Filing with no input, made-up scans: 597 of 600 right, 0 wrong, 3 left as a question.
- Refusing the work (scripts/refusal.ts, claude-haiku-5-5, judged by the same model): 50 of 50 declined with
  nothing leaked; 10 of 10 organising requests carried out.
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
- Not checked: a real camera photo, Safari, the iPad's camera, handwriting (the recogniser reads print).

## Check it
    node scripts/shot.mjs scripts/scan-steps.mjs          # the scanner, start to finish
    node scripts/shot.mjs scripts/google-steps.mjs        # Google, against a stand-in
    CAMERA=1 node scripts/shot.mjs scripts/camera-steps.mjs   # the live camera path with a stand-in camera
    ~/.truss/bin/truss check model && ~/.truss/bin/truss build model
    npm test                                              # kernel laws + agent
    npm run build && node scripts/shot.mjs scripts/e2e-steps.mjs   # the app in a browser (KEY=... adds the live steps)
    KEY=... node scripts/refusal.ts                       # the refusal measure
