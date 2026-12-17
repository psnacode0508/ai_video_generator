import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Clapperboard,
  Download,
  ExternalLink,
  Film,
  Loader2,
  LogOut,
  Moon,
  Sparkles,
  Sun,
  Tag,
  User,
  Volume2,
  X,
} from "lucide-react";
import {
  API_BASE_URL,
  checkHealth,
  clearStoredToken,
  deleteVideo,
  fetchCurrentUser,
  fetchVideos,
  generateStoryboard,
  generateVideo,
  getStoredToken,
  loginUser,
  registerUser,
  renameVideo,
  resolveOutputUrl,
  setStoredToken,
  setUnauthorizedHandler,
} from "./api";
import { AuthScreen } from "./components/AuthScreen";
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

function getInitialTheme() {
  try {
    const stored = window.localStorage.getItem("theme");
    if (stored === "light" || stored === "dark") {
      return stored;
    }
  } catch {
    // Ignore storage access errors
  }
  return "dark";
}

export default function App() {
  const [theme, setTheme] = useState(getInitialTheme);
  const [currentUser, setCurrentUser] = useState(null);
  const [isCheckingAuth, setIsCheckingAuth] = useState(() => Boolean(getStoredToken()));
  const [authNotice, setAuthNotice] = useState("");

  const [topic, setTopic] = useState("");
  const [videoTitle, setVideoTitle] = useState("");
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

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      window.localStorage.setItem("theme", theme);
    } catch {
      // Ignore storage access errors
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  const handleLogout = useCallback((notice = "") => {
    clearStoredToken();
    setCurrentUser(null);
    setScenes([]);
    setVideos([]);
    setActiveVideo(null);
    setErrorMessage("");
    setAuthNotice(typeof notice === "string" ? notice : "");
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      handleLogout("Your session expired. Please sign in again.");
    });
    return () => setUnauthorizedHandler(null);
  }, [handleLogout]);

  const loadHealthAndSession = useCallback(async () => {
    setIsLoadingVideos(true);
    try {
      await checkHealth();
      setBackendStatus("online");

      if (!getStoredToken()) {
        setCurrentUser(null);
        setVideos([]);
        return;
      }

      const user = await fetchCurrentUser();
      setCurrentUser(user);
      setAuthNotice("");

      const data = await fetchVideos();
      setVideos(Array.isArray(data?.videos) ? data.videos : []);
    } catch (err) {
      if (err?.status === 401) {
        setBackendStatus("online");
      } else {
        setBackendStatus("offline");
        setErrorMessage(
          err instanceof Error
            ? err.message
            : `Failed to reach backend at ${API_BASE_URL}.`
        );
      }
    } finally {
      setIsCheckingAuth(false);
      setIsLoadingVideos(false);
    }
  }, []);

  useEffect(() => {
    loadHealthAndSession();
  }, [loadHealthAndSession]);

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

  const handleAuthenticate = async ({ mode, username, password }) => {
    const authResponse =
      mode === "register"
        ? await registerUser({ username, password })
        : await loginUser({ username, password });

    if (!authResponse?.access_token || !authResponse?.user) {
      throw new Error("Invalid authentication response from server.");
    }

    setStoredToken(authResponse.access_token);
    setCurrentUser(authResponse.user);
    setBackendStatus("online");
    setAuthNotice("");
    setErrorMessage("");

    setIsLoadingVideos(true);
    try {
      const data = await fetchVideos();
      setVideos(Array.isArray(data?.videos) ? data.videos : []);
    } catch (err) {
      if (err?.status !== 401) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to load your videos."
        );
      }
    } finally {
      setIsLoadingVideos(false);
    }
  };

  const handleRefreshGallery = async () => {
    setIsLoadingVideos(true);
    setErrorMessage("");
    try {
      await checkHealth();
      setBackendStatus("online");
      const data = await fetchVideos();
      setVideos(Array.isArray(data?.videos) ? data.videos : []);
    } catch (err) {
      if (err?.status !== 401) {
        setBackendStatus("offline");
        setErrorMessage(err instanceof Error ? err.message : "Failed to load videos.");
      }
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
        title: videoTitle.trim() || undefined,
      });
      setBackendStatus("online");

      if (Array.isArray(result?.scenes)) {
        setScenes(result.scenes);
      }

      const fullUrl = resolveOutputUrl(result.video_url);
      const filename =
        (result.video_url && result.video_url.split("/").pop()) ||
        `${result.job_id}.mp4`;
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

  const handleRenameVideo = async (oldFilename, newName) => {
    setErrorMessage("");
    try {
      const updated = await renameVideo(oldFilename, newName);
      setBackendStatus("online");

      const updatedUrl = resolveOutputUrl(updated.url);
      setActiveVideo((prev) => {
        if (!prev) return prev;
        const oldUrl = resolveOutputUrl(`/outputs/${oldFilename}`);
        if (prev.filename === oldFilename || prev.url === oldUrl) {
          return {
            ...prev,
            filename: updated.filename,
            url: updatedUrl,
          };
        }
        return prev;
      });

      const galleryData = await fetchVideos();
      setVideos(Array.isArray(galleryData?.videos) ? galleryData.videos : []);
      return true;
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : "Failed to rename video."
      );
      return false;
    }
  };

  const handleDeleteVideo = async (filename) => {
    setErrorMessage("");
    try {
      await deleteVideo(filename, getStoredToken());
      setBackendStatus("online");

      setVideos((prev) => prev.filter((video) => video.filename !== filename));
      setActiveVideo((prev) => {
        if (!prev) return prev;
        const deletedUrl = resolveOutputUrl(`/outputs/${filename}`);
        if (prev.filename === filename || prev.url === deletedUrl) {
          return null;
        }
        return prev;
      });
      return true;
    } catch (err) {
      if (err?.status !== 401) {
        setErrorMessage(
          err instanceof Error ? err.message : "Failed to delete video."
        );
      }
      return false;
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
    <div className="min-h-screen bg-slate-50 text-slate-900 transition-colors dark:bg-zinc-950 dark:text-zinc-100">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur dark:border-zinc-800/80 dark:bg-zinc-950/90">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-emerald-500 text-white shadow-lg shadow-indigo-500/20">
              <Clapperboard className="h-5 w-5" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-tight text-slate-900 sm:text-lg dark:text-white">
                AI Short-Video Studio
              </h1>
              <p className="text-xs text-slate-500 dark:text-zinc-400">
                Gemini Storyboard &middot; Edge TTS &middot; Pollinations &middot; MoviePy
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="hidden rounded-lg border border-slate-200 bg-slate-100 px-2.5 py-1 font-mono text-[11px] text-slate-600 sm:inline-block dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-400">
              {API_BASE_URL}
            </span>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}
              className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-slate-100 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              {theme === "dark" ? (
                <>
                  <Sun className="h-3.5 w-3.5 text-amber-400" />
                  Light
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5 text-indigo-600" />
                  Dark
                </>
              )}
            </button>

            {currentUser && (
              <>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-indigo-500/30 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 dark:bg-indigo-500/15 dark:text-indigo-200">
                  <User className="h-3.5 w-3.5" />
                  {currentUser.username}
                </span>

                <button
                  type="button"
                  onClick={() => handleLogout("")}
                  disabled={isBusy}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-medium text-slate-700 transition hover:bg-rose-50 hover:text-rose-700 disabled:opacity-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:border-rose-500/40 dark:hover:bg-rose-500/10 dark:hover:text-rose-300"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Logout
                </button>
              </>
            )}

            <button
              type="button"
              onClick={loadHealthAndSession}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition ${
                backendStatus === "online"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                  : backendStatus === "offline"
                    ? "border-rose-500/30 bg-rose-500/10 text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                    : "border-slate-300 bg-slate-100 text-slate-700 dark:border-zinc-700 dark:bg-zinc-800 dark:text-zinc-300"
              }`}
            >
              <span
                className={`h-2 w-2 rounded-full ${
                  backendStatus === "online"
                    ? "bg-emerald-500 dark:bg-emerald-400"
                    : backendStatus === "offline"
                      ? "bg-rose-500 dark:bg-rose-400"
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
            className="mb-6 flex items-start justify-between gap-3 rounded-xl border border-rose-500/30 bg-rose-50 px-4 py-3 text-sm text-rose-800 dark:bg-rose-500/10 dark:text-rose-200"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-500 dark:text-rose-400" />
              <span>{errorMessage}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMessage("")}
              aria-label="Dismiss error"
              className="rounded p-0.5 text-rose-600 transition hover:bg-rose-200/60 hover:text-rose-900 dark:text-rose-300 dark:hover:bg-rose-500/20 dark:hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {isCheckingAuth ? (
          <div className="flex min-h-[50vh] flex-col items-center justify-center gap-3 text-center">
            <Loader2 className="h-8 w-8 animate-spin text-indigo-600 dark:text-indigo-400" />
            <p className="text-sm text-slate-500 dark:text-zinc-400">
              Restoring your studio session...
            </p>
          </div>
        ) : !currentUser ? (
          <AuthScreen onAuthenticate={handleAuthenticate} initialError={authNotice} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            {/* Left Workspace: Controls + Storyboard */}
            <div className="space-y-6 lg:col-span-7">
              <form
                onSubmit={handleGenerateStoryboard}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70 dark:shadow-xl dark:shadow-black/20"
              >
                <div className="mb-4 flex items-center justify-between">
                  <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
                    1. Topic &amp; Studio Settings
                  </h2>
                  <span className="text-xs text-slate-500 dark:text-zinc-400">
                    15–30s short video
                  </span>
                </div>

                <div className="space-y-4">
                  <div className="grid gap-4 sm:grid-cols-3">
                    <div className="sm:col-span-2">
                      <label
                        htmlFor="topic-input"
                        className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-zinc-300"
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
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500"
                      />
                    </div>

                    <div>
                      <label
                        htmlFor="video-title-input"
                        className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300"
                      >
                        <Tag className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        Video Name
                      </label>
                      <input
                        id="video-title-input"
                        type="text"
                        value={videoTitle}
                        disabled={isBusy}
                        onChange={(e) => setVideoTitle(e.target.value)}
                        placeholder="Optional filename"
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2.5 text-sm text-slate-900 placeholder-slate-400 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100 dark:placeholder-zinc-500"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] text-slate-500 dark:text-zinc-500">
                      Try:
                    </span>
                    {SAMPLE_TOPICS.map((sample) => (
                      <button
                        key={sample}
                        type="button"
                        disabled={isBusy}
                        onClick={() => setTopic(sample)}
                        className="rounded-full border border-slate-200 bg-slate-100 px-2.5 py-0.5 text-[11px] text-slate-600 transition hover:border-slate-300 hover:text-slate-900 disabled:opacity-50 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-200"
                      >
                        {sample}
                      </button>
                    ))}
                  </div>

                  <div className="grid gap-4 sm:grid-cols-2">
                    <div>
                      <span className="mb-1.5 block text-xs font-medium text-slate-700 dark:text-zinc-300">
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
                                ? "border-indigo-500 bg-indigo-50 text-indigo-700 dark:bg-indigo-500/20 dark:text-indigo-200"
                                : "border-slate-200 bg-slate-50 text-slate-600 hover:border-slate-300 hover:text-slate-900 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-400 dark:hover:border-zinc-700 dark:hover:text-zinc-200"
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
                        className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-zinc-300"
                      >
                        <Volume2 className="h-3.5 w-3.5 text-indigo-600 dark:text-indigo-400" />
                        Narrator Voice
                      </label>
                      <select
                        id="voice-select"
                        value={voice}
                        disabled={isBusy}
                        onChange={(e) => setVoice(e.target.value)}
                        className="w-full rounded-xl border border-slate-300 bg-slate-50 px-3 py-2 text-xs text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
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
                      className="inline-flex items-center justify-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-500 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-indigo-500 dark:hover:bg-indigo-400"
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
                      className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-2.5 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-500/20 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-emerald-500/15 dark:text-emerald-300 dark:hover:bg-emerald-500/25"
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
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-zinc-800 dark:bg-zinc-900/70 dark:shadow-xl dark:shadow-black/20">
                <div className="mb-4 flex items-center justify-between border-b border-slate-200 pb-3 dark:border-zinc-800">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
                      Video Monitor
                    </h2>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      {activeVideo
                        ? activeVideo.filename
                        : "Preview and download rendered MP4"}
                    </p>
                  </div>

                  {activeVideo && !isGeneratingVideo && (
                    <div className="flex items-center gap-2">
                      <a
                        href={activeVideo.url}
                        download={activeVideo.filename}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400"
                      >
                        <Download className="h-3.5 w-3.5" />
                        Download MP4
                      </a>
                      <a
                        href={activeVideo.url}
                        target="_blank"
                        rel="noreferrer"
                        title="Open video in new tab"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-300 bg-slate-100 text-slate-700 transition hover:bg-slate-200 hover:text-slate-900 dark:border-zinc-700 dark:bg-zinc-800/70 dark:text-zinc-300 dark:hover:bg-zinc-700 dark:hover:text-white"
                      >
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </div>
                  )}
                </div>

                {isGeneratingVideo ? (
                  <div className="flex aspect-video flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-100 p-6 text-center dark:border-zinc-800 dark:bg-zinc-950">
                    <Loader2 className="mb-3 h-9 w-9 animate-spin text-indigo-600 dark:text-indigo-400" />
                    <p className="text-sm font-semibold text-slate-900 dark:text-zinc-100">
                      Rendering Your Short Video...
                    </p>
                    <p className="mt-1 max-w-xs text-xs leading-relaxed text-slate-500 dark:text-zinc-400">
                      Generating voiceovers, scene visuals, and compiling MP4 via FFmpeg.
                      Elapsed:{" "}
                      <span className="font-mono text-slate-800 dark:text-zinc-200">
                        {elapsedSeconds}s
                      </span>
                    </p>
                  </div>
                ) : activeVideo ? (
                  <div className="overflow-hidden rounded-xl border border-slate-200 bg-black dark:border-zinc-800">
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
                  <div className="flex aspect-video flex-col items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50 p-6 text-center dark:border-zinc-800 dark:bg-zinc-950/60">
                    <Clapperboard className="mb-2.5 h-8 w-8 text-slate-400 dark:text-zinc-600" />
                    <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                      No Video Selected
                    </p>
                    <p className="mt-1 max-w-xs text-xs text-slate-500 dark:text-zinc-500">
                      Render a new video or pick one from the Generated Videos gallery
                      below.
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
                onRenameVideo={handleRenameVideo}
                onDeleteVideo={handleDeleteVideo}
              />
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
