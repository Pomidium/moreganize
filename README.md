# moreganize

**Updates:** Use the same bookmark every time. On this Mac, opening Moreganize online loads the deployed version. If you’re already working, finish any forms and tap **Refresh** when prompted. Offline, the last complete copy remains available. Never clear site data to update.

**First run:** Start with **Scan school papers**, or choose **Organize my schoolwork**, **Organize tasks**, or **Start a notebook**. For account sync and AI, choose **Set up sync, AI and other options**. On a Mac, double-click **Open school setup.command** to start directly at the school connection. [Open the full guide](http://localhost:4173/?setup=all) or [go straight to AI](http://localhost:4173/?setup=ai). Keys stay on this device and are sent only to the selected provider. Finding models checks the list; testing them sends a short question, not your files. Every step is optional. Tap **Finish later** to use the board, then **Setup** on the left to resume. The review shows skipped steps separately from verified connections. **Settings** is for changing existing preferences.


## ▶ Open the app: http://localhost:4173/

This address works on the Mac running Moreganize. On the Desktop, double-click **Moreganize** to open it. On an iPad, localhost refers to the iPad itself.

A visual organizer for projects, personal tasks and school. Your scans, files, mail, Classroom assignments and calendar land on it as tagged, linked
cards. You ask for what you need, by typing or by writing with the Pencil, and an agent finds it, arranges it and
reminds you. It reads and organises; it never sends anything for you and never does the schoolwork.

**Organize** (⌘K or Ctrl+K from the board) opens a workspace across your library. Type in one field to find existing items. Choose **+ Inbox** (or ⌘/Ctrl Enter) to make a note; Enter alone never creates one. Inside a project, **+ Project name** adds the same note to the project and Inbox together. Tap a title to change its list, date or projects, or the circle to finish it. Empty secondary lists appear when used. Choose **Select** to work on several rows at once. A project references the original, so removing a membership never deletes the file. Select all matching rows (including later pages) to change workflow, set a date, complete, reopen or remove a shared project in one batch. Undo steps back through the last 20 organizer changes while this window stays open.

**Today** includes overdue and due-today items even when Waiting. Next works without dates, Reference holds material, and Done can be reopened. Search all items by words in titles, descriptions, tags, indexed text, notebook page titles, sections, projects and workflow. Exact titles rank above passing mentions. Notebook titles, sections, and typed page text are searchable. Use `?` for examples. Try `project:"Japan Trip" is:waiting -cancelled`, `type:file "tax return"`, or `is:open before:tomorrow`, then Save search for a live shortcut. `before:` and `after:` exclude the day named, use local time, and filter by due date. `is:today` includes overdue work. This is a local text search, not automatic transcription of handwriting or images.

**Library** on the right shows the same items by subject, timeline, topic, deadline and relationship. Pick a subject and switch views to narrow the list. Unit and chapter filters appear when the heading or tags identify them. Timeline can use the item date (including a clearly labelled printed date) or date added, grouped by day, week or month. On phones tap Filters. Tap a title for details or Open to read.

The local sorter can recognize distinctive combinations of study terms on scans and files without prior examples. It is a vocabulary-based fallback, not a guarantee. Check **Needs a subject**, or use **Change subject** to replace a filing. Undo is available in the Library. Suggested relationships are distinct from actual links. These views don't copy files or move cards.

**Find a sheet without its title.** Try “can I pull up the chemistry sheet? I forgot what it’s called”, “the one I wrote on”, or “no, the other one”. A clear match opens on the board; otherwise choose a preview or add a clue. Follow-ups use the current board's recent choices. A deliberate pick helps rank repeat requests (“again”) without saving what you typed. This works locally without an AI key.

**Find it by a note.** Expand a paper and choose **Searchable note**. Type a clue or, with a provider configured, choose **Transcribe with AI** to send just the ink preview. Review and save. The note belongs to that page and is searchable on the board and in Library. It is a snapshot, not live recognition. Removing a note leaves the ink intact.

**What went with this?** Tap **Related** on a sheet, or ask after working on it. Packets, assignment attachments, topics, earlier choices and the upload batch can give clues. Suggested matches aren't confirmed links. Picking a companion remembers that you used the two together; **Undo** removes that link. This doesn't join their pages or change either class.

**Search by appearance** in the board’s Ask field: try “find the worksheet with a blue graph on page two”, “the sheet with a table I scanned two weeks ago” or “red landscape image”. Physical page numbers, color, orientation, ruled lines, axes and grids work locally on original PDFs, scans and images. Subject words and approximate dates improve ranking. These are visual guesses, not recognition of what a diagram means. Tap a preview to open the page. The first pass renders pages on demand and caches small previews on this device; Stop keeps partial results.

**Library → Assignments** groups attachments and confirmed links with possible matches from mail, announcements, files, scans and notes. Suggestions use matching Classroom links or distinctive shared terms, not just a shared course. Use Link, Unlink or × to correct them. Ask can inspect related materials by reading an assignment.

**Due** flags open assignments due tomorrow, offers related materials inline, and distinguishes a personal snooze from the school deadline. It shows deadline revisions when an existing Classroom assignment changes on import. A personal snooze remains separate. A matching message that mentions an extension can prompt a check; it never changes the deadline automatically. These are in-app alerts, not push notifications.

**Tools → Index handwriting** previews selected freehand strokes, or all freehand strokes on the current board/page if nothing is selected. Type a local description or explicitly transcribe the preview with your configured AI provider. Review before saving. Search the saved words in Library and use Go to handwriting to return. This is a snapshot: repeat indexing on the same strokes to update the text.

For automatic transcription, open a notebook and enable **Tools → Auto-index this notebook**. Off by default. On this device only, while the app is open, a 15-second pause after an edit triggers a paid-provider request if configured. Only the edited page’s freehand strokes are rendered. The transcription updates one searchable entry per page, separate from manual snapshots. Check Tools for errors. Closing the app before the request completes may skip the update; edit again or index manually.

**Settings → Google: mail and Classroom** offers the Mac setup download and pairing instructions. A code alone doesn't verify delivery. Check each service separately: the last check time is from the connector, and “Items received” means this pairing has delivered an email or Classroom assignment/post, not necessarily a new one at the last check. A successful empty check leaves that service pending.

The whiteboard works locally with optional password-encrypted backups and private encrypted sync. Composio background sync uses a separate private Worker in your Cloudflare account.

## Open it

- **On an iPad:** the existing GitHub Pages copy is separate from local Forgejo releases. The Mac-only preview is not an iPad address.
- **On a Mac:** double-click `Open moreganize.command` (needs Node 22 or newer).
- **Publish on this Mac:** commit on `main`, then double-click `Publish moreganize.command` or run `git push forgejo main`. The Mac deployment agent builds [the private repository](http://127.0.0.1:3035/pomid/moreganize) in a separate directory and activates it at [localhost:4173](http://localhost:4173/). Refresh when the app offers an update. GitHub Pages is not changed.
- **Roll back:** revert the unwanted commit on `main` and push again. The local deployment log is `~/.local/share/moreganize-forge/deploy.log`. The repository and deployed copy live on the same Mac; neither is an off-device backup.

## Account & backup

**Before switching over**, open [V1 readiness](V1%20readiness.html). Keep separate originals until your own restore test passes. If a storage warning appears, keep the tab open and free up space outside Moreganize. Retry is automatic, but closing the tab or a crash while storage is full can lose work held only in memory.

- **No linked account:** Account → Back up without account → choose a password → Download .mgz. No network is needed after installation. Keep the file on another device. Each independent export is a standalone backup; use a fresh profile for recovery. For ongoing transfers between devices use sync or re-export from the same portable board.
- **Check a backup:** In Account → Import file choose the file, enter its password and press **Check only**, not Import & merge. When signed in, expand **Check a backup without importing**. Verification checks the encrypted file, database, stored record and attachment hashes and referenced inline images; it cannot know whether you originally captured everything.

Choose **Create account** in Setup on any device. Pick a username and a password of at least 10 characters. Keep the password safe — it cannot be reset. Choose **Sign in** on your other devices. The service has room for three accounts total, not three devices. Anyone with the link can register while space remains. You can always skip sync and work on one device.

- In **Settings**, select **Automatically organize Gmail and Google Classroom** to open Google setup. Complete authorization to start imports. Manage or stop imports on this device in Settings. A Mac-based collector needs the Mac awake to collect updates.
- On iPad, use the same Home Screen app each time. Each device keeps a working copy and an encrypted backup. Wait for **Synced** before switching devices.
- **Export .mgz** downloads an encrypted copy with your notebooks, cards, ink, tools, reminders, imported school content and files. Keep one on a separate device. Settings, sign-in details and API keys are excluded.
- **Automatic sync:** new accounts sync automatically. For a legacy local backup, sign in on the original device. Choose **Enable sync**. Wait for **Synced**. On another device choose **Sign in**, not Create account, with the same username and password. Only one account should be linked per browser profile. If two devices already have separate accounts, use a fresh browser profile rather than replacing one.
- While signed in and open, changes are encrypted before upload to a separate Cloudflare Worker. It stores encrypted event batches and file chunks, not your password or API settings. This includes imported school content. Idle devices check about every 20 seconds and on return to the app. Wait for **Synced** before switching. After a full reload, sign in again. Local edits made offline merge after reconnecting. Signing out pauses sync; it does not delete either copy. Keep an independent export for recovery.
- **Manual transfer:** on the other device, select **Account → Import file** and enter the password. Import merges changes into the browser, not the original file. You can register the imported board as a cloud account.
- Use a private browser profile for each board. Signing out stops backups; it does not hide or encrypt the browser's existing local copy. If two windows edit the same account, sign out and back in to merge before saving.
- Google school connections are optional and no longer mirror the board to Drive. Existing Drive copies are untouched.

## Set it up

In the guide, under **Your devices**, choose **Create account**, **Sign in**, or **Use this device only**. You can skip any step. Return with **Setup** on the board.

- **AI key.** Radius, any OpenAI-compatible provider, or Anthropic. Choose **Strong** for requests and entity creation and **Fast** for automatic filing, dates and scan transcription. Each has its own thinking level. Leave Fast blank to reuse Strong. The Ask bar can override the default for one AI request; the final content check still uses Strong. Without a key,
  asking still works as a plain word search. The text of what you ask about is sent to that provider.
  **Thinking level** under Model controls reasoning effort for supported models. Higher levels can take longer and cost more. Use **Test** after changing it. **Model default** sends no effort override.
- **AI usage & privacy.** The default is 50 model requests per browser per local day, including retries, tests and review calls. Zero disables model calls. This is not a spending limit; set one with your provider. Automatic AI filing, ambiguous paper search and scan image uploads are separate opt-ins, reset on provider or key changes. Local filing and text recognition remain available.
- **Google** (mail, Classroom, calendar), four ways, all read-only; Settings walks through each:
  - **Composio (recommended)**: choose **Open school setup** from the Mac app and select **Check my connections**. After verification choose **Connect this Mac** to sync without copying a code. Use a private code only for another device or a separate browser session. No API key is needed. Use Composio For You and Cloudflare. The Mac checks Gmail and Classroom while awake. Your devices can get the latest copy even when the Mac is off. Includes no Calendar or Drive. See [setup and data handling](composio/README.md).
  - *Your own script*: paste a small script into script.google.com and deploy it. No Google Cloud, no payment details.
  - *Google Cloud client ID*: for school imports and explicitly saving an attachment to your Drive. Some accounts are asked
    for payment details; someone else can make the ID for you.
  - *Reader on a Mac*: for a school that allows neither. Double-click `Connect school account.command`, sign in to
    the school account in the window it opens, and paste the code it shows into the app on each device. Every half
    hour while the Mac is awake it reads Classroom (assignments, due dates) and the inbox (sender, subject, first
    lines) with no window, and leaves it sealed for the app; other devices get what the Mac last read.
    `Disconnect school account.command` undoes all of it. It needs the GitHub CLI signed in (that is where the sealed
    text is left) and has not yet been run against a real school account.
  - Or not connected: add things with Scan and + Add.
- **Where keys live.** The AI key and pairing code stay on this device. Personal sync keeps the Composio login on the Mac. Only the advanced all-cloud route uses a project key as a Worker secret.

## Using it

- **Search** in the bottom bar by word without an AI key, or **Ask** with a key. A tag on its own, like `#course/biology`, always searches locally. Tap a match for details. Local search leaves existing cards in place and offers **Undo** when it adds cards to the board.
- **Due → + Reminder** lets you enter a title and local date and time without AI. Reminders appear inside the app. You can undo adding, completing, dismissing or rescheduling one.
- **Draw and hold**: in Draw, make a line, rectangle, oval or triangle with the Pencil and keep the tip
  still at the end for half a second. Drag before lifting to aim the line or resize the shape. Lines snap
  near horizontal, vertical and 45° angles; near-squares and near-circles become exact. Lift right away
  to keep ordinary handwriting. The result stays one erasable ink stroke.
- **Erase with the Pencil**: while drawing freehand, tap the board twice quickly in the same spot with the tip.
  This selects the eraser without leaving dots. Choose Draw to write again. Safari cannot read taps on the barrel.
- **Write a request** on the board, select it, tap *Ask what I wrote*.
- **Scan** → take a photo, then **+ Another page**, or **Choose pictures** and select several. Tap a thumbnail to check the crop, rotate, move or remove it. **!** marks a page whose edges need checking. **Sheet** evens uneven lighting; **Clean** uses the existing white-paper filter; **Original** keeps the original colors. Tap **Preview** to inspect the result.
- Tap **Save** once. The app reads the images and infers packet boundaries from headings, page numbers, continuation cues, class and earlier corrections. A photo stays individually searchable even when part of a packet. An uncertain page is kept, not thrown away. The saved scan is the processed page; keep the camera original if you need it.
- **Write on the board.** Use a Pencil or mouse directly on one page and then the next. Drag the title bar in selection mode to rearrange sheets. Search by words on the page or use **Library → On board**. A packet unfolds together. Open a sheet full size to turn to other packet pages or export **Packet PDF** with your ink.
- **Correct a guess** with **Split** or **Join** on the sheet. Join uses the next distinct group from the upload, or a nearby open sheet. You can also type “make them separate pages” or “join these sheets” after retrieval. **Undo** reverses the correction and its learning. Learning is local, based on similar page pairs, not a blanket preference. It does not cut up existing PDFs.
- If filing stops, keep the tab open, free space and retry. You can close and reopen Scan in that tab after a partial failure. Unfinished photos do not survive reloading. Before relying on the library, use **Account & backup** to export an encrypted copy off-device and test restoring it.
- **More → Save PDF** is an optional fixed PDF export during scanning. **Add** and drag-and-drop import files directly, without a description step. Open the card later to describe it or download the original.
- **Keep anything**: "remember that my locker code is 4412", "from now on show things in a grid". Facts are found
  again by asking; preferences are followed.
- **Tools → New notebook** creates a named notebook with graph, lined, blank or dotted paper. Choose **Create on board** to write beside the rest of your work, or **Open full page** to focus. Drag a closed cover by the title and tap **Open here** to unfold it on the board. The cover arrows flip the preview; tap the miniature sheet to write. In the notebook, swipe the page counter, tap the page edges, or use Page Up and Page Down. Turning past the last page adds a blank sheet. **← Board** returns to the board with the cover. Change the paper in **Tools** for the current board or whole notebook without losing your writing.
- **Contents** opens the page index in either view. Use the pencil to name a page or start a section, the star to bookmark it, and **Pin file** to attach an item already in the library (including a scan). Search matches page names, sections, pinned titles, typed canvas text and indexed handwriting. **Download PDF** prints the sheets and lists pinned items by name; it does not copy their contents. Keep a separate encrypted **Account → Export .mgz** backup for originals.
- **Tools → New board → Create on board** nests a live board here. Draw in the middle of its preview to start inside it, or drag a card by its title and release over the preview to move it into that board. After lifting your pen, linger at the left or right edge to go up a level. Tap the edge or use Back if your device doesn't support hover. Repeat at any level.
- **Tools → Create entity** builds a reusable panel from checkboxes, counters and text fields, no AI needed. Give each field a label, then **Create & open**. Entries save automatically. Find your panels, notebooks, templates and stickers in **Tools → Library**.
- **Write directly in Ask or Search** with Apple Pencil and iPad Scribble enabled. The field expands as you write or type. Tap Ask or Search, or press Return. Scribble itself needs no AI key. Other fields still offer the optional AI handwriting pad.
- **Have it build things**: "make me a weekly planner template", "make a gold star sticker", "build me a checklist
  tool". Templates and stickers are drawn onto the page; tools open in their own panel.
- **It reorganises**: when you refile something, things like it that the app had only guessed follow (with an Undo).
  "Put these in chronological order" and "tag them by month" work as said.
- **Calculator**: **Tools → Calculator**, “open the calculator”, or from the menu. The agent opens it; it does not do the sum.
- **Graph** shows tags as hubs. **Due** lists what is overdue, today, this week and later; a line above the ask bar
  says so without being asked. Things can be marked done, put off or dismissed.
- A tag you remove from a card is never suggested for it again; dashed orange tags are questions, one tap to keep or drop.

## Local storage and copies

In Settings → Device storage, request persistent storage where supported. Keep a separate encrypted .mgz copy. If a save fails, keep the app open and free storage elsewhere; it retries automatically. JSON rescue copies contain events, not attachment bytes, and are not encrypted.

Open the updated app in **the same browser, profile and site** as before (on iPad, use the same Home Screen app).
It imports existing events, pending changes and files automatically into an Alabaster SQLite base and a small local edit journal. Database downloads and encrypted backups combine the two. The old
IndexedDB stores remain as a backup, not a destination for new writes. Close old tabs before updating; reload to
see changes from another tab. If storage is full, free space elsewhere and retry. Don't clear this site's data:
that removes both copies. The local database needs room for the old data plus the new file and working memory.

In **Settings → Your data**, **Save Alabaster (.db)** downloads the database, including scans and uploaded files.
Keep it private. For example, run `python3 alabaster.py --db moreganize-YYYY-MM-DD.db search biology` with the
actual downloaded filename. The app doesn't open `.db` files: **Save a copy** and **Merge a copy** still use
JSON events only. Neither download includes local settings or sign-in credentials.

## Changing the rules

Edit the Truss sources in **model/**, not kernel/policy.generated.ts. Run `npm run policy` on the Mac with Truss installed, then `npm test`. Builds reject stale generated code. The iPad runs these algorithms offline without a compiler or remote server.

- **events.truss** — ID union, batch undo, observed removals and last-writer registers.
- **search.truss** — word boundaries and stemming, posting accumulation, intersection, exclusions, PDF matching and scoring.
- **filing.truss** — evidence combination, sender history, competing tags and conflict resolution across linked pages.
- **sync.truss** — save and retry scheduling, backup status and observed clocks.
- **sheet.truss** — paper estimation, interpolation and RGB correction.
- **policy.truss** — model routing, reminders, gate and other shared rules.

TypeScript handles browser APIs, string/Map adapters, library calls, UI, agent tool execution, graph traversal, remaining indexing and orchestration. Fractional vector math and calculator functions still use JavaScript math. The WebAssembly scanner handles perspective correction.

## How it is built

[Find the right file and regression check](ARCHITECTURE.md) · [Contributor instructions](AGENTS.md)

One set of events is stored; everything shown is computed from it. [DESIGN.md](DESIGN.md) explains the event laws, proofs, and historical measurements.

| Folder | What is in it |
|---|---|
| `kernel/` | the core: events, finding, filing, reminders, the gate's rules |
| `model/` | Truss decision rules, contracts and native comparison grid |
| `src/` | the app: screens (capitalised files), the agent, storage; `sources/` is Google, `scanner/` is the scanner |
| `public/` | icons and fonts, served as they are |
| `reader/` | the reader on a Mac: Classroom and the inbox read in a signed-in browser, for schools that block the other ways |
| `scripts/` | what the build needs |
| `checks/` | the app driven in a real browser, and against a real AI provider |
The core (`kernel/`) has no screen and no network. One gate (`src/gate.ts`, decided by `kernel/rules.ts`) stands between the app and everything outside:
it refuses anything another person would receive, and anything it does not recognise.

    npm install
    npm test                 # the laws, the agent, the scanner core, the Google sources
    npm run build            # the app, in dist/
    npm run verify           # regression groups on that build, with disposable browser profiles
    DEVICE=1 node checks/shot.mjs checks/tablet-steps.mjs  # tablet accounts, keyboard and layout
    node checks/shot.mjs checks/e2e-steps.mjs      # the app driven in Chrome (see DESIGN.md for the rest)

## Not yet

Board and notebook handwriting is not indexed silently. Use Tools → Index handwriting. Handwritten annotations on files are not yet indexed. Google signs a browser app in for an hour at a time; the app
renews it on your next tap.

## Credits

- [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT): the whiteboard.
- [OSS-DocumentScanner](https://github.com/ossappscollective/OSS-DocumentScanner) (MIT): the page finding and cleanup,
  its C++ core compiled to WebAssembly unchanged.
- [pdf-lib](https://pdf-lib.js.org/) (MIT): builds multi-page PDFs on the device.
- [opencv-mobile](https://github.com/nihui/opencv-mobile) / OpenCV (Apache-2.0): under the scanner.
- [tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0) and [pdf.js](https://github.com/mozilla/pdf.js)
  (Apache-2.0): reading words on the device.
- [learnharness](https://github.com/amosblomqvist/learnharness): the look (colours, type scale, the three typefaces)
  follows its values; no code was taken from it.
- JetBrains Mono, Source Sans 3 and CMU Serif (SIL Open Font License).

MIT licensed.

## Textbooks and filing corrections

- **Write on a file:** open a PDF, choose **Mark up image** on an image or **Read as book** on text. Write directly with Pencil or a mouse; a finger turns fitted pages and pans when zoomed. Each stroke saves in Moreganize on that file and page. Use the title menu to switch files or **⇄** to alternate between the last two. **Eraser** removes strokes; **Undo** acts on the visible pages during this session. **Read** turns off ink. **Marked PDF ↓** makes a separate PDF with your marks. Download original always gives the untouched source.
- Select an uploaded PDF card and choose **Open PDF**. Swipe across the fitted pages or use the arrow keys. Wide windows show facing pages after the cover in longer documents. Choose **One page** for a larger single page. Text files have a **Read as book** button. Enter a PDF page number and press **Go**, or search the book and tap a matching excerpt. The reader remembers the last page on this device. If the PDF includes printed page labels they appear beside the controls.
- In **Ask**, try “Which page covers aquifers?” or “Open page 47 of Earth Science”. Page matches are local, including on devices without an AI key. Ask uses printed number labels when the PDF supplies them; **Go** always counts from the first PDF page. Search is based on words, not a guarantee that a chapter answers a question.
- The page index is a rebuildable device cache. Older uploads are indexed on first use. For image-only pages the first five are tried automatically; use **Read scanned pages** in the reader for the rest. Keep it open while it reads, or pause and resume. Text recognition may miss unclear print. A missing or locked PDF needs its original unlocked file.
- Correct a course with **What is it?** or a `course/…` tag. Connected scan pages and downstream attachments are checked again, including through several links. Rejected tags, explicit descriptions, manually chosen courses and Classroom courses are protected. Inspect the reason below a tag or use **Undo** on the correction. Ordinary related-item links do not carry courses.

### Shared drawing engine

`src/drawing` is the source for this board and LearnHarness’s iPad Drawing plugin. Both use the same Excalidraw version. The plugin’s `@moreganize/drawing` dependency must link to this directory. Themes, storage, questions and account data stay with each host.

To rebuild both on `npm run build`, create a git-ignored `.drawing-companion.local.json` with `{"plugin":"/absolute/path/to/ipad-drawing"}`. Optionally set `pluginsDirectory` to your local LearnHarness plugins directory to update an already installed copy. Reload the iPad page to load the new build. This does not deploy the website.

Run `node checks/shot.mjs checks/hold-pixels.mjs` and `node checks/ipad-drawing.mjs /path/to/ipad-drawing` to check visible held strokes and their saved geometry in both hosts.

### Semester regression checks

Run `node checks/semester.ts`, then repeat with `--holdout` and `--validation`. Each uses 100 fixed, independently agent-authored requests against 500+ simulated paper records, including noisy extracted text and varying amounts of course and relationship information. The first two sets are development sets. Validation is a regression set after its first run. A hit requires the target among three visible choices, or first if opening directly. Unscorable visual routes count as misses. This tests local retrieval, not live OCR, model calls or real student behavior. `--strokes-only` substitutes raw strokes for supplied textual markup, leaving explicitly saved notes alone. Run `npm run verify -- semester-restore paper-note recall` after building to check actual file recovery and the browser UI on disposable data.

### Local first, AI second

In Settings → AI usage & privacy, **AI filing & reminder suggestions on import** lets the fast model (or Strong if no Fast is set) review a newly saved paper when the local sorter still lacks a course. The background review uses extracted words, course names and up to four short related examples. Only a listed course supported by a quote can become an automatic tag. Date-based reminder suggestions are separate. Pending reviews are best effort, not a permanent queue or retroactive library scan.

**Ask AI when paper search is uncertain** shows local results immediately. The selected Ask model can compare up to eight short candidates or suggest keywords to search locally. It gets your request, excerpts and context including searchable notes, not images. It cannot open a sheet or edit your collection. Direct matches, explicit tag searches and visual searches stay local. These optional checks use the same daily budget as Ask.
