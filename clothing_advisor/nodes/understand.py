"""理解节点：读画像 → 结构化意图识别 → 合并澄清答复。"""

from __future__ import annotations

from typing import Any

from langchain_core.messages import HumanMessage

from ..config import MAX_CLARIFY_ROUNDS
from ..llm import fallback_result, get_analyzer, refresh_decision
from ..schemas import UserProfile
from ..tools import profile_read
from ..state import AdvisorState
from .clarify import apply_slot_answer


def _last_human_text(messages: list[Any]) -> str:
    for message in reversed(messages or []):
        if isinstance(message, HumanMessage):
            return str(message.content)
    return ""


def _history_text(messages: list[Any], limit: int = 4) -> str:
    recent = (messages or [])[-limit:]
    return " | ".join(f"{getattr(m, 'type', 'user')}: {getattr(m, 'content', '')}" for m in recent)


def understand_node(state: AdvisorState) -> dict[str, Any]:
    user_id = state.get("user_id", "anonymous")
    read = profile_read(user_id)
    profile_data = read.data if read.ok and isinstance(read.data, dict) else {}
    profile = UserProfile.model_validate(profile_data)

    trace: list[dict[str, Any]] = []

    # 澄清答复：不重新做意图识别，只把答复写入槽位并刷新决策
    pending_answer = state.get("pending_answer")
    pending_slot = state.get("pending_slot")
    previous = state.get("intent")
    if pending_answer and pending_slot and previous:
        slots = apply_slot_answer(previous.slots, pending_slot, str(pending_answer))
        intent = refresh_decision(previous, slots)
        trace.append(
            {
                "node": "understand",
                "mode": "clarify_merge",
                "slot": pending_slot,
                "missing": intent.missing,
            }
        )
        update: dict[str, Any] = {
            "intent": intent,
            "profile": profile,
            "pending_answer": None,
            "trace": trace,
        }
        if intent.next_action == "ask" and state.get("clarify_count", 0) >= MAX_CLARIFY_ROUNDS:
            # 澄清轮次用尽：不再追问，转合成节点给出有限信息下的答复
            update["intent"] = intent.model_copy(update={"next_action": "answer"})
            update["insufficient"] = True
        return update

    message = _last_human_text(state.get("messages", []))
    filled = previous.slots.model_dump() if previous else {}
    errors: list[dict[str, Any]] = []
    try:
        # 结构化输出；LLM 不可用时回退规则分析器
        result = get_analyzer().analyze(message, _history_text(state.get("messages", [])), profile_data, filled)
    except Exception as exc:  # noqa: BLE001 - 模型层失败必须降级
        result = fallback_result(message, str(exc))
        errors.append({"node": "understand", "code": "llm_fallback", "message": str(exc)})

    if result.next_action == "ask" and state.get("clarify_count", 0) >= MAX_CLARIFY_ROUNDS:
        result = result.model_copy(update={"next_action": "answer"})
        insufficient = True
    else:
        insufficient = False

    trace.append(
        {
            "node": "understand",
            "intents": [i.intent for i in result.intents],
            "confidence": round(result.top_confidence, 2),
            "missing": result.missing,
        }
    )
    return {
        "intent": result,
        "profile": profile,
        "pending_question": None,
        "pending_slot": None,
        "insufficient": insufficient,
        "trace": trace,
        "errors": errors,
    }