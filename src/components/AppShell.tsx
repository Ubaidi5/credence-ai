import { createContext, useEffect, useRef, useState, type ComponentType, type ReactNode, type SVGProps } from "react";
import { IconBrain, IconClose, IconDownload, IconMenu, IconModels, IconSettings } from "./icons";
import { BrandTile } from "./BrandMark";
import { Tooltip } from "./Tooltip";

export type ScreenId = "chat" | "models" | "memory" | "settings";

interface NavItem {
  id: ScreenId;
  label: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
  /** Sits at the bottom of the sidebar, below the chats. */
  footer?: boolean;
  /** Read after the badge number by screen readers. */
  badgeLabel?: string;
}

/** Sidebar links. Chat has no entry: "New chat" and the chat list open it. */
const NAV: NavItem[] = [
  { id: "models", label: "Models", icon: IconModels, badgeLabel: "active downloads" },
  { id: "memory", label: "Memory", icon: IconBrain },
  { id: "settings", label: "Settings", icon: IconSettings, footer: true },
];

export const screenTitle = (id: ScreenId) => NAV.find((n) => n.id === id)?.label ?? "Chat";

/** The sidebar places that the chat screen fills, so chat state can stay inside it. */
export interface ChatSidebar {
  /** Where the "New chat" button goes. */
  newChat: HTMLElement | null;
  /** Where the chat list goes. */
  list: HTMLElement | null;
  /** The chat screen is on show. */
  current: boolean;
  /** Switches to the chat screen and closes the menu. */
  show: () => void;
}

export const ChatSidebarContext = createContext<ChatSidebar>({ newChat: null, list: null, current: false, show: () => {} });

function Logo() {
  return (
    <div className="flex items-center gap-2.5">
      <BrandTile className="size-8 shrink-0" />
      <span className="text-[15px] font-semibold tracking-tight">Credence AI</span>
    </div>
  );
}

type Badges = Partial<Record<ScreenId, number>>;

interface NavProps {
  active: ScreenId | null;
  onSelect: (id: ScreenId) => void;
  badges?: Badges;
}

function NavList({ items, label, active, onSelect, badges }: NavProps & { items: NavItem[]; label: string }) {
  return (
    <nav aria-label={label} className="flex flex-col gap-0.5">
      {items.map(({ id, label, icon: Icon, badgeLabel }) => {
        const on = id === active;
        return (
          <button
            key={id}
            type="button"
            onClick={() => onSelect(id)}
            aria-current={on ? "page" : undefined}
            className={`flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-sm font-medium transition-colors ${
              on
                ? "bg-brand-50 text-brand-700 dark:bg-brand-500/10 dark:text-brand-400"
                : "text-zinc-600 hover:bg-zinc-100 hover:text-zinc-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            }`}
          >
            <Icon width={18} height={18} />
            <span className="flex-1 text-left">{label}</span>
            {!!badges?.[id] && (
              <span
                className={`min-w-5 rounded-full px-1.5 text-center text-[11px] leading-5 font-semibold ${
                  on
                    ? "bg-brand-600 text-white"
                    : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                }`}
              >
                {badges[id]}
                {badgeLabel && <span className="sr-only"> {badgeLabel}</span>}
              </span>
            )}
          </button>
        );
      })}
    </nav>
  );
}

export type EngineDisplay = { state: "off" | "starting" | "ready" | "error"; label: string };

const PILL_DOT = { off: "bg-zinc-400", starting: "bg-amber-500 animate-pulse", ready: "bg-emerald-500", error: "bg-rose-500" };
const PILL_TEXT = { off: "no model", starting: "loading…", ready: "ready", error: "error" };
const PILL_HELP = {
  off: "No model is running. Click to start one.",
  starting: "The model is loading.",
  ready: "Ready to chat.",
  error: "The model could not run. Click for details.",
};

function EnginePill({ engine, onClick }: { engine: EngineDisplay; onClick?: () => void }) {
  return (
    <Tooltip
      onClick={onClick}
      tip={engine.label ? `${PILL_HELP[engine.state]} (${engine.label})` : PILL_HELP[engine.state]}
      className="inline-flex h-7 max-w-56 items-center gap-1.5 rounded-full border border-zinc-200 px-2.5 text-xs font-medium text-zinc-600 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-300 dark:hover:bg-zinc-800"
    >
      <span className={`size-1.5 shrink-0 rounded-full ${PILL_DOT[engine.state]}`} />
      <span className="truncate">
        {engine.state === "ready" && engine.label ? engine.label : <><span className="hidden sm:inline">Engine: </span>{PILL_TEXT[engine.state]}</>}
      </span>
    </Tooltip>
  );
}

function UpdateButton({ version, onClick }: { version: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="flex w-full items-center gap-2.5 rounded-xl border border-brand-100 bg-brand-50 p-2.5 text-left hover:bg-brand-100 dark:border-brand-500/20 dark:bg-brand-500/10 dark:hover:bg-brand-500/15"
    >
      <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-white">
        <IconDownload width={16} height={16} />
      </span>
      <span className="min-w-0">
        <span className="block text-sm font-medium text-brand-700 dark:text-brand-400">Update available</span>
        <span className="block truncate text-xs text-zinc-500 dark:text-zinc-400">Version {version}. Click to install</span>
      </span>
    </button>
  );
}

type Update = { version: string; onOpen: () => void } | null | undefined;

/** Everything below the logo. The desktop sidebar and the narrow-screen drawer share it. */
function SidebarBody({
  update,
  newChatRef,
  listRef,
  ...nav
}: NavProps & {
  update: Update;
  newChatRef: (el: HTMLElement | null) => void;
  listRef: (el: HTMLElement | null) => void;
}) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <div ref={newChatRef} />
        <NavList {...nav} label="Main" items={NAV.filter((n) => !n.footer)} />
      </div>
      {/* The chats take the free height and scroll. On very short windows the whole sidebar scrolls. */}
      <div ref={listRef} className="flex min-h-32 flex-1 flex-col" />
      <div className="flex flex-col gap-3">
        <NavList {...nav} label="App" items={NAV.filter((n) => n.footer)} />
        {update && <UpdateButton version={update.version} onClick={update.onOpen} />}
        <p className="px-2.5 text-[11px] leading-relaxed text-zinc-400 dark:text-zinc-500">
          Your chats stay on this computer.
        </p>
      </div>
    </>
  );
}

/** A native modal dialog: it traps focus, closes on Escape and gives focus back. */
function Drawer({ open, onClose, children }: { open: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      aria-label="Menu"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClose={onClose}
      className="fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-0 text-zinc-900 backdrop:bg-zinc-950/40 md:hidden dark:text-zinc-100"
    >
      {open && (
        <div className="flex h-full">
          <div className="flex h-full w-72 max-w-[85vw] flex-col gap-4 overflow-y-auto bg-white px-3 py-4 shadow-xl dark:bg-zinc-900">
            {children}
          </div>
          {/* Tapping outside closes. Keyboard users have Escape and the close button. */}
          <div aria-hidden className="flex-1" onClick={onClose} />
        </div>
      )}
    </dialog>
  );
}

interface Props {
  /** null while the first screen is still being chosen. */
  active: ScreenId | null;
  onSelect: (id: ScreenId) => void;
  engine: EngineDisplay;
  onEngineClick?: () => void;
  /** Small counters next to nav items, e.g. active downloads. */
  badges?: Badges;
  /** Shown at the bottom of the sidebar when a new version exists. */
  update?: Update;
  children: ReactNode;
}

export function AppShell({ active, onSelect, engine, onEngineClick, badges, update, children }: Props) {
  const [drawer, setDrawer] = useState(false);
  const [sideNewChat, setSideNewChat] = useState<HTMLElement | null>(null);
  const [sideList, setSideList] = useState<HTMLElement | null>(null);
  const [drawerNewChat, setDrawerNewChat] = useState<HTMLElement | null>(null);
  const [drawerList, setDrawerList] = useState<HTMLElement | null>(null);

  // A window widened past md shows the sidebar, so the drawer has to give the chats back.
  useEffect(() => {
    if (!drawer) return;
    const wide = window.matchMedia("(min-width: 48rem)");
    const onChange = () => wide.matches && setDrawer(false);
    onChange();
    wide.addEventListener("change", onChange);
    return () => wide.removeEventListener("change", onChange);
  }, [drawer]);

  const select = (id: ScreenId) => {
    onSelect(id);
    setDrawer(false);
  };

  const chat: ChatSidebar = {
    newChat: drawerNewChat ?? sideNewChat,
    list: drawerList ?? sideList,
    current: active === "chat",
    show: () => select("chat"),
  };

  return (
    <div className="flex h-dvh overflow-hidden">
      {/* Sidebar: always visible from md (768px) up. */}
      <aside className="hidden w-64 shrink-0 flex-col gap-4 overflow-y-auto border-r border-zinc-200 bg-white px-3 py-4 md:flex dark:border-zinc-800 dark:bg-zinc-900">
        <div className="px-1.5">
          <Logo />
        </div>
        <SidebarBody
          active={active}
          onSelect={select}
          badges={badges}
          update={update}
          newChatRef={setSideNewChat}
          listRef={setSideList}
        />
      </aside>

      {/* Drawer below md. */}
      <Drawer open={drawer} onClose={() => setDrawer(false)}>
        <div className="flex items-center justify-between px-1.5">
          <Logo />
          <button
            type="button"
            aria-label="Close menu"
            onClick={() => setDrawer(false)}
            className="grid size-9 place-items-center rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <IconClose />
          </button>
        </div>
        <SidebarBody
          active={active}
          onSelect={select}
          badges={badges}
          update={
            update && {
              version: update.version,
              onOpen: () => {
                setDrawer(false);
                update.onOpen();
              },
            }
          }
          newChatRef={setDrawerNewChat}
          listRef={setDrawerList}
        />
      </Drawer>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-zinc-200 bg-white/80 px-4 backdrop-blur sm:px-6 dark:border-zinc-800 dark:bg-zinc-900/80">
          <button
            type="button"
            aria-label="Open menu"
            aria-haspopup="dialog"
            aria-expanded={drawer}
            onClick={() => setDrawer(true)}
            className="relative -ml-2 grid size-9 place-items-center rounded-lg text-zinc-600 hover:bg-zinc-100 md:hidden dark:text-zinc-300 dark:hover:bg-zinc-800"
          >
            <IconMenu />
            {update && (
              <span className="absolute top-1.5 right-1.5 size-2 rounded-full bg-brand-600 ring-2 ring-white dark:ring-zinc-900" />
            )}
          </button>
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{active && screenTitle(active)}</h1>
          <EnginePill engine={engine} onClick={onEngineClick} />
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto">
          <ChatSidebarContext value={chat}>{children}</ChatSidebarContext>
        </main>
      </div>
    </div>
  );
}
