"""FastAPI entry point for the AI Short-Video Generator backend."""

from contextlib import asynccontextmanager
import logging
import os
from pathlib import Path
import re
import sys
import uuid

from dotenv import load_dotenv
from fastapi import Depends, FastAPI, HTTPException
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

BASE_DIR = Path(__file__).resolve().parent
if str(BASE_DIR) not in sys.path:
    sys.path.insert(0, str(BASE_DIR))

from services.auth import (  # noqa: E402
    UserAlreadyExistsError,
    authenticate_user,
    create_access_token,
    create_user,
    delete_user_video,
    get_current_user,
    get_security_question,
    get_video_for_owner,
    init_db,
    list_user_videos,
    record_video,
    rename_user_video,
    reset_password_with_security_answer,
    video_filename_exists,
)
from services.media_gen import DEFAULT_VOICE, generate_scene_assets  # noqa: E402
from services.storyboard import MAX_SCENES, MIN_SCENES, generate_storyboard  # noqa: E402

load_dotenv(dotenv_path=BASE_DIR / ".env")
load_dotenv()

logger = logging.getLogger(__name__)

STORAGE_DIR = BASE_DIR / "storage"
TEMP_DIR = STORAGE_DIR / "temp"
OUTPUTS_DIR = STORAGE_DIR / "outputs"

DEFAULT_ALLOWED_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
]


def _ensure_storage_dirs() -> None:
    """Ensure temporary and output storage directories exist."""
    TEMP_DIR.mkdir(parents=True, exist_ok=True)
    OUTPUTS_DIR.mkdir(parents=True, exist_ok=True)


def _get_allowed_origins() -> list[str]:
    """Parse ALLOWED_ORIGINS env var combined with local Vite dev defaults."""
    raw = (os.getenv("ALLOWED_ORIGINS") or "").strip()
    if not raw:
        return list(DEFAULT_ALLOWED_ORIGINS)

    configured = [origin.strip() for origin in raw.split(",") if origin.strip()]
    origins = list(DEFAULT_ALLOWED_ORIGINS)
    for origin in configured:
        if origin not in origins:
            origins.append(origin)
    return origins


class ScenePayload(BaseModel):
    """Structured scene payload returned by storyboard and video endpoints."""

    scene_number: int = Field(..., ge=1)
    narration: str
    visual_prompt: str


class StoryboardRequest(BaseModel):
    """Request body for generating a structured storyboard."""

    topic: str
    num_scenes: int = 3


class StoryboardResponse(BaseModel):
    """Response body containing generated storyboard scenes."""

    scenes: list[ScenePayload]


class GenerateVideoRequest(BaseModel):
    """Request body for end-to-end short-video generation."""

    topic: str | None = None
    num_scenes: int = 3
    voice: str = DEFAULT_VOICE
    scenes: list[ScenePayload] | None = None
    title: str | None = None


class GenerateVideoResponse(BaseModel):
    """Response body for a completed video generation job."""

    job_id: str
    video_url: str
    scenes: list[ScenePayload]


class RenameVideoRequest(BaseModel):
    """Request body for renaming a compiled MP4 video."""

    new_name: str


class RenameVideoResponse(BaseModel):
    """Response body after renaming a compiled MP4 video."""

    filename: str
    url: str


class DeleteVideoResponse(BaseModel):
    """Response body after deleting a compiled MP4 video."""

    filename: str
    deleted: bool = True


class VideoItem(BaseModel):
    """Metadata for a compiled video available in the gallery."""

    filename: str
    url: str
    size_bytes: int
    created_at: float


class VideoListResponse(BaseModel):
    """Response body listing available compiled MP4 videos."""

    videos: list[VideoItem]


class HealthResponse(BaseModel):
    """Health check response."""

    status: str


class AuthRequest(BaseModel):
    """Request body for user login."""

    username: str
    password: str


class RegisterRequest(BaseModel):
    """Request body for user registration with a security question."""

    username: str
    password: str
    security_question: str
    security_answer: str


class UserOut(BaseModel):
    """Public user metadata returned by auth endpoints."""

    id: int
    username: str
    created_at: str


class AuthResponse(BaseModel):
    """JWT access token and user metadata returned on login/register."""

    access_token: str
    token_type: str = "bearer"
    user: UserOut


class SecurityQuestionResponse(BaseModel):
    """Response body returning a user's configured security question."""

    username: str
    security_question: str


class ResetPasswordRequest(BaseModel):
    """Request body for resetting a user's password via security answer."""

    username: str
    security_answer: str
    new_password: str


class ResetPasswordResponse(BaseModel):
    """Response body confirming a successful password reset."""

    message: str


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize required storage directories and SQLite DB on startup."""
    _ensure_storage_dirs()
    init_db()
    yield


_ensure_storage_dirs()
init_db()

app = FastAPI(
    title="AI Short-Video Generator API",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=_get_allowed_origins(),
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.mount("/outputs", StaticFiles(directory=str(OUTPUTS_DIR)), name="outputs")


def _validate_num_scenes(num_scenes: int) -> None:
    """Validate that num_scenes falls within supported bounds."""
    if not (MIN_SCENES <= num_scenes <= MAX_SCENES):
        raise HTTPException(
            status_code=400,
            detail=f"num_scenes must be between {MIN_SCENES} and {MAX_SCENES}.",
        )


def _validate_approved_scenes(scenes: list[ScenePayload]) -> list[dict]:
    """Validate and normalize pre-approved scenes provided by the client."""
    if not scenes:
        raise HTTPException(
            status_code=400,
            detail="scenes must contain at least one scene when provided.",
        )

    normalized: list[dict] = []
    for index, scene in enumerate(scenes, start=1):
        narration = scene.narration.strip()
        visual_prompt = scene.visual_prompt.strip()
        if not narration:
            raise HTTPException(
                status_code=400,
                detail=f"Scene {index} narration must be a non-empty string.",
            )
        if not visual_prompt:
            raise HTTPException(
                status_code=400,
                detail=f"Scene {index} visual_prompt must be a non-empty string.",
            )
        normalized.append(
            {
                "scene_number": index,
                "narration": narration,
                "visual_prompt": visual_prompt,
            }
        )
    return normalized


_WINDOWS_RESERVED_NAMES = frozenset(
    {
        "CON",
        "PRN",
        "AUX",
        "NUL",
        *(f"COM{i}" for i in range(1, 10)),
        *(f"LPT{i}" for i in range(1, 10)),
    }
)


def _sanitize_video_stem(raw_name: str) -> str:
    """Sanitize a user-provided video name into a safe filename stem."""
    cleaned = raw_name.strip()
    if cleaned.lower().endswith(".mp4"):
        cleaned = cleaned[:-4]
    cleaned = re.sub(r"\s+", "_", cleaned)
    cleaned = re.sub(r"[^A-Za-z0-9_-]", "", cleaned)
    cleaned = re.sub(r"_+", "_", cleaned).strip("_-")
    if not cleaned:
        return ""
    if cleaned.upper() in _WINDOWS_RESERVED_NAMES:
        cleaned = f"{cleaned}_video"
    return cleaned[:80]


def _resolve_unique_output_path(stem: str) -> Path:
    """Return a non-colliding .mp4 path inside OUTPUTS_DIR for the given stem."""
    candidate = OUTPUTS_DIR / f"{stem}.mp4"
    if not candidate.exists() and not video_filename_exists(candidate.name):
        return candidate

    counter = 2
    while True:
        numbered = OUTPUTS_DIR / f"{stem}_{counter}.mp4"
        if not numbered.exists() and not video_filename_exists(numbered.name):
            return numbered
        counter += 1


def _validate_safe_mp4_filename(filename: str) -> str:
    """Validate that filename is a safe single-segment .mp4 filename."""
    if (
        not filename
        or "/" in filename
        or "\\" in filename
        or ".." in filename
        or Path(filename).name != filename
        or not filename.lower().endswith(".mp4")
    ):
        raise HTTPException(status_code=400, detail="Invalid video filename.")
    return filename


def _resolve_existing_output_file(filename: str) -> Path:
    """Safely resolve an existing .mp4 file inside OUTPUTS_DIR."""
    safe_name = _validate_safe_mp4_filename(filename)

    outputs_root = OUTPUTS_DIR.resolve()
    target = (OUTPUTS_DIR / safe_name).resolve()
    if target.parent != outputs_root or not target.is_file():
        raise HTTPException(status_code=404, detail=f"Video '{filename}' not found.")
    return target


def _handle_generation_error(stage: str, exc: Exception) -> HTTPException:
    """Log the error internally and return a sanitized HTTPException."""
    logger.exception("Error during %s", stage)
    if isinstance(exc, ValueError) and "GEMINI_API_KEY" in str(exc):
        return HTTPException(
            status_code=500,
            detail="Server configuration error: GEMINI_API_KEY is not configured.",
        )
    return HTTPException(
        status_code=502,
        detail=f"Failed during {stage}. Please try again.",
    )


@app.get("/health", response_model=HealthResponse)
async def health_check() -> HealthResponse:
    """Return service health status."""
    return HealthResponse(status="ok")


@app.post("/api/auth/register", response_model=AuthResponse)
async def register(request: RegisterRequest) -> AuthResponse:
    """Register a new user with a security question and return an access token."""
    username = request.username.strip()
    security_question = request.security_question.strip()
    security_answer = request.security_answer.strip()
    if not username:
        raise HTTPException(status_code=400, detail="Username must be a non-empty string.")
    if not request.password:
        raise HTTPException(status_code=400, detail="Password must be a non-empty string.")
    if not security_question:
        raise HTTPException(
            status_code=400, detail="Security question must be a non-empty string."
        )
    if not security_answer:
        raise HTTPException(
            status_code=400, detail="Security answer must be a non-empty string."
        )

    try:
        user = await run_in_threadpool(
            create_user,
            username=username,
            password=request.password,
            security_question=security_question,
            security_answer=security_answer,
        )
    except UserAlreadyExistsError as exc:
        raise HTTPException(status_code=409, detail=str(exc)) from exc
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    token = create_access_token(user_id=user["id"], username=user["username"])
    return AuthResponse(access_token=token, user=UserOut(**user))


@app.post("/api/auth/login", response_model=AuthResponse)
async def login(request: AuthRequest) -> AuthResponse:
    """Authenticate an existing user and return an access token."""
    username = request.username.strip()
    if not username or not request.password:
        raise HTTPException(status_code=400, detail="Username and password are required.")

    user = await run_in_threadpool(authenticate_user, username=username, password=request.password)
    if user is None:
        raise HTTPException(status_code=401, detail="Invalid username or password.")

    token = create_access_token(user_id=user["id"], username=user["username"])
    return AuthResponse(access_token=token, user=UserOut(**user))


@app.get("/api/auth/me", response_model=UserOut)
async def get_me(current_user: dict = Depends(get_current_user)) -> UserOut:
    """Return the currently authenticated user."""
    return UserOut(**current_user)


@app.get("/api/auth/security-question", response_model=SecurityQuestionResponse)
async def security_question(username: str = "") -> SecurityQuestionResponse:
    """Return the configured security question for a username."""
    clean_username = username.strip()
    if not clean_username:
        raise HTTPException(status_code=400, detail="Username must be a non-empty string.")

    question = await run_in_threadpool(get_security_question, username=clean_username)
    if question is None:
        raise HTTPException(
            status_code=404,
            detail=f"No security question found for user '{clean_username}'.",
        )

    return SecurityQuestionResponse(
        username=clean_username,
        security_question=question,
    )


@app.post("/api/auth/reset-password", response_model=ResetPasswordResponse)
async def reset_password(request: ResetPasswordRequest) -> ResetPasswordResponse:
    """Reset a user's password after verifying their security question answer."""
    username = request.username.strip()
    security_answer = request.security_answer.strip()
    if not username or not security_answer or not request.new_password:
        raise HTTPException(
            status_code=400,
            detail="Username, security_answer, and new_password are required.",
        )

    if len(request.new_password.encode("utf-8")) > 72:
        raise HTTPException(
            status_code=400,
            detail="Password must not exceed 72 bytes.",
        )

    updated, message = await run_in_threadpool(
        reset_password_with_security_answer,
        username=username,
        security_answer=security_answer,
        new_password=request.new_password,
    )
    if not updated:
        status_code = 404 if "not found" in message.lower() else 400
        raise HTTPException(status_code=status_code, detail=message)

    return ResetPasswordResponse(message=message)


@app.post("/api/storyboard", response_model=StoryboardResponse)
async def create_storyboard(
    request: StoryboardRequest,
    _current_user: dict = Depends(get_current_user),
) -> StoryboardResponse:
    """Generate a structured video storyboard for the given topic."""
    topic = request.topic.strip()
    if not topic:
        raise HTTPException(status_code=400, detail="topic must be a non-empty string.")
    _validate_num_scenes(request.num_scenes)

    try:
        scenes = await run_in_threadpool(
            generate_storyboard,
            topic=topic,
            num_scenes=request.num_scenes,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise _handle_generation_error("storyboard generation", exc) from exc

    return StoryboardResponse(
        scenes=[ScenePayload.model_validate(scene) for scene in scenes]
    )


@app.post("/api/generate-video", response_model=GenerateVideoResponse)
async def generate_video(
    request: GenerateVideoRequest,
    current_user: dict = Depends(get_current_user),
) -> GenerateVideoResponse:
    """Generate storyboard (if omitted), scene assets, and final compiled MP4."""
    voice = request.voice.strip()
    if not voice:
        raise HTTPException(status_code=400, detail="voice must be a non-empty string.")

    if request.scenes is not None:
        scenes = _validate_approved_scenes(request.scenes)
    else:
        topic = (request.topic or "").strip()
        if not topic:
            raise HTTPException(
                status_code=400,
                detail="topic must be a non-empty string when scenes are not provided.",
            )
        _validate_num_scenes(request.num_scenes)
        try:
            scenes = await run_in_threadpool(
                generate_storyboard,
                topic=topic,
                num_scenes=request.num_scenes,
            )
        except Exception as exc:
            raise _handle_generation_error("storyboard generation", exc) from exc

    job_id = uuid.uuid4().hex[:12]
    job_dir = TEMP_DIR / job_id

    _ensure_storage_dirs()
    sanitized_stem = _sanitize_video_stem(request.title or "")
    if sanitized_stem:
        output_path = _resolve_unique_output_path(sanitized_stem)
    else:
        output_path = _resolve_unique_output_path(job_id)

    try:
        scenes_with_assets = await run_in_threadpool(
            generate_scene_assets,
            scenes=scenes,
            job_dir=str(job_dir),
            voice=voice,
        )
    except Exception as exc:
        raise _handle_generation_error("scene media generation", exc) from exc

    try:
        from services.video_compiler import compile_video

        await run_in_threadpool(
            compile_video,
            scenes_with_assets=scenes_with_assets,
            output_path=str(output_path),
        )
    except Exception as exc:
        raise _handle_generation_error("video compilation", exc) from exc

    video_title = (request.title or request.topic or "").strip()
    await run_in_threadpool(
        record_video,
        filename=output_path.name,
        owner_id=current_user["id"],
        title=video_title,
    )

    return GenerateVideoResponse(
        job_id=job_id,
        video_url=f"/outputs/{output_path.name}",
        scenes=[ScenePayload.model_validate(scene) for scene in scenes],
    )


@app.patch("/api/videos/{filename}", response_model=RenameVideoResponse)
async def rename_video(
    filename: str,
    request: RenameVideoRequest,
    current_user: dict = Depends(get_current_user),
) -> RenameVideoResponse:
    """Safely rename an existing compiled MP4 video owned by the current user."""
    _ensure_storage_dirs()
    source_path = _resolve_existing_output_file(filename)

    owned_record = await run_in_threadpool(
        get_video_for_owner,
        filename=source_path.name,
        owner_id=current_user["id"],
    )
    if owned_record is None:
        raise HTTPException(status_code=404, detail=f"Video '{filename}' not found.")

    sanitized_stem = _sanitize_video_stem(request.new_name)
    if not sanitized_stem:
        raise HTTPException(
            status_code=400,
            detail="new_name must contain at least one letter or number.",
        )

    target_filename = f"{sanitized_stem}.mp4"
    outputs_root = OUTPUTS_DIR.resolve()
    target_path = (OUTPUTS_DIR / target_filename).resolve()
    if target_path.parent != outputs_root:
        raise HTTPException(status_code=400, detail="Invalid target filename.")

    if (target_path.exists() and target_path != source_path) or (
        target_filename != source_path.name and video_filename_exists(target_filename)
    ):
        raise HTTPException(
            status_code=409,
            detail=f"A video named '{target_filename}' already exists.",
        )

    if source_path.name != target_filename:
        source_path.rename(target_path)
        await run_in_threadpool(
            rename_user_video,
            old_filename=source_path.name,
            new_filename=target_path.name,
            owner_id=current_user["id"],
        )

    return RenameVideoResponse(
        filename=target_path.name,
        url=f"/outputs/{target_path.name}",
    )


@app.delete("/api/videos/{filename}", response_model=DeleteVideoResponse)
async def delete_video(
    filename: str,
    current_user: dict = Depends(get_current_user),
) -> DeleteVideoResponse:
    """Delete a video record owned by the current user and remove its MP4 file."""
    _ensure_storage_dirs()
    safe_name = _validate_safe_mp4_filename(filename)

    outputs_root = OUTPUTS_DIR.resolve()
    target_path = (OUTPUTS_DIR / safe_name).resolve()
    if target_path.parent != outputs_root:
        raise HTTPException(status_code=400, detail="Invalid video filename.")

    deleted = await run_in_threadpool(
        delete_user_video,
        filename=safe_name,
        owner_id=current_user["id"],
    )
    if not deleted:
        raise HTTPException(status_code=404, detail=f"Video '{filename}' not found.")

    try:
        if target_path.is_file():
            target_path.unlink()
    except FileNotFoundError:
        pass
    except PermissionError as exc:
        logger.warning(
            "Deleted database record for '%s', but could not remove file due to lock: %s",
            safe_name,
            exc,
        )
    except OSError as exc:
        logger.warning(
            "Deleted database record for '%s', but failed to remove file: %s",
            safe_name,
            exc,
        )

    return DeleteVideoResponse(filename=safe_name, deleted=True)


@app.get("/api/videos", response_model=VideoListResponse)
async def list_videos(
    current_user: dict = Depends(get_current_user),
) -> VideoListResponse:
    """List available compiled MP4 videos owned by the current user."""
    _ensure_storage_dirs()
    records = await run_in_threadpool(list_user_videos, owner_id=current_user["id"])

    existing_paths: list[Path] = []
    for record in records:
        path = OUTPUTS_DIR / record["filename"]
        if path.is_file() and path.suffix.lower() == ".mp4":
            existing_paths.append(path)

    existing_paths.sort(key=lambda path: path.stat().st_mtime, reverse=True)

    videos = [
        VideoItem(
            filename=path.name,
            url=f"/outputs/{path.name}",
            size_bytes=path.stat().st_size,
            created_at=path.stat().st_mtime,
        )
        for path in existing_paths
    ]
    return VideoListResponse(videos=videos)
