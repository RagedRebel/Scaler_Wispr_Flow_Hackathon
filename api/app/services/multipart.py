"""Stream bounded multipart fields into RAM. Starlette UploadFile can spool to disk."""

from contextlib import asynccontextmanager
from io import BytesIO

from fastapi import HTTPException
from python_multipart import MultipartParser
from python_multipart.multipart import parse_options_header

MAX_BODY = 1_300_000
FIELDS = {
    "user_id",
    "checkin_id",
    "speech_pcm",
    "vowel_pcm",
    "cough_pcm",
    "noise_floor_dbfs",
    "transcript_clean",
    "is_healthy_onboarding",
    "force_invalid",
    "manual_json",
    "feature_ticket",
}


@asynccontextmanager
async def memory_parts(request):
    mime, params = parse_options_header(request.headers.get("content-type", ""))
    if (
        mime != b"multipart/form-data"
        or b"boundary" not in params
        or len(params[b"boundary"]) > 100
    ):
        raise HTTPException(415, "Expected a multipart check-in.")
    parts = {}
    headers = {}
    name, value = bytearray(), bytearray()
    current = None
    ended = False

    def header_end():
        headers[bytes(name).lower()] = bytes(value)
        name.clear()
        value.clear()

    def headers_done():
        nonlocal current
        _, options = parse_options_header(headers.get(b"content-disposition", b""))
        key = options.get(b"name", b"").decode("ascii")
        if key not in FIELDS or key in parts:
            raise ValueError("Unexpected multipart field.")
        current = parts[key] = BytesIO()
        headers.clear()

    def end():
        nonlocal ended
        ended = True

    parser = MultipartParser(
        params[b"boundary"],
        {
            "on_header_field": lambda b, s, e: name.extend(b[s:e]),
            "on_header_value": lambda b, s, e: value.extend(b[s:e]),
            "on_header_end": header_end,
            "on_headers_finished": headers_done,
            "on_part_data": lambda b, s, e: current.write(memoryview(b)[s:e]),
            "on_end": end,
        },
    )
    try:
        total = 0
        async for chunk in request.stream():
            total += len(chunk)
            if total > MAX_BODY:
                raise HTTPException(413, "Check-in exceeds the recording limit.")
            parser.write(chunk)
        parser.finalize()
        if not ended:
            raise ValueError("Incomplete multipart request.")
        yield parts
    finally:
        for buf in parts.values():
            with buf.getbuffer() as view:
                view[:] = bytes(len(view))
            buf.close()
