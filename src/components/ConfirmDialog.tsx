import { useEffect, useId, useRef, type ReactNode } from "react";
import { button } from "./button";
import { IconTrash, IconWarn } from "./icons";

interface Props {
  open: boolean;
  title: string;
  children: ReactNode;
  confirmText: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({ open, title, children, confirmText, danger, onConfirm, onCancel }: Props) {
  const ref = useRef<HTMLDialogElement>(null);
  // Several of these are mounted at once, so each needs its own ids.
  const id = useId();
  const Icon = confirmText === "Delete" ? IconTrash : IconWarn;
  useEffect(() => {
    const d = ref.current;
    if (!d) return;
    if (open && !d.open) d.showModal();
    if (!open && d.open) d.close();
  }, [open]);

  return (
    <dialog
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        onCancel();
      }}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      // A click on the dialog itself, not its content, is a click on the dimmed backdrop.
      onClick={(e) => e.target === e.currentTarget && onCancel()}
      className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-2xl border border-zinc-200 bg-white p-0 text-zinc-900 shadow-2xl backdrop:bg-zinc-950/50 backdrop:backdrop-blur-xs dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
    >
      <div className="flex flex-col items-center p-5 text-center">
        <span
          className={`grid size-10 place-items-center rounded-full ${
            danger
              ? "bg-rose-50 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400"
              : "bg-amber-50 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400"
          }`}
        >
          <Icon width={18} height={18} />
        </span>
        <h2 id={`${id}-title`} className="mt-3 text-base font-semibold tracking-tight break-words">
          {title}
        </h2>
        <div id={`${id}-text`} className="mt-2 text-sm leading-relaxed break-words text-zinc-500 dark:text-zinc-400">
          {children}
        </div>
        {/* Cancel comes first, so the keyboard lands on the safe choice. */}
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button type="button" onClick={onCancel} className={`${button("secondary")} min-w-24`}>
            Cancel
          </button>
          <button type="button" onClick={onConfirm} className={`${button(danger ? "danger" : "primary")} min-w-24`}>
            {confirmText}
          </button>
        </div>
      </div>
    </dialog>
  );
}
