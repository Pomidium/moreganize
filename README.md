# moreganize

## ▶ Open the app: https://pomidium.github.io/moreganize/

On an iPad: open that link in Safari, tap Share, then **Add to Home Screen**.

A whiteboard for school. Your scans, files, mail, Classroom assignments and calendar land on it as tagged, linked
cards. You ask for what you need, by typing or by writing with the Pencil, and an agent finds it, arranges it and
reminds you. It reads and organises; it never sends anything for you and never does the schoolwork.

It is a web app with no server: everything is kept on your device, and optionally mirrored to a folder in your own
Google Drive.

## Open it

- **On an iPad:** open https://pomidium.github.io/moreganize/ in Safari, tap Share, then **Add to Home Screen**. After the first visit it
  opens with no network.
- **On a Mac:** double-click `Open moreganize.command` (needs Node 22 or newer).
- **Put your own copy online:** double-click `Publish moreganize.command` (needs the GitHub CLI, signed in). It
  builds the app and publishes it to GitHub Pages.

## Set it up

Everything is in the menu at the top left, under **Settings**. The first time you open the app it comes up by itself,
with a checklist at the top: what is set up, what is not, and what needs a look. Tap a line to go to it.

- **AI key.** Radius, any OpenAI-compatible provider, or Anthropic. A small, fast model is enough. Without a key,
  asking still works as a plain word search. The text of what you ask about is sent to that provider.
- **Google** (mail, Classroom, calendar), four ways, all read-only; Settings walks through each:
  - *Your own script*: paste a small script into script.google.com and deploy it. No Google Cloud, no payment details.
  - *Google Cloud client ID*: also backs your data up to a `moreganize` folder in your Drive. Some accounts are asked
    for payment details; someone else can make the ID for you.
  - *Reader on a Mac*: for a school that allows neither. Double-click `Connect school account.command`, sign in to
    the school account in the window it opens, and paste the code it shows into the app on each device. Every half
    hour while the Mac is awake it reads Classroom (assignments, due dates) and the inbox (sender, subject, first
    lines) with no window, and leaves it sealed for the app; other devices get what the Mac last read.
    `Disconnect school account.command` undoes all of it. It needs the GitHub CLI signed in (that is where the sealed
    text is left) and has not yet been run against a real school account.
  - *Grok Bot*: a Bot named **moreganize** in [Grok Bot](https://grok.com/product/bot), which has a computer of its
    own in the cloud, so no Mac has to stay on. In Grok Bot make a new Bot called moreganize, then in the app's
    Settings → Google → Grok Bot copy its first message and send it to the Bot. It asks you for a GitHub token that
    can only use Gists and for a sign-in to the school account on its computer, reads Classroom and the inbox list
    once a day (4:30 PM), and tells you a code to paste into the app. It only brings mail and Classroom in: what
    you ask in the app is still answered by your AI key, and you can talk to the Bot itself in Grok Bot. Checked
    against a stand-in and the real GitHub; not yet run with a real Bot.
  - Or not connected: add things with Scan and + Add.
- **Where keys live.** In this browser on this device only. They are never synced, and never in this repository.

## Using it

- **Ask** in the bar at the bottom. Every request the agent carries out has an Undo.
- **Draw and hold**: in Draw, make a line, rectangle, oval or triangle with the Pencil and keep the tip
  still at the end for half a second. Drag before lifting to aim the line or resize the shape. Lines snap
  near horizontal, vertical and 45° angles; near-squares and near-circles become exact. Lift right away
  to keep ordinary handwriting. The result stays one erasable ink stroke.
- **Erase with the Pencil**: while drawing freehand, tap the board twice quickly in the same spot with the tip.
  This selects the eraser without leaving dots. Choose Draw to write again. Safari cannot read taps on the barrel.
- **Write a request** on the board, select it, tap *Ask what I wrote*.
- **Scan** photographs a page, finds its corners, flattens and cleans it, reads its words and files it.
- **+ Add** takes any file, pictures included. You can say what it is (typed, or written with the Pencil into the
  field); pictures and PDFs are also read so they can be found by their words.
- **Keep anything**: "remember that my locker code is 4412", "from now on show things in a grid". Facts are found
  again by asking; preferences are followed.
- **Notebooks**: "make me a chemistry notebook with grid paper". Each page is its own sheet; turn pages at the top.
- **Write instead of typing**: tap any text field with the Pencil (or the ✎ in the ask bar) and a strip opens to
  write on; a moment after you stop, it becomes text in that field (needs an AI key).
- **Have it build things**: "make me a weekly planner template", "make a gold star sticker", "build me a checklist
  tool". Templates and stickers are drawn onto the page; tools open in their own panel.
- **It reorganises**: when you refile something, things like it that the app had only guessed follow (with an Undo).
  "Put these in chronological order" and "tag them by month" work as said.
- **Calculator**: "open the calculator", or from the menu. The agent opens it; it does not do the sum.
- **Graph** shows tags as hubs. **Due** lists what is overdue, today, this week and later; a line above the ask bar
  says so without being asked. Things can be marked done, put off or dismissed.
- A tag you remove from a card is never suggested for it again; dashed orange tags are questions, one tap to keep or drop.

## Local storage and copies

Open the updated app in **the same browser, profile and site** as before (on iPad, use the same Home Screen app).
It imports existing events, pending changes and files automatically into a local Alabaster SQLite database. The old
IndexedDB stores remain as a backup, not a destination for new writes. Close old tabs before updating; reload to
see changes from another tab. If storage is full, free space elsewhere and retry. Don't clear this site's data:
that removes both copies. The local database needs room for the old data plus the new file and working memory.

In **Settings → Your data**, **Save Alabaster (.db)** downloads the database, including scans and uploaded files.
Keep it private. For example, run `python3 alabaster.py --db moreganize-YYYY-MM-DD.db search biology` with the
actual downloaded filename. The app doesn't open `.db` files: **Save a copy** and **Merge a copy** still use
JSON events only. Neither download includes local settings or sign-in credentials.

## How it is built

One set of events is stored; everything shown is computed from it. `DESIGN.md` has the objects, the ten laws, which
are proved (in Truss, `model/`) and which are tested, what has been measured, and under **Parts** a line for every file.

| Folder | What is in it |
|---|---|
| `kernel/` | the core: events, finding, filing, reminders, the gate's rules |
| `model/` | the proof of those rules |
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
    node checks/shot.mjs checks/e2e-steps.mjs      # the app driven in Chrome (see DESIGN.md for the rest)

## Not yet

What is handwritten on a board or notebook page is not searchable (scanned handwriting is, when there is an AI key:
the page is sent to your provider to be copied out). Google signs a browser app in for an hour at a time; the app
renews it on your next tap.

## Credits

- [Excalidraw](https://github.com/excalidraw/excalidraw) (MIT): the whiteboard.
- [OSS-DocumentScanner](https://github.com/ossappscollective/OSS-DocumentScanner) (MIT): the page finding and cleanup,
  its C++ core compiled to WebAssembly unchanged.
- [opencv-mobile](https://github.com/nihui/opencv-mobile) / OpenCV (Apache-2.0): under the scanner.
- [tesseract.js](https://github.com/naptha/tesseract.js) (Apache-2.0) and [pdf.js](https://github.com/mozilla/pdf.js)
  (Apache-2.0): reading words on the device.
- [learnharness](https://github.com/amosblomqvist/learnharness): the look (colours, type scale, the three typefaces)
  follows its values; no code was taken from it.
- JetBrains Mono, Source Sans 3 and CMU Serif (SIL Open Font License).

MIT licensed.
