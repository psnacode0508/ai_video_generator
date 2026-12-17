import { useState } from "react";
import {
  Check,
  Download,
  Film,
  Loader2,
  Pencil,
  Play,
  RefreshCw,
  Trash2,
  X,
} from "lucide-react";
import { resolveOutputUrl } from "../api";

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / 1024 ** idx;
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

function formatTimestamp(unixSeconds) {
  if (!Number.isFinite(unixSeconds) || unixSeconds <= 0) return "";
  return new Date(unixSeconds * 1000).toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function VideoGallery({
  videos,
  activeVideoUrl,
  isLoading,
  onRefresh,
  onSelectVideo,
  onRenameVideo,
  onDeleteVideo,
}) {
  const [editingFilename, setEditingFilename] = useState(null);
  const [draftName, setDraftName] = useState("");
  const [renamingFilename, setRenamingFilename] = useState(null);
  const [confirmDeleteFilename, setConfirmDeleteFilename] = useState(null);
  const [deletingFilename, setDeletingFilename] = useState(null);

  const startEditing = (filename) => {
    setConfirmDeleteFilename(null);
    setEditingFilename(filename);
    setDraftName(filename.replace(/\.mp4$/i, ""));
  };

  const cancelEditing = () => {
    setEditingFilename(null);
    setDraftName("");
  };

  const startDeleteConfirm = (filename) => {
    cancelEditing();
    setConfirmDeleteFilename(filename);
  };

  const cancelDeleteConfirm = () => {
    setConfirmDeleteFilename(null);
  };

  const submitRename = async (oldFilename) => {
    const trimmed = draftName.trim();
    if (!trimmed) return;

    setRenamingFilename(oldFilename);
    try {
      const ok = await onRenameVideo(oldFilename, trimmed);
      if (ok) {
        cancelEditing();
      }
    } finally {
      setRenamingFilename(null);
    }
  };

  const submitDelete = async (filename) => {
    if (!onDeleteVideo) return;
    setDeletingFilename(filename);
    try {
      const ok = await onDeleteVideo(filename);
      if (ok) {
        setConfirmDeleteFilename(null);
      }
    } finally {
      setDeletingFilename(null);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70 dark:shadow-xl dark:shadow-black/20">
      <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-zinc-800">
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            Generated Videos
          </h2>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {videos.length} {videos.length === 1 ? "video" : "videos"} available in outputs
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-slate-100 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-200 hover:text-slate-900 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-300 dark:hover:bg-zinc-800 dark:hover:text-white"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {videos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center dark:border-zinc-800 dark:bg-zinc-950/50">
          <Film className="mx-auto mb-2 h-6 w-6 text-slate-400 dark:text-zinc-600" />
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            No rendered MP4 videos yet. Generate your first short video to see it here.
          </p>
        </div>
      ) : (
        <ul className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
          {videos.map((video) => {
            const fullUrl = resolveOutputUrl(video.url);
            const isActive = activeVideoUrl === fullUrl;
            const isEditing = editingFilename === video.filename;
            const isRenaming = renamingFilename === video.filename;
            const isConfirmingDelete = confirmDeleteFilename === video.filename;
            const isDeleting = deletingFilename === video.filename;

            return (
              <li
                key={video.filename}
                className={`rounded-xl border p-3 transition ${
                  isConfirmingDelete
                    ? "border-rose-500/50 bg-rose-50/70 dark:bg-rose-500/10"
                    : isActive
                      ? "border-indigo-500/60 bg-indigo-50 dark:bg-indigo-500/10"
                      : "border-slate-200 bg-slate-50/70 hover:border-slate-300 dark:border-zinc-800 dark:bg-zinc-950/60 dark:hover:border-zinc-700"
                }`}
              >
                {isEditing ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      submitRename(video.filename);
                    }}
                    className="flex items-center gap-2"
                  >
                    <input
                      type="text"
                      value={draftName}
                      disabled={isRenaming}
                      autoFocus
                      onChange={(e) => setDraftName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Escape") {
                          cancelEditing();
                        }
                      }}
                      placeholder="New video name"
                      aria-label={`Rename ${video.filename}`}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
                    />
                    <button
                      type="submit"
                      disabled={isRenaming || !draftName.trim()}
                      title="Save new name"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-emerald-600 text-white transition hover:bg-emerald-500 disabled:opacity-50 dark:bg-emerald-500 dark:text-zinc-950 dark:hover:bg-emerald-400"
                    >
                      {isRenaming ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Check className="h-3.5 w-3.5" />
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={cancelEditing}
                      disabled={isRenaming}
                      title="Cancel rename"
                      className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-white"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </form>
                ) : isConfirmingDelete ? (
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="min-w-0 flex-1 truncate text-xs font-medium text-rose-800 dark:text-rose-200">
                      Delete <span className="font-semibold">{video.filename}</span>?
                    </p>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => submitDelete(video.filename)}
                        disabled={isDeleting}
                        className="inline-flex items-center gap-1 rounded-lg bg-rose-600 px-2.5 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-500 disabled:opacity-50"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                        {isDeleting ? "Deleting..." : "Delete"}
                      </button>
                      <button
                        type="button"
                        onClick={cancelDeleteConfirm}
                        disabled={isDeleting}
                        title="Cancel delete"
                        className="inline-flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-white"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onSelectVideo(video)}
                      disabled={isDeleting}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:opacity-50"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                          isActive
                            ? "bg-indigo-600 text-white dark:bg-indigo-500"
                            : "bg-slate-200 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300"
                        }`}
                      >
                        <Play className="h-4 w-4 fill-current" />
                      </span>
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">
                          {video.filename}
                        </p>
                        <p className="text-[11px] text-slate-500 dark:text-zinc-400">
                          {formatBytes(video.size_bytes)}
                          {video.created_at
                            ? ` · ${formatTimestamp(video.created_at)}`
                            : ""}
                        </p>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => startEditing(video.filename)}
                        disabled={isDeleting}
                        title={`Rename ${video.filename}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-white"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <a
                        href={fullUrl}
                        download={video.filename}
                        target="_blank"
                        rel="noreferrer"
                        title={`Download ${video.filename}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 transition hover:bg-slate-100 hover:text-slate-900 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-white"
                      >
                        <Download className="h-3.5 w-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => startDeleteConfirm(video.filename)}
                        disabled={isDeleting}
                        title={`Delete ${video.filename}`}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-white text-slate-600 transition hover:border-rose-300 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-300 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/15 dark:hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
