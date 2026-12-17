export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

export function resolveOutputUrl(path) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

async function requestJson(endpoint, options = {}) {
  const url = `${API_BASE_URL}${endpoint}`;
  let response;

  try {
    response = await fetch(url, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        ...(options.headers || {}),
      },
    });
  } catch {
    throw new Error(
      `Unable to connect to the backend at ${API_BASE_URL}. Make sure FastAPI is running on port 8000.`
    );
  }

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const detail =
      payload && typeof payload.detail === "string"
        ? payload.detail
        : `Request failed with status ${response.status}.`;
    throw new Error(detail);
  }

  return payload;
}

export async function checkHealth() {
  return requestJson("/health", { method: "GET" });
}

export async function generateStoryboard({ topic, numScenes }) {
  return requestJson("/api/storyboard", {
    method: "POST",
    body: JSON.stringify({
      topic,
      num_scenes: numScenes,
    }),
  });
}

export async function generateVideo({ topic, numScenes, voice, scenes, title }) {
  const body = {
    topic: topic || null,
    num_scenes: numScenes,
    voice,
  };

  if (typeof title === "string" && title.trim()) {
    body.title = title.trim();
  }

  if (Array.isArray(scenes) && scenes.length > 0) {
    body.scenes = scenes;
  }

  return requestJson("/api/generate-video", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function fetchVideos() {
  return requestJson("/api/videos", { method: "GET" });
}

export async function renameVideo(filename, newName) {
  return requestJson(`/api/videos/${encodeURIComponent(filename)}`, {
    method: "PATCH",
    body: JSON.stringify({
      new_name: newName,
    }),
  });
}
