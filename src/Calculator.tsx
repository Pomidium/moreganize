// The calculator: the student's own tool. It is opened by the agent or from the menu; the working out is the student's.
import { useState } from "react";
import { calc, shown } from "../kernel/calc.ts";

const KEYS = ["7", "8", "9", "÷", "(", "4", "5", "6", "×", ")", "1", "2", "3", "−", "^", "0", ".", "π", "+", "√"];

export function Calculator(props: { onClose(): void }) {
  const [input, setInput] = useState("");
  const [deg, setDeg] = useState(true);
  const [tape, setTape] = useState<{ q: string; a: string }[]>([]);
  const live = calc(input, deg);
  const enter = () => {
    if (!live.ok) return;
    setTape((t) => [...t.slice(-5), { q: input, a: shown(live.value) }]);
    setInput(shown(live.value));
  };
  const key = (k: string) => setInput((v) => v + (k === "√" ? "√(" : k));
  return (
    <aside className="panel calc">
      <div className="row spread"><span className="label">Calculator</span><span className="row"><button className="btn plain" onClick={() => setDeg(!deg)} title="Angles for sin, cos, tan">{deg ? "Deg" : "Rad"}</button><button className="btn plain" onClick={props.onClose}>Close</button></span></div>
      <div className="tape">{tape.map((t, i) => <div key={i} onClick={() => setInput((v) => v + t.a)}><span>{t.q}</span><b>{t.a}</b></div>)}</div>
      <form onSubmit={(e) => { e.preventDefault(); enter(); }}>
        <input className="field" value={input} onChange={(e) => setInput(e.target.value)} placeholder="type, write or tap" inputMode="text" autoComplete="off" autoCorrect="off" autoCapitalize="none" spellCheck={false} aria-label="calculation" />
      </form>
      <div className={"answer" + (live.ok ? "" : " none")}>{live.ok ? "= " + shown(live.value) : live.error || " "}</div>
      <div className="keys">
        {KEYS.map((k) => <button type="button" className="btn" key={k} onClick={() => key(k)}>{k}</button>)}
        <button type="button" className="btn" onClick={() => setInput("")}>C</button>
        <button type="button" className="btn" onClick={() => setInput((v) => v.slice(0, -1))}>⌫</button>
        <button type="button" className="btn go wide" onClick={enter}>=</button>
      </div>
    </aside>
  );
}
