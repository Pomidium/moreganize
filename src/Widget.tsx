// A small tool the agent built (a timer, a checklist, ...), shown in its own panel.
// It runs sealed: no network, no reach into the app. What it saves comes out as one message and is stored as an event.
import { useEffect, useRef } from "react";
import type { State } from "../kernel/log.ts";
import { titleOf } from "../kernel/find.ts";
import { commit } from "./store.ts";

export function Widget(props: { id: string; state: State; onClose(): void }) {
  const n = props.state.nodes.get(props.id);
  const frame = useRef<HTMLIFrameElement>(null);
  const saved = useRef(props.state.fields.get(props.id)?.get("state") || "{}"); // read once: the widget keeps its own state while open
  useEffect(() => {
    let timer = 0;
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || e.data?.mg !== "save") return;
      let value: string;
      try { value = JSON.stringify(e.data.state ?? null).slice(0, 20_000); JSON.parse(value); } catch { return; }
      window.clearTimeout(timer);
      timer = window.setTimeout(() => commit("user", [{ op: "set", node: props.id, field: "state", value }]), 300);
    };
    window.addEventListener("message", onMessage);
    return () => { window.removeEventListener("message", onMessage); };
  }, [props.id]);
  if (!n) return null;
  const page = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:">
<style>html,body{margin:0;background:#1c1c1c;color:#e6e6e6;font:14px/1.45 ui-sans-serif,system-ui,sans-serif}body{padding:12px}button,input,select{font:inherit;color:inherit;background:#141414;border:1px solid #434343;border-radius:8px;min-height:36px;padding:0 12px}button{cursor:pointer}input[type=checkbox]{min-height:0;width:20px;height:20px;padding:0}</style>
<script>window.onerror = (m) => { document.body.insertAdjacentHTML("beforeend", "<p style='color:#f59e0b;font-size:12px'>This tool has a fault: " + String(m).replace(/</g, "&lt;") + "</p>"); };
window.moreganize = { state: ${saved.current.replace(/</g, "\\u003c")} ?? {}, save: (s) => { window.moreganize.state = s; parent.postMessage({ mg: "save", state: s }, "*"); } };<\/script>
${n.text}`;
  return (
    <aside className="panel widget">
      <div className="row spread"><span className="label">{titleOf(props.state, n)}</span><button className="btn plain" onClick={props.onClose}>Close</button></div>
      <iframe ref={frame} title={n.title} sandbox="allow-scripts" srcDoc={page} />
    </aside>
  );
}
