import { useRef, useState } from "react";
import { AIUsage, StorageHealth } from "./Safekeeping.tsx";
import { ConnectGoogle } from "./Google.tsx";
import { astra, MODEL_PAIRS, PRESETS, thinkingLabels, thinkingLevels, type Settings, type Tier } from "./providers.ts";
import { type Line, type Mark } from "./setup.ts";
import { enableSemantic, exportDatabase, mergeIn, now, semanticEnabled } from "./store.ts";
import { catalogText, settingsTestStatus } from "./connectionState.ts";
import { useConnections, type Connections } from "./useConnections.ts";

const GLYPH: Record<Mark, string> = { done: "✓", todo: "○", trouble: "!", skipped: "–" };
const SAID: Record<Mark, string> = { done: "done", todo: "not yet", trouble: "needs a look", skipped: "skipped" };

function ProviderFields({ c }: { c: Connections }) {
  const { s, up, models, loadModels, catalog } = c;
  const catalogMessage = catalogText(catalog);
  const [strong, fast] = MODEL_PAIRS.radius;
  return (
    <>
      <div className="hint" data-part="key">Your key is stored on this device and sent only to the provider you choose.</div>
      <label><span className="label">AI provider</span>
        <select className="field" value={s.provider} onChange={(e) => {
          const p = e.target.value as Settings["provider"];
          up({ provider: p, key: "", thinking: undefined, fastModel: undefined, fastThinking: undefined, baseUrl: PRESETS[p].baseUrl, model: PRESETS[p].model });
        }}>
          {Object.entries(PRESETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select></label>
      <label><span className="label">API key</span><input className="field" type="password" value={s.key} onChange={(e) => up({ key: e.target.value.trim() })} placeholder="paste your key" autoComplete="off" /></label>
      <label><span className="label">Address</span><input className="field" value={s.baseUrl} onChange={(e) => up({ baseUrl: e.target.value.trim() })} autoCapitalize="none" /></label>
      <div className="row model-actions">
        <button className="btn" disabled={!s.key || !s.baseUrl || catalog.status === "pending"} onClick={() => void loadModels()}>Load models</button>
        {s.provider === "radius" && models.includes(strong) && models.includes(fast) && (
          <button className="btn" onClick={() => up({ model: strong, fastModel: fast, thinking: undefined, fastThinking: undefined })}>Use Sonnet + Haiku</button>
        )}
      </div>
      {catalogMessage && <div role="status" className="hint">{catalogMessage}</div>}
    </>
  );
}

function ModelRow({ c, tier }: { c: Connections; tier: Tier }) {
  const { s, up, models, test, tests, savedCheck } = c;
  const fast = tier === "fast", label = fast ? "Fast" : "Strong";
  const value = fast ? s.fastModel || "" : s.model;
  const change = (model: string) => up(fast ? { fastModel: model.trim() } : { model: model.trim() });
  const live = tests[tier];
  const saved=savedCheck(tier);
  const statusText = (!live && saved.status==='refused'?'Previous check: ':'') + settingsTestStatus(saved, live);
  return (
    <section className="model-row">
      <div className="row spread"><b>{label} model</b>
        <button className="btn" disabled={!s.key || !value || live?.status === "pending"} onClick={() => void test(tier)}>Test {label}</button>
      </div>
      <div className="hint">{fast ? "Bulk filing, reminder suggestions and reading scans. Leave blank to use Strong." : "Your requests, handwriting, follow-ups and creating entities."}</div>
      {models.length > 0 && <select className="field" aria-label={label + " choices"} value={models.includes(value) ? value : ""} onChange={(e) => { if (e.target.value) change(e.target.value); }}>
        <option value="">Choose a model…</option>{models.map((id) => <option value={id} key={id}>{id}</option>)}
      </select>}
      <input className="field" aria-label={label + " model"} value={value} onChange={(e) => change(e.target.value)} placeholder={fast ? "Same as Strong" : "Enter a model ID"} autoCapitalize="none" autoCorrect="off" spellCheck={false} />
      {(!fast || value) && <label className="effort"><span>Thinking level</span>
        <select className="field" aria-label={fast ? "Fast thinking level" : "Thinking level"} value={astra(s.provider,value) && (fast?s.fastThinking:s.thinking)==='minimal'?'':(fast ? s.fastThinking : s.thinking) ?? ""} onChange={(e) => {
          const thinking = (e.target.value || undefined) as Settings["thinking"];
          up(fast ? { fastThinking: thinking } : { thinking });
        }}>
          <option value="">{astra(s.provider,value)?'Automatic (Low)':'Model default'}</option>
          {thinkingLevels(s.provider,value).map((level) => <option key={level} value={level}>{thinkingLabels[level]}</option>)}
        </select></label>}
      <div role="status" className="hint">{statusText}</div>
    </section>
  );
}

export function SettingsSheet(props: { updates: ReturnType<typeof import("./updates.ts").useUpdates>; onAccount(): void; onClose(): void }) {
  const connections = useConnections();
  const { s, up, lines, test } = connections;
  const box = useRef<HTMLDivElement>(null);
  const [dataNote, setDataNote] = useState("");
  let accepted = 0, rejected = 0;
  for (const f of now().state.fields.values()) for (const [key, value] of f) {
    if (key.startsWith("review:")) { if (value === "kept") accepted++; else rejected++; }
  }
  const go = (l: Line) => {
    if (l.act === "try") void test();
    requestAnimationFrame(() => box.current?.querySelector<HTMLElement>(`[data-part="${l.to}"]`)?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const save = async (database = false) => {
    let blob: Blob;
    try { blob = database ? await exportDatabase() : new Blob([JSON.stringify([...now().log.values()])], { type: "application/json" }); }
    catch (e) { setDataNote(e instanceof Error ? e.message : "Could not export the database."); return; }
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = "moreganize-" + new Date().toISOString().slice(0, 10) + (database ? ".db" : ".json"); a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
  };
  const open = async (file?: File) => {
    if (!file) return;
    try { const n = mergeIn(JSON.parse(await file.text())); setDataNote(`Merged: ${n} new events.`); } catch { setDataNote("That file is not a moreganize copy."); }
  };
  return (
    <div className="sheet" onClick={props.onClose}>
      <div className="box" ref={box} onClick={(e) => e.stopPropagation()}>
        <div className="row spread"><h2>Settings</h2><button className="btn plain" onClick={props.onClose}>Close</button></div>
        <button className="btn" onClick={props.onAccount}>Account & backup</button>
        <div className="update-check">
          <button className="btn" disabled={props.updates.saving} onClick={props.updates.ready ? props.updates.refresh : props.updates.check}>{props.updates.ready ? "Refresh to update" : "Check for updates"}</button>
          <span role="status">{props.updates.message}</span>
          <small>Build {document.documentElement.dataset.release ?? 'dev'}</small>
        </div>
        <section className="setup" aria-label="Connection status">
          <div className="label">Connections</div>
          {lines.filter((l) => l.id === "key" || l.id === "google").map((l) => (
            <div className={"line " + l.mark} key={l.id} data-line={l.id} data-mark={l.mark}>
              <button className="head" onClick={() => go(l)} disabled={l.to === "home"}>
                <span className="mark" aria-label={SAID[l.mark]}>{GLYPH[l.mark]}</span>
                <span className="what"><b>{l.title}</b>{l.optional && <span className="opt"> optional</span>}<span className="say">{l.say}</span></span>
                {l.to !== "home" && <span className="go">{l.act === "try" ? "Try it" : l.to === "add" ? "Add" : l.mark === "done" ? "See" : l.mark === "trouble" ? "Look" : "Set up"}</span>}
              </button>
              {l.parts && l.mark !== "done" && (
                <ul>{l.parts.map((p) => <li className={p.mark} key={p.title} data-mark={p.mark}><span className="mark" aria-label={SAID[p.mark]}>{GLYPH[p.mark]}</span><span><b>{p.title}</b>{p.mark !== "done" && <span className="say">{p.say}</span>}</span></li>)}</ul>
              )}
            </div>
          ))}
        </section>
        <ProviderFields c={connections} />
        <ModelRow c={connections} tier="strong" />
        <ModelRow c={connections} tier="fast" />
        <p className="hint">Both use the provider and key above. Higher thinking levels can cost more. Choose Model default if unsupported. The Ask bar can switch to Fast for one request.</p>
        <AIUsage s={s} up={up} />
        <div data-part="google"><h3>Automatically organize Gmail and Google Classroom</h3><p className="hint">Connect Google below to import messages and schoolwork. Moreganize checks every five minutes while open, files items by subject and links related work. Originals stay in Google. Choose Not connected to stop imports on this device.</p><ConnectGoogle s={s} up={up} /></div>
        <label className="row"><input type="checkbox" checked={semanticEnabled()} onChange={(e) => enableSemantic(e.target.checked)} /> Find related items by meaning</label>
        <div className="hint">MiniLM runs on this device. It suggests links, not tags. Turning it off clears its local index. {({ pending: "Indexing…", ready: "Ready.", idle: "", off: "Off.", unavailable: "Model unavailable. Word matching is still on." })[now().neural]}</div>
        {accepted + rejected > 0 && <div className="hint">Filing feedback · {accepted} kept, {rejected} rejected ({Math.round(100 * accepted / (accepted + rejected))}% kept among reviewed tags only).</div>}
        <StorageHealth />
        <label><span className="label">Your data · {now().state.nodes.size} things, {now().log.size} events</span></label>
        <div className="hint">JSON copies contain changes, not files. The database includes files but cannot be merged here.</div>
        <div className="row" style={{ marginTop: 6, flexWrap: "wrap" }}>
          <button className="btn" onClick={() => void save()}>Save a copy</button>
          <button className="btn" onClick={() => void save(true).catch(() => setDataNote("Could not save the database."))}>Save Alabaster (.db)</button>
          <label className="btn" style={{ margin: 0 }}>Merge a copy<input type="file" accept="application/json" hidden onChange={(e) => { void open(e.target.files?.[0]); e.target.value = ""; }} /></label>
        </div>
        <div role="status" className="hint">{dataNote}</div>
        <a className="btn plain" href="?reset=1">Reset Moreganize…</a>
      </div>
    </div>
  );
}
