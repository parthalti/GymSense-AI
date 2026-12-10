import secrets

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.models import User
from app.limiter import limiter
from app.schemas import AuthResponse, DeleteAccountRequest, LoginRequest, RegisterRequest, UserResponse
from app.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["authentication"])
COOKIE_NAME = "gs_access"
CSRF_COOKIE_NAME = "gs_csrf"
COOKIE_MAX_AGE = settings.access_token_expire_minutes * 60


def set_auth_cookie(response: Response, user: User) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=create_access_token(str(user.id)),
        max_age=COOKIE_MAX_AGE,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="none" if settings.cookie_secure else "lax",
        path="/api",
    )


@router.get("/csrf")
def issue_csrf_token(response: Response):
    token = secrets.token_urlsafe(32)
    response.set_cookie(
        key=CSRF_COOKIE_NAME,
        value=token,
        max_age=COOKIE_MAX_AGE,
        httponly=False,
        secure=settings.cookie_secure,
        samesite="none" if settings.cookie_secure else "lax",
        path="/api",
    )
    return {"csrf_token": token}


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/hour")
def register(request: Request, payload: RegisterRequest, response: Response, db: Session = Depends(get_db)):
    normalized_email = str(payload.email).lower()
    existing_user = db.scalar(select(User).where(User.email == normalized_email))
    if existing_user:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    full_name = payload.full_name.strip()
    if len(full_name) < 2:
        raise HTTPException(status_code=422, detail="Please provide your full name.")

    user = User(full_name=full_name, email=normalized_email, password_hash=hash_password(payload.password))
    db.add(user)
    db.commit()
    db.refresh(user)
    set_auth_cookie(response, user)
    return AuthResponse(user=UserResponse.model_validate(user))


@router.post("/login", response_model=AuthResponse)
@limiter.limit("10/minute")
def login(request: Request, payload: LoginRequest, response: Response, db: Session = Depends(get_db)):
    normalized_email = str(payload.email).lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    set_auth_cookie(response, user)
    return AuthResponse(user=UserResponse.model_validate(user))


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/api", secure=settings.cookie_secure, httponly=True, samesite="none" if settings.cookie_secure else "lax")
    response.delete_cookie(CSRF_COOKIE_NAME, path="/api", secure=settings.cookie_secure, samesite="lax")
    return {"status": "signed_out"}


@router.delete("/account", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(
    payload: DeleteAccountRequest,
    response: Response,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not verify_password(payload.password, current_user.password_hash):
        raise HTTPException(status_code=401, detail="Password confirmation failed.")
    db.delete(current_user)
    db.commit()
    result = Response(status_code=status.HTTP_204_NO_CONTENT)
    result.delete_cookie(COOKIE_NAME, path="/api", secure=settings.cookie_secure, httponly=True, samesite="none" if settings.cookie_secure else "lax")
    result.delete_cookie(CSRF_COOKIE_NAME, path="/api", secure=settings.cookie_secure, samesite="none" if settings.cookie_secure else "lax")
    return result


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user
