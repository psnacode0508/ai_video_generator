"""SQLite persistence and JWT authentication helpers."""

from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
import logging
import os
from pathlib import Path
import sqlite3
import threading
from typing import Iterator

import bcrypt
from dotenv import load_dotenv
from fastapi import Depends, HTTPException, status
from fastapi.concurrency import run_in_threadpool
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt

logger = logging.getLogger(__name__)

BASE_DIR = Path(__file__).resolve().parent.parent
DB_PATH = BASE_DIR / "storage" / "app.db"
_ENV_PATH = BASE_DIR / ".env"

JWT_ALGORITHM = "HS256"
JWT_EXPIRY_HOURS = 24
_DEV_FALLBACK_SECRET = "dev-insecure-jwt-secret-change-in-env"

_secret_lock = threading.Lock()
_cached_jwt_secret: str | None = None

_db_init_lock = threading.Lock()
_initialized_db_path: Path | None = None

_bearer_scheme = HTTPBearer(auto_error=False)


class UserAlreadyExistsError(ValueError):
    """Raised when attempting to register a duplicate username."""


def _get_jwt_secret() -> str:
    """Load .env once and cache the resolved JWT_SECRET (with dev fallback)."""
    global _cached_jwt_secret
    if _cached_jwt_secret is not None:
        return _cached_jwt_secret

    with _secret_lock:
        if _cached_jwt_secret is not None:
            return _cached_jwt_secret

        load_dotenv(dotenv_path=_ENV_PATH)
        load_dotenv()

        secret = (os.getenv("JWT_SECRET") or "").strip()
        if not secret or secret == "your_jwt_secret_here":
            logger.warning(
                "JWT_SECRET is not set in backend/.env; using development fallback secret."
            )
            secret = _DEV_FALLBACK_SECRET

        _cached_jwt_secret = secret
        return _cached_jwt_secret


@contextmanager
def _open_connection() -> Iterator[sqlite3.Connection]:
    """Open a thread-safe SQLite connection with busy timeout and foreign keys."""
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(DB_PATH), timeout=15.0, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA busy_timeout = 5000;")
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _ensure_db_initialized() -> None:
    """Initialize SQLite tables once per DB_PATH."""
    if _initialized_db_path == DB_PATH and DB_PATH.exists():
        return
    with _db_init_lock:
        if _initialized_db_path == DB_PATH and DB_PATH.exists():
            return
        init_db()


@contextmanager
def _get_connection() -> Iterator[sqlite3.Connection]:
    """Ensure schema is initialized once and yield a SQLite connection."""
    _ensure_db_initialized()
    with _open_connection() as conn:
        yield conn


def init_db() -> None:
    """Initialize SQLite users and videos tables if they do not exist."""
    global _initialized_db_path
    with _open_connection() as conn:
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                username TEXT NOT NULL UNIQUE,
                password_hash TEXT NOT NULL,
                security_question TEXT,
                security_answer_hash TEXT,
                created_at TEXT NOT NULL
            )
            """
        )
        existing_user_cols = {
            row["name"]
            for row in conn.execute("PRAGMA table_info(users)").fetchall()
        }
        if "security_question" not in existing_user_cols:
            conn.execute("ALTER TABLE users ADD COLUMN security_question TEXT")
        if "security_answer_hash" not in existing_user_cols:
            conn.execute("ALTER TABLE users ADD COLUMN security_answer_hash TEXT")

        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS videos (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                filename TEXT NOT NULL UNIQUE,
                owner_id INTEGER NOT NULL,
                title TEXT NOT NULL DEFAULT '',
                created_at TEXT NOT NULL,
                FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE
            )
            """
        )
    _initialized_db_path = DB_PATH


def hash_password(password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    password_bytes = password.encode("utf-8")
    if len(password_bytes) > 72:
        raise ValueError("Password must not exceed 72 bytes.")
    return bcrypt.hashpw(password_bytes, bcrypt.gensalt()).decode("utf-8")


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        password_bytes = plain_password.encode("utf-8")
        if len(password_bytes) > 72:
            return False
        return bcrypt.checkpw(password_bytes, password_hash.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: int, username: str) -> str:
    """Create a signed HS256 JWT access token with 24-hour expiration."""
    now = datetime.now(timezone.utc)
    payload = {
        "sub": str(user_id),
        "username": username,
        "iat": now,
        "exp": now + timedelta(hours=JWT_EXPIRY_HOURS),
    }
    token = jwt.encode(payload, _get_jwt_secret(), algorithm=JWT_ALGORITHM)
    if isinstance(token, bytes):
        return token.decode("utf-8")
    return token


def decode_access_token(token: str) -> dict:
    """Decode and validate an HS256 JWT access token."""
    return jwt.decode(token, _get_jwt_secret(), algorithms=[JWT_ALGORITHM])


def _normalize_security_answer(answer: str) -> str:
    """Normalize security answer consistently before hashing or verification."""
    return answer.strip().lower()


def create_user(
    username: str,
    password: str,
    security_question: str,
    security_answer: str,
) -> dict:
    """Create a new user in SQLite and return the public user record."""
    clean_username = username.strip()
    clean_question = security_question.strip()
    normalized_answer = _normalize_security_answer(security_answer)
    if not clean_username:
        raise ValueError("Username must be a non-empty string.")
    if not password:
        raise ValueError("Password must be a non-empty string.")
    if not clean_question:
        raise ValueError("Security question must be a non-empty string.")
    if not normalized_answer:
        raise ValueError("Security answer must be a non-empty string.")

    password_hash = hash_password(password)
    security_answer_hash = hash_password(normalized_answer)
    created_at = datetime.now(timezone.utc).isoformat()

    with _get_connection() as conn:
        try:
            cursor = conn.execute(
                """
                INSERT INTO users (
                    username,
                    password_hash,
                    security_question,
                    security_answer_hash,
                    created_at
                )
                VALUES (?, ?, ?, ?, ?)
                """,
                (
                    clean_username,
                    password_hash,
                    clean_question,
                    security_answer_hash,
                    created_at,
                ),
            )
        except sqlite3.IntegrityError as exc:
            raise UserAlreadyExistsError(
                f"Username '{clean_username}' is already taken."
            ) from exc

        user_id = int(cursor.lastrowid)

    return {
        "id": user_id,
        "username": clean_username,
        "created_at": created_at,
    }


def authenticate_user(username: str, password: str) -> dict | None:
    """Verify username and password, returning the user dict or None."""
    clean_username = username.strip()
    if not clean_username or not password:
        return None

    with _get_connection() as conn:
        row = conn.execute(
            """
            SELECT id, username, password_hash, created_at
            FROM users
            WHERE username = ?
            """,
            (clean_username,),
        ).fetchone()

    if row is None or not verify_password(password, row["password_hash"]):
        return None

    return {
        "id": int(row["id"]),
        "username": row["username"],
        "created_at": row["created_at"],
    }


def get_user_by_id(user_id: int) -> dict | None:
    """Look up a public user record by ID."""
    with _get_connection() as conn:
        row = conn.execute(
            """
            SELECT id, username, created_at
            FROM users
            WHERE id = ?
            """,
            (user_id,),
        ).fetchone()

    if row is None:
        return None

    return {
        "id": int(row["id"]),
        "username": row["username"],
        "created_at": row["created_at"],
    }


def _get_or_create_guest_user_id(conn: sqlite3.Connection) -> int:
    """Return an existing user ID or create a local guest user for FK integrity."""
    row = conn.execute(
        "SELECT id FROM users WHERE username = ?",
        ("guest",),
    ).fetchone()
    if row is not None:
        return int(row["id"])

    first_row = conn.execute(
        "SELECT id FROM users ORDER BY id ASC LIMIT 1"
    ).fetchone()
    if first_row is not None:
        return int(first_row["id"])

    created_at = datetime.now(timezone.utc).isoformat()
    cursor = conn.execute(
        """
        INSERT INTO users (username, password_hash, created_at)
        VALUES (?, ?, ?)
        """,
        ("guest", "", created_at),
    )
    return int(cursor.lastrowid)


def record_video(
    filename: str,
    owner_id: int | None = None,
    title: str = "",
) -> dict:
    """Insert a newly generated video record, using a guest owner if omitted."""
    created_at = datetime.now(timezone.utc).isoformat()
    with _get_connection() as conn:
        resolved_owner_id = (
            owner_id
            if owner_id is not None
            else _get_or_create_guest_user_id(conn)
        )
        cursor = conn.execute(
            """
            INSERT INTO videos (filename, owner_id, title, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (filename, resolved_owner_id, title, created_at),
        )
        video_id = int(cursor.lastrowid)

    return {
        "id": video_id,
        "filename": filename,
        "owner_id": resolved_owner_id,
        "title": title,
        "created_at": created_at,
    }


def list_user_videos(owner_id: int | None = None) -> list[dict]:
    """Return video records for owner_id, or all videos when owner_id is None."""
    with _get_connection() as conn:
        if owner_id is None:
            rows = conn.execute(
                """
                SELECT id, filename, owner_id, title, created_at
                FROM videos
                ORDER BY id DESC
                """
            ).fetchall()
        else:
            rows = conn.execute(
                """
                SELECT id, filename, owner_id, title, created_at
                FROM videos
                WHERE owner_id = ?
                ORDER BY id DESC
                """,
                (owner_id,),
            ).fetchall()

    return [dict(row) for row in rows]


def get_video_for_owner(
    filename: str,
    owner_id: int | None = None,
) -> dict | None:
    """Return the video record matching filename (and owner_id if specified)."""
    with _get_connection() as conn:
        if owner_id is None:
            row = conn.execute(
                """
                SELECT id, filename, owner_id, title, created_at
                FROM videos
                WHERE filename = ?
                """,
                (filename,),
            ).fetchone()
        else:
            row = conn.execute(
                """
                SELECT id, filename, owner_id, title, created_at
                FROM videos
                WHERE filename = ? AND owner_id = ?
                """,
                (filename, owner_id),
            ).fetchone()

    return dict(row) if row is not None else None


def video_filename_exists(filename: str) -> bool:
    """Return True if filename is already recorded in the videos table."""
    with _get_connection() as conn:
        row = conn.execute(
            "SELECT 1 FROM videos WHERE filename = ? LIMIT 1",
            (filename,),
        ).fetchone()
    return row is not None


def rename_user_video(
    old_filename: str,
    new_filename: str,
    owner_id: int | None = None,
) -> bool:
    """Update a video's filename in SQLite (scoped to owner_id if provided)."""
    with _get_connection() as conn:
        if owner_id is None:
            cursor = conn.execute(
                """
                UPDATE videos
                SET filename = ?
                WHERE filename = ?
                """,
                (new_filename, old_filename),
            )
        else:
            cursor = conn.execute(
                """
                UPDATE videos
                SET filename = ?
                WHERE filename = ? AND owner_id = ?
                """,
                (new_filename, old_filename, owner_id),
            )
        return cursor.rowcount > 0


def delete_user_video(filename: str, owner_id: int | None = None) -> bool:
    """Delete a video record inside a transaction (scoped to owner_id if provided)."""
    with _get_connection() as conn:
        if owner_id is None:
            cursor = conn.execute(
                "DELETE FROM videos WHERE filename = ?",
                (filename,),
            )
        else:
            cursor = conn.execute(
                """
                DELETE FROM videos
                WHERE filename = ? AND owner_id = ?
                """,
                (filename, owner_id),
            )
        return cursor.rowcount > 0


def get_security_question(username: str) -> str | None:
    """Return the configured security question for username, or None if unavailable."""
    clean_username = username.strip()
    if not clean_username:
        return None

    with _get_connection() as conn:
        row = conn.execute(
            """
            SELECT security_question, security_answer_hash
            FROM users
            WHERE username = ?
            """,
            (clean_username,),
        ).fetchone()

    if row is None:
        return None

    question = (row["security_question"] or "").strip()
    answer_hash = (row["security_answer_hash"] or "").strip()
    if not question or not answer_hash:
        return None

    return question


def reset_password_with_security_answer(
    username: str,
    security_answer: str,
    new_password: str,
) -> tuple[bool, str]:
    """Verify the user's security answer and update their password hash."""
    clean_username = username.strip()
    normalized_answer = _normalize_security_answer(security_answer)
    if not clean_username or not normalized_answer or not new_password:
        return False, "Username, security answer, and new password are required."

    try:
        new_password_hash = hash_password(new_password)
    except ValueError as exc:
        return False, str(exc)

    with _get_connection() as conn:
        row = conn.execute(
            """
            SELECT id, security_question, security_answer_hash
            FROM users
            WHERE username = ?
            """,
            (clean_username,),
        ).fetchone()
        if row is None:
            return False, f"User '{clean_username}' not found."

        question = (row["security_question"] or "").strip()
        answer_hash = (row["security_answer_hash"] or "").strip()
        if not question or not answer_hash:
            return False, "No security question is configured for this account."

        if not verify_password(normalized_answer, answer_hash):
            return False, "Incorrect security answer."

        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (new_password_hash, int(row["id"])),
        )
        return True, "Password updated successfully. You can now sign in."


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(_bearer_scheme),
) -> dict:
    """FastAPI dependency that validates the Bearer JWT and returns the user."""
    auth_error = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or missing authentication credentials.",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials
    ):
        raise auth_error

    try:
        payload = decode_access_token(credentials.credentials)
        user_id = int(payload["sub"])
    except (jwt.PyJWTError, KeyError, TypeError, ValueError) as exc:
        raise auth_error from exc

    user = await run_in_threadpool(get_user_by_id, user_id)
    if user is None:
        raise auth_error

    return user
