"""路由：根据结构化决策进入澄清、售后或并行专家分支。"""

from __future__ import annotations

from typing import Any

from langgraph.types import Send

from ..state import AdvisorState


def route_intent(state: AdvisorState) -> str | list[Send]:
    intent = state.get("intent")
    if intent is None:
        return "ask"
    if intent.next_action == "handoff":
        return "handoff"
    if intent.next_action == "ask":
        return "ask"

    experts = intent.experts()
    if not experts:
        return "ask"

    # 多意图：Send API 动态 fan-out，三个专家共享同一份输入并行执行
    base = {
        "slots": intent.slots.model_dump(),
        "profile": state.get("profile").model_dump() if state.get("profile") else {},
    }
    return [Send(expert, base) for expert in experts]


ROUTE_MAP: dict[str, Any] = {
    "ask": "clarify",
    "handoff": "compose",
    "size": "size",
    "style": "style",
    "fabric": "fabric",
}

__all__ = ["route_intent", "ROUTE_MAP"]