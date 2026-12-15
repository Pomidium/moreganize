# Working on Moreganize

Start with [the symptom → owner → test map](ARCHITECTURE.md). Find the failing user action before changing code. Keep changes inside its owner unless a contract actually changes. Update the map in the same change as a move; `checks/architecture.test.mjs` verifies the links, exports and test names.

## Run from the repository root

Use Node 22.18 or 24+, installed dependencies and Chrome on macOS for the browser checks.

```sh
npm test                                    # policy freshness, unit tests, semantic checks
npm run prebuild && npm run --ignore-scripts build   # typecheck + fresh dist, no companion install
npm run verify -- --list                    # named flows and groups
npm run verify -- onboarding                # or data, board, organizer, or individual names
npm run verify                              # all local browser groups against that dist
```

Rebuild after changing source. The runner uses disposable profiles and sets first-launch/device flags per flow. Never reuse personal keys, profiles or data for tests. `npm run build` also updates the drawing companion if configured locally. Live cloud, personal school, deployment and physical Pencil tests are separate; report what was actually exercised. Don’t overwrite a real board or publish as a side effect of testing.

## Guardrails

- Keep `kernel/` independent of React and `src/`. Edit policy in `model/`, not `kernel/policy.generated.ts`. Run `npm run policy` and the native checks for a policy change.
- Use events, not direct writes to the materialized state. Keep stored keys, encrypted formats and replay behavior compatible. For persistence changes run the entire data group, including failed writes and offline restore.
- No direct browser network calls outside the gate. Preserve opt-ins, daily limits, and the distinction between retryable failures and refused access. Never put provider keys or connection details in logs, fixtures, guide progress or synced preferences.
- Compare the same workload before and after performance work: `node checks/organizer-scale.ts` and `node checks/shot.mjs checks/board-perf-steps.mjs`. Do not infer iPad frame rate from desktop tests. Prefer observable outcomes over fixed sleeps. Do not silence a failing test with automatic retries.
