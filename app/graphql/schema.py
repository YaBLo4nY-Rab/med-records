from __future__ import annotations

from typing import List, Optional, Set, Annotated
from enum import Enum
import re
import inspect

import strawberry
from strawberry import argument, UNSET, UNSET as UNSET_VALUE
from strawberry.types import Info

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db.models import Patient, Appointment, Doctor
from app.nosql.mongo import charts_collection, get_collection

@strawberry.type
class DoctorType:
    id: int
    fullName: str
    specialty: str
    room: Optional[str]


@strawberry.type
class PatientType:
    id: int
    fullName: str


def _doctor_to_gql(d: Doctor) -> DoctorType:
    return DoctorType(
        id=d.id,
        fullName=d.full_name,
        specialty=d.specialty,
        room=d.room,
    )


def _patient_to_gql(p: Patient) -> PatientType:
    return PatientType(
        id=p.id,
        fullName=p.full_name,
    )


@strawberry.enum
class PatientOrder(Enum):
    ID_ASC = "ID_ASC"
    ID_DESC = "ID_DESC"
    NAME_ASC = "NAME_ASC"
    NAME_DESC = "NAME_DESC"


@strawberry.type
class PatientConnection:
    total: int
    items: List[PatientType]
    limit: Optional[int] = None
    offset: Optional[int] = None


def _apply_sql_order(stmt, order: Optional[PatientOrder]):
    if order == PatientOrder.ID_ASC:
        return stmt.order_by(Patient.id.asc())
    if order == PatientOrder.ID_DESC:
        return stmt.order_by(Patient.id.desc())
    if order == PatientOrder.NAME_ASC:
        return stmt.order_by(Patient.full_name.asc())
    if order == PatientOrder.NAME_DESC:
        return stmt.order_by(Patient.full_name.desc())
    return stmt.order_by(Patient.id.asc())

@strawberry.type
class Query:

    @strawberry.field
    async def doctor(self, info: Info, id: int) -> Optional[DoctorType]:
        session: AsyncSession = info.context["session"]
        d = await session.get(Doctor, id)
        return _doctor_to_gql(d) if d else None

    @strawberry.field
    async def patients(
        self,
        info: Info,

        diagnoses: Optional[List[str]] = None,
        doctorId: Optional[int] = None,
        orderBy: Optional[PatientOrder] = PatientOrder.ID_ASC,
        limit: Optional[int] = 50,
        offset: Optional[int] = 0,

        doctor_id: Annotated[Optional[int], argument(name="doctor_id")] = UNSET_VALUE,
        order_by: Annotated[Optional[PatientOrder], argument(name="order_by")] = UNSET_VALUE,
    ) -> PatientConnection:

        session: AsyncSession = info.context["session"]

        base_stmt = select(Patient)
        if doctorId is not None and doctorId is not UNSET:
            base_stmt = base_stmt.where(Patient.doctor_id == doctorId)
        if doctor_id is not UNSET_VALUE and doctor_id is not None:
            base_stmt = base_stmt.where(Patient.doctor_id == doctor_id)

        res = await session.execute(base_stmt)
        sql_patients: List[Patient] = list(res.scalars().all())

        if not diagnoses:
            total = len(sql_patients)
            ids = [p.id for p in sql_patients] or [-1]
            stmt = select(Patient).where(Patient.id.in_(ids))
            stmt = _apply_sql_order(stmt, orderBy)
            if offset:
                stmt = stmt.offset(offset)
            if limit:
                stmt = stmt.limit(limit)
            page_res = await session.execute(stmt)
            page = [_patient_to_gql(p) for p in page_res.scalars().all()]
            return PatientConnection(total=total, items=page, limit=limit, offset=offset)

        allowed_ids: Set[int] = {p.id for p in sql_patients} if sql_patients else set()
        no_sql_limit = not allowed_ids

        diags = [d.strip() for d in diagnoses if d and d.strip()]
        if not diags:
            return PatientConnection(total=0, items=[], limit=limit, offset=offset)

        or_filters_charts = []
        or_filters_medcards = []
        for d in diags:
            pat = f"^{re.escape(d)}$"
            or_filters_charts.append({"records.diagnosis": {"$regex": pat, "$options": "i"}})
            or_filters_medcards.append({"data.diagnoses": {"$regex": pat, "$options": "i"}})

        _charts = charts_collection()
        charts_col = await _charts if inspect.isawaitable(_charts) else _charts
        matched_ids: Set[int] = set()
        async for doc in charts_col.find({"$or": or_filters_charts}, {"patient_id": 1}):
            pid = doc.get("patient_id")
            if isinstance(pid, int):
                matched_ids.add(pid)

        _med = get_collection("medcards")
        med_col = await _med if inspect.isawaitable(_med) else _med
        async for doc in med_col.find({"$or": or_filters_medcards}, {"patient_id": 1}):
            pid = doc.get("patient_id")
            if isinstance(pid, int):
                matched_ids.add(pid)

        final_ids: Set[int] = matched_ids if no_sql_limit else (matched_ids & allowed_ids)
        if not final_ids:
            return PatientConnection(total=0, items=[], limit=limit, offset=offset)

        filtered_stmt = select(Patient).where(Patient.id.in_(list(final_ids)))
        filtered_stmt = _apply_sql_order(filtered_stmt, orderBy)
        total = len(final_ids)
        if offset:
            filtered_stmt = filtered_stmt.offset(offset)
        if limit:
            filtered_stmt = filtered_stmt.limit(limit)

        result3 = await session.execute(filtered_stmt)
        page = [_patient_to_gql(p) for p in result3.scalars().all()]
        return PatientConnection(total=total, items=page, limit=limit, offset=offset)


schema = strawberry.Schema(Query)
