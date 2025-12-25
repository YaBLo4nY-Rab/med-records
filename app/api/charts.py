# app/api/charts.py
from __future__ import annotations

from datetime import datetime, timezone
from typing import Optional, List, Annotated

from fastapi import APIRouter, Depends, HTTPException, Body, status
from pydantic import BaseModel, Field, ConfigDict

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import get_current_user
from app.api.deps import require_roles
from app.db.models import User, UserRole, Patient
from app.db.session import get_session
from app.nosql.mongo import charts_collection

router = APIRouter(prefix="/charts", tags=["charts"])

class ChartEntry(BaseModel):
    date: datetime = Field(default_factory=lambda: datetime.now(timezone.utc))
    diagnosis: Optional[str] = None
    notes: Optional[str] = None
    doctor_id: Optional[int] = None


class ChartDoc(BaseModel):
    model_config = ConfigDict(extra="ignore")
    patient_id: int
    records: List[ChartEntry] = Field(default_factory=list)


class ChartSummary(BaseModel):
    patient_id: int
    records_count: int
    last_date: Optional[datetime] = None

async def _patient_id_by_user(session: AsyncSession, user_id: int) -> Optional[int]:
    res = await session.execute(select(Patient.id).where(Patient.user_id == user_id).limit(1))
    return res.scalar_one_or_none()

@router.get("/me", response_model=ChartDoc)
async def get_my_chart(
    current: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
):
    col = await charts_collection()
    pid = await _patient_id_by_user(session, current.id)
    if pid is None:
        return ChartDoc(patient_id=0, records=[])

    doc = await col.find_one({"patient_id": pid})

    if not doc:
        legacy = await col.find_one({"patient_id": current.id})
        if legacy:
            await col.update_one(
                {"_id": legacy["_id"]},
                {"$set": {"patient_id": pid, "user_id": current.id}},
            )
            doc = await col.find_one({"_id": legacy["_id"]})

    if not doc:
        return ChartDoc(patient_id=pid, records=[])

    recs = [ChartEntry(**r) for r in (doc.get("records") or [])]
    return ChartDoc(patient_id=int(doc["patient_id"]), records=recs)


@router.get("/{patient_id}", response_model=ChartDoc)
async def get_chart(patient_id: int, _: Annotated[User, Depends(get_current_user)]):
    col = await charts_collection()
    doc = await col.find_one({"patient_id": patient_id})
    if not doc:
        return ChartDoc(patient_id=patient_id, records=[])
    recs = [ChartEntry(**r) for r in (doc.get("records") or [])]
    return ChartDoc(patient_id=int(doc["patient_id"]), records=recs)


@router.post("/{patient_id}/entries", response_model=ChartDoc, status_code=status.HTTP_201_CREATED)
async def add_entry(
    patient_id: int,
    entry: ChartEntry = Body(...),
    _: Annotated[User, Depends(get_current_user)] = None,
):
    col = await charts_collection()
    now = entry.date or datetime.now(timezone.utc)
    to_push = {
        "date": now,
        "diagnosis": entry.diagnosis,
        "notes": entry.notes,
        "doctor_id": entry.doctor_id,
    }
    await col.update_one(
        {"patient_id": patient_id},
        {"$push": {"records": to_push}},
        upsert=True,
    )
    doc = await col.find_one({"patient_id": patient_id})
    recs = [ChartEntry(**r) for r in (doc.get("records") or [])]
    return ChartDoc(patient_id=int(doc["patient_id"]), records=recs)

@router.get("/", response_model=List[ChartSummary])
async def list_all_charts(
    _: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
):
    col = await charts_collection()
    out: List[ChartSummary] = []
    async for doc in col.find({}, projection={"patient_id": 1, "records": 1, "_id": 0}):
        recs = doc.get("records") or []
        last = None
        if recs:
            last = max((r.get("date") for r in recs if r.get("date") is not None), default=None)
        out.append(ChartSummary(
            patient_id=int(doc.get("patient_id", 0)),
            records_count=len(recs),
            last_date=last
        ))
    return out
