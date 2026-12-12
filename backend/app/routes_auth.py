import hashlib
import secrets
from datetime import datetime, timedelta, timezone
from html import escape
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request, Response, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.dependencies import get_current_user
from app.email_service import EmailDeliveryError, send_transactional_email
from app.models import EmailActionToken, User
from app.limiter import limiter
from app.schemas import (
    AuthResponse,
    DeleteAccountRequest,
    EmailRequest,
    LoginRequest,
    PasswordResetRequest,
    RegisterRequest,
    TokenRequest,
    UserResponse,
)
from app.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/api/auth", tags=["authentication"])
COOKIE_NAME = "gs_access"
CSRF_COOKIE_NAME = "gs_csrf"
COOKIE_MAX_AGE = settings.access_token_expire_minutes * 60
VERIFY_PURPOSE = "verify_email"
RESET_PURPOSE = "reset_password"


def set_auth_cookie(response: Response, user: User) -> None:
    response.set_cookie(
        key=COOKIE_NAME,
        value=create_access_token(str(user.id), user.auth_version),
        max_age=COOKIE_MAX_AGE,
        httponly=True,
        secure=settings.cookie_secure,
        samesite="lax",
        path="/api",
    )


def issue_action_token(db: Session, user: User, purpose: str) -> str:
    previous = db.scalars(
        select(EmailActionToken).where(
            EmailActionToken.user_id == user.id,
            EmailActionToken.purpose == purpose,
            EmailActionToken.used_at.is_(None),
        )
    ).all()
    now = datetime.now(timezone.utc)
    for item in previous:
        item.used_at = now
    raw_token = secrets.token_urlsafe(32)
    db.add(
        EmailActionToken(
            user_id=user.id,
            token_hash=hashlib.sha256(raw_token.encode("utf-8")).hexdigest(),
            purpose=purpose,
            expires_at=datetime.now(timezone.utc) + timedelta(minutes=settings.email_token_expire_minutes),
        )
    )
    return raw_token


def send_action_email(user: User, raw_token: str, purpose: str) -> None:
    encoded = quote(raw_token, safe="")
    if purpose == VERIFY_PURPOSE:
        link = f"{settings.app_base_url.rstrip('/')}/#verify={encoded}"
        subject = "Verify your GymSense AI email"
        heading = "Verify your email"
        message = "Confirm your email address to activate your GymSense AI account."
        action = "Verify email"
    else:
        link = f"{settings.app_base_url.rstrip('/')}/#reset={encoded}"
        subject = "Reset your GymSense AI password"
        heading = "Reset your password"
        message = "Use this one-time link to choose a new GymSense AI password."
        action = "Reset password"

    html = (
        "<div style='font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#20251d'>"
        f"<h1>{heading}</h1><p>Hello {escape(user.full_name)},</p>"
        f"<p>{message}</p><p><a href='{escape(link, quote=True)}'>{action}</a></p>"
        f"<p>This link expires in {settings.email_token_expire_minutes} minutes and can only be used once.</p>"
        "<p>If you did not request this, you can ignore this email.</p></div>"
    )
    send_transactional_email(
        user.email,
        subject,
        html,
        f"{purpose}:{hashlib.sha256(raw_token.encode('utf-8')).hexdigest()}",
    )


def find_valid_token(db: Session, raw_token: str, purpose: str) -> EmailActionToken | None:
    digest = hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
    now = datetime.now(timezone.utc)
    return db.scalar(
        select(EmailActionToken).where(
            EmailActionToken.token_hash == digest,
            EmailActionToken.purpose == purpose,
            EmailActionToken.used_at.is_(None),
            EmailActionToken.expires_at > now,
        )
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
        samesite="lax",
        path="/api",
    )
    return {"csrf_token": token}


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/hour")
def register(request: Request, payload: RegisterRequest, response: Response, db: Session = Depends(get_db)):
    if not settings.email_auth_enabled:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="New registrations are temporarily paused while email verification is being configured.",
        )
    normalized_email = str(payload.email).lower()
    existing_user = db.scalar(select(User).where(User.email == normalized_email))
    if existing_user:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    full_name = payload.full_name.strip()
    if len(full_name) < 2:
        raise HTTPException(status_code=422, detail="Please provide your full name.")

    user = User(
        full_name=full_name,
        email=normalized_email,
        password_hash=hash_password(payload.password),
        email_verified=False,
    )
    db.add(user)
    db.flush()
    raw_token = issue_action_token(db, user, VERIFY_PURPOSE)
    db.commit()
    db.refresh(user)
    try:
        send_action_email(user, raw_token, VERIFY_PURPOSE)
    except EmailDeliveryError as exc:
        raise HTTPException(
            status_code=503,
            detail="Your account was created, but the verification email could not be sent. Try Resend verification.",
        ) from exc
    return AuthResponse(user=UserResponse.model_validate(user))


@router.post("/login", response_model=AuthResponse)
@limiter.limit("10/minute")
def login(request: Request, payload: LoginRequest, response: Response, db: Session = Depends(get_db)):
    normalized_email = str(payload.email).lower()
    user = db.scalar(select(User).where(User.email == normalized_email))
    if user is None or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Email or password is incorrect.")
    if not user.email_verified:
        raise HTTPException(status_code=403, detail="Verify your email before signing in.")
    set_auth_cookie(response, user)
    return AuthResponse(user=UserResponse.model_validate(user))


@router.post("/verify-email")
@limiter.limit("10/minute")
def verify_email(request: Request, payload: TokenRequest, response: Response, db: Session = Depends(get_db)):
    action = find_valid_token(db, payload.token, VERIFY_PURPOSE)
    if action is None:
        raise HTTPException(status_code=400, detail="This verification link is invalid or expired.")
    user = db.get(User, action.user_id)
    if user is None:
        raise HTTPException(status_code=400, detail="This verification link is invalid or expired.")
    user.email_verified = True
    action.used_at = datetime.now(timezone.utc)
    db.commit()
    return {"status": "verified"}


@router.post("/resend-verification", status_code=status.HTTP_202_ACCEPTED)
@limiter.limit("5/hour")
def resend_verification(request: Request, payload: EmailRequest, response: Response, db: Session = Depends(get_db)):
    if not settings.email_auth_enabled:
        return {"status": "If the account needs verification, an email will be sent."}
    user = db.scalar(select(User).where(User.email == str(payload.email).lower()))
    if user is not None and not user.email_verified:
        raw_token = issue_action_token(db, user, VERIFY_PURPOSE)
        db.commit()
        try:
            send_action_email(user, raw_token, VERIFY_PURPOSE)
        except EmailDeliveryError:
            pass
    return {"status": "If the account needs verification, an email will be sent."}


@router.post("/forgot-password", status_code=status.HTTP_202_ACCEPTED)
@limiter.limit("5/hour")
def forgot_password(request: Request, payload: EmailRequest, response: Response, db: Session = Depends(get_db)):
    if not settings.email_auth_enabled:
        return {"status": "If the account exists, a password reset email will be sent."}
    user = db.scalar(select(User).where(User.email == str(payload.email).lower()))
    if user is not None:
        raw_token = issue_action_token(db, user, RESET_PURPOSE)
        db.commit()
        try:
            send_action_email(user, raw_token, RESET_PURPOSE)
        except EmailDeliveryError:
            # Keep the response identical for existing and unknown addresses.
            pass
    return {"status": "If the account exists, a password reset email will be sent."}


@router.post("/reset-password")
@limiter.limit("10/hour")
def reset_password(request: Request, payload: PasswordResetRequest, response: Response, db: Session = Depends(get_db)):
    action = find_valid_token(db, payload.token, RESET_PURPOSE)
    if action is None:
        raise HTTPException(status_code=400, detail="This password reset link is invalid or expired.")
    user = db.get(User, action.user_id)
    if user is None:
        raise HTTPException(status_code=400, detail="This password reset link is invalid or expired.")
    user.password_hash = hash_password(payload.password)
    user.auth_version += 1
    action.used_at = datetime.now(timezone.utc)
    db.commit()
    return {"status": "password_updated"}


@router.post("/logout")
def logout(response: Response):
    response.delete_cookie(COOKIE_NAME, path="/api", secure=settings.cookie_secure, httponly=True, samesite="lax")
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
    result.delete_cookie(COOKIE_NAME, path="/api", secure=settings.cookie_secure, httponly=True, samesite="lax")
    result.delete_cookie(CSRF_COOKIE_NAME, path="/api", secure=settings.cookie_secure, samesite="lax")
    return result


@router.get("/me", response_model=UserResponse)
def get_me(current_user: User = Depends(get_current_user)):
    return current_user
