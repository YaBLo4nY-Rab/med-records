# app/graphql/router.py
from __future__ import annotations

from fastapi import Depends
from strawberry.fastapi import GraphQLRouter

from app.graphql.schema import schema
from app.db.session import get_session


async def context_getter(session=Depends(get_session)):

    return {"session": session}


graphql_app = GraphQLRouter(
    schema,
    context_getter=context_getter,

)
