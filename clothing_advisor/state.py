"""LangGraph 全局 State 与 reducer。专家子图并行写 evidence，靠 reducer 合并。"""

from __future__ import annotations

import operator
from typing import Annotated, Any, TypedDict

from langchain_core.messages import AnyMessage
from langgraph.graph.message import add_messages

from .schemas import Citation, IntentResult, UserProfile


def merge_evidence(left: dict[str, Any] | None, right: dict[str, Any] | None) -> dict[str, Any]:
    """并行专家的 evidence 按 key 合并；同一 key 以先写入者为准，避免互相覆盖丢结果。"""
    merged: dict[str, Any] = dict(left or {})
    for key, value in (right or {}).items():
        if value is None:
            continue
        merged.setdefault(key, value)
    return merged


def merge_citations(left: list[Citation] | None, right: list[Citation] | None) -> list[Citation]:
    """引用去重并按 doc_id 稳定排序，保证多次运行输出一致。"""
    seen: dict[str, Citation] = {}
    for citation in [*(left or []), *(right or [])]:
        seen.setdefault(citation.doc_id, citation)
    ordered = sorted(seen.values(), key=lambda c: (c.kind, c.doc_id))
    from .config import MAX_CITATIONS

    return ordered[:MAX_CITATIONS]


class AdvisorState(TypedDict, total=False):
    # 会话消息，由 checkpointer 持久化
    messages: Annotated[list[AnyMessage], add_messages]
    thread_id: str
    user_id: str
    profile: UserProfile
    intent: IntentResult
    # 三个专家共享的 evidence，通过 reducer 合并
    evidence: Annotated[dict[str, Any], merge_evidence]
    citations: Annotated[list[Citation], merge_citations]
    answer: str
    # 澄清相关
    pending_question: str | None
    pending_slot: str | None
    pending_answer: str | None
    clarify_count: int
    # 信息不足时不做硬答
    insufficient: bool
    # 降级与观测
    errors: Annotated[list[dict[str, Any]], operator.add]
    trace: Annotated[list[dict[str, Any]], operator.add]


class ExpertState(TypedDict, total=False):
    """专家子图内部 State，与全局 State 结构保持同构，便于子图独立测试。"""

    slots: dict[str, Any]
    profile: dict[str, Any]
    evidence: dict[str, Any]
    citations: list[Citation]
    errors: list[dict[str, Any]]
    trace: list[dict[str, Any]]
    answer: str
    # 专家子图内部中转数据，不对外暴露
    scratch: dict[str, Any]