# app/api/medcards.py
from __future__ import annotations

from datetime import datetime, timezone
from typing import Annotated, Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status, Query, Body
from pydantic import BaseModel, Field, ConfigDict
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.auth import get_current_user
from app.api.deps import require_roles
from app.db.models import User, UserRole, Patient
from app.db.session import get_session
from app.nosql.mongo import get_collection

router = APIRouter(prefix="/medcards", tags=["medcards"])

class MedcardDoc(BaseModel):
    model_config = ConfigDict(extra="ignore")
    user_id: int
    patient_id: Optional[int] = None
    data: Dict[str, Any] = Field(default_factory=dict)
    updated_at: Optional[datetime] = None


class MedcardUpsert(BaseModel):
    data: Optional[Dict[str, Any]] = None
    text: Optional[str] = None

async def _ensure_patient(session: AsyncSession, user_id: int) -> Optional[int]:
    res = await session.execute(select(Patient).where(Patient.user_id == user_id))
    p = res.scalar_one_or_none()
    return p.id if p else None


def _from_upsert(payload: MedcardUpsert) -> Dict[str, Any]:
    if payload.data is not None:
        return payload.data
    if payload.text is not None:
        raw = payload.text.strip()
        if "\n" in raw:
            return {"notes": [line for line in raw.splitlines()]}
        return {"notes": raw}
    return {}


def _strip_id(doc: Dict[str, Any]) -> Dict[str, Any]:
    d = dict(doc)
    d.pop("_id", None)
    return d

@router.get("/me", response_model=MedcardDoc)
async def get_my_medcard(
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
):
    col = await get_collection("medcards")
    doc = await col.find_one({"user_id": user.id})
    if not doc:
        pid = await _ensure_patient(session, user.id)
        now = datetime.now(timezone.utc)
        new_doc = {"user_id": user.id, "patient_id": pid, "data": {}, "updated_at": now}
        await col.insert_one(new_doc)
        doc = new_doc
    return _strip_id(doc)


@router.put("/me", response_model=MedcardDoc)
async def put_my_medcard(
    payload: MedcardUpsert,
    user: Annotated[User, Depends(get_current_user)],
    session: Annotated[AsyncSession, Depends(get_session)],
):
    col = await get_collection("medcards")
    now = datetime.now(timezone.utc)
    pid = await _ensure_patient(session, user.id)
    to_set = {"data": _from_upsert(payload), "patient_id": pid, "updated_at": now}
    await col.update_one({"user_id": user.id}, {"$set": to_set}, upsert=True)
    doc = await col.find_one({"user_id": user.id})
    return _strip_id(doc or {})

@router.get("/", response_model=List[MedcardDoc])
async def list_medcards_admin(
    _: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    limit: int = Query(200, ge=1, le=1000),
    offset: int = Query(0, ge=0),
):
    col = await get_collection("medcards")
    cursor = col.find({}, projection={"_id": 0}).skip(offset).limit(limit).sort("updated_at", -1)
    return [doc async for doc in cursor]


@router.get("/{user_id}", response_model=MedcardDoc)
async def get_medcard_admin(
    user_id: int,
    _: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
):
    col = await get_collection("medcards")
    doc = await col.find_one({"user_id": user_id})
    if not doc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Медкарта не найдена")
    return _strip_id(doc)


@router.put("/{user_id}", response_model=MedcardDoc)
async def put_medcard_admin(
    user_id: int,
    payload: MedcardUpsert,
    _: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    session: Annotated[AsyncSession, Depends(get_session)],
):
    col = await get_collection("medcards")
    pid = await _ensure_patient(session, user_id)
    now = datetime.now(timezone.utc)
    to_set = {"data": _from_upsert(payload), "patient_id": pid, "updated_at": now}
    await col.update_one({"user_id": user_id}, {"$set": to_set}, upsert=True)
    doc = await col.find_one({"user_id": user_id})
    return _strip_id(doc or {})


@router.put("/{user_id}/text", response_model=MedcardDoc)
async def put_medcard_admin_text(
    user_id: int,
    text: str = Body(..., embed=True, description="Свободный текст"),
    _: Annotated[User, Depends(require_roles(UserRole.ADMIN))] = None,
    session: Annotated[AsyncSession, Depends(get_session)] = None,
):
    return await put_medcard_admin(user_id, MedcardUpsert(text=text), _, session)
