"""Stella API — entitlement scan and pre-fill endpoints."""

from __future__ import annotations

from collections.abc import AsyncGenerator

import ai
from fastapi import APIRouter
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field

from app.agent.voca_agent import MODEL
from app.session_context import bind_request_context, reset_request_context
from app.stella.agent import stella_agent, stella_system_prompt

router = APIRouter(prefix="/api/stella", tags=["stella"])


class StellaRequest(BaseModel):
    model_config = {"extra": "ignore"}

    messages: list[ai.agents.ui.ai_sdk.UIMessage]
    session_id: str | None = Field(default=None)
    connection_id: str | None = Field(default=None)
    id: str | None = Field(default=None)


@router.post("/chat")
async def stella_chat(request: StellaRequest) -> StreamingResponse:
    session_id = request.session_id or request.id
    connection_id = request.connection_id or session_id
    messages, approvals = ai.agents.ui.ai_sdk.to_messages(request.messages)
    ai.agents.ui.ai_sdk.apply_approvals(approvals)

    full_messages = [
        ai.system_message(stella_system_prompt(connection_id)),
        *messages,
    ]
    chat_token, xero_token = bind_request_context(session_id, connection_id)

    async def stream_response() -> AsyncGenerator[str]:
        try:
            async with stella_agent.run(MODEL, full_messages) as result:

                async def process() -> AsyncGenerator[ai.events.AgentEvent]:
                    async for event in result:
                        if isinstance(event, ai.events.HookEvent) and event.hook.status == "pending":
                            ai.abort_pending_hook(event.hook)
                        yield event

                async for chunk in ai.agents.ui.ai_sdk.to_sse(process()):
                    yield chunk
        finally:
            reset_request_context(chat_token, xero_token)

    return StreamingResponse(
        stream_response(),
        headers=ai.agents.ui.ai_sdk.UI_MESSAGE_STREAM_HEADERS,
    )
