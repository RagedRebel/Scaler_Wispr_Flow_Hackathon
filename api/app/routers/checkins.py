import asyncio
import math
from uuid import UUID

import httpx
from app.config import settings
from app.models.entities import Baseline, Checkin
from app.models.schemas import Edits, Intake
from app.routers.auth import DB, Owner, profile
from app.services import acoustic_service, llm_service
from app.services.fusion_service import today
from app.services.multipart import memory_parts
from app.services.records import create_record, public, recalculate, seal, unseal
from cryptography.fernet import InvalidToken
from fastapi import APIRouter, HTTPException, Request
from pydantic import ValidationError

router = APIRouter(prefix="/api/checkins")


def previous_submission(db, uid, nonce):
    row = db.get(Checkin, nonce) if nonce else None
    if row is None:
        return None
    if row.user_id != uid:
        raise HTTPException(409, "Check-in identifier unavailable.")
    return public(row, db.get(Baseline, uid).sample_count)


@router.post("/analyze")
async def analyze(request: Request, db: DB, owner: Owner):
    if owner is None:
        raise HTTPException(401, "Set up a profile first.")
    try:
        async with memory_parts(request) as fields:

            def field(key, default=""):
                if key not in fields:
                    return default
                if fields[key].tell() > 24000:
                    raise ValueError("Text field too long.")
                return fields[key].getvalue().decode("utf-8")

            uid = UUID(field("user_id"))
            user = profile(db, uid, owner, read=True)
            if user.id != owner:
                raise HTTPException(403, "Create a personal demo session first.")
            nonce = UUID(field("checkin_id")) if field("checkin_id") else None
            existing = previous_submission(db, uid, nonce)
            if existing:
                return existing
            healthy = field("is_healthy_onboarding") == "true"
            text = field("transcript_clean").strip()
            if len(text) > 5000:
                raise ValueError("Transcript too long.")
            floor = float(field("noise_floor_dbfs", "-80"))
            if not math.isfinite(floor) or not -120 <= floor <= -40:
                raise ValueError("Retry the room sound check.")
            speech = fields.get("speech_pcm")
            ticket = field("feature_ticket")
            if ticket:
                saved = unseal(ticket, ttl=1800)
                if saved["user"] != str(uid) or saved["nonce"] != str(nonce):
                    raise InvalidToken()
                features = saved["features"]
            else:
                features = None
            manual = field("manual_json")
            if manual:
                edits = Edits.model_validate_json(manual)
                if edits.severity is None or edits.onset_date is None:
                    raise ValueError("Complete onset and severity.")
                data = {
                    "symptoms": edits.symptoms or [],
                    "onset_date": edits.onset_date,
                    "duration_days": (today() - edits.onset_date).days,
                    "medications": edits.medications or [],
                    "severity": edits.severity,
                    "red_flags": list(
                        dict.fromkeys(
                            [
                                *(edits.red_flags or []),
                                *llm_service.flags(text),
                                *llm_service.flags(". ".join(edits.symptoms or [])),
                            ]
                        )
                    ),
                    "confidence": 1,
                }
                intake = Intake(
                    **data, ui_summary=llm_service.summary(data, user.ui_language)
                )
            else:
                if not text:
                    raise ValueError("Enter or record a check-in.")
                # Both streams finish before the context releases and wipes their source buffers.
                operations = [
                    llm_service.structure(
                        text,
                        user.ui_language,
                        user.custom_dictionary_json,
                        force_invalid=settings.llm_mock
                        and field("force_invalid") == "true",
                    )
                ]
                if speech:
                    operations.append(
                        asyncio.to_thread(
                            acoustic_service.extract,
                            speech,
                            fields.get("vowel_pcm"),
                            fields.get("cough_pcm"),
                            floor,
                        )
                    )
                results = await asyncio.gather(*operations, return_exceptions=True)
                for result in results:
                    if isinstance(result, BaseException):
                        raise result
                intake = results[0]
                if speech:
                    features = results[1]
        if intake is None:
            return {
                "needs_form": True,
                "feature_ticket": seal(
                    {"features": features, "user": str(uid), "nonce": str(nonce)}
                ),
            }
        if await request.is_disconnected():
            raise HTTPException(409, "Connection interrupted.")
        # Lock only during the write. Concurrent retries may finish extraction together.
        user = profile(db, uid, owner)
        existing = previous_submission(db, uid, nonce)
        if existing:
            return existing
        row = create_record(
            db, user, intake, features, healthy, **({"id": nonce} if nonce else {})
        )
        count = recalculate(db, user)
        db.commit()
        return public(row, count)
    except InvalidToken:
        raise HTTPException(422, "Review expired. Start a new check-in.") from None
    except (ValueError, ValidationError, UnicodeError):
        raise HTTPException(
            422, "Check the recording or symptom fields and try again."
        ) from None
    except (httpx.HTTPError, KeyError, IndexError):
        raise HTTPException(
            503, "Intake service unavailable. Reconnect and try again."
        ) from None


@router.patch("/{cid}")
def patch(cid: UUID, edits: Edits, db: DB, owner: Owner):
    if not owner:
        raise HTTPException(401, "Private check-in.")
    user = profile(db, owner, owner)
    row = db.query(Checkin).filter_by(id=cid, user_id=owner).first()
    if not row:
        raise HTTPException(404, "Check-in missing.")
    data = dict(row.structured_json)
    data.update(edits.model_dump(exclude_none=True, mode="json"))
    if edits.onset_date:
        data["duration_days"] = (today() - edits.onset_date).days
    if data["duration_days"] is not None and edits.severity is not None:
        data["confidence"] = 1.0
    data["red_flags"] = list(
        dict.fromkeys(data["red_flags"] + llm_service.flags(". ".join(data["symptoms"])))
    )
    data["ui_summary"] = llm_service.summary(data, user.ui_language)
    row.structured_json, row.ui_summary = data, data["ui_summary"]
    count = recalculate(db, user)
    db.commit()
    return public(row, count)
