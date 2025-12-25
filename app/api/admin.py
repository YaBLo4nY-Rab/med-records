# app/api/admin.py
from __future__ import annotations

from typing import Annotated

from fastapi import APIRouter, Depends
from pydantic import BaseModel
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import require_roles
from app.db.models import UserRole, Patient, Doctor, Appointment
from app.db.session import get_session
from app.db.models import User

router = APIRouter(prefix="/admin", tags=["admin"])


class AdminMetrics(BaseModel):
    patients: int
    doctors: int
    appointments: int


@router.get("/metrics", response_model=AdminMetrics)
async def get_metrics(
    _: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    session: Annotated[AsyncSession, Depends(get_session)],
):
    pats = (await session.execute(select(func.count()).select_from(Patient))).scalar_one()
    docs = (await session.execute(select(func.count()).select_from(Doctor))).scalar_one()
    apps = (await session.execute(select(func.count()).select_from(Appointment))).scalar_one()
    return AdminMetrics(patients=pats, doctors=docs, appointments=apps)
