"""Storyboard generation service using Google Gemini."""

import json
import os
import random
import time
from pathlib import Path

from dotenv import load_dotenv
from google import genai
from google.genai import types
from pydantic import BaseModel, Field

CANDIDATE_MODELS = (
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3.8-flash",
)
MODEL_NAME = CANDIDATE_MODELS[0]
MAX_RETRIES_PER_MODEL = 3
BASE_BACKOFF_SECONDS = 1.5
MAX_JITTER_SECONDS = 0.5
MIN_SCENES = 3
MAX_SCENES = 5
_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"


class Scene(BaseModel):
    """Single scene in a generated short-video storyboard."""

    scene_number: int = Field(..., description="1-based sequential scene number.")
    narration: str = Field(
        ...,
        description="Concise voiceover text contributing to a 15-30 second total video across all scenes.",
    )
    visual_prompt: str = Field(
        ...,
        description="Clear, detailed visual description for generating the scene imagery.",
    )


def _get_api_key() -> str:
    """Load environment variables and return a validated Gemini API key."""
    load_dotenv(dotenv_path=_ENV_PATH)
    load_dotenv()

    api_key = (os.getenv("GEMINI_API_KEY") or "").strip()
    if not api_key or api_key == "your_key_here":
        raise ValueError(
            "GEMINI_API_KEY is missing or still set to 'your_key_here'. "
            "Please configure a valid key in backend/.env or your environment."
        )
    return api_key


def _parse_scenes(response: types.GenerateContentResponse) -> list[Scene]:
    """Parse structured Scene objects from a Gemini response."""
    parsed = getattr(response, "parsed", None)
    if isinstance(parsed, list) and parsed:
        return [
            item if isinstance(item, Scene) else Scene.model_validate(item)
            for item in parsed
        ]

    raw_text = (getattr(response, "text", None) or "").strip()
    if not raw_text:
        raise ValueError("Gemini returned an empty response while generating the storyboard.")

    data = json.loads(raw_text)
    if not isinstance(data, list):
        raise ValueError("Expected a JSON list of scenes from Gemini.")

    return [Scene.model_validate(item) for item in data]


def _is_unavailable_error(exc: Exception) -> bool:
    """Return True if the exception represents a temporary 503 UNAVAILABLE error."""
    if getattr(exc, "code", None) == 503:
        return True
    status = str(getattr(exc, "status", "") or "").upper()
    if status == "UNAVAILABLE":
        return True
    message = str(exc).upper()
    return "503" in message or "UNAVAILABLE" in message


def _generate_with_fallback(
    client: genai.Client,
    prompt: str,
) -> types.GenerateContentResponse:
    """Call Gemini across candidate models, retrying temporary 503 errors."""
    config = types.GenerateContentConfig(
        response_mime_type="application/json",
        response_schema=list[Scene],
    )
    last_error: Exception | None = None

    for model_name in CANDIDATE_MODELS:
        for attempt in range(MAX_RETRIES_PER_MODEL + 1):
            try:
                return client.models.generate_content(
                    model=model_name,
                    contents=prompt,
                    config=config,
                )
            except Exception as exc:
                if not _is_unavailable_error(exc):
                    raise
                last_error = exc
                if attempt < MAX_RETRIES_PER_MODEL:
                    delay = (
                        BASE_BACKOFF_SECONDS * (2 ** attempt)
                        + random.uniform(0.0, MAX_JITTER_SECONDS)
                    )
                    time.sleep(delay)

    assert last_error is not None
    raise last_error


def generate_storyboard(topic: str, num_scenes: int = 3) -> list[dict]:
    """Generate a structured short-video storyboard for the given topic.

    Args:
        topic: Subject or premise for the short video.
        num_scenes: Number of scenes to generate (must be between 3 and 5).

    Returns:
        A list of scene dictionaries with keys ``scene_number``, ``narration``,
        and ``visual_prompt``, numbered ``1..num_scenes``.
    """
    if not isinstance(topic, str) or not topic.strip():
        raise ValueError("topic must be a non-empty string.")
    if isinstance(num_scenes, bool) or not isinstance(num_scenes, int) or not (MIN_SCENES <= num_scenes <= MAX_SCENES):
        raise ValueError(f"num_scenes must be an integer between {MIN_SCENES} and {MAX_SCENES}.")

    api_key = _get_api_key()
    client = genai.Client(api_key=api_key)

    prompt = (
        f"Create a compelling short-form vertical video storyboard about: {topic.strip()}\n\n"
        f"Requirements:\n"
        f"- Return exactly {num_scenes} scenes, numbered 1 through {num_scenes}.\n"
        f"- Keep the combined narration across all {num_scenes} scenes concise enough to be spoken "
        f"naturally in 15 to 30 seconds total (roughly 35 to 75 words total).\n"
        f"- Make each visual_prompt vivid, concrete, and detailed (describing subject, action, "
        f"setting, lighting, camera angle, and visual style, without text overlays)."
    )

    response = _generate_with_fallback(client=client, prompt=prompt)

    scenes = _parse_scenes(response)
    if len(scenes) < num_scenes:
        raise ValueError(
            f"Expected {num_scenes} scenes from Gemini, but received {len(scenes)}."
        )

    storyboard: list[dict] = []
    for index, scene in enumerate(scenes[:num_scenes], start=1):
        scene_dict = scene.model_dump()
        scene_dict["scene_number"] = index
        storyboard.append(scene_dict)

    return storyboard
