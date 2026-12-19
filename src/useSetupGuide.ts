import { useEffect, useState } from "react";

const SEEN = 'mg.setup.seen';
const VERSION = '2';
export function markSetupSeen() {
  localStorage.setItem(SEEN, VERSION);
}

const SETUP_LINKS = ["sync", "all", "ai", "school", "models", "resume"];

export function useSetupGuide() {
  const [start, setStart] = useState(() => new URLSearchParams(location.search).get("setup"));
  const [open, setOpen] = useState(() => SETUP_LINKS.includes(start ?? "") || localStorage.getItem(SEEN) !== VERSION);

  useEffect(() => {
    if (!start) return;
    const url = new URL(location.href);
    url.searchParams.delete("setup");
    history.replaceState(history.state, "", url);
  }, [start]);

  return {
    open,
    start,
    show: () => setOpen(true),
    school: () => { setStart('school'); setOpen(true); },
    consume: () => setStart(null),
    close: () => {
      setStart(null);
      setOpen(false);
    },
  };
}
