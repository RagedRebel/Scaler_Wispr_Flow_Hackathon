from typing import Annotated
from uuid import UUID

from app.config import DEMO_ID, settings
from app.db.session import database
from app.models.entities import User
from app.services.records import unseal
from app.services.wispr_service import mint_token
from cryptography.fernet import InvalidToken
from fastapi import APIRouter, Depends, Header, HTTPException

router = APIRouter()
DB = Annotated[object, Depends(database)]


def identity(authorization: Annotated[str | None, Header()] = None):
    if not authorization:
        return None
    try:
        prefix, token = authorization.split(" ", 1)
        if prefix != "Bearer":
            raise ValueError()
        return UUID(unseal(token)["owner"])
    except (InvalidToken, ValueError, KeyError, TypeError):
        raise HTTPException(401, "Invalid session.") from None


Owner = Annotated[UUID | None, Depends(identity)]


def profile(db, uid, owner, *, read=False):
    if uid != owner and not (read and uid == DEMO_ID):
        raise HTTPException(403, "This profile is private.")
    query = db.query(User).filter(User.id == uid)
    user = (query if read else query.with_for_update()).first()
    if user is None:
        raise HTTPException(404, "Profile missing.")
    return user


@router.post("/api/auth/wispr-token")
async def token(db: DB, owner: Owner):
    if owner is None:
        raise HTTPException(401, "Set up your profile first.")
    user = profile(db, owner, owner, read=True)
    return await mint_token(
        api_key=settings.wispr_api_key,
        mock=settings.mock,
        user_id=str(owner),
        dictionary=user.custom_dictionary_json,
    )
