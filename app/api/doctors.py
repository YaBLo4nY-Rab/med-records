# app/api/doctors.py
from __future__ import annotations

from datetime import date, datetime, time, timedelta, timezone
from typing import Annotated, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field, AliasChoices
from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.db.models import Doctor, Appointment, AppointmentStatus, User, UserRole
from app.api.deps import require_roles
from app.services.cache import get_json, set_json, schedule_key

router = APIRouter(prefix="/doctors", tags=["doctors"])


class DoctorCreate(BaseModel):
    full_name: str = Field(..., min_length=3)
    specialty: str = Field(..., min_length=2, validation_alias=AliasChoices("specialty", "specialization"))
    room: Optional[str] = Field(None, min_length=1)


class DoctorOut(BaseModel):
    id: int
    full_name: str
    specialty: str
    room: Optional[str] = None

    class Config:
        from_attributes = True


@router.post("/", response_model=DoctorOut, status_code=status.HTTP_201_CREATED)
async def create_doctor(
    data: DoctorCreate,
    session: Annotated[AsyncSession, Depends(get_session)],
    _: Annotated[User, Depends(require_roles(UserRole.ADMIN, UserRole.RECEPTIONIST))],
):
    doc = Doctor(full_name=data.full_name, specialty=data.specialty, room=data.room)
    session.add(doc)
    await session.commit()
    await session.refresh(doc)
    return DoctorOut.model_validate(doc)


@router.get("/", response_model=List[DoctorOut])
async def list_doctors(
    session: Annotated[AsyncSession, Depends(get_session)],
):
    res = await session.execute(select(Doctor).order_by(Doctor.id.asc()))
    return [DoctorOut.model_validate(x) for x in res.scalars().all()]


@router.get("/{doctor_id}/schedule")
async def get_schedule(
    doctor_id: int,
    date_q: date = Query(..., alias="date"),
    slot_minutes: int = Query(30, ge=5, le=240),
    session: Annotated[AsyncSession, Depends(get_session)] = None,
):
    key = schedule_key(doctor_id, date_q.isoformat())
    cached = await get_json(key)
    if cached:
        return cached

    work_start = time(9, 0)
    work_end = time(18, 0)
    slots = []
    start_dt = datetime(date_q.year, date_q.month, date_q.day, work_start.hour, work_start.minute, tzinfo=timezone.utc)
    end_dt = datetime(date_q.year, date_q.month, date_q.day, work_end.hour, work_end.minute, tzinfo=timezone.utc)

    cur = start_dt
    while cur < end_dt:
        next_ = cur + timedelta(minutes=slot_minutes)
        q = (
            select(Appointment.id)
            .where(
                Appointment.doctor_id == doctor_id,
                Appointment.starts_at < next_,
                Appointment.ends_at > cur,
                Appointment.status != AppointmentStatus.CANCELLED,
            )
            .limit(1)
        )
        busy = (await session.execute(q)).scalar_one_or_none() is not None
        slots.append({"start": cur.isoformat(), "end": next_.isoformat(), "free": (not busy)})
        cur = next_

    data = {
        "doctor_id": doctor_id,
        "date": date_q.isoformat(),
        "slot_minutes": slot_minutes,
        "slots": slots,
    }
    await set_json(key, data, ttl=60)
    return data
