/** One look for every text button, so screens don't each invent their own. */
const BASE =
  "inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full font-medium whitespace-nowrap transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand-500 enabled:active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50";

const SIZE = {
  sm: "h-7 px-3 text-xs",
  md: "h-8 px-3.5 text-[13px]",
  lg: "h-9 px-4 text-sm",
};

const VARIANT = {
  /** The one main action of a card or screen. */
  primary: "bg-brand-600 text-white shadow-sm enabled:hover:bg-brand-700",
  /** A tinted main action, for repeated rows where solid buttons would shout. */
  soft: "bg-brand-50 text-brand-700 enabled:hover:bg-brand-100 dark:bg-brand-500/15 dark:text-brand-400 dark:enabled:hover:bg-brand-500/25",
  secondary:
    "border border-zinc-200 bg-white text-zinc-700 shadow-xs enabled:hover:border-zinc-300 enabled:hover:bg-zinc-50 dark:border-zinc-700 dark:bg-zinc-800/60 dark:text-zinc-200 dark:enabled:hover:border-zinc-600 dark:enabled:hover:bg-zinc-800",
  /** Quiet until pointed at: delete and cancel actions that sit next to a main one. */
  quietDanger:
    "text-zinc-500 enabled:hover:bg-rose-50 enabled:hover:text-rose-700 dark:text-zinc-400 dark:enabled:hover:bg-rose-500/10 dark:enabled:hover:text-rose-300",
  /** Confirms something that cannot be undone. */
  danger: "bg-rose-600 text-white shadow-sm enabled:hover:bg-rose-700",
};

export const button = (variant: keyof typeof VARIANT, size: keyof typeof SIZE = "md") =>
  `${BASE} ${SIZE[size]} ${VARIANT[variant]}`;
