# app/api/payments.py
from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.session import get_session
from app.db.models import Appointment, AppointmentStatus, Payment, PaymentStatus

router = APIRouter(prefix="/payments", tags=["payments"])


class PaymentIn(BaseModel):
    amount_cents: Optional[int] = Field(None, ge=1)
    transaction_ref: Optional[str] = None


class PaymentOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    appointment_id: int
    amount_cents: int
    status: str


@router.post("/{appointment_id}/pay", response_model=PaymentOut, status_code=status.HTTP_201_CREATED)
async def pay_for_appointment(
    appointment_id: int,
    payload: PaymentIn,
    session: Annotated[AsyncSession, Depends(get_session)],
):
    appt = await session.get(Appointment, appointment_id)
    if not appt:
        raise HTTPException(status_code=404, detail="Приём не найден")
    if appt.status == AppointmentStatus.CANCELLED:
        raise HTTPException(status_code=409, detail="Отменённый приём нельзя оплатить")

    expected = int(appt.price_cents or 0)
    if expected <= 0:
        raise HTTPException(status_code=400, detail="Для приёма не задана цена")

    amount = expected if payload.amount_cents is None else int(payload.amount_cents)
    if amount != expected:
        raise HTTPException(
            status_code=400,
            detail=f"Сумма к оплате должна быть ровно {expected} коп. ( {expected/100:.2f} ₽ )",
        )

    res = await session.execute(select(Payment).where(Payment.appointment_id == appointment_id).limit(1))
    pay = res.scalars().first()

    now = datetime.now(timezone.utc)
    if pay is None:
        pay = Payment(
            appointment_id=appointment_id,
            amount_cents=expected,
            status=PaymentStatus.PAID,
            transaction_ref=payload.transaction_ref,
            paid_at=now,
        )
        session.add(pay)
    else:
        pay.amount_cents = expected
        pay.status = PaymentStatus.PAID
        pay.transaction_ref = payload.transaction_ref
        pay.paid_at = now

    await session.commit()
    await session.refresh(pay)

    return PaymentOut(
        id=pay.id,
        appointment_id=pay.appointment_id,
        amount_cents=pay.amount_cents,
        status=pay.status.value if isinstance(pay.status, PaymentStatus) else str(pay.status),
    )
