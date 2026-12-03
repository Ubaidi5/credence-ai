import { button } from "../components/button";
import { ProgressBar } from "../components/ProgressBar";
import { IconCheck, IconClose, IconDownload, IconPause, IconPlay, IconSpinner, IconWarn } from "../components/icons";
import { isActive, type Downloads, type Job } from "../lib/downloads";
import { bytes, speed, timeLeft } from "../lib/format";

const BRAND = "bg-brand-50 text-brand-700 dark:bg-brand-500/15 dark:text-brand-400";

/** How each state looks: its words, its colour and its icon. */
const STATUS = {
  queued: { text: "Starting…", tone: "brand", chip: BRAND, icon: IconSpinner },
  downloading: { text: "Downloading", tone: "brand", chip: BRAND, icon: IconDownload },
  verifying: { text: "Checking file…", tone: "brand", chip: BRAND, icon: IconSpinner },
  paused: {
    text: "Paused",
    tone: "amber",
    chip: "bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300",
    icon: IconPause,
  },
  error: {
    text: "Failed",
    tone: "rose",
    chip: "bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
    icon: IconWarn,
  },
  done: {
    text: "Installed",
    tone: "emerald",
    chip: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
    icon: IconCheck,
  },
} as const;

function JobRow({ job, downloads }: { job: Job; downloads: Downloads }) {
  const frac = job.totalBytes ? job.doneBytes / job.totalBytes : 0;
  const status = STATUS[job.status];
  const StatusIcon = status.icon;
  const left = job.bytesPerSec ? timeLeft((job.totalBytes - job.doneBytes) / job.bytesPerSec) : "";
  const canPause = isActive(job.status) && job.status !== "verifying";
  const canResume = job.status === "paused" || job.status === "error";
  const canCancel = job.status !== "done" && job.status !== "verifying";
  const name = `${job.spec.name} ${job.spec.quant}`;

  return (
    <li className="flex flex-col gap-3 rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{job.spec.name}</p>
          <p className="truncate text-xs text-zinc-500 dark:text-zinc-400">
            {job.spec.quant}
            {job.status === "done" && job.totalBytes > 0 && ` · ${bytes(job.totalBytes)}`}
          </p>
        </div>
        <span
          className={`inline-flex h-6 shrink-0 items-center gap-1 rounded-full px-2.5 text-[11px] font-semibold ${status.chip}`}
        >
          <StatusIcon width={12} height={12} strokeWidth={2.25} />
          {status.text}
        </span>
      </div>

      {job.status !== "done" && <ProgressBar value={frac} tone={status.tone} label={`${name} download`} />}

      {job.error && (
        <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs text-rose-700 dark:bg-rose-500/10 dark:text-rose-300">
          {job.error}
        </p>
      )}

      {job.status !== "done" && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <p className="min-w-0 flex-1 basis-48 text-xs text-zinc-500 tabular-nums dark:text-zinc-400">
            {job.totalBytes ? (
              <>
                <span className="font-semibold text-zinc-900 dark:text-zinc-100">{Math.floor(frac * 100)}%</span>
                {` · ${bytes(job.doneBytes)} of ${bytes(job.totalBytes)}`}
              </>
            ) : (
              "Getting file list…"
            )}
            {job.status === "downloading" && job.bytesPerSec > 0 && (
              <span>
                {` · ${speed(job.bytesPerSec)}`}
                {left && ` · ${left}`}
              </span>
            )}
          </p>
          {(canPause || canResume || canCancel) && (
            <div className="ml-auto flex items-center gap-1">
              {canCancel && (
                <button
                  type="button"
                  aria-label={`Cancel ${name}`}
                  title="Stop and delete the downloaded part"
                  className={button("quietDanger")}
                  onClick={() => downloads.remove(job.id)}
                >
                  <IconClose width={14} height={14} />
                  Cancel
                </button>
              )}
              {/* One button that swaps its words, so keyboard focus stays on it. */}
              {(canPause || canResume) && (
                <button
                  type="button"
                  aria-label={`${canPause ? "Pause" : job.status === "error" ? "Retry" : "Resume"} ${name}`}
                  className={`${button(canPause ? "secondary" : "primary")} min-w-24`}
                  onClick={() => void (canPause ? downloads.pause(job.id) : downloads.resume(job))}
                >
                  {canPause ? <IconPause width={14} height={14} /> : <IconPlay width={14} height={14} />}
                  {canPause ? "Pause" : job.status === "error" ? "Retry" : "Resume"}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function DownloadsScreen({ downloads, onBrowse }: { downloads: Downloads; onBrowse: () => void }) {
  const jobs = downloads.jobList.filter((j) => j.status !== "done");
  const finished = downloads.jobList.filter((j) => j.status === "done");

  if (downloads.jobList.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-200 px-4 py-12 dark:border-zinc-800">
        <div className="mx-auto max-w-sm text-center">
          <div className="mx-auto grid size-12 place-items-center rounded-2xl bg-brand-50 text-brand-600 dark:bg-brand-500/10 dark:text-brand-400">
            <IconDownload />
          </div>
          <h2 className="mt-4 text-lg font-semibold">No downloads yet</h2>
          <p className="mt-2 text-sm text-zinc-500 dark:text-zinc-400">Pick a model that fits your computer and download it.</p>
          <button
            type="button"
            onClick={onBrowse}
            className={`${button("primary", "lg")} mt-5`}
          >
            Browse models
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {jobs.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400">In progress</h2>
          <ul className="flex flex-col gap-3">
            {jobs.map((j) => (
              <JobRow key={j.id} job={j} downloads={downloads} />
            ))}
          </ul>
          <p className="text-xs text-zinc-500 dark:text-zinc-400">
            Downloads continue where they stopped, even after you close the app.
          </p>
        </section>
      )}
      {finished.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-sm font-semibold text-zinc-500 dark:text-zinc-400">Finished</h2>
          <ul className="flex flex-col gap-3">
            {finished.map((j) => (
              <JobRow key={j.id} job={j} downloads={downloads} />
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
