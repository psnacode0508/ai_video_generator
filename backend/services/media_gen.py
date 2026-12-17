"""Media generation service for per-scene voiceover audio and visual assets."""

import asyncio
from concurrent.futures import ThreadPoolExecutor
from io import BytesIO
import logging
import os
from pathlib import Path
import textwrap
from typing import Coroutine, TypeVar
from urllib.parse import quote

from dotenv import load_dotenv
import edge_tts
from PIL import Image, ImageDraw, ImageFont
import requests

logger = logging.getLogger(__name__)

POLLINATIONS_IMAGE_URL = "https://gen.pollinations.ai/image/{prompt}"
DEFAULT_VOICE = "en-US-AriaNeural"
DEFAULT_WIDTH = 1280
DEFAULT_HEIGHT = 720
DEFAULT_TIMEOUT = 30
_ENV_PATH = Path(__file__).resolve().parent.parent / ".env"

_T = TypeVar("_T")


def _run_async(coro: Coroutine[object, object, _T]) -> _T:
    """Run an async coroutine cleanly whether or not an event loop is active."""
    try:
        asyncio.get_running_loop()
    except RuntimeError:
        return asyncio.run(coro)

    with ThreadPoolExecutor(max_workers=1) as executor:
        return executor.submit(asyncio.run, coro).result()


async def _synthesize_tts(text: str, output_path: str, voice: str) -> None:
    """Synthesize speech with edge-tts and write it to output_path."""
    communicate = edge_tts.Communicate(text, voice)
    await communicate.save(output_path)


def generate_narration_mp3(
    text: str,
    output_path: str,
    voice: str = DEFAULT_VOICE,
) -> str:
    """Generate an MP3 narration file using edge-tts.

    Args:
        text: Voiceover text to synthesize.
        output_path: Destination file path for the MP3 audio.
        voice: Microsoft Edge TTS voice identifier.

    Returns:
        The string path to the generated MP3 file.

    Raises:
        ValueError: If text, output_path, or voice is empty.
        RuntimeError: If audio synthesis fails or produces an empty file.
    """
    if not isinstance(text, str) or not text.strip():
        raise ValueError("text must be a non-empty string.")
    if not isinstance(output_path, str) or not output_path.strip():
        raise ValueError("output_path must be a non-empty string.")
    if not isinstance(voice, str) or not voice.strip():
        raise ValueError("voice must be a non-empty string.")

    dest = Path(output_path)
    dest.parent.mkdir(parents=True, exist_ok=True)

    try:
        _run_async(_synthesize_tts(text.strip(), str(dest), voice.strip()))
    except Exception as exc:
        raise RuntimeError(f"Failed to generate narration MP3 at '{dest}': {exc}") from exc

    if not dest.is_file() or dest.stat().st_size == 0:
        raise RuntimeError(f"Generated narration MP3 '{dest}' is missing or empty.")

    return str(dest)


def _create_fallback_image(
    prompt: str,
    output_path: Path,
    width: int,
    height: int,
) -> None:
    """Create a dark slate gradient fallback PNG image with wrapped prompt text."""
    top_color = (15, 23, 42)
    bottom_color = (30, 41, 59)

    image = Image.new("RGB", (width, height), top_color)
    draw = ImageDraw.Draw(image)

    denom = max(height - 1, 1)
    for y in range(height):
        ratio = y / denom
        r = int(top_color[0] + (bottom_color[0] - top_color[0]) * ratio)
        g = int(top_color[1] + (bottom_color[1] - top_color[1]) * ratio)
        b = int(top_color[2] + (bottom_color[2] - top_color[2]) * ratio)
        draw.line([(0, y), (width, y)], fill=(r, g, b))

    font = ImageFont.load_default()
    clean_prompt = " ".join(prompt.split())
    wrapped_lines = textwrap.wrap(clean_prompt, width=64)[:6]
    lines = ["Scene Visual (Fallback)", "", *wrapped_lines]

    line_height = 20
    total_text_height = len(lines) * line_height
    start_y = max((height - total_text_height) // 2, 24)

    for idx, line in enumerate(lines):
        color = (148, 163, 184) if idx == 0 else (226, 232, 240)
        bbox = draw.textbbox((0, 0), line, font=font)
        text_width = bbox[2] - bbox[0]
        x = max((width - text_width) // 2, 24)
        y = start_y + idx * line_height
        draw.text((x, y), line, fill=color, font=font)

    image.save(output_path, format="PNG")


def _get_pollinations_config() -> tuple[str, str]:
    """Load environment variables and return (POLLINATIONS_API_KEY, POLLINATIONS_IMAGE_MODEL)."""
    load_dotenv(dotenv_path=_ENV_PATH)
    load_dotenv()

    api_key = (os.getenv("POLLINATIONS_API_KEY") or "").strip()
    if api_key == "your_key_here":
        api_key = ""
    image_model = (os.getenv("POLLINATIONS_IMAGE_MODEL") or "").strip()
    return api_key, image_model


def generate_scene_image(
    prompt: str,
    output_path: str,
    width: int = DEFAULT_WIDTH,
    height: int = DEFAULT_HEIGHT,
    timeout: int = DEFAULT_TIMEOUT,
) -> str:
    """Generate a scene image via Pollinations and save it as an RGB PNG.

    Falls back to a clean generated PNG image if POLLINATIONS_API_KEY is missing
    or if the remote request/image decoding fails, logging a warning instead of raising.
    """
    if not isinstance(prompt, str) or not prompt.strip():
        raise ValueError("prompt must be a non-empty string.")
    if not isinstance(output_path, str) or not output_path.strip():
        raise ValueError("output_path must be a non-empty string.")
    if width <= 0 or height <= 0:
        raise ValueError("width and height must be positive integers.")

    dest = Path(output_path)
    dest.parent.mkdir(parents=True, exist_ok=True)

    api_key, image_model = _get_pollinations_config()
    if not api_key:
        logger.warning(
            "POLLINATIONS_API_KEY is missing; writing fallback image to '%s'.",
            dest,
        )
        _create_fallback_image(prompt.strip(), dest, width=width, height=height)
        return str(dest)

    encoded_prompt = quote(prompt.strip(), safe="")
    url = POLLINATIONS_IMAGE_URL.format(prompt=encoded_prompt)
    params: dict[str, object] = {
        "width": width,
        "height": height,
        "nologo": "true",
    }
    if image_model:
        params["model"] = image_model
    headers = {"Authorization": f"Bearer {api_key}"}

    try:
        response = requests.get(url, params=params, headers=headers, timeout=timeout)
        response.raise_for_status()
        with Image.open(BytesIO(response.content)) as img:
            img.load()
            rgb_image = img.convert("RGB")
            rgb_image.save(dest, format="PNG")
    except Exception as exc:
        logger.warning(
            "Scene image generation failed for prompt %r (%s); writing fallback image to '%s'.",
            prompt[:80],
            exc,
            dest,
        )
        _create_fallback_image(prompt.strip(), dest, width=width, height=height)

    return str(dest)


def generate_scene_assets(
    scenes: list[dict],
    job_dir: str,
    voice: str = DEFAULT_VOICE,
) -> list[dict]:
    """Generate per-scene MP3 narration and PNG visuals in job_dir.

    Args:
        scenes: Storyboard scene dicts with ``scene_number``, ``narration``,
            and ``visual_prompt``.
        job_dir: Output directory for generated scene media assets.
        voice: Microsoft Edge TTS voice identifier.

    Returns:
        A list of dicts containing ``scene_number``, ``narration``,
        ``visual_prompt``, ``audio_path``, and ``image_path``.
    """
    if not isinstance(scenes, list):
        raise ValueError("scenes must be a list of scene dictionaries.")
    if not isinstance(job_dir, str) or not job_dir.strip():
        raise ValueError("job_dir must be a non-empty string.")

    job_path = Path(job_dir)
    job_path.mkdir(parents=True, exist_ok=True)

    assets: list[dict] = []
    for idx, scene in enumerate(scenes, start=1):
        scene_number = int(scene.get("scene_number", idx))
        narration = scene["narration"]
        visual_prompt = scene["visual_prompt"]

        audio_path = str(job_path / f"scene_{scene_number}.mp3")
        image_path = str(job_path / f"scene_{scene_number}.png")

        generated_audio = generate_narration_mp3(
            text=narration,
            output_path=audio_path,
            voice=voice,
        )
        generated_image = generate_scene_image(
            prompt=visual_prompt,
            output_path=image_path,
        )

        assets.append(
            {
                "scene_number": scene_number,
                "narration": narration,
                "visual_prompt": visual_prompt,
                "audio_path": generated_audio,
                "image_path": generated_image,
            }
        )

    return assets
