# Where to change Moreganize

Start with the symptom. The middle column is the first implementation to inspect, not a list of everything involved. The last column names a check in `npm run verify -- <name>` or a Node test. [AGENTS.md](AGENTS.md) has the build and test commands. [DESIGN.md](DESIGN.md) covers event laws and their limits.

| Symptom or change | Start here | Check |
| --- | --- | --- |
| First launch, resume flag, `?setup=` links | [useSetupGuide](src/useSetupGuide.ts) | `direct-setup` |
| Guide steps, skipped choices, review | [Onboarding](src/Onboarding.tsx) | `guide` |
| AI form drafts and provider selection | [ProviderStep](src/SetupChoices.tsx) | `guide-ai` |
| Models, provider URLs, request and response formats | [PRESETS](src/providers.ts) | `radius` |
| Catalog requests, pending tests, stale UI results | [useConnections](src/useConnections.ts) | `guide-ai` |
| Pending, refused, retry and displayed test results | [classifyTestError](src/connectionState.ts) | [state tests](src/connectionState.test.ts) |
| Does the saved test still apply? | [savedModelCheck](src/setup.ts) | [checklist tests](src/setup.test.ts) |
| Settings layout, provider controls and exports | [SettingsSheet](src/Settings.tsx) | `models` |
| Local provider choices and migration | [settings](src/preferences.ts) | [preference tests](src/preferences.test.ts) |
| Request limits and provider changes | [createRequest](src/providerAccess.ts) | `limits` |
| Save or invalidate the last provider reply | [tried](src/providerAccess.ts) | [proof tests](src/preferences.test.ts) |
| School connection UI, Mac handoff and delivery → School list → Next | [ConnectGoogle](src/Google.tsx) | `onboard-school` |
| Username, backup UI and account lifecycle | [useAccount](src/Account.tsx) | `account` |
| Encrypted exchange, convergence after reconnect | [syncBoard](src/boardSync.ts) | `merge-day` |
| Persist incoming edits before cursor advance | [receiveEvents](src/store.ts) | `merge-day` |
| Apply an edit and notify the UI | [commit](src/store.ts) | `storage-scale` |
| Reconstruct state from unordered edits | [materialize](kernel/log.ts) | [event laws](kernel/test.ts) |
| Failed writes, unsaved images, recovery journal | [createSaveQueue](src/saveQueue.ts) | `attachment-recovery` |
| Durable database, attached files, merge backups | [mergeDatabase](src/alabaster.ts) | `restore-day` |
| Notebook page turns, desk view and navigation | [useNotebook](src/useNotebook.ts) | `notebook` |
| Pencil focus, native Scribble vs transcription pad | [usePenInput](src/usePenInput.ts) | `ask-pad` |
| Stroke persistence and canvas teardown | [Board](src/Board.tsx) | `ink` |
| Uncertain school deadlines and confirmation | [deadlineContext](kernel/context.ts) | `context` |
| Inbox, deadlines, membership and saved views | [organize](kernel/organizer.ts) | `organizer-power` |
| Paper annotation text and search | [PaperNote](src/PaperNote.tsx) | `paper-note` |
| Semester-size portable backup and restore | [ensureSaved](src/store.ts) | `semester-restore` |
| Second opinion on ambiguous search | [advisePapers](src/paperAdvice.ts) | `paper-advice` |
| Background course review on import | [createPaperFiler](src/paperFiling.ts) | `paper-advice` |
| Vague requests, follow-ups and preview choices | [recallPapers](kernel/paperRecall.ts) | `recall` |
| Related sheets and used-together evidence | [paperLinks](kernel/paperLinks.ts) | [relationship tests](kernel/paperLinks.test.ts) |
| Drawing across files directly on a board | [PaperDesk](src/PaperDesk.tsx) | `paper-desk` |
| Portal entry, edge return and card transfer | [BoardPortals](src/BoardPortals.tsx) | `portals` |
| Grouping page photos on import | [inferPackets](kernel/packets.ts) | `paper-learning` |
| Correct and learn a packet boundary | [correctPackets](kernel/packets.ts) | [packet tests](kernel/packets.test.ts) |
| Scan packets, separate sheets and partial retry | [Scanner](src/Scanner.tsx) | `stack` |
| Retry individual captures | [fileSeparateSheets](src/scanner/stack.ts) | `stack` |
| Papers, review and printed-word search | [Library](src/Library.tsx) | `library` |
| Filter and group papers | [grouped](kernel/library.ts) | `library` |
| Class headings on new boards | [documentHeadingCourses](kernel/meaning.ts) | [filing tests](kernel/filing.test.ts) |
| Ranking, matching and exclusion | [retrieve](kernel/retrieve.ts) | [retrieval tests](kernel/retrieve.test.ts) |
| Offline upgrade checks and refresh consent | [useUpdates](src/updates.ts) | `offline-day` |

## Follow a change across boundaries

- **UI → events → durability.** [App](src/App.tsx) composes views. User actions produce operations. `commit` stamps them and updates the in-memory snapshot; the save queue journals batches and retries writes through Alabaster. Rendering is not proof of durability. Before a backup or refresh, flush active drawings where applicable and await `ensureSaved`. Received events must be durable before advancing the sync cursor. [Journal rules](kernel/journal.ts) govern compaction, not retry timing.
- **Setup vs settings.** Both screens call `useConnections`. A catalog is not proof of a working model. The provider returns typed errors; the connection state maps them to UI results. `tried` stores proof for the requested tier. Change copy without changing decisions. `store.ts` re-exports preference and provider APIs for existing callers including the [browser entry](src/main.tsx); it does not own their logic.
- **Outbound requests.** [Gate](src/gate.ts) controls browser requests with [rules](kernel/rules.ts); the AI budget lives in [limits](src/limits.ts). [Account storage](src/accountStorage.ts) separates local encrypted copies from the [sync worker](cloud/worker.js). School imports use a different service: [Mac setup](composio/setup.mjs) → [collector](composio/personal.mjs) → [relay](composio/relay.ts). See [school data handling](composio/README.md). A board login does not authorize school or AI access.
- **Releases.** [Vite](vite.config.ts) generates the offline manifest and release ID. The [worker template](scripts/sw.template.js) installs a matching shell; existing tabs stay open. For update behavior also run [pinned-tab tests](checks/update-tabs.mjs) and [full browser update tests](checks/update-live-tab.mjs). A local build, a published site and an installed offline copy can differ.
