from __future__ import annotations

import re
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer, OAuth2PasswordRequestForm
from pydantic import BaseModel, EmailStr, Field, field_validator
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.db.models import User, UserRole
from app.core.security import (
    verify_password,
    hash_password,
    create_access_token,
    decode_token,
)

router = APIRouter(prefix="/auth", tags=["auth"])

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/token")


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    id: int
    email: EmailStr
    role: UserRole


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8, description="Минимум 8 символов")
    full_name: Optional[str] = Field(default=None, min_length=1, max_length=255)

    @field_validator("password")
    @classmethod
    def strong(cls, v: str) -> str:
        if not re.search(r"[A-Za-z]", v) or not re.search(r"\d", v):
            raise ValueError("Пароль должен содержать хотя бы одну букву и одну цифру")
        return v


class RegisterOut(BaseModel):
    user: UserOut
    token: Token


async def _get_user_by_email(session: AsyncSession, email: str) -> Optional[User]:
    res = await session.execute(select(User).where(User.email == email))
    return res.scalar_one_or_none()


async def _authenticate(session: AsyncSession, email: str, password: str) -> Optional[User]:
    user = await _get_user_by_email(session, email)
    if not user:
        return None
    if not verify_password(password, user.password_hash):
        return None
    return user


@router.post("/register", response_model=RegisterOut, status_code=status.HTTP_201_CREATED)
async def register(
    payload: RegisterIn,
    session: Annotated[AsyncSession, Depends(get_session)],
):
    email = payload.email.lower().strip()
    if await _get_user_by_email(session, email):
        raise HTTPException(status_code=400, detail="Пользователь с таким email уже существует")

    user = User(
        email=email,
        password_hash=hash_password(payload.password),
        role=UserRole.PATIENT,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)

    token = create_access_token(data={"sub": str(user.id), "email": user.email, "role": user.role.value})
    return RegisterOut(user=UserOut(id=user.id, email=user.email, role=user.role), token=Token(access_token=token))


@router.post("/token", response_model=Token)
async def login_for_access_token(
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
    session: Annotated[AsyncSession, Depends(get_session)],
):

    email = form_data.username.lower().strip()
    user = await _authenticate(session, email=email, password=form_data.password)
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Неверный email или пароль",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = create_access_token(data={"sub": str(user.id), "email": user.email, "role": user.role.value})
    return Token(access_token=token)

async def get_current_user(
    token: Annotated[str, Depends(oauth2_scheme)],
    session: Annotated[AsyncSession, Depends(get_session)],
) -> User:
    payload = decode_token(token)
    if not payload or "sub" not in payload:
        raise HTTPException(status_code=401, detail="Недействительный токен", headers={"WWW-Authenticate": "Bearer"})
    user_id = int(payload["sub"])
    res = await session.execute(select(User).where(User.id == user_id))
    user = res.scalar_one_or_none()
    if not user:
        raise HTTPException(status_code=401, detail="Пользователь не найден", headers={"WWW-Authenticate": "Bearer"})
    return user


@router.get("/me", response_model=UserOut)
async def read_me(current_user: Annotated[User, Depends(get_current_user)]):
    return UserOut(id=current_user.id, email=current_user.email, role=current_user.role)
