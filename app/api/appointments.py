# app/api/appointments.py
from __future__ import annotations

from datetime import datetime, timedelta, timezone, date, time as dtime
from typing import Annotated, Optional, List

from fastapi import APIRouter, Depends, HTTPException, Query, status, Body
from pydantic import BaseModel, Field, field_validator, ConfigDict, AliasChoices
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.exc import IntegrityError

from app.db.session import get_session
from app.db.models import (
    Appointment,
    AppointmentStatus,
    Doctor,
    Patient,
    Payment,
    User,
)
from app.api.auth import get_current_user
from app.services.cache import delete_pattern

router = APIRouter(prefix="/appointments", tags=["appointments"])

DEFAULT_APPOINTMENT_PRICE_CENTS = 200_000

async def _doctor_exists(session: AsyncSession, doctor_id: int) -> bool:
    q = select(Doctor.id).where(Doctor.id == doctor_id).limit(1)
    return (await session.execute(q)).scalar_one_or_none() is not None


async def _patient_exists(session: AsyncSession, patient_id: int) -> bool:
    q = select(Patient.id).where(Patient.id == patient_id).limit(1)
    return (await session.execute(q)).scalar_one_or_none() is not None


async def _patient_id_by_user(session: AsyncSession, user_id: int) -> Optional[int]:
    q = select(Patient.id).where(Patient.user_id == user_id).limit(1)
    return (await session.execute(q)).scalar_one_or_none()


async def _has_overlap(session: AsyncSession, doctor_id: int, patient_id: int, start: datetime, end: datetime) -> None:

    q1 = select(Appointment.id).where(
        Appointment.doctor_id == doctor_id,
        Appointment.starts_at < end,
        Appointment.ends_at > start,
        Appointment.status != AppointmentStatus.CANCELLED,
    ).limit(1)
    if (await session.execute(q1)).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="У врача в это время уже есть приём")

    q2 = select(Appointment.id).where(
        Appointment.patient_id == patient_id,
        Appointment.starts_at < end,
        Appointment.ends_at > start,
        Appointment.status != AppointmentStatus.CANCELLED,
    ).limit(1)
    if (await session.execute(q2)).scalar_one_or_none():
        raise HTTPException(status_code=409, detail="У пациента в это время уже есть приём")

class AppointmentCreate(BaseModel):

    patient_id: Optional[int] = Field(
        None, ge=1, validation_alias=AliasChoices("patient_id", "patientId")
    )
    doctor_id: int = Field(
        ..., ge=1, validation_alias=AliasChoices("doctor_id", "doctorId")
    )

    starts_at: Optional[datetime] = Field(
        None, validation_alias=AliasChoices("starts_at", "start_time", "startTime")
    )
    ends_at: Optional[datetime] = Field(
        None, validation_alias=AliasChoices("ends_at", "end_time", "endTime")
    )

    date: Optional[date] = None
    time: Optional[dtime] = None
    duration_minutes: Optional[int] = Field(
        None, ge=1, le=480, validation_alias=AliasChoices("duration_minutes", "duration")
    )

    price_cents: int = Field(0, ge=0)

    @field_validator("starts_at", mode="before")
    @classmethod
    def _norm_dt(cls, v):
        if v is None:
            return None
        if isinstance(v, str):
            dt = datetime.fromisoformat(v.replace("Z", "+00:00"))
        elif isinstance(v, datetime):
            dt = v
        else:
            raise ValueError("starts_at must be ISO datetime")
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt

    @field_validator("ends_at", mode="before")
    @classmethod
    def _norm_dt_end(cls, v):
        if v is None:
            return None
        if isinstance(v, str):
            dt = datetime.fromisoformat(v.replace("Z", "+00:00"))
        elif isinstance(v, datetime):
            dt = v
        else:
            raise ValueError("ends_at must be ISO datetime")
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt


class AppointmentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    patient_id: int
    doctor_id: int
    starts_at: datetime
    ends_at: datetime
    status: str
    price_cents: int
    payment_status: str | None = None
    amount_paid_cents: int | None = None
    payment_label: str | None = None

@router.post("/", response_model=AppointmentOut, status_code=status.HTTP_201_CREATED)
async def create_appointment(
    payload: AppointmentCreate,
    session: Annotated[AsyncSession, Depends(get_session)],
    current_user: Annotated[User | None, Depends(get_current_user)] = None,
):
    patient_id = payload.patient_id
    if patient_id is None:
        if current_user is None:
            raise HTTPException(status_code=401, detail="Требуется авторизация")
        patient_id = await _patient_id_by_user(session, current_user.id)
        if not patient_id:
            raise HTTPException(status_code=404, detail="Сначала заполните профиль пациента")

    if not await _doctor_exists(session, payload.doctor_id):
        raise HTTPException(status_code=404, detail="Врач не найден")
    if not await _patient_exists(session, patient_id):
        raise HTTPException(status_code=404, detail="Пациент не найден")

    if payload.starts_at is not None:
        start = payload.starts_at.astimezone(timezone.utc)
    else:
        if payload.date is None or payload.time is None:
            raise HTTPException(status_code=422, detail="Нужно передать starts_at или (date + time)")
        start = datetime(
            payload.date.year, payload.date.month, payload.date.day,
            payload.time.hour, payload.time.minute, tzinfo=timezone.utc
        )

    if payload.ends_at is not None:
        end = payload.ends_at.astimezone(timezone.utc)
    else:
        end = start + timedelta(minutes=payload.duration_minutes or 30)

    if end <= start:
        raise HTTPException(status_code=400, detail="Время окончания должно быть позже начала")

    await _has_overlap(session, payload.doctor_id, patient_id, start, end)

    price = payload.price_cents if payload.price_cents and payload.price_cents > 0 else DEFAULT_APPOINTMENT_PRICE_CENTS

    try:
        appt = Appointment(
            patient_id=patient_id,
            doctor_id=payload.doctor_id,
            starts_at=start,
            ends_at=end,
            price_cents=price,
            status=AppointmentStatus.BOOKED,
        )
        session.add(appt)
        await session.flush()
        await session.commit()
    except IntegrityError:
        await session.rollback()
        raise HTTPException(status_code=409, detail="Слот уже занят, выберите другое время")

    try:
        await delete_pattern(f"sched:{payload.doctor_id}:{start.date().isoformat()}")
    except Exception:
        pass

    return AppointmentOut(
        id=appt.id,
        patient_id=appt.patient_id,
        doctor_id=appt.doctor_id,
        starts_at=appt.starts_at,
        ends_at=appt.ends_at,
        status=appt.status.value if isinstance(appt.status, AppointmentStatus) else str(appt.status),
        price_cents=appt.price_cents,
        payment_status=None,
        amount_paid_cents=0,
        payment_label="не оплачено",
    )

@router.get("/", response_model=List[AppointmentOut])
async def list_appointments(
    patient_id: Optional[int] = None,
    doctor_id: Optional[int] = None,
    session: Annotated[AsyncSession, Depends(get_session)] = None,
):
    q = select(Appointment)
    if patient_id:
        q = q.where(Appointment.patient_id == patient_id)
    if doctor_id:
        q = q.where(Appointment.doctor_id == doctor_id)
    q = q.order_by(Appointment.starts_at.asc())
    appts = (await session.execute(q)).scalars().all()

    ids = [a.id for a in appts]
    pay_map: dict[int, Payment] = {}
    if ids:
        rows = await session.execute(select(Payment).where(Payment.appointment_id.in_(ids)))
        for p in rows.scalars().all():
            pay_map[int(p.appointment_id)] = p

    out: List[AppointmentOut] = []
    for a in appts:
        pay = pay_map.get(a.id)
        paid = int(pay.amount_cents) if pay else 0
        price = int(a.price_cents or 0)
        if paid <= 0:
            label = "не оплачено"
            pstatus = None
        elif paid < price:
            label = "оплачено частично"
            pstatus = "PENDING"
        else:
            label = "оплачено"
            pstatus = "PAID"

        out.append(AppointmentOut(
            id=a.id,
            patient_id=a.patient_id,
            doctor_id=a.doctor_id,
            starts_at=a.starts_at,
            ends_at=a.ends_at,
            status=a.status.value if isinstance(a.status, AppointmentStatus) else str(a.status),
            price_cents=price,
            payment_status=pstatus,
            amount_paid_cents=paid,
            payment_label=label,
        ))
    return out

@router.delete("/{appointment_id}", status_code=status.HTTP_204_NO_CONTENT)
async def cancel_appointment(appointment_id: int, session: Annotated[AsyncSession, Depends(get_session)]):
    appt = (await session.execute(select(Appointment).where(Appointment.id == appointment_id))).scalar_one_or_none()
    if not appt:
        raise HTTPException(status_code=404, detail="Приём не найден")
    if appt.status == AppointmentStatus.CANCELLED:
        return

    appt.status = AppointmentStatus.CANCELLED
    await session.commit()

    try:
        await delete_pattern(f"sched:{appt.doctor_id}:{appt.starts_at.date().isoformat()}")
    except Exception:
        pass
