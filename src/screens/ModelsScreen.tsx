import { useMemo, useRef, useState, type ComponentType, type KeyboardEvent, type SVGProps } from "react";
import { ExploreModels } from "../components/ExploreModels";
import { FitFilters, type Filter } from "../components/FitFilters";
import { HardwareCard } from "../components/HardwareCard";
import { ModelCard } from "../components/ModelCard";
import { IconDownload, IconGlobe, IconModels, IconSearch, IconStar, IconWarn } from "../components/icons";
import { CATALOG } from "../lib/catalog";
import { isActive, type Downloads, type InstalledModel } from "../lib/downloads";
import { memoryBudget, rankModels, recommendedModels } from "../lib/fit";
import { gb } from "../lib/format";
import { lowMemory } from "../lib/modelView";
import type { HardwareProfile } from "../lib/types";
import { DownloadsScreen } from "./DownloadsScreen";
import { MyModelsScreen } from "./MyModelsScreen";

export type ModelsTab = "featured" | "explore" | "my-models" | "downloads";

interface Tab {
  id: ModelsTab;
  text: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** The number shown on the tab. Hidden when zero. */
  count?: number;
  /** What the number counts, when it is work and not just a size. */
  state?: "active" | "paused";
}

/** As many columns as fit, never narrower than a card needs. */
const GRID = "grid grid-cols-[repeat(auto-fill,minmax(min(100%,18.5rem),1fr))] gap-4";

function Count({ n }: { n: number }) {
  return (
    <span className="min-w-6 rounded-full bg-zinc-200/70 px-1.5 text-center text-xs leading-6 font-semibold text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
      {n}
    </span>
  );
}

interface Props {
  hw: HardwareProfile | null;
  scanning: boolean;
  error: string | null;
  onRescan: () => void;
  downloads: Downloads;
  tab: ModelsTab;
  onTabChange: (t: ModelsTab) => void;
  /** Opens the chat screen with an installed model. */
  onChat: (m: InstalledModel) => void;
}

export function ModelsScreen({ hw, scanning, error, onRescan, downloads, tab, onTabChange, onChat }: Props) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  // Explore stays mounted once opened, so its results survive a switch to another tab.
  const [exploreOpened, setExploreOpened] = useState(tab === "explore");
  if (tab === "explore" && !exploreOpened) setExploreOpened(true);

  const activeDownloads = downloads.jobList.filter((j) => isActive(j.status)).length;
  const pausedDownloads = downloads.jobList.filter((j) => j.status === "paused").length;
  const tabs: Tab[] = [
    { id: "featured", text: "Featured", icon: IconStar, count: CATALOG.length },
    { id: "explore", text: "Explore all", icon: IconGlobe },
    { id: "my-models", text: "My models", icon: IconModels, count: downloads.installed.length },
    {
      id: "downloads",
      text: "Downloads",
      icon: IconDownload,
      count: activeDownloads || pausedDownloads,
      state: activeDownloads ? "active" : "paused",
    },
  ];

  const tabButtons = useRef(new Map<ModelsTab, HTMLButtonElement>());
  /** Opens a tab and moves focus to it, which also scrolls it into view. */
  const goTo = (t: ModelsTab) => {
    onTabChange(t);
    tabButtons.current.get(t)?.focus();
  };
  const onTabKey = (e: KeyboardEvent) => {
    const i = tabs.findIndex((t) => t.id === tab);
    const keys: Record<string, number> = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: tabs.length - 1 };
    if (!(e.key in keys)) return;
    e.preventDefault();
    goTo(tabs[(keys[e.key] + tabs.length) % tabs.length].id);
  };
  const onShowDownloads = () => goTo("downloads");
  const onShowInstalled = () => goTo("my-models");
  const catalogTab = tab === "featured" || tab === "explore";

  const ranked = useMemo(() => (hw ? rankModels(hw, CATALOG) : []), [hw]);
  const top = useMemo(() => recommendedModels(ranked, 3), [ranked]);
  const freeGB = hw ? memoryBudget(hw).availableNowGB : 0;
  const cardProps = { freeGB, downloads, onShowDownloads, onShowInstalled };

  const q = query.trim().toLowerCase();
  const matches = ranked.filter(
    (r) =>
      !q ||
      r.model.name.toLowerCase().includes(q) ||
      r.model.publisher.toLowerCase().includes(q) ||
      r.model.tags.some((t) => t.toLowerCase().includes(q)),
  );
  const shown = matches.filter((r) => filter === "all" || r.fit.label === filter);
  const count = (f: Filter) => (f === "all" ? matches.length : matches.filter((r) => r.fit.label === f).length);

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-8 px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
      <div className="@container">
        <div
          role="tablist"
          aria-label="Model lists"
          onKeyDown={onTabKey}
          className="grid grid-cols-2 gap-1 rounded-3xl bg-zinc-100 p-1 @lg:flex @lg:w-fit @lg:rounded-full dark:bg-zinc-800/70"
        >
          {tabs.map((t) => {
            const on = tab === t.id;
            const TabIcon = t.icon;
            return (
              <button
                key={t.id}
                ref={(el) => {
                  if (el) tabButtons.current.set(t.id, el);
                }}
                id={`models-tab-${t.id}`}
                type="button"
                role="tab"
                aria-selected={on}
                aria-controls="models-panel"
                tabIndex={on ? 0 : -1}
                onClick={() => onTabChange(t.id)}
                className={`flex h-9 min-w-0 items-center justify-center gap-1.5 rounded-full px-2 text-[13px] font-medium transition focus-visible:outline-2 focus-visible:outline-brand-500 @lg:px-2.5 @xl:px-3.5 ${
                  on
                    ? "bg-white text-brand-700 shadow-sm dark:bg-zinc-700 dark:text-white"
                    : "text-zinc-600 hover:bg-white/60 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-700/50 dark:hover:text-zinc-100"
                }`}
              >
                {/* The one-row layout drops the icons when it is tight. */}
                <TabIcon width={15} height={15} className="shrink-0 @lg:hidden @xl:block" />
                <span className="truncate">{t.text}</span>
                {!!t.count && (
                  <span
                    className={`min-w-5 shrink-0 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold ${
                      t.state === "active"
                        ? "bg-brand-600 text-white"
                        : t.state === "paused"
                          ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300"
                          : on
                            ? "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-400"
                            : "bg-zinc-200/70 text-zinc-600 dark:bg-zinc-700/60 dark:text-zinc-300"
                    }`}
                  >
                    {t.count}
                    {t.state && <span className="sr-only"> {t.state}</span>}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div id="models-panel" role="tabpanel" aria-labelledby={`models-tab-${tab}`} className="flex flex-col gap-8">
        {catalogTab && <HardwareCard hw={hw} scanning={scanning} error={error} onRescan={onRescan} />}

        {catalogTab && hw && lowMemory(top, freeGB) && (
          <p
            role="status"
            className="-my-2 flex items-start gap-2.5 rounded-xl border border-amber-600/25 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-400/25 dark:bg-amber-500/10 dark:text-amber-200"
          >
            <IconWarn width={18} height={18} className="mt-px shrink-0" />
            Only {gb(freeGB)} of memory is free right now. Close some apps before you start a model.
          </p>
        )}

        {hw && exploreOpened && (
          <div hidden={tab !== "explore"} className="-mt-3">
            <ExploreModels hw={hw} freeGB={freeGB} grid={GRID} {...{ downloads, onShowDownloads, onShowInstalled }} />
          </div>
        )}

        {hw && tab === "featured" && top.length > 0 && !q && (
          <section aria-labelledby="rec-title" className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <h2 id="rec-title" className="text-lg font-semibold tracking-tight">
                Recommended for your computer
              </h2>
              <Count n={top.length} />
            </div>
            <p className="-mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              The smartest models that will run well on your hardware.
            </p>
            <div className={GRID}>
              {top.map((r) => (
                <ModelCard key={r.model.id} item={r} hw={hw} {...cardProps} />
              ))}
            </div>
          </section>
        )}

        {hw && tab === "featured" && (
          <section aria-labelledby="all-title" className="flex flex-col gap-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="flex items-center gap-2">
                <h2 id="all-title" className="text-lg font-semibold tracking-tight">
                  Featured models
                </h2>
                <Count n={matches.length} />
              </div>
              <label className="relative w-full sm:w-72">
                <span className="sr-only">Search models</span>
                <IconSearch
                  width={16}
                  height={16}
                  className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-zinc-400"
                />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Search models"
                  className="h-9 w-full rounded-lg border border-zinc-200 bg-white pr-3 pl-9 text-sm placeholder:text-zinc-400 focus:border-brand-500 focus:ring-2 focus:ring-brand-500/20 focus:outline-none dark:border-zinc-700 dark:bg-zinc-900"
                />
              </label>
            </div>

            <FitFilters value={filter} onChange={setFilter} count={count} />

            {shown.length > 0 ? (
              <div className={GRID}>
                {shown.map((r) => (
                  <ModelCard key={r.model.id} item={r} hw={hw} {...cardProps} />
                ))}
              </div>
            ) : (
              <p className="rounded-2xl border border-dashed border-zinc-200 p-8 text-center text-sm text-zinc-500 dark:border-zinc-800 dark:text-zinc-400">
                No models match.
              </p>
            )}
          </section>
        )}

        {tab === "my-models" && <MyModelsScreen downloads={downloads} onBrowse={() => goTo("featured")} onChat={onChat} />}
        {tab === "downloads" && <DownloadsScreen downloads={downloads} onBrowse={() => goTo("featured")} />}
      </div>
    </div>
  );
}
