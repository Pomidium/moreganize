import { useRef, useState } from "react";
import { request as providerRequest } from "./gate.ts";
import { ProviderError, astraAvailability, complete, modelFor, modelList, type Settings, type Tier } from "./providers.ts";
import { checklist, keySig, savedModelCheck, type Line, type Mark, type SavedCheck } from "./setup.ts";
import { useGoogle, signedIn } from "./sources/google.ts";
import { now } from "./store.ts";
import { saveSettings, settings } from "./preferences.ts";
import { keyCheck, request, tried } from "./providerAccess.ts";
import {
  classifyCatalogError,
  classifyTestError,
  IDLE_CATALOG,
  isConnectionBusy,
  tierMark,
  type CatalogState,
  type TestState,
  type TierTests,
} from "./connectionState.ts";

const PROVIDER_KEYS = ["key", "baseUrl", "provider"] as const;
const TEST_KEYS = ["key", "baseUrl", "provider", "model", "thinking", "fastModel", "fastThinking"] as const;

/** Where setup stands now, read from the device: the settings, the provider's last answer, Google's last sync. */
export function setupNow(
  s: Settings = settings(),
  google: { state: "off" | "out" | "syncing" | "ok" | "trouble"; problems: string[] } = { state: "off", problems: [] },
): Line[] {
  const touch = navigator.maxTouchPoints > 1 && /iPad|iPhone|Macintosh/.test(navigator.userAgent);
  const home = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;
  let things = 0;
  for (const n of now().state.nodes.values()) {
    if (n.kind === "file" || n.kind === "scan" || n.kind === "notebook" || (n.kind === "board" && !n.meta.notebook && n.id !== "board:home")) {
      things++;
    }
  }
  return checklist({ s, key: keyCheck(), google, signedIn: signedIn(), things, ios: touch, home });
}

/** Shared connection behavior for Settings and the setup guide (no JSX). */
export function useConnections() {
  const [s, setS] = useState<Settings>(settings());
  const [tests, setTests] = useState<TierTests>({});
  const [models, setModels] = useState<string[]>([]);
  const [catalog, setCatalog] = useState<CatalogState>(IDLE_CATALOG);
  const revision = useRef(0);
  const g = useGoogle();
  const lines = setupNow(s, g);

  const up = (patch: Partial<Settings>) => {
    const nextPatch: Partial<Settings> = { ...patch };
    if (PROVIDER_KEYS.some((k) => k in nextPatch)) {
      nextPatch.autoFileAI = false;
      nextPatch.scanAI = false;
      revision.current++;
      setModels([]);
      setCatalog(IDLE_CATALOG);
    }
    if (TEST_KEYS.some((k) => k in nextPatch)) setTests({});
    const next = { ...settings(), ...nextPatch };
    saveSettings(next);
    setS(next);
    return next;
  };

  const loadModels = async (config = s, save?: Partial<Settings>) => {
    const id = ++revision.current;
    setCatalog({ status: "pending" });
    try {
      // A new provider is still a draft: only request its catalog. Never
      // replace an existing configuration when the provider rejects a key.
      const list = await modelList(
        config,
        save ? (url, init) => providerRequest(new URL(config.baseUrl).host, url, init) : request,
      );
      if (revision.current !== id) return;
      if (save) up(save);
      setModels(list);
      setCatalog({ status: "ready" });
      return list;
    } catch (e) {
      if (revision.current !== id) return;
      setCatalog(classifyCatalogError(config.provider, e));
    }
  };

  const test = async (tier: Tier = "strong") => {
    const config = modelFor(s, tier);
    const radius = s.provider === "radius";
    const prompt = "Reply with the single word: ready";
    const setTier = (state: TestState) => {
      if (keySig(config) === keySig(modelFor(settings(), tier))) {
        setTests((old) => ({ ...old, [tier]: state }));
      }
    };
    setTier({ status: "pending" });
    try {
      const r = await tried(
        s,
        complete(
          {
            tier,
            system: radius ? "" : prompt,
            tools: [],
            messages: [{ role: "user", text: radius ? prompt : "ready?" }],
            maxTokens: radius ? 1024 : 20,
          },
          s,
          request,
        ).then((reply) => {
          if (!reply.text.trim()) {
            throw new ProviderError("notice",
              s.provider === "radius"
                ? "Radius returned no text. Try another model or use Model default for thinking."
                : "No text returned. Check model support.",
            );
          }
          return reply;
        }),
        tier,
      );
      setTier({ status: "success", reply: r.text.slice(0, 60) });
    } catch (e) {
      const result=classifyTestError(s.provider,e);
      if(radius && 'message' in result){
        const availability=e instanceof ProviderError && [400,422].includes(e.status) && keySig(config)===keySig(modelFor(settings(),tier))
          ? await astraAvailability(config,request) : '';
        setTier({...result,message:[`Just tested ${config.model}:`,result.message,availability].filter(Boolean).join(' ')});
      }else setTier(result);
    }
  };

  const savedCheck = (tier: Tier): SavedCheck => savedModelCheck(s, keyCheck(tier), tier);
  const tierStatus = (tier: Tier): Mark => tierMark(s, tier, keyCheck(tier), tests[tier]);
  const busy = isConnectionBusy(catalog, tests);

  return { s, up, lines, models, loadModels, test, catalog, tests, savedCheck, tierStatus, busy };
}

export type Connections = ReturnType<typeof useConnections>;
