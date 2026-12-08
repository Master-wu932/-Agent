"""澄清节点：用 interrupt() 暂停等待用户补充关键槽位。"""

from __future__ import annotations

from typing import Any

from langgraph.types import interrupt

from ..llm import CATEGORY_WORDS, OCCASION_WORDS, STYLE_WORDS, extract_budget
from ..prompts import CLARIFY_FALLBACK, CLARIFY_QUESTION
from ..schemas import BodyMeasurements, SlotBundle
from ..state import AdvisorState


def _question_for(slot: str) -> str:
    return CLARIFY_QUESTION.get(slot, CLARIFY_FALLBACK.format(slot=slot))


def apply_slot_answer(slots: SlotBundle, slot: str, reply: str) -> SlotBundle:
    """把用户对追问的回答写回对应槽位，支持数字简答（如「86」）。"""
    import re

    text = reply.strip()
    updated = slots.model_copy(deep=True)
    if slot in {"body.bust", "body.waist", "body.hip", "body.height", "body.weight", "body.shoulder"}:
        match = re.search(r"(\d{2,3}(?:\.\d)?)", text)
        if match:
            field = slot.split(".", 1)[1]
            body = updated.body.model_dump()
            body[field] = float(match.group(1))
            updated.body = BodyMeasurements(**body)
    elif slot == "budget":
        updated.budget = extract_budget(text) or updated.budget
    elif slot == "brand":
        updated.brand = text[:20]
    elif slot == "category":
        updated.category = next((v for k, v in CATEGORY_WORDS.items() if k in text), text[:20])
    elif slot == "occasion":
        updated.occasion = next((word for word in OCCASION_WORDS if word in text), text[:20])
    elif slot == "style":
        updated.style = [word for word in STYLE_WORDS if word in text] or [text[:20]]
    return updated


def clarify_node(state: AdvisorState) -> dict[str, Any]:
    intent = state.get("intent")
    missing = (intent.missing if intent else []) or ["intent"]
    slot = missing[0]
    question = _question_for(slot)
    # interrupt 之前的代码在恢复时会被重新执行，这里只做纯计算
    reply = interrupt({"question": question, "slot": slot, "missing": missing})
    return {
        "pending_question": question,
        "pending_slot": slot,
        "pending_answer": str(reply),
        "clarify_count": state.get("clarify_count", 0) + 1,
        "trace": [{"node": "clarify", "slot": slot, "asked": question}],
    }