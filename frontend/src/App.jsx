import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Clapperboard,
  Download,
  ExternalLink,
  Film,
  Loader2,
  Sparkles,
  Volume2,
  X,
} from "lucide-react";
import {
  API_BASE_URL,
  checkHealth,
  fetchVideos,
  generateStoryboard,
  generateVideo,
  resolveOutputUrl,
} from "./api";
import { StoryboardEditor } from "./components/StoryboardEditor";
import { VideoGallery } from "./components/VideoGallery";

const SAMPLE_TOPICS = [
  "How volcanoes erupt",
  "Why the deep ocean glows at night",
  "3 astonishing facts about Saturn's rings",
];

const VOICE_OPTIONS = [
  { label: "Aria (US Female — Default)", value: "en-US-AriaNeural" },
  { label: "Guy (US Male)", value: "en-US-GuyNeural" },
  { label: "Jenny (US Female)", value: "en-US-JennyNeural" },
  { label: "Sonia (UK Female)", value: "en-GB-SoniaNeural" },
  { label: "Ryan (UK Male)", value: "en-GB-RyanNeural" },
  { label: "Natasha (AU Female)", value: "en-AU-NatashaNeural" },
];

export default function App() {
  const [topic, setTopic] = useState("");
  const [numScenes, setNumScenes] = useState(3);
  const [voice, setVoice] = useState("en-US-AriaNeural");

  const [scenes, setScenes] = useState([]);
  const [videos, setVideos] = useState([]);
  const [activeVideo, setActiveVideo] = useState(null);

  const [backendStatus, setBackendStatus] = useState("checking");
  const [isGeneratingStoryboard, setIsGeneratingStoryboard] = useState(false);
  const [isGeneratingVideo, setIsGeneratingVideo] = useState(false);
  const [isLoadingVideos, setIsLoadingVideos] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [errorMessage, setErrorMessage] = useState("");

  const loadHealthAndGallery = useCallback(async () => {
    setIsLoadingVideos(true);
    try {
      await checkHealth();
      setBackendStatus("online");
      const data = await fetchVideos();
      const items = Array.isArray(data?.videos) ? data.videos : [];
      setVideos(items);
    } catch (err) {
      setBackendStatus("offline");
      setErrorMessage(
        err instanceof Error
          ? err.message
          : `Failed to reach backend at ${API_BASE_URL}.`
      );
    } finally {
      setIsLoadingVideos(false);
    }
  }, []);

  useEffect(() => {
    loadHealthAndGallery();
  }, [loadHealthAndGallery]);

  useEffect(() => {
    if (!isGeneratingVideo) {
      setElapsedSeconds(0);
      return undefined;
    }
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isGeneratingVideo]);

  const handleRefreshGallery = async () => {
    setIsLoadingVideos(true);
    setErrorMessage("");
    try {
      await checkHealth();
      setBackendStatus("online");
      const data = await fetchVideos();
      setVideos(Array.isArray(data?.videos) ? data.videos : []);
    } catch (err) {
      setBackendStatus("offline");
      setErrorMessage(err instanceof Error ? err.message : "Failed to load videos.");
    } finally {
      setIsLoadingVideos(false);
    }
  };

  const handleGenerateStoryboard = async (e) => {
    if (e) e.preventDefault();
    const trimmed = topic.trim();
    if (!trimmed) {
      setErrorMessage("Please enter a video topic first.");
      return;
    }

    setErrorMessage("");
    setIsGeneratingStoryboard(true);

    try {
      const data = await generateStoryboard({
        topic: trimmed,
        numScenes,
      });
      setBackendStatus("online");
      setScenes(Array.isArray(data?.scenes) ? data.scenes : []);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to generate storyboard."
      );
    } finally {
      setIsGeneratingStoryboard(false);
    }
  };

  const handleSceneChange = (index, field, value) => {
    setScenes((prev) =>
      prev.map((scene, idx) => (idx === index ? { ...scene, [field]: value } : scene))
    );
  };

  const handleGenerateVideo = async () => {
    const trimmed = topic.trim();
    const hasScenes = scenes.length > 0;

    if (!hasScenes && !trimmed) {
      setErrorMessage("Enter a topic or generate a storyboard first.");
      return;
    }

    if (hasScenes) {
      for (let i = 0; i < scenes.length; i += 1) {
        if (!scenes[i].narration?.trim() || !scenes[i].visual_prompt?.trim()) {
          setErrorMessage(
            `Scene ${scenes[i].scene_number ?? i + 1} must have both narration and a visual prompt.`
          );
          return;
        }
      }
    }

    setErrorMessage("");
    setIsGeneratingVideo(true);

    try {
      const result = await generateVideo({
        topic: trimmed || undefined,
        numScenes,
        voice,
        scenes: hasScenes ? scenes : undefined,
      });
      setBackendStatus("online");

      if (Array.isArray(result?.scenes)) {
        setScenes(result.scenes);
      }

      const fullUrl = resolveOutputUrl(result.video_url);
      const filename = `${result.job_id}.mp4`;
      setActiveVideo({
        filename,
        url: fullUrl,
        jobId: result.job_id,
      });

      const galleryData = await fetchVideos();
      setVideos(Array.isArray(galleryData?.videos) ? galleryData.videos : []);
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to generate video."
      );
    } finally {
      setIsGeneratingVideo(false);
    }
  };

  const handleSelectGalleryVideo = (video) => {
    setActiveVideo({
      filename: video.filename,
      url: resolveOutputUrl(video.url),
    });
  };

  const isBusy = isGeneratingStoryboard || isGeneratingVideo;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-zinc-800/80 bg-zinc-950/90 backdrop-blur">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-emerald-500 text-white shadow-lg shadow-indigo-500/20">
              <Clapperboard className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-white sm:text-lg">
                AI Short-Video Studio
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2.5">
            <span className="hidden rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1 font-mono text-[11px] text-zinc-400 sm:inline-block">
              {API_BASE_URL}
            </span>
            <button
              type="button"
              onClick={loadHealthAndGallery}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition ${
                backendStatus === "online"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                  : backendStatus === "offline"
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                    : "border-zinc-700 bg-zinc-800 text-zinc-300"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  backendStatus === "online"
                    ? "bg-emerald-400"
                    : backendStatus === "offline"
                      ? "bg-rose-400"
                      : "animate-pulse bg-amber-400"
                }`}
              />
              {backendStatus === "online"
                ? "Backend Online"
                : backendStatus === "offline"
                  ? "Backend Offline (Retry)"
                  : "Checking Backend..."}
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
        {errorMessage && (
          <div
            role="alert"
            className="mb-6 flex items-start justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-400" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage("")}
              aria-label="Dismiss error"
              className="rounded p-0.5 text-rose-300 transition hover:bg-rose-500/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left Workspace: Controls + Storyboard */}
          <div className="space-y-6 lg:col-span-7">
            <form
              onSubmit={handleGenerateStoryboard}
              className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 shadow-xl shadow-black/20"
            >
              <div className="mb-4 flex items-center justify-between">
                <h2 className="text-base font-semibold text-zinc-100">
                  1. Topic &amp; Studio Settings
                </h2>
                <span className="text-xs text-zinc-400">15–30s short video</span>
              </div>

              <div className="space-y-4">
                <div>
                  <label
                    htmlFor="topic-input"
                    className="mb-1.5 block text-xs font-medium text-zinc-300"
                  >
                    Video Topic
                  </label>
                  <input
                    id="topic-input"
                    type="text"
                    value={topic}
                    disabled={isBusy}
                    onChange={(e) => setTopic(e.target.value)}
                    placeholder="e.g., How volcanoes erupt"
                    className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3.5 py-2.5 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60"
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-zinc-500">Try:</span>
                    {SAMPLE_TOPICS.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        disabled={isBusy}
                        onClick={() => setTopic(sample)}
                        className="rounded-full border border-zinc-800 bg-zinc-950 px-2.5 py-0.5 text-[11px] text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200 disabled:opacity-50"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                  <div>
                    <span className="mb-1.5 block text-xs font-medium text-zinc-300">
                      Number of Scenes (3–5)
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {[3, 4, 5].map((count) => (
                        <button
                          key={count}
                          type="button"
                          disabled={isBusy}
                          onClick={() => setNumScenes(count)}
                          className={`rounded-xl border py-2 text-xs font-semibold transition ${
                            numScenes === count
                              ? "border-indigo-500 bg-indigo-500/20 text-indigo-200"
                              : "border-zinc-800 bg-zinc-950 text-zinc-400 hover:border-zinc-700 hover:text-zinc-200"
                          } disabled:opacity-50`}
                        >
                          {count} Scenes
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label
                      htmlFor="voice-select"
                      className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300"
                    >
                      <Volume2 className="h-3.5 w-3.5 text-indigo-400" />
                      Narrator Voice
                    </label>
                    <select
                      id="voice-select"
                      value={voice}
                      disabled={isBusy}
                      onChange={(e) => setVoice(e.target.value)}
                      className="w-full rounded-xl border border-zinc-800 bg-zinc-950 px-3 py-2 text-xs text-zinc-100 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60"
                    >
                      {VOICE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={isBusy}
                    className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-500 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-400 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isGeneratingStoryboard ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Sparkles className="h-4 w-4" />
                    )}
                    {isGeneratingStoryboard
                      ? "Generating Storyboard..."
                      : "Generate Storyboard"}
                  </button>

                  <button
                    type="button"
                    onClick={handleGenerateVideo}
                    disabled={isBusy}
                    className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/15 px-4 py-2.5 text-sm font-semibold text-emerald-300 transition hover:bg-emerald-500/25 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {isGeneratingVideo ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Film className="h-4 w-4" />
                    )}
                    {isGeneratingVideo
                      ? "Rendering Video..."
                      : scenes.length > 0
                        ? "Render Video (Using Edited Scenes)"
                        : "Generate Video Directly"}
                  </button>
                </div>
              </div>
            </form>

            <StoryboardEditor
              scenes={scenes}
              onSceneChange={handleSceneChange}
              onClear={() => setScenes([])}
              onGenerateVideo={handleGenerateVideo}
              isGeneratingVideo={isGeneratingVideo}
              disabled={isGeneratingStoryboard}
            />
          </div>

          {/* Right Workspace: Monitor + Gallery */}
          <div className="space-y-6 lg:col-span-5">
            <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 shadow-xl shadow-black/20">
              <div className="mb-4 flex items-center justify-between border-b border-zinc-800 pb-3">
                <div>
                  <h2 className="text-base font-semibold text-zinc-100">Video Monitor</h2>
                  <p className="text-xs text-zinc-400">
                    {activeVideo ? activeVideo.filename : "Preview and download rendered MP4"}
                  </p>
                </div>

                {activeVideo && !isGeneratingVideo && (
                  <div className="flex items-center gap-2">
                    <a
                      href={activeVideo.url}
                      download={activeVideo.filename}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-500 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-400"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download MP4
                    </a>
                    <a
                      href={activeVideo.url}
                      target="_blank"
                      rel="noreferrer"
                      title="Open video in new tab"
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-zinc-700 bg-zinc-800/70 text-zinc-300 transition hover:bg-zinc-700 hover:text-white"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>
                )}
              </div>

              {isGeneratingVideo ? (
                <div className="flex aspect-video flex-col items-center justify-center rounded-xl border border-zinc-800 bg-zinc-950 p-6 text-center">
                  <Loader2 className="mb-3 h-9 w-9 animate-spin text-indigo-400" />
                  <p className="text-sm font-semibold text-zinc-100">
                    Rendering Your Short Video...
                  </p>
                  <p className="mt-1 max-w-xs text-xs leading-relaxed text-zinc-400">
                    Generating voiceovers, scene visuals, and compiling MP4 via FFmpeg.
                    Elapsed: <span className="font-mono text-zinc-200">{elapsedSeconds}s</span>
                  </p>
                </div>
              ) : activeVideo ? (
                <div className="overflow-hidden rounded-xl border border-zinc-800 bg-black">
                  <video
                    key={activeVideo.url}
                    src={activeVideo.url}
                    controls
                    className="aspect-video w-full"
                  >
                    Your browser does not support HTML5 video playback.
                  </video>
                </div>
              ) : (
                <div className="flex aspect-video flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 bg-zinc-950/60 p-6 text-center">
                  <Clapperboard className="mb-2.5 h-8 w-8 text-zinc-600" />
                  <p className="text-sm font-medium text-zinc-300">No Video Selected</p>
                  <p className="mt-1 max-w-xs text-xs text-zinc-500">
                    Render a new video or pick one from the Generated Videos gallery below.
                  </p>
                </div>
              )}
            </section>

            <VideoGallery
              videos={videos}
              activeVideoUrl={activeVideo?.url || ""}
              isLoading={isLoadingVideos}
              onRefresh={handleRefreshGallery}
              onSelectVideo={handleSelectGalleryVideo}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
