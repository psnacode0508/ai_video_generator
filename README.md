# AI Text-to-Video Generator

An end-to-end full-stack AI short-video studio that turns a topic prompt into a narrated, multi-scene `.mp4` video with an editable storyboard, per-user authentication, and a personal video library.

## Core Features

- **AI Storyboard Generation (Google Gemini):** Generates structured 3–5 scene storyboards (`scene_number`, `narration`, `visual_prompt`) using `google-genai` structured JSON output (`gemini-3.5-flash-lite` with automatic `503` retry/backoff fallback to `gemini-3.5-flash` and `gemini-3.8-flash`). Users can preview and edit every narration and visual prompt before rendering.
- **Scene Image Generation (Pollinations + PIL Fallback):** Calls `https://gen.pollinations.ai/image/{prompt}` authenticated with `POLLINATIONS_API_KEY` (supports optional `POLLINATIONS_IMAGE_MODEL`, e.g., Flux Schnell / `flux`), validates/converts to RGB PNG, and falls back to a clean Pillow gradient placeholder if the key is missing or a request fails/times out.
- **Neural Voiceover Narration (`edge-tts`):** Synthesizes per-scene `.mp3` voiceovers with selectable Microsoft Edge neural voices (default `en-US-AriaNeural`).
- **Video Compilation (MoviePy + FFmpeg):** Supports both MoviePy v2 and v1, fits frames cleanly to even H.264 dimensions (`1280x720`, `libx264`, `aac`, `yuv420p`), applies subtle video fade-in/fade-out transitions synced to audio durations, and releases clip/FFmpeg handles in a `finally` block.
- **Video Management & Studio UI:**
  - Optional custom **Video Name** (`title`) with Windows-safe sanitization and collision-safe naming (`_2`, `_3`, ...).
  - Inline **Rename** (`PATCH /api/videos/{filename}`) and two-step confirmed **Delete** (`DELETE /api/videos/{filename}`) in the gallery, keeping the active video player synchronized.
  - **Dark / Light Mode** toggle persisted in `localStorage`.
- **SQLite + JWT Authentication & Recovery:**
  - `users` and `videos` tables in `backend/storage/app.db` with `bcrypt` password hashing and HS256 `PyJWT` tokens (24-hour expiration).
  - **Security Question & Answer** password recovery (`bcrypt`-hashed normalized answers) with safe `ALTER TABLE` schema migration so pre-existing accounts (such as `demo`) are preserved.

---

## Tech Stack

- **Backend:** Python 3.14, FastAPI, Uvicorn, Pydantic, SQLite, PyJWT, bcrypt, `google-genai`, `edge-tts`, `moviepy`, Pillow, `python-dotenv`, `requests`
- **Frontend:** React 18, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), `lucide-react`

---

## Project Structure

```text
ai_video_generator/
├── .env.example
├── .gitignore
├── README.md
├── SUBMISSION_GUIDE.md
├── backend/
│   ├── .env
│   ├── main.py                     # FastAPI entry point, CORS, static /outputs, auth & video routes
│   ├── requirements.txt
│   ├── services/
│   │   ├── auth.py                 # SQLite persistence, bcrypt hashing, JWT helpers, security Q&A reset
│   │   ├── storyboard.py           # Gemini structured storyboard generation + 503 retry/fallback
│   │   ├── media_gen.py            # edge-tts MP3 narration + Pollinations/PIL scene visuals
│   │   └── video_compiler.py       # MoviePy v1/v2 + FFmpeg MP4 compilation
│   └── storage/
│       ├── app.db                  # SQLite database (users, videos)
│       ├── outputs/                # Compiled .mp4 files served at /outputs/<filename>
│       ├── samples/
│       └── temp/                   # Per-job intermediate scene assets
└── frontend/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── vite.config.js
    └── src/
        ├── App.jsx                 # Studio workspace, auth session state, theme toggle, player
        ├── api.js                  # Fetch client with Bearer token, timeouts, 401 handling
        ├── index.css               # Tailwind v4 + class-based dark mode variant
        ├── main.jsx
        └── components/
            ├── AuthScreen.jsx      # Login, Register (with security Q&A), Forgot/Reset Password
            ├── StoryboardEditor.jsx# Scene narration & visual prompt editor
            └── VideoGallery.jsx    # Per-user video list with play, rename, download, delete
```

---

## Setup & Installation

### 1. Backend (`backend/`)

1. Navigate to `backend/` and create/activate a virtual environment:
   ```powershell
   cd C:\Users\Aasritha\OneDrive\Desktop\ai_video_generator\backend
   python -m venv venv
   .\venv\Scripts\Activate.ps1
   ```
2. Install dependencies (including `PyJWT` and `bcrypt`):
   ```powershell
   pip install -r requirements.txt
   # Or to install auth packages explicitly into an existing venv:
   .\venv\Scripts\python.exe -m pip install PyJWT bcrypt
   ```
3. Configure `backend/.env`:
   ```env
   GEMINI_API_KEY=your_gemini_api_key
   JWT_SECRET=your_random_32_plus_char_secret
   # Optional for Pollinations image generation (falls back to PIL placeholder if omitted):
   POLLINATIONS_API_KEY=your_pollinations_api_key
   POLLINATIONS_IMAGE_MODEL=flux
   ```
   > **Note:** If `JWT_SECRET` is omitted, `auth.py` logs a warning and uses a development fallback secret for local testing. Always set a strong `JWT_SECRET` outside local development.
4. Start the FastAPI server on port `8000`:
   ```powershell
   .\venv\Scripts\python.exe -m uvicorn main:app --reload --port 8000
   ```

### 2. Frontend (`frontend/`)

1. Open a second terminal and navigate to `frontend/`:
   ```powershell
   cd C:\Users\Aasritha\OneDrive\Desktop\ai_video_generator\frontend
   npm install
   ```
2. *(Optional)* Copy `.env.example` to `.env` if your backend is not at the default URL:
   ```env
   VITE_API_BASE_URL=http://127.0.0.1:8000
   ```
3. Start the Vite development server:
   ```powershell
   npm run dev
   ```
4. Open the local URL shown by Vite (typically `http://localhost:5173`).

---

## Demo Credentials & Sample Videos

A local `demo` account is pre-seeded in `backend/storage/app.db` with previously generated `.mp4` videos linked to it:

- **Username:** `demo`
- **Password:** `demo1234`
- **Linked Sample Videos:** `Rainbow.mp4`, `deep_ocean.mp4`, `test_video_3.mp4`

*(Note: Because `demo` was seeded prior to the security-question migration, it has no security question configured; registering a new user lets you test the full Security Question & Answer recovery flow.)*

---

## End-to-End Verification Checklist

1. **Health & Auth Gate:** Confirm the header badge shows **Backend Online** and unauthenticated sessions land on the **Sign in to Studio** screen.
2. **Demo Library:** Sign in with `demo` / `demo1234` and verify the linked sample videos appear in **Generated Videos** and play in the **Video Monitor**.
3. **Register & User Isolation:** Register a new account (choosing a security question and answer), and verify its gallery starts empty (`demo`'s videos are not visible).
4. **Storyboard & Video Generation:** Enter a topic (e.g., `"How volcanoes erupt"`), optional **Video Name**, select `3`–`5` scenes and a narrator voice, click **Generate Storyboard**, edit a scene, and click **Render Video from Storyboard**. Confirm the `.mp4` renders, plays, and can be downloaded.
5. **Rename & Delete:** Test inline **Rename** (including updating the active player URL if playing) and inline confirmed **Delete** (verifying removal from both the gallery and `backend/storage/outputs/`).
6. **Password Recovery & Theme:** Log out, use **Forgot password?** to load your user's security question and reset the password, log in with the new password, and toggle **Dark / Light** mode and refresh to confirm persistence.

---

## Engineering Choices

- **SQLite Concurrency & OneDrive Compatibility:** `auth.py` opens connections with `timeout=15.0`, `check_same_thread=False`, `PRAGMA busy_timeout = 5000;`, and `PRAGMA journal_mode = WAL;`, and runs schema initialization once per `DB_PATH` (`_ensure_db_initialized`) rather than acquiring write/schema locks on every query. Sync DB calls in `get_current_user` are offloaded via `run_in_threadpool`.
- **Lazy `moviepy` Import:** `compile_video` is imported inside `POST /api/generate-video` rather than at module import time in `main.py`, preventing Uvicorn startup and `--reload` workers from stalling while importing `moviepy`.
- **Offline Security-Question Password Recovery:** Instead of requiring SMTP credentials or exposing unauthenticated reset codes, security answers are normalized (`strip().lower()`), hashed with `bcrypt`, and verified offline against `users.security_answer_hash`.
