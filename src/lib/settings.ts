import { useCallback, useState } from "react";
import type { EngineId } from "./search/types";

export interface Settings {
  /** "colibri": start Colibri ourselves. "custom": any OpenAI-compatible server (Colibri started by hand, LM Studio, Ollama…). */
  engineMode: "colibri" | "custom";
  /** Folder with the Colibri release (has coli.cmd / coli). */
  colibriDir: string;
  colibriUrl: string;
  customUrl: string;
  customModel: string;
  customApiKey: string;
  /** Empty = Documents/Credence. */
  workspaceDir: string;
  memoryEnabled: boolean;
  /** Web search engines in the order they are tried (see lib/search). */
  searchEngines: EngineId[];
  /** Engines the user turned off. */
  searchOff: EngineId[];
  tavilyKey: string;
  braveKey: string;
  /** Add Bing News results for news / price / "today" questions. */
  searchNews: boolean;
  /** Add Wikipedia for "who is / what is" questions. */
  searchWikipedia: boolean;
  /** Show the search window when an engine asks for a CAPTCHA and nothing else worked. */
  searchShowCaptcha: boolean;
  /** Search by itself when a message clearly needs fresh info (prices, weather, news…). */
  searchAuto: boolean;
  /** Pages the search tool opens and reads automatically (0–3). */
  searchAutoRead: number;
  temperature: number;
  /** "auto": use the graphics card (Vulkan) when it helps. "off": CPU only. */
  gpu: "auto" | "off";
}

export const DEFAULT_SETTINGS: Settings = {
  engineMode: "colibri",
  colibriDir: "",
  colibriUrl: "http://127.0.0.1:8000/v1",
  customUrl: "http://127.0.0.1:8000/v1",
  customModel: "",
  customApiKey: "",
  workspaceDir: "",
  memoryEnabled: true,
  searchEngines: ["google", "bing", "duckduckgo", "tavily", "brave"],
  searchOff: [],
  tavilyKey: "",
  braveKey: "",
  searchNews: true,
  searchWikipedia: true,
  searchShowCaptcha: true,
  searchAuto: true,
  searchAutoRead: 2,
  temperature: 0.6,
  gpu: "auto",
};

const KEY = "credence.settings.v1";

function load(): Settings {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const saved = JSON.parse(raw) as Partial<Settings> & { searchProvider?: string };
    const merged = { ...DEFAULT_SETTINGS, ...saved };
    // Older versions had one provider switch: keep Brave first for people who chose it.
    if (!saved.searchEngines && saved.searchProvider === "brave" && saved.braveKey) {
      merged.searchEngines = ["brave", ...DEFAULT_SETTINGS.searchEngines.filter((e) => e !== "brave")];
    }
    delete (merged as { searchProvider?: string }).searchProvider;
    return merged;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

/** Settings live on this computer only. */
export function useSettings() {
  const [settings, setSettings] = useState<Settings>(load);
  const update = useCallback((patch: Partial<Settings>) => {
    setSettings((s) => {
      const next = { ...s, ...patch };
      try {
        localStorage.setItem(KEY, JSON.stringify(next));
      } catch {
        // Storage blocked: keep the change for this session only.
      }
      return next;
    });
  }, []);
  return { settings, update };
}
