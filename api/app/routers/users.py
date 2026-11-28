from uuid import UUID

from app.db.seed import populate
from app.models.entities import User
from app.models.schemas import Preferences, Registration
from app.routers.auth import DB, Owner, profile
from app.services.records import history, seal
from app.services.wispr_service import DEFAULT_DICTIONARY
from fastapi import APIRouter, Query

router = APIRouter(prefix="/api/users")


@router.post("", status_code=201)
def register(body: Registration, db: DB, demo: bool = False):
    user = User(
        name="Demo workspace" if demo else "Personal profile",
        ui_language=body.ui_language,
        tts_enabled=body.tts_enabled,
        custom_dictionary_json=list(
            dict.fromkeys(DEFAULT_DICTIONARY + body.custom_dictionary_json)
        ),
    )
    db.add(user)
    db.flush()
    if demo:
        populate(db, user)
    db.commit()
    return {"id": user.id, "token": seal({"owner": str(user.id)})}


@router.patch("/{uid}/preferences")
def preferences(uid: UUID, body: Preferences, db: DB, owner: Owner):
    user = profile(db, uid, owner)
    user.ui_language = body.ui_language
    user.tts_enabled = body.tts_enabled
    user.custom_dictionary_json = list(
        dict.fromkeys(DEFAULT_DICTIONARY + body.custom_dictionary_json)
    )
    db.commit()
    return {"saved": True}


@router.get("/{uid}/history")
def get_history(uid: UUID, db: DB, owner: Owner, days: int = Query(14, ge=1, le=90)):
    return history(db, profile(db, uid, owner, read=True), days)


@router.delete("/{uid}/data")
def erase(uid: UUID, db: DB, owner: Owner):
    db.delete(profile(db, uid, owner))
    db.commit()
    return {"deleted": True}
