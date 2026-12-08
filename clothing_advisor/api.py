"""FastAPI 接口：/v1/chat 单轮对话，/v1/chat/resume 恢复澄清。"""

from __future__ import annotations

from typing import Any
from uuid import uuid4

from fastapi import FastAPI
from langchain_core.messages import HumanMessage
from langgraph.types import Command

from .config import RECURSION_LIMIT
from .graph import get_graph
from .schemas import ChatRequest, ChatResponse, Citation, ResumeRequest

app = FastAPI(title="服装顾问系统", version="0.1.0")


def _config(thread_id: str) -> dict[str, Any]:
    return {
        "configurable": {"thread_id": thread_id},
        "recursion_limit": RECURSION_LIMIT,
    }


def _citations(items: list[Any] | None) -> list[Citation]:
    return [item if isinstance(item, Citation) else Citation.model_validate(item) for item in items or []]


def _to_response(thread_id: str, result: dict[str, Any]) -> ChatResponse:
    interrupts = result.get("__interrupt__") or []
    if interrupts:
        payload = interrupts[0].value if hasattr(interrupts[0], "value") else {}
        return ChatResponse(
            thread_id=thread_id,
            status="need_input",
            question=payload.get("question") if isinstance(payload, dict) else str(payload),
            citations=_citations(result.get("citations")),
            evidence=result.get("evidence") or {},
            errors=result.get("errors") or [],
        )

    intent = result.get("intent")
    status = "handoff" if intent and getattr(intent, "next_action", "") == "handoff" else "answered"
    return ChatResponse(
        thread_id=thread_id,
        status=status,
        answer=result.get("answer", ""),
        citations=_citations(result.get("citations")),
        evidence=result.get("evidence") or {},
        errors=result.get("errors") or [],
    )


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.post("/v1/chat", response_model=ChatResponse)
def chat(request: ChatRequest) -> ChatResponse:
    thread_id = request.thread_id or str(uuid4())
    graph = get_graph()
    state = {
        "messages": [HumanMessage(content=request.message)],
        "thread_id": thread_id,
        "user_id": request.user_id,
        "clarify_count": 0,
    }
    result = graph.invoke(state, _config(thread_id))
    return _to_response(thread_id, result)


@app.post("/v1/chat/resume", response_model=ChatResponse)
def resume(request: ResumeRequest) -> ChatResponse:
    graph = get_graph()
    config = _config(request.thread_id)
    # 先把用户答复写入消息历史，再用 Command(resume) 从 checkpoint 继续
    graph.update_state(config, {"messages": [HumanMessage(content=request.reply)]})
    result = graph.invoke(Command(resume=request.reply), config)
    return _to_response(request.thread_id, result)