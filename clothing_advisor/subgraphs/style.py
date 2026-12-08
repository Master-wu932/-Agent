"""风格专家子图：知识检索 + 商品召回 → 组合约束 → 可解释搭配。"""

from __future__ import annotations

from typing import Any

from langgraph.graph import END, StateGraph

from ..rag import product_doc, search_knowledge, to_citation
from ..schemas import Citation, OutfitItem
from ..state import ExpertState
from ..tools import catalog_search

CATEGORY_TO_SLOT = {
    "衬衫": "top",
    "T恤": "top",
    "针织衫": "top",
    "裤装": "bottom",
    "半身裙": "bottom",
    "风衣": "outerwear",
    "连衣裙": "dress",
    "鞋": "shoes",
    "配饰": "accessory",
}


def _body_type(body: dict[str, Any]) -> str | None:
    bust, waist, hip = body.get("bust"), body.get("waist"), body.get("hip")
    if not (bust and waist):
        return None
    if waist / bust >= 0.82:
        return "apple"
    if hip and hip - bust >= 6:
        return "pear"
    return "hourglass"


def _retrieve(state: ExpertState) -> dict[str, Any]:
    slots = state.get("slots") or {}
    profile = state.get("profile") or {}
    occasion = slots.get("occasion") or "通勤"
    styles = slots.get("style") or profile.get("style_prefs") or ["极简"]
    category = slots.get("category")
    budget = slots.get("budget") or profile.get("budget")
    season = slots.get("season")

    query = " ".join([str(item) for item in [occasion, *styles, category, "搭配"] if item])
    knowledge_hits = [
        (doc, score)
        for doc, score in search_knowledge(query, top_k=8)
        # 风格知识只保留与用户偏好一致的条目，避免把街头/运动混进通勤方案
        if not doc.metadata.get("style") or doc.metadata["style"] in styles
    ][:4]
    body_type = _body_type(slots.get("body") or {})
    if body_type:
        knowledge_hits.extend(search_knowledge("体型 适配", top_k=1, filters={"body_type": body_type}))

    result = catalog_search(
        query=query,
        budget=budget,
        season=season,
        exclude_fabrics=slots.get("allergen") or [],
        top_k=10,
    )
    candidates = result.data["items"] if result.ok else []

    # 风格/场合过滤过严导致无候选时，放宽为「同场合」召回，保证有可搭单品
    if not candidates:
        result = catalog_search(
            occasions=[occasion],
            budget=budget,
            exclude_fabrics=slots.get("allergen") or [],
            top_k=10,
        )
        candidates = result.data["items"] if result.ok else []
    return {
        "scratch": {
            "knowledge": knowledge_hits,
            "candidates": candidates,
            "occasion": occasion,
            "styles": styles,
            "category": category,
            "budget": budget,
        },
        "trace": [{"node": "style.retrieve", "candidates": len(candidates)}],
    }


def _pick(candidates: list[dict[str, Any]], colors: set[str], remaining: float | None) -> dict[str, Any] | None:
    for product in candidates:
        if remaining is not None and product["price"] > remaining:
            continue
        if len(colors) >= 3 and product["colors"][0] not in colors:
            continue
        return product
    return None


def _build(state: ExpertState) -> dict[str, Any]:
    scratch = state.get("scratch") or {}
    candidates: list[dict[str, Any]] = scratch.get("candidates") or []
    occasion = scratch.get("occasion") or "通勤"
    styles = scratch.get("styles") or []
    budget = scratch.get("budget")
    knowledge = scratch.get("knowledge") or []

    citations: list[Citation] = [to_citation(doc) for doc, _ in knowledge]
    if not candidates:
        return {
            "evidence": {
                "style": {
                    "outfit": [],
                    "degraded": True,
                    "note": "暂未找到满足条件的商品，建议放宽预算或品类后重试。",
                }
            },
            "citations": citations,
            "trace": [{"node": "style.build", "degraded": True}],
        }

    by_slot: dict[str, list[dict[str, Any]]] = {}
    for product in candidates:
        by_slot.setdefault(product["subcategory"], []).append(product)

    # 组合策略：连衣裙场景优先整身；其余走上装 + 下装
    use_dress = bool(by_slot.get("dress")) and scratch.get("category") in (None, "连衣裙")
    slots_needed = ["dress"] if use_dress else [slot for slot in ("top", "bottom") if by_slot.get(slot)]
    slots_needed += [slot for slot in ("outerwear", "shoes", "accessory") if by_slot.get(slot)]

    remaining = float(budget[1]) if budget else None
    colors: set[str] = set()
    outfit: list[OutfitItem] = []
    for slot in slots_needed:
        product = _pick(by_slot.get(slot, []), colors, remaining)
        if not product:
            continue
        color = product["colors"][0]
        colors.add(color)
        if remaining is not None:
            remaining -= product["price"]
        style_text = "/".join(product["style_tags"])
        outfit.append(
            OutfitItem(
                slot=slot,  # type: ignore[arg-type]
                sku=product["sku"],
                name=product["name"],
                price=product["price"],
                color=color,
                reason=f"风格标签 {style_text} 与「{occasion}」场合匹配；主色 {color}。",
            )
        )
        citations.append(to_citation(product_doc(product)))

    if not outfit:
        return {
            "evidence": {
                "style": {
                    "outfit": [],
                    "degraded": True,
                    "note": "候选商品在预算与配色约束下无法组成完整搭配。",
                }
            },
            "citations": citations,
            "trace": [{"node": "style.build", "degraded": True}],
        }

    total = sum(item.price for item in outfit)
    rationale = [f"{doc.title}：{doc.snippet(60)}" for doc, _ in knowledge[:2]]
    note = None
    if budget and total <= budget[1]:
        note = f"整套价格 ¥{total:.0f}，未超过预算上限 ¥{budget[1]:.0f}。"
    elif budget:
        note = f"整套价格 ¥{total:.0f}，超出预算上限 ¥{budget[1]:.0f}，可去掉配饰或选择平替。"
    if scratch.get("category") and scratch.get("category") not in ("连衣裙",):
        note = (note + " " if note else "") + "搭配以同场合基础款为主。"

    return {
        "evidence": {
            "style": {
                "outfit": [item.model_dump() for item in outfit],
                "total_price": total,
                "rationale": rationale,
                "occasion": occasion,
                "styles": styles,
                "degraded": False,
                "note": note,
            }
        },
        "citations": citations,
        "trace": [{"node": "style.build", "items": [item.sku for item in outfit]}],
    }


def build_style_subgraph():
    graph = StateGraph(ExpertState)
    graph.add_node("retrieve", _retrieve)
    graph.add_node("build", _build)
    graph.set_entry_point("retrieve")
    graph.add_edge("retrieve", "build")
    graph.add_edge("build", END)
    return graph.compile(name="style_expert")