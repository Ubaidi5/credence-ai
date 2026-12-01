import { useState } from "react";
import { button } from "../components/button";
import { ConfirmDialog } from "../components/ConfirmDialog";
import { IconBox, IconChat, IconFolder, IconTrash } from "../components/icons";
import type { Downloads, InstalledModel } from "../lib/downloads";
import { bytes, date } from "../lib/format";

export function MyModelsScreen({
  downloads,
  onBrowse,
  onChat,
}: {
  downloads: Downloads;
  onBrowse: () => void;
  onChat: (m: InstalledModel) => void;
}) {
  const [toDelete, setToDelete] = useState<InstalledModel | null>(null);
  const total = downloads.installed.reduce((s, m) => s + m.sizeBytes, 0);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Installed models</h2>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            {downloads.installed.length === 0
              ? "Nothing installed yet."
              : `${downloads.installed.length} model${downloads.installed.length > 1 ? "s" : ""} · ${bytes(total)} on disk`}
          </p>
        </div>
        <button
          type="button"
          onClick={downloads.openFolder}
          className={button("secondary")}
        >
          <IconFolder width={14} height={14} />
          Open models folder
        </button>
      </div>

      {downloads.installed.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-zinc-200 px-4 py-12 text-center dark:border-zinc-800">
          <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400">
            <IconBox />
          </div>
          <p className="mt-4 text-sm text-zinc-500 dark:text-zinc-400">Models you download will show up here.</p>
          <button
            type="button"
            onClick={onBrowse}
            className={`${button("primary", "lg")} mt-5`}
          >
            Browse models
          </button>
        </div>
      ) : (
        <ul className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {downloads.installed.map((m) => (
            <li
              key={m.id}
              className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="min-w-0">
                <p className="truncate text-base font-semibold">{m.name}</p>
                <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
                  {m.quant} · {bytes(m.sizeBytes)} · installed {date(m.installedAtMs)}
                </p>
                <p className="mt-2 truncate font-mono text-[11px] text-zinc-400 dark:text-zinc-500" title={m.path}>
                  {m.path}
                </p>
              </div>
              <div className="flex items-center justify-end gap-1">
                <button
                  type="button"
                  aria-label={`Delete ${m.name} ${m.quant}`}
                  onClick={() => setToDelete(m)}
                  className={button("quietDanger")}
                >
                  <IconTrash width={14} height={14} />
                  Delete
                </button>
                <button
                  type="button"
                  aria-label={`Chat with ${m.name} ${m.quant}`}
                  onClick={() => onChat(m)}
                  className={`${button("primary")} min-w-20`}
                >
                  <IconChat width={14} height={14} />
                  Chat
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={toDelete !== null}
        title={`Delete ${toDelete?.name ?? ""}?`}
        confirmText="Delete"
        danger
        onCancel={() => setToDelete(null)}
        onConfirm={() => {
          if (toDelete) void downloads.deleteInstalled(toDelete.id);
          setToDelete(null);
        }}
      >
        This frees {toDelete ? bytes(toDelete.sizeBytes) : ""} of disk space. Your chats are kept. You can download the
        model again later.
      </ConfirmDialog>
    </div>
  );
}
