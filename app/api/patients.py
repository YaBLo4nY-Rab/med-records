# app/api/patients.py
from __future__ import annotations

from datetime import date
from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import get_current_user
from app.api.deps import require_roles
from app.db.session import get_session
from app.db.models import Patient, User, UserRole

router = APIRouter(prefix="/patients", tags=["patients"])

class PatientOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: Optional[int] = None
    full_name: str
    birth_date: date
    phone: Optional[str] = None
    policy_number: Optional[str] = None


class PatientUpsert(BaseModel):
    full_name: str = Field(..., min_length=1, max_length=255)
    birth_date: date
    phone: Optional[str] = Field(None, max_length=32)
    policy_number: Optional[str] = Field(None, max_length=64)

async def _get_patient_by_user(session: AsyncSession, user_id: int) -> Optional[Patient]:
    res = await session.execute(select(Patient).where(Patient.user_id == user_id))
    return res.scalar_one_or_none()


@router.get("/", response_model=List[PatientOut])
async def list_patients(
    _: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    session: Annotated[AsyncSession, Depends(get_session)],
):
    rows = (await session.execute(select(Patient).order_by(Patient.id.asc()))).scalars().all()
    return [PatientOut.model_validate(p) for p in rows]


@router.get("/me", response_model=PatientOut)
async def get_my_patient(
    current: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
):
    p = await _get_patient_by_user(session, current.id)
    if not p:
        raise HTTPException(status_code=404, detail="Профиль пациента ещё не заполнен")
    return PatientOut.model_validate(p)


@router.post("/me", response_model=PatientOut, status_code=status.HTTP_201_CREATED)
async def create_my_patient(
    payload: PatientUpsert,
    current: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
):
    if await _get_patient_by_user(session, current.id):
        raise HTTPException(status_code=409, detail="Профиль уже существует — используйте PUT /patients/me")

    p = Patient(
        user_id=current.id,
        full_name=payload.full_name,
        birth_date=payload.birth_date,
        phone=payload.phone,
        policy_number=payload.policy_number,
    )
    session.add(p)
    await session.commit()
    await session.refresh(p)
    return PatientOut.model_validate(p)


@router.put("/me", response_model=PatientOut)
async def update_my_patient(
    payload: PatientUpsert,
    current: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
):
    p = await _get_patient_by_user(session, current.id)
    if not p:
        p = Patient(
            user_id=current.id,
            full_name=payload.full_name,
            birth_date=payload.birth_date,
            phone=payload.phone,
            policy_number=payload.policy_number,
        )
        session.add(p)
    else:
        p.full_name = payload.full_name
        p.birth_date = payload.birth_date
        p.phone = payload.phone
        p.policy_number = payload.policy_number

    await session.commit()
    await session.refresh(p)
    return PatientOut.model_validate(p)


@router.get("/{patient_id}", response_model=PatientOut)
async def get_patient_by_id(
    patient_id: int,
    _: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    session: Annotated[AsyncSession, Depends(get_session)],
):
    p = await session.get(Patient, patient_id)
    if not p:
        raise HTTPException(status_code=404, detail="Пациент не найден")
    return PatientOut.model_validate(p)
