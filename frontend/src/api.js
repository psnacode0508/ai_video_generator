export const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://127.0.0.1:8000"
).replace(/\/+$/, "");

const TOKEN_STORAGE_KEY = "access_token";
const DEFAULT_TIMEOUT_MS = 15000;
const STORYBOARD_TIMEOUT_MS = 60000;
const VIDEO_GENERATION_TIMEOUT_MS = 300000;

let unauthorizedHandler = null;

export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === "function" ? handler : null;
}

export function getStoredToken() {
  try {
    return window.localStorage.getItem(TOKEN_STORAGE_KEY) || "";
  } catch {
    return "";
  }
}

export function setStoredToken(token) {
  try {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
  } catch {
    // Ignore storage access errors
  }
}

export function clearStoredToken() {
  try {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch {
    // Ignore storage access errors
  }
}

export function resolveOutputUrl(path) {
  if (!path) return "";
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }
  const normalized = path.startsWith("/") ? path : `/${path}`;
  return `${API_BASE_URL}${normalized}`;
}

async function requestJson(endpoint, options = {}) {
  const {
    skipAuth = false,
    timeoutMs = DEFAULT_TIMEOUT_MS,
    headers: customHeaders = {},
    ...fetchOptions
  } = options;
  const url = `${API_BASE_URL}${endpoint}`;
  const headers = {
    "Content-Type": "application/json",
    ...customHeaders,
  };

  if (!skipAuth) {
    const token = getStoredToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }

  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), timeoutMs);

  let response;
  try {
    response = await fetch(url, {
      ...fetchOptions,
      headers,
      signal: controller.signal,
    });
  } catch (err) {
    if (err?.name === "AbortError") {
      throw new Error(
        `Request to ${endpoint} timed out after ${Math.round(timeoutMs / 1000)}s. Make sure the backend is running and responsive.`
      );
    }
    throw new Error(
      `Unable to connect to the backend at ${API_BASE_URL}. Make sure FastAPI is running on port 8000.`
    );
  } finally {
    window.clearTimeout(timeoutId);
  }

  let payload = null;
  let hasValidJson = false;
  try {
    payload = await response.json();
    hasValidJson = payload !== null && typeof payload === "object";
  } catch {
    payload = null;
  }

  if (response.status === 401 && !skipAuth) {
    clearStoredToken();
    if (unauthorizedHandler) {
      unauthorizedHandler();
    }
  }

  if (!response.ok) {
    const detail =
      hasValidJson && typeof payload.detail === "string"
        ? payload.detail
        : `Request failed with status ${response.status}.`;
    const err = new Error(detail);
    err.status = response.status;
    throw err;
  }

  if (!hasValidJson) {
    throw new Error(
      `Received an invalid or non-JSON response from ${endpoint}.`
    );
  }

  return payload;
}

export async function checkHealth() {
  return requestJson("/health", { method: "GET", skipAuth: true });
}

export async function registerUser({
  username,
  password,
  securityQuestion,
  securityAnswer,
}) {
  const data = await requestJson("/api/auth/register", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({
      username,
      password,
      security_question: securityQuestion,
      security_answer: securityAnswer,
    }),
  });
  if (!data.access_token || !data.user) {
    throw new Error("Registration response is missing an access token or user profile.");
  }
  return data;
}

export async function loginUser({ username, password }) {
  const data = await requestJson("/api/auth/login", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({ username, password }),
  });
  if (!data.access_token || !data.user) {
    throw new Error("Login response is missing an access token or user profile.");
  }
  return data;
}

export async function fetchCurrentUser() {
  return requestJson("/api/auth/me", { method: "GET" });
}

export async function fetchSecurityQuestion(username) {
  return requestJson(
    `/api/auth/security-question?username=${encodeURIComponent(username)}`,
    {
      method: "GET",
      skipAuth: true,
    }
  );
}

export async function resetPasswordWithSecurity(
  username,
  securityAnswer,
  newPassword
) {
  return requestJson("/api/auth/reset-password", {
    method: "POST",
    skipAuth: true,
    body: JSON.stringify({
      username,
      security_answer: securityAnswer,
      new_password: newPassword,
    }),
  });
}

export async function generateStoryboard({ topic, numScenes }) {
  return requestJson("/api/storyboard", {
    method: "POST",
    timeoutMs: STORYBOARD_TIMEOUT_MS,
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
    timeoutMs: VIDEO_GENERATION_TIMEOUT_MS,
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

export async function deleteVideo(filename, token) {
  const headers = token ? { Authorization: `Bearer ${token}` } : {};
  return requestJson(`/api/videos/${encodeURIComponent(filename)}`, {
    method: "DELETE",
    headers,
  });
}
