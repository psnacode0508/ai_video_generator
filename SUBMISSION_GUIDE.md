# Submission & Architecture Guide

This guide summarizes the architecture, authentication and data-isolation model, video lifecycle, API surface, and scope notes for the **AI Text-to-Video Generator**.

---

## 1. End-to-End Video Pipeline

1. **Storyboard (`backend/services/storyboard.py`):**
   - `generate_storyboard(topic, num_scenes)` validates inputs (`num_scenes` in `3..5`) and queries Google Gemini (`gemini-3.5-flash-lite`, falling back to `gemini-3.5-flash` and `gemini-3.8-flash` with exponential backoff + jitter on `503 UNAVAILABLE`) using Pydantic `list[Scene]` structured JSON output.
2. **Asset Synthesis (`backend/services/media_gen.py`):**
   - `generate_narration_mp3` generates per-scene `.mp3` files via `edge_tts.Communicate`, safely handling execution inside or outside an active asyncio event loop.
   - `generate_scene_image` requests `https://gen.pollinations.ai/image/{prompt}` with `POLLINATIONS_API_KEY` (and optional `POLLINATIONS_IMAGE_MODEL`), converts the image to RGB PNG, and falls back to a Pillow dark-slate gradient placeholder if the key is missing or the request fails/times out.
3. **Compilation (`backend/services/video_compiler.py`):**
   - `compile_video` supports both MoviePy v2 and v1, loads each scene's audio duration, fits images to even H.264 dimensions (`1280x720`), applies short fade-in/fade-out transitions, concatenates clips, writes the MP4 (`libx264`, `aac`, `yuv420p`), and closes all clip handles in a `finally` block.

---

## 2. Authentication & Per-User Video Isolation

- **Database Schema (`backend/storage/app.db`):**
  - `users(id, username UNIQUE, password_hash, security_question, security_answer_hash, created_at)`
  - `videos(id, filename UNIQUE, owner_id FK -> users.id, title, created_at)`
  - `init_db()` inspects `PRAGMA table_info(users)` and uses `ALTER TABLE` to add `security_question` and `security_answer_hash` if absent, preserving pre-existing accounts such as `demo`.
- **Password & Answer Security (`backend/services/auth.py`):**
  - Passwords and normalized security answers (`answer.strip().lower()`) are hashed with `bcrypt` directly (avoiding `passlib` compatibility issues on Python 3.14).
  - JWTs are signed with `PyJWT` (`HS256`, 24-hour expiration) using `JWT_SECRET` from `backend/.env` (cached once per process).
- **Per-User Scoping:**
  - `POST /api/storyboard`, `POST /api/generate-video`, `GET /api/videos`, `PATCH /api/videos/{filename}`, and `DELETE /api/videos/{filename}` require a valid `Authorization: Bearer <token>` header validated by `get_current_user`.
  - Newly generated videos are recorded in `videos` with `owner_id = current_user["id"]`.
  - `GET /api/videos`, `PATCH /api/videos/{filename}`, and `DELETE /api/videos/{filename}` filter by `owner_id`; attempting to rename or delete another user's file returns `404` without modifying disk files.
  - `/health` and `/outputs/<filename>` remain directly accessible so HTML5 `<video>` tags can stream and download `.mp4` files without custom header workarounds.

---

## 3. Video Management Lifecycle

- **Generate with Custom Name:** `POST /api/generate-video` accepts an optional `title`, sanitizes it via `_sanitize_video_stem` (converting spaces to underscores, stripping path separators/invalid Windows characters, guarding reserved device names), and resolves collisions (`_2`, `_3`, ...) across both disk and SQLite before recording ownership.
- **Rename:** `PATCH /api/videos/{filename}` verifies path safety and ownership, sanitizes `new_name`, returns `409` if the target filename already exists, renames the `.mp4` on disk, and updates `videos.filename` in SQLite. On the frontend, `App.jsx` refreshes the gallery and updates `activeVideo.url` if the renamed video is currently loaded in the player.
- **Delete:** `DELETE /api/videos/{filename}` validates the filename, deletes the `(filename, owner_id)` record inside a SQLite transaction (`404` if not owned/missing), and unlinks the `.mp4` from `storage/outputs/` while logging any `PermissionError` / file lock cleanly. The UI uses a two-step inline confirmation and removes the video from React state immediately on success.

---

## 4. API Endpoints Overview

| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/health` | Public | Health check (`{"status": "ok"}`) |
| `GET` | `/outputs/{filename}` | Public | Static `.mp4` streaming & download |
| `POST` | `/api/auth/register` | Public | Register user with security Q&A; returns JWT |
| `POST` | `/api/auth/login` | Public | Verify credentials; returns JWT |
| `GET` | `/api/auth/me` | Bearer JWT | Return current authenticated user |
| `GET` | `/api/auth/security-question` | Public | Fetch user's security question (`?username=...`) |
| `POST` | `/api/auth/reset-password` | Public | Verify security answer and update password |
| `POST` | `/api/storyboard` | Bearer JWT | Generate 3–5 editable scenes via Gemini |
| `POST` | `/api/generate-video` | Bearer JWT | Generate storyboard/assets, compile MP4, record owner |
| `GET` | `/api/videos` | Bearer JWT | List `.mp4` videos owned by the current user |
| `PATCH` | `/api/videos/{filename}` | Bearer JWT | Rename an owned `.mp4` on disk and in SQLite |
| `DELETE` | `/api/videos/{filename}` | Bearer JWT | Delete an owned video from SQLite and disk |

---

## 5. Known Limitations & Future Scope

- **Synchronous Request Rendering:** `POST /api/generate-video` runs the full render in a single HTTP request (with a 5-minute frontend timeout). Moving rendering to a background job queue with WebSocket/polling progress updates would support longer or higher-resolution videos cleanly.
- **Static `/outputs` Access:** `/outputs/<filename>` is unauthenticated so `<video src="...">` playback works directly in browsers; production deployments could serve signed/short-lived URLs or stream via an authenticated endpoint.
- **Pre-Migration Demo Account:** The seeded `demo` account predates security-question registration and therefore has `security_question = NULL` (`GET /api/auth/security-question?username=demo` returns `404`). Allowing logged-in users to set/update a security question from a profile modal is a natural next enhancement.
- **Cleanup of Intermediate Job Folders:** Temporary per-job scene audio/image files remain in `backend/storage/temp/<job_id>` after compilation for debugging and could be pruned automatically on a schedule or upon job completion.
