import asyncio
import base64
import json
from urllib.parse import urlencode

import httpx
from app.config import settings
from app.routers.auth import DB, Owner, profile
from app.services.records import seal, unseal
from cryptography.fernet import InvalidToken
from fastapi import APIRouter, HTTPException, Request, WebSocket, WebSocketDisconnect
from websockets.asyncio.client import connect
from websockets.exceptions import WebSocketException

router = APIRouter(prefix="/api/speech")
MAX_PCM_BYTES = 30 * 16000 * 2
MODEL = "saaras:v4"


@router.post("/session")
def session(db: DB, owner: Owner):
    if owner is None:
        raise HTTPException(401, "Set up your profile first.")
    user = profile(db, owner, owner, read=True)
    terms = [s.strip()[:64] for s in user.custom_dictionary_json if s.strip()]
    ticket = seal({"speech_terms": list(dict.fromkeys(terms))[:50]})
    return {"token": ticket, "mock": settings.speech_mock}


def speech_terms(ticket):
    try:
        return unseal(ticket, ttl=120)["speech_terms"]
    except (InvalidToken, KeyError, TypeError, AttributeError):
        raise HTTPException(401, "Start a new voice session.") from None


@router.post("/transcribe")
async def transcribe(request: Request):
    auth = request.headers.get("authorization", "")
    terms = speech_terms(auth.removeprefix("Bearer "))
    if settings.speech_mock:
        raise HTTPException(503, "Live transcription is disabled.")
    wav = bytearray()
    async for chunk in request.stream():
        if len(wav) + len(chunk) > MAX_PCM_BYTES + 44:
            raise HTTPException(413, "Recording is too long.")
        wav.extend(chunk)
    if wav[:4] != b"RIFF" or wav[8:12] != b"WAVE":
        raise HTTPException(422, "Expected a WAV recording.")
    try:
        async with httpx.AsyncClient(timeout=15) as client:
            response = await client.post(
                "https://api.sarvam.ai/speech-to-text",
                headers={"api-subscription-key": settings.sarvam_api_key},
                files={"file": ("speech.wav", bytes(wav), "audio/wav")},
                data={
                    "model": MODEL,
                    "mode": "transcribe",
                    "language_code": "unknown",
                    "keyterms": json.dumps(terms),
                },
            )
            response.raise_for_status()
            text = response.json()["transcript"]
    except (httpx.HTTPError, KeyError, TypeError, ValueError):
        raise HTTPException(
            502, "Sarvam could not transcribe this recording."
        ) from None
    if not isinstance(text, str) or not text.strip():
        raise HTTPException(422, "No speech was transcribed.")
    return {"text": text.strip()}


async def relay_audio(browser, provider):
    size = 0
    await provider.send(json.dumps({"event": "speech_start"}))
    while True:
        message = await browser.receive()
        if message["type"] == "websocket.disconnect":
            raise WebSocketDisconnect()
        if message.get("text") == "finish":
            await provider.send(json.dumps({"event": "speech_end"}))
            return
        chunk = message.get("bytes")
        if not chunk or len(chunk) > 16000 or len(chunk) % 2:
            raise ValueError("Invalid PCM frame")
        size += len(chunk)
        if size > MAX_PCM_BYTES:
            raise ValueError("Recording is too long")
        await provider.send(
            json.dumps(
                {
                    "event": "audio_input",
                    "audio": base64.b64encode(chunk).decode("ascii"),
                }
            )
        )


async def relay_text(browser, provider):
    async for raw in provider:
        message = json.loads(raw)
        event = message["event"]
        if event == "error":
            raise ValueError("Provider stream failed")
        if event in ("transcript.partial", "transcript.final"):
            final = event == "transcript.final"
            await browser.send_json({"text": message["text"], "final": final})
            if final:
                return
    raise ValueError("Stream ended before final transcript")


@router.websocket("/stream")
async def stream(browser: WebSocket):
    await browser.accept()
    try:
        ticket = await asyncio.wait_for(browser.receive_text(), timeout=5)
        terms = speech_terms(ticket)
        if settings.speech_mock:
            raise ValueError("Live transcription is disabled")
        query = urlencode(
            {
                "model": MODEL,
                "language_code": "auto",
                "endpointing": "manual",
                "mode": "transcribe",
                "keyterms": json.dumps(terms),
            }
        )
        async with (
            asyncio.timeout(45),
            connect(
                "wss://api.sarvam.ai/speech-to-text-realtime/ws?" + query,
                additional_headers={"api-subscription-key": settings.sarvam_api_key},
                open_timeout=5,
                close_timeout=1,
            ) as provider,
        ):
            await browser.send_json({"ready": True})
            upload = asyncio.create_task(relay_audio(browser, provider))
            download = asyncio.create_task(relay_text(browser, provider))
            try:
                done, _ = await asyncio.wait(
                    (upload, download), return_when=asyncio.FIRST_COMPLETED
                )
                for task in done:
                    task.result()
                await download
            finally:
                for task in (upload, download):
                    task.cancel()
                await asyncio.gather(upload, download, return_exceptions=True)
    except WebSocketDisconnect:
        return
    except (
        HTTPException,
        TimeoutError,
        OSError,
        WebSocketException,
        KeyError,
        ValueError,
    ):
        await browser.close(code=1008)
        return
    await browser.close()
