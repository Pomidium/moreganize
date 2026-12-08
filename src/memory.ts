// A World with no browser: the log in memory. Used by tests and by scripts/live.ts.
import { materialize, type Event, type Log, type Op } from "../kernel/log.ts";
import { buildIndex } from "../kernel/find.ts";
import type { World } from "./agent.ts";
import type { Ask, Reply } from "./providers.ts";

export function memoryWorld(complete: (ask: Ask) => Promise<Reply>, clock = Date.parse("2026-12-07T16:00:00"), device = "m") {
  let log: Log = new Map();
  let n = 0;
  let board = "board:home";
  const world: World & { log(): Log; events: Event[]; opened: string[]; mergeIn(events: Event[]): number } = {
    events: [], opened: [],
    ui(what, id) { world.opened.push(id ? what + ":" + id : what); },
    inkOps: (shapes) => shapes.map((sh, i) => ({ op: "set" as const, node: board, field: "ink:stamp" + world.events.length + "-" + i, value: JSON.stringify(sh) })),
    log: () => log,
    mergeIn(events) {
      const fresh = events.filter((e) => !log.has(e.id));
      log = new Map(log);
      for (const e of fresh) { log.set(e.id, e); if (e.stamp[0] > n) n = e.stamp[0]; }
      return fresh.length;
    },
    snap() { const state = materialize(log); return { log, state, index: buildIndex(state) }; },
    commit(actor, ops: Op[], batch) {
      log = new Map(log);
      for (const op of ops) { n += 1; const e: Event = { id: device + ":" + n, stamp: [n, device], actor, batch, ...op }; log.set(e.id, e); world.events.push(e); }
      const b = materialize(log).fields.get("app")?.get("board");
      if (b) board = b;
    },
    board: () => board,
    anchor: () => ({ x: 0, y: 0 }),
    complete,
    async runExtension(code, input) {
      const { state, index } = world.snap();
      const { find } = await import("../kernel/find.ts");
      const api = { find: (q: object) => find(state, index, q), read: (id: string) => state.nodes.get(id), all: () => [...state.nodes.values()] };
      const out = await new Function("input", "api", `return (async () => { ${code} })()`)(input, api);
      return typeof out === "string" ? out : JSON.stringify(out);
    },
    clock: () => clock,
  };
  return world;
}
