# app/api/firebase_google.py
from __future__ import annotations

import re
import uuid
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.db.models import User, UserRole
from app.db.session import get_session
from app.core.security import create_access_token, hash_password

from google.oauth2 import id_token as google_id_token
from google.auth.transport.requests import Request as GoogleRequest

router = APIRouter(prefix="/auth", tags=["auth"])


class FirebaseTokenIn(BaseModel):
    id_token: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class FirebaseConfigOut(BaseModel):
    apiKey: str
    authDomain: str
    projectId: str
    storageBucket: str | None = None
    messagingSenderId: str | None = None
    appId: str
    measurementId: str | None = None


async def _get_user_by_email(session: AsyncSession, email: str) -> Optional[User]:
    res = await session.execute(select(User).where(User.email == email))
    return res.scalar_one_or_none()


@router.get("/firebase-config", response_model=FirebaseConfigOut)
async def get_firebase_config():
    if not (settings.FIREBASE_API_KEY and settings.FIREBASE_PROJECT_ID and settings.FIREBASE_APP_ID and settings.FIREBASE_AUTH_DOMAIN):
        raise HTTPException(status_code=500, detail="Firebase не настроен на сервере")

    return FirebaseConfigOut(
        apiKey=settings.FIREBASE_API_KEY,
        authDomain=settings.FIREBASE_AUTH_DOMAIN,
        projectId=settings.FIREBASE_PROJECT_ID,
        storageBucket=settings.FIREBASE_STORAGE_BUCKET or "",
        messagingSenderId=settings.FIREBASE_MESSAGING_SENDER_ID or "",
        appId=settings.FIREBASE_APP_ID,
        measurementId=settings.FIREBASE_MEASUREMENT_ID or "",
    )


@router.post("/firebase", response_model=TokenOut)
async def login_with_firebase(
    payload: FirebaseTokenIn,
    session: Annotated[AsyncSession, Depends(get_session)],
):
    raw = (payload.id_token or "").strip()
    if not raw or len(raw) < 20:
        raise HTTPException(status_code=400, detail="id_token отсутствует или некорректен")

    try:
        claims = google_id_token.verify_firebase_token(
            raw,
            GoogleRequest(),
            audience=settings.FIREBASE_PROJECT_ID or None,
        )
    except Exception:
        raise HTTPException(status_code=401, detail="Не удалось подтвердить Google ID токен")

    email = (claims.get("email") or "").lower().strip()
    if not email:
        raise HTTPException(status_code=400, detail="В токене отсутствует email")
    if not claims.get("email_verified", False):
        raise HTTPException(status_code=401, detail="Email в Google-аккаунте не подтверждён")
    if not re.match(r"[^@]+@[^@]+\.[^@]+", email):
        raise HTTPException(status_code=400, detail="Некорректный email")

    res = await session.execute(select(User).where(User.email == email))
    user = res.scalar_one_or_none()
    if user is None:
        user = User(
            email=email,
            password_hash=hash_password(f"firebase-{uuid.uuid4()}"),
            role=UserRole.PATIENT,
        )
        session.add(user)
        await session.commit()
        await session.refresh(user)

    token = create_access_token(
        data={"sub": str(user.id), "email": user.email, "role": user.role.value}
    )
    return TokenOut(access_token=token)
