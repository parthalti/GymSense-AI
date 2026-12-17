import hmac

from pathlib import Path

from fastapi import Depends, FastAPI, HTTPException, Request, status
from slowapi import _rate_limit_exceeded_handler
from slowapi.errors import RateLimitExceeded
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.limiter import limiter
from app.routes_auth import router as auth_router
from app.routes_workouts import router as workouts_router

app = FastAPI(
    title="GymSense AI API",
    description="Member accounts and persistent workout platform API.",
    version="0.4.0",
)

app.state.limiter = limiter
app.add_exception_handler(RateLimitExceeded, _rate_limit_exceeded_handler)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type", "X-CSRF-Token"],
)


@app.middleware("http")
async def add_security_headers(request: Request, call_next):
    if request.method in {"POST", "PUT", "PATCH", "DELETE"} and request.url.path.startswith("/api/"):
        if request.cookies.get("gs_access") and not request.headers.get("authorization"):
            cookie_token = request.cookies.get("gs_csrf", "")
            header_token = request.headers.get("x-csrf-token", "")
            if not cookie_token or not header_token or not hmac.compare_digest(cookie_token, header_token):
                return JSONResponse(status_code=403, content={"detail": "CSRF validation failed."})

        origin = request.headers.get("origin")
        allowed_origins = {item.rstrip("/") for item in settings.cors_origins}
        if origin and origin.rstrip("/") not in allowed_origins:
            return JSONResponse(status_code=403, content={"detail": "Origin is not allowed."})

    response = await call_next(request)
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    if request.url.scheme == "https":
        response.headers.setdefault("Strict-Transport-Security", "max-age=15552000")
    response.headers.setdefault("Permissions-Policy", "camera=(self), microphone=(self), geolocation=()")
    response.headers.setdefault("Cache-Control", "no-store" if request.url.path.startswith("/api/") else "no-cache")
    return response


@app.get("/api/health", tags=["health"])
def health_check():
    """Liveness probe: confirms the API process is responding."""
    return {
        "status": "ok",
        "service": "gymsense-ai-api",
        "registration_enabled": True,
        "email_verification_enabled": settings.email_auth_enabled,
    }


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


static_dir = Path(__file__).resolve().parent.parent / "static"
if static_dir.is_dir():
    app.mount("/", StaticFiles(directory=static_dir, html=True), name="frontend")
