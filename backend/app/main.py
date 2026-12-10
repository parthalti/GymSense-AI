import hmac\n\nfrom fastapi import Depends, FastAPI, HTTPException, Request, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.routes_auth import router as auth_router
from app.routes_workouts import router as workouts_router

app = FastAPI(
    title="GymSense AI API",
    description="Member accounts and persistent workout platform API.",
    version="0.4.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token"],
)


@app.middleware("http")
async def add_security_headers(request, call_next):
    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()")
    response.headers.setdefault("Cache-Control", "no-store" if request.url.path.startswith("/api/") else "no-cache")
    return response


@app.get("/api/health", tags=["health"])
def health_check():
    """Liveness probe: confirms the API process is responding."""
    return {"status": "ok", "service": "gymsense-ai-api"}


@app.get("/api/health/ready", tags=["health"])
def readiness_check(db: Session = Depends(get_db)):
    """Readiness probe: confirms the API can reach its configured database."""
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is not ready.",
        ) from exc
    return {"status": "ready", "service": "gymsense-ai-api", "database": "reachable"}


app.include_router(auth_router)
app.include_router(workouts_router)
