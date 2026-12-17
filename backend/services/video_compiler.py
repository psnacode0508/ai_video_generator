"""Video compilation service using MoviePy and FFmpeg."""

import logging
from pathlib import Path

import numpy as np
from PIL import Image, ImageOps

try:
    from moviepy import AudioFileClip, ImageClip, concatenate_videoclips, vfx

    _IS_MOVIEPY_V2 = True
except ImportError:
    from moviepy.editor import AudioFileClip, ImageClip, concatenate_videoclips  # type: ignore[no-redef]
    from moviepy.video.fx.all import fadein as _v1_fadein, fadeout as _v1_fadeout  # type: ignore[import-not-found]

    vfx = None  # type: ignore[assignment]
    _IS_MOVIEPY_V2 = False

logger = logging.getLogger(__name__)

_RESAMPLE_LANCZOS = getattr(Image, "Resampling", Image).LANCZOS
_DEFAULT_TRANSITION_SECONDS = 0.25


def _ensure_even_dimensions(width: int, height: int) -> tuple[int, int]:
    """Ensure video dimensions are positive even integers required by H.264."""
    if width < 2 or height < 2:
        raise ValueError("width and height must be at least 2 pixels.")
    even_width = width - (width % 2)
    even_height = height - (height % 2)
    return even_width, even_height


def _load_fitted_frame(image_path: Path, width: int, height: int) -> np.ndarray:
    """Load an image, convert to RGB, and fit it cleanly to (width, height)."""
    with Image.open(image_path) as img:
        img.load()
        rgb_img = img.convert("RGB")
        if rgb_img.size != (width, height):
            rgb_img = ImageOps.fit(rgb_img, (width, height), method=_RESAMPLE_LANCZOS)
        return np.asarray(rgb_img)


def _set_clip_duration(clip: ImageClip, duration: float) -> ImageClip:
    """Set clip duration across MoviePy v1 and v2."""
    if _IS_MOVIEPY_V2:
        return clip.with_duration(duration)
    return clip.set_duration(duration)


def _set_clip_audio(clip: ImageClip, audio_clip: AudioFileClip) -> ImageClip:
    """Attach audio clip across MoviePy v1 and v2."""
    if _IS_MOVIEPY_V2:
        return clip.with_audio(audio_clip)
    return clip.set_audio(audio_clip)


def _apply_fade_transition(clip: ImageClip, duration: float) -> ImageClip:
    """Apply subtle video fade-in/fade-out without altering audio timing."""
    if duration <= 0.6:
        return clip

    fade_duration = min(_DEFAULT_TRANSITION_SECONDS, duration * 0.2)
    try:
        if _IS_MOVIEPY_V2 and vfx is not None:
            return clip.with_effects(
                [vfx.FadeIn(fade_duration), vfx.FadeOut(fade_duration)]
            )
        return clip.fx(_v1_fadein, fade_duration).fx(_v1_fadeout, fade_duration)
    except Exception as exc:
        logger.warning("Skipping scene fade transition due to error: %s", exc)
        return clip


def _validate_scenes(scenes_with_assets: list[dict]) -> list[tuple[Path, Path]]:
    """Validate scene asset entries and return resolved (audio_path, image_path) pairs."""
    if not isinstance(scenes_with_assets, list) or not scenes_with_assets:
        raise ValueError("scenes_with_assets must be a non-empty list of scene dicts.")

    validated: list[tuple[Path, Path]] = []
    for index, scene in enumerate(scenes_with_assets, start=1):
        if not isinstance(scene, dict):
            raise ValueError(f"Scene at index {index} must be a dictionary.")

        raw_audio = scene.get("audio_path")
        raw_image = scene.get("image_path")
        if not isinstance(raw_audio, str) or not raw_audio.strip():
            raise ValueError(f"Scene {index} is missing a valid 'audio_path'.")
        if not isinstance(raw_image, str) or not raw_image.strip():
            raise ValueError(f"Scene {index} is missing a valid 'image_path'.")

        audio_path = Path(raw_audio)
        image_path = Path(raw_image)
        if not audio_path.is_file() or audio_path.stat().st_size == 0:
            raise FileNotFoundError(f"Scene {index} audio file is missing or empty: '{audio_path}'.")
        if not image_path.is_file() or image_path.stat().st_size == 0:
            raise FileNotFoundError(f"Scene {index} image file is missing or empty: '{image_path}'.")

        validated.append((audio_path, image_path))

    return validated


def compile_video(
    scenes_with_assets: list[dict],
    output_path: str,
    fps: int = 24,
    width: int = 1280,
    height: int = 720,
) -> str:
    """Compile scene audio and visual assets into a final MP4 video.

    Args:
        scenes_with_assets: Ordered scene dicts containing ``audio_path`` and ``image_path``.
        output_path: Destination MP4 file path.
        fps: Output video frames per second.
        width: Target video width in pixels (rounded down to an even number if odd).
        height: Target video height in pixels (rounded down to an even number if odd).

    Returns:
        The string ``output_path`` of the compiled MP4 video.
    """
    if not isinstance(output_path, str) or not output_path.strip():
        raise ValueError("output_path must be a non-empty string.")
    if isinstance(fps, bool) or not isinstance(fps, int) or fps <= 0:
        raise ValueError("fps must be a positive integer.")

    target_width, target_height = _ensure_even_dimensions(width, height)
    asset_pairs = _validate_scenes(scenes_with_assets)

    dest = Path(output_path)
    dest.parent.mkdir(parents=True, exist_ok=True)

    clips_to_close: list[object] = []
    scene_clips: list[ImageClip] = []
    final_clip = None

    try:
        for index, (audio_path, image_path) in enumerate(asset_pairs, start=1):
            audio_clip = AudioFileClip(str(audio_path))
            clips_to_close.append(audio_clip)

            duration = float(audio_clip.duration or 0.0)
            if duration <= 0.0:
                raise ValueError(f"Scene {index} audio has non-positive duration: {duration}")

            frame = _load_fitted_frame(image_path, target_width, target_height)
            image_clip = ImageClip(frame)
            clips_to_close.append(image_clip)

            timed_clip = _set_clip_duration(image_clip, duration)
            clips_to_close.append(timed_clip)

            faded_clip = _apply_fade_transition(timed_clip, duration)
            if faded_clip is not timed_clip:
                clips_to_close.append(faded_clip)

            voiced_clip = _set_clip_audio(faded_clip, audio_clip)
            clips_to_close.append(voiced_clip)

            scene_clips.append(voiced_clip)

        final_clip = concatenate_videoclips(scene_clips, method="compose")
        clips_to_close.append(final_clip)

        final_clip.write_videofile(
            str(dest),
            fps=fps,
            codec="libx264",
            audio_codec="aac",
            ffmpeg_params=["-pix_fmt", "yuv420p"],
        )
    finally:
        for clip in reversed(clips_to_close):
            close_fn = getattr(clip, "close", None)
            if callable(close_fn):
                try:
                    close_fn()
                except Exception:
                    pass

    return output_path
