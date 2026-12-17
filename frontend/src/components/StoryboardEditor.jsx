import { Film, Image, Mic, RotateCcw, Sparkles } from "lucide-react";

export function StoryboardEditor({
  scenes,
  onSceneChange,
  onClear,
  onGenerateVideo,
  isGeneratingVideo,
  disabled,
}) {
  if (!scenes || scenes.length === 0) {
    return (
      <section className="rounded-2xl border border-dashed border-zinc-800 bg-zinc-900/40 p-8 text-center">
        <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-800/80 text-zinc-400">
          <Sparkles className="h-5 w-5" />
        </div>
        <h3 className="text-sm font-semibold text-zinc-200">No Storyboard Loaded</h3>
        <p className="mx-auto mt-1 max-w-md text-xs leading-relaxed text-zinc-400">
          Click <span className="font-medium text-zinc-200">Generate Storyboard</span> to
          preview and customize scene narrations and visual prompts, or render a video directly
          from your topic.
        </p>
      </section>
    );
  }

  const totalWords = scenes.reduce((sum, scene) => {
    const words = (scene.narration || "").trim().split(/\s+/).filter(Boolean);
    return sum + words.length;
  }, 0);

  return (
    <section className="rounded-2xl border border-zinc-800 bg-zinc-900/70 p-5 shadow-xl shadow-black/20">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-4">
        <div>
          <h2 className="text-base font-semibold text-zinc-100">
            Storyboard Preview &amp; Editor
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            {scenes.length} scenes &middot; ~{totalWords} narration words. Edit any scene
            before rendering.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onClear}
            disabled={disabled || isGeneratingVideo}
            className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800/70 px-3 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Clear
          </button>
          <button
            type="button"
            onClick={onGenerateVideo}
            disabled={disabled || isGeneratingVideo}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500 px-3.5 py-1.5 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <Film className="h-3.5 w-3.5" />
            {isGeneratingVideo ? "Rendering..." : "Render Video from Storyboard"}
          </button>
        </div>
      </div>

      <div className="space-y-4">
        {scenes.map((scene, index) => (
          <div
            key={scene.scene_number ?? index}
            className="rounded-xl border border-zinc-800 bg-zinc-950/70 p-4 transition hover:border-zinc-700"
          >
            <div className="mb-3 flex items-center justify-between">
              <span className="inline-flex items-center gap-2 rounded-full bg-indigo-500/15 px-2.5 py-1 text-xs font-semibold text-indigo-300 ring-1 ring-inset ring-indigo-500/30">
                Scene {scene.scene_number}
              </span>
              <span className="text-[11px] text-zinc-500">
                {(scene.narration || "").trim().split(/\s+/).filter(Boolean).length} words
              </span>
            </div>

            <div className="grid gap-3 md:grid-cols-2">
              <label className="block">
                <span className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                  <Mic className="h-3.5 w-3.5 text-indigo-400" />
                  Narration (Voiceover)
                </span>
                <textarea
                  rows={3}
                  value={scene.narration}
                  disabled={disabled || isGeneratingVideo}
                  onChange={(e) => onSceneChange(index, "narration", e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60"
                />
              </label>

              <label className="block">
                <span className="mb-1.5 flex items-center gap-1.5 text-xs font-medium text-zinc-300">
                  <Image className="h-3.5 w-3.5 text-emerald-400" />
                  Visual Prompt
                </span>
                <textarea
                  rows={3}
                  value={scene.visual_prompt}
                  disabled={disabled || isGeneratingVideo}
                  onChange={(e) => onSceneChange(index, "visual_prompt", e.target.value)}
                  className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 disabled:opacity-60"
                />
              </label>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
