import { Download, Film, Play, RefreshCw } from "lucide-react";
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
}) {
  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 shadow-xl shadow-black/20">
      <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">Generated Videos</h2>
          <p className="text-xs text-zinc-400">
            {videos.length} {videos.length === 1 ? "video" : "videos"} available in outputs
          </p>
        </div>

        <button
          type="button"
          onClick={onRefresh}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/70 px-2.5 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </button>
      </div>

      {videos.length === 0 ? (
        <div className="rounded-xl border border-dashed border-zinc-800 bg-zinc-950/50 p-6 text-center">
          <Film className="mx-auto mb-2 h-6 w-6 text-zinc-600" />
          <p className="text-xs text-zinc-400">
            No rendered MP4 videos yet. Generate your first short video to see it here.
          </p>
        </div>
      ) : (
        <ul className="max-h-[360px] space-y-2 overflow-y-auto pr-1">
          {videos.map((video) => {
            const fullUrl = resolveOutputUrl(video.url);
            const isActive = activeVideoUrl === fullUrl;

            return (
              <li
                key={video.filename}
                className={`flex items-center justify-between gap-3 rounded-xl border p-3 transition ${
                  isActive
                    ? "border-indigo-500/60 bg-indigo-500/10"
                    : "border-zinc-800 bg-zinc-950/60 hover:border-zinc-700"
                }`}
              >
                <button
                  type="button"
                  onClick={() => onSelectVideo(video)}
                  className="flex min-w-0 flex-1 items-center gap-3 text-left"
                >
                  <span
                    className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${
                      isActive
                        ? "bg-indigo-500 text-white"
                        : "bg-zinc-800 text-zinc-300"
                    }`}
                  >
                    <Play className="h-4 w-4 fill-current" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-zinc-100">
                      {video.filename}
                    </p>
                    <p className="text-[11px] text-zinc-400">
                      {formatBytes(video.size_bytes)}
                      {video.created_at ? ` · ${formatTimestamp(video.created_at)}` : ""}
                    </p>
                  </div>
                </button>

                <a
                  href={fullUrl}
                  download={video.filename}
                  target="_blank"
                  rel="noreferrer"
                  title={`Download ${video.filename}`}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800/70 text-zinc-300 transition hover:bg-zinc-700 hover:text-white"
                >
                  <Download className="h-3.5 w-3.5" />
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
