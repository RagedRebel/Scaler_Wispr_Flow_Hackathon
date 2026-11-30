from contextlib import asynccontextmanager

from app.config import settings
from app.routers import auth, checkins, speech, users
from app.services.acoustic_service import warmup
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text


@asynccontextmanager
async def lifespan(app):
    warmup()
    yield


app = FastAPI(title="Dhun companion", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=[s.strip() for s in settings.cors_origins.split(",")],
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
for router in (speech.router, users.router, checkins.router):
    app.include_router(router)


@app.middleware("http")
async def private_response(request, call_next):
    response = await call_next(request)
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    return response


@app.get("/api/health")
def health(db: auth.DB):
    db.execute(text("SELECT 1"))
    return {"online": True, "mock": settings.speech_mock, "llm_mock": settings.llm_mock}
