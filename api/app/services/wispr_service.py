"""Broker short-lived Flow client credentials without exposing the organization key."""

from datetime import UTC, datetime, timedelta

import httpx
from fastapi import HTTPException

DEFAULT_DICTIONARY = [
    "Dolo-650",
    "Asthalin",
    "Deriphyllin",
    "Azithral",
    "khansi",
    "balgam",
    "saans phoolna",
]
TOKEN_ENDPOINT = "https://platform-api.wisprflow.ai/api/v1/dash/generate_access_token"
TOKEN_LIFETIME_SECONDS = 120


async def mint_token(
    *, api_key: str | None, mock: bool, user_id: str, dictionary: list[str]
) -> dict:
    terms = list(dict.fromkeys([*DEFAULT_DICTIONARY, *dictionary]))
    lifetime = TOKEN_LIFETIME_SECONDS
    demo = mock or not api_key
    token = ""
    if not demo:
        try:
            async with httpx.AsyncClient(timeout=5.0) as client:
                response = await client.post(
                    TOKEN_ENDPOINT,
                    headers={"Authorization": f"Bearer {api_key}"},
                    json={"client_id": str(user_id), "duration_secs": lifetime},
                )
                response.raise_for_status()
                payload = response.json()
                token = payload["access_token"]
                if not isinstance(token, str) or not token:
                    raise ValueError("Missing access token")
                lifetime = int(payload["expires_in"])
        except (httpx.HTTPError, KeyError, ValueError, TypeError) as exc:
            raise HTTPException(
                503, "Voice transcription is temporarily unavailable."
            ) from exc
    return {
        "token": token,
        "expires_at": (datetime.now(UTC) + timedelta(seconds=lifetime)).isoformat(),
        "dictionary": terms,
        "mock": demo,
    }
