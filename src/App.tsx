import { useCallback, useEffect, useRef, useState } from "react";
import { AppShell, type ScreenId } from "./components/AppShell";
import { UpdateDialog } from "./components/UpdateDialog";
import { ensureColibri } from "./lib/colibri";
import { isActive, useDownloads } from "./lib/downloads";
import { useEngine } from "./lib/engine";
import { scanHardware } from "./lib/hardware";
import { useSettings } from "./lib/settings";
import { useUpdater } from "./lib/updater";
import type { HardwareProfile } from "./lib/types";
import { ChatScreen } from "./screens/ChatScreen";
import { MemoryScreen } from "./screens/MemoryScreen";
import { ModelsScreen, type ModelsTab } from "./screens/ModelsScreen";
import { SettingsScreen } from "./screens/SettingsScreen";

export default function App() {
  const [hw, setHw] = useState<HardwareProfile | null>(null);
  const [scanning, setScanning] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const rescan = useCallback(async () => {
    setScanning(true);
    setError(null);
    try {
      setHw(await scanHardware());
    } catch (e) {
      setError(String(e));
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    void rescan();
  }, [rescan]);

  const { state: update, install } = useUpdater();
  const [updateOpen, setUpdateOpen] = useState(false);
  const shownOnce = useRef(false);
  // Pop up once per app start when a new version is found.
  useEffect(() => {
    if (update.status === "available" && !shownOnce.current) {
      shownOnce.current = true;
      setUpdateOpen(true);
    }
  }, [update.status]);
  const hasUpdate = update.status !== "idle" && update.version;

  const { settings, update: updateSettings } = useSettings();
  // null until the first screen is known. An external server is known at once, installed models are not.
  const [screen, setScreen] = useState<ScreenId | null>(() => (settings.engineMode === "custom" ? "chat" : null));
  const [modelsTab, setModelsTab] = useState<ModelsTab>("featured");
  const browseModels = () => {
    setModelsTab("featured");
    setScreen("models");
  };
  const engine = useEngine(settings, hw);
  // Fetch the built-in engine in the background on first launch, so Start is instant later.
  const usesBuiltIn = settings.engineMode === "colibri" && !settings.colibriDir.trim();
  useEffect(() => {
    if (usesBuiltIn) void ensureColibri().catch(() => {});
  }, [usesBuiltIn]);
  const [memoryVersion, setMemoryVersion] = useState(0);
  const downloads = useDownloads();
  const activeDownloads = downloads.jobList.filter((j) => isActive(j.status)).length;
  // Start on Chat when there is a model to chat with. A screen the user already picked stays.
  const { loaded, installed } = downloads;
  useEffect(() => {
    if (loaded) setScreen((s) => s ?? (installed.length > 0 ? "chat" : "models"));
  }, [loaded, installed.length]);

  return (
    <AppShell
      active={screen}
      onSelect={setScreen}
      engine={{ state: engine.info.state, label: engine.info.label }}
      onEngineClick={() => setScreen("chat")}
      badges={{ models: activeDownloads }}
      update={hasUpdate ? { version: update.version!, onOpen: () => setUpdateOpen(true) } : null}
    >
      {screen === "models" && (
        <ModelsScreen
          hw={hw}
          scanning={scanning}
          error={error}
          onRescan={rescan}
          downloads={downloads}
          tab={modelsTab}
          onTabChange={setModelsTab}
          onChat={(m) => {
            setScreen("chat");
            if (settings.engineMode === "colibri") void engine.start(m);
          }}
        />
      )}
      {/* Chat stays mounted so a running reply is not lost when switching screens. */}
      <div className={screen === "chat" ? "h-full" : "hidden"}>
        <ChatScreen
          settings={settings}
          engine={engine}
          downloads={downloads}
          onOpenSettings={() => setScreen("settings")}
          onBrowseModels={browseModels}
          onMemoryChanged={() => setMemoryVersion((v) => v + 1)}
        />
      </div>
      {screen === "memory" && (
        <MemoryScreen settings={settings} version={memoryVersion} onToggle={(memoryEnabled) => updateSettings({ memoryEnabled })} />
      )}
      {screen === "settings" && <SettingsScreen settings={settings} update={updateSettings} />}
      <UpdateDialog open={updateOpen} state={update} onInstall={install} onLater={() => setUpdateOpen(false)} />
    </AppShell>
  );
}
