# app/services/scheduling.py
from datetime import datetime, date, time, timedelta, timezone
from typing import Dict, Any, List

from sqlalchemy import select, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Appointment, AppointmentStatus
from app.services.cache import get_json, set_json, schedule_key

SLOT_MINUTES = 30
WORK_START = time(9, 0)
WORK_END = time(18, 0)
CACHE_TTL_SECONDS = 300


async def _occupied_intervals(session: AsyncSession, doctor_id: int, day: date) -> List[tuple[datetime, datetime]]:
    start = datetime(day.year, day.month, day.day, 0, 0, tzinfo=timezone.utc)
    end = start + timedelta(days=1)
    res = await session.execute(
        select(Appointment.starts_at, Appointment.ends_at).where(
            and_(
                Appointment.doctor_id == doctor_id,
                Appointment.starts_at >= start,
                Appointment.starts_at < end,
                Appointment.status.in_([
                    AppointmentStatus.BOOKED,
                    AppointmentStatus.CONFIRMED,
                    AppointmentStatus.DONE,
                ]),
            )
        )
    )
    return [(row[0], row[1]) for row in res.all()]


def _overlaps(s: datetime, e: datetime, intervals: List[tuple[datetime, datetime]]) -> bool:
    for a, b in intervals:
        if not (e <= a or s >= b):
            return True
    return False


async def get_schedule_for_day(session: AsyncSession, doctor_id: int, date_str: str) -> Dict[str, Any]:
    key = schedule_key(doctor_id, date_str)
    cached = await get_json(key)
    if cached:
        return cached

    d = date.fromisoformat(date_str)

    work_start_dt = datetime(d.year, d.month, d.day, WORK_START.hour, WORK_START.minute, tzinfo=timezone.utc)
    work_end_dt = datetime(d.year, d.month, d.day, WORK_END.hour, WORK_END.minute, tzinfo=timezone.utc)

    occupied = await _occupied_intervals(session, doctor_id, d)

    slots = []
    cur = work_start_dt
    step = timedelta(minutes=SLOT_MINUTES)
    while cur + step <= work_end_dt:
        s = cur
        e = cur + step
        slots.append({
            "start": s.isoformat().replace("+00:00", "Z"),
            "end": e.isoformat().replace("+00:00", "Z"),
            "free": not _overlaps(s, e, occupied),
        })
        cur = e

    payload = {"doctor_id": doctor_id, "date": date_str, "slot_minutes": SLOT_MINUTES, "slots": slots}
    await set_json(key, payload, ttl=CACHE_TTL_SECONDS)
    return payload
