from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import models  # noqa: F401
from app.config import settings
from app.database import Base, engine
from app.routes_auth import router as auth_router
from app.routes_workouts import router as workouts_router

app = FastAPI(
    title="GymSense AI API",
    description="Member accounts and persistent workout platform API.",
    version="0.2.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)


@app.on_event("startup")
def create_initial_tables():
    # Bootstrap only for the first local milestone; use Alembic before production.
    Base.metadata.create_all(bind=engine)


@app.get("/api/health", tags=["health"])
def health_check():
    return {"status": "ok", "service": "gymsense-ai-api"}


app.include_router(auth_router)
app.include_router(workouts_router)
