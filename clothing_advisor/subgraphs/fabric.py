"""面料价格专家子图：面料知识检索 + 实时价格工具 + 预算内方案与平替。"""

from __future__ import annotations

from typing import Any

from langgraph.graph import END, StateGraph

from ..rag import product_doc, search_knowledge, to_citation
from ..schemas import Citation
from ..state import ExpertState
from ..tools import catalog_search, price_quote


def _retrieve(state: ExpertState) -> dict[str, Any]:
    slots = state.get("slots") or {}
    profile = state.get("profile") or {}
    category = slots.get("category")
    season = slots.get("season")
    budget = slots.get("budget") or profile.get("budget")
    allergens = slots.get("allergen") or []

    query = " ".join(str(item) for item in [category, season, "面料 成分 价格"] if item)
    knowledge = [
        (doc, score)
        for doc, score in search_knowledge(query, top_k=8)
        if doc.metadata.get("topic") == "fabric"
    ][:4]
    if len(knowledge) < 2:
        knowledge.extend(search_knowledge("面料 成分 护理", top_k=2, filters={"topic": "fabric"}))

    result = catalog_search(
        query=query,
        category=category,
        budget=budget,
        season=season,
        exclude_fabrics=allergens,
        top_k=8,
    )
    candidates = result.data["items"] if result.ok else []
    return {
        "scratch": {"knowledge": knowledge, "candidates": candidates, "budget": budget, "allergens": allergens},
        "trace": [{"node": "fabric.retrieve", "candidates": len(candidates)}],
    }


def _quote_and_plan(state: ExpertState) -> dict[str, Any]:
    scratch = state.get("scratch") or {}
    knowledge = scratch.get("knowledge") or []
    candidates: list[dict[str, Any]] = scratch.get("candidates") or []
    budget = scratch.get("budget")
    allergens = scratch.get("allergens") or []

    citations: list[Citation] = [to_citation(doc) for doc, _ in knowledge]
    citations.extend(to_citation(product_doc(product)) for product in candidates)
    fabric_rows = [{"name": doc.title, "summary": doc.snippet(70)} for doc, _ in knowledge]

    if not candidates:
        return {
            "evidence": {
                "fabric": {
                    "fabric_rows": fabric_rows,
                    "quotes": [],
                    "budget_note": None,
                    "plan": None,
                    "note": "没有满足品类/预算/材质条件的商品；面料知识仅供参考。",
                }
            },
            "citations": citations,
            "trace": [{"node": "fabric.plan", "degraded": True}],
        }

    quote_result = price_quote([product["sku"] for product in candidates])
    if not quote_result.ok:
        # 价格不可用时严禁给估计值
        return {
            "evidence": {
                "fabric": {
                    "fabric_rows": fabric_rows,
                    "quotes": [],
                    "budget_note": None,
                    "plan": None,
                    "note": "价格服务暂不可用，本次只提供面料建议，不输出价格估计。",
                }
            },
            "citations": citations,
            "errors": [
                {
                    "node": "fabric.price",
                    "code": quote_result.error.code,
                    "message": quote_result.error.message,
                }
            ],
            "trace": [{"node": "fabric.plan", "price_ok": False}],
        }

    quotes = quote_result.data["quotes"]
    by_sku = {product["sku"]: product for product in candidates}
    ranked = sorted(quotes, key=lambda quote: quote["price"])
    cheapest, premium = ranked[0], ranked[-1]

    tops = [product for product in candidates if product["subcategory"] == "top"]
    bottoms = [product for product in candidates if product["subcategory"] == "bottom"]
    plan_parts: list[str] = []
    if tops and bottoms and budget:
        combo_top, combo_bottom = tops[0], bottoms[0]
        total = combo_top["price"] + combo_bottom["price"]
        if total <= budget[1]:
            plan_parts.append(
                f"组合方案：{combo_top['name']}（¥{combo_top['price']:.0f}）+ "
                f"{combo_bottom['name']}（¥{combo_bottom['price']:.0f}）= ¥{total:.0f}。"
            )
    if premium["sku"] != cheapest["sku"]:
        plan_parts.append(
            f"预算内首选 {premium['name']}（¥{premium['price']:.0f}，"
            f"{by_sku[premium['sku']]['fabric']}）；"
            f"平替 {cheapest['name']}（¥{cheapest['price']:.0f}）。"
        )
    budget_note = None
    if budget:
        budget_note = f"预算上限 ¥{budget[1]:.0f} 内共 {len(candidates)} 件可选。"
    note = None
    if allergens:
        note = f"已按材质禁忌（{'、'.join(allergens)}）硬过滤相关单品。"

    return {
        "evidence": {
            "fabric": {
                "fabric_rows": fabric_rows,
                "quotes": quotes,
                "budget_note": budget_note,
                "plan": " ".join(plan_parts) or None,
                "note": note,
            }
        },
        "citations": citations,
        "trace": [{"node": "fabric.plan", "quotes": len(quotes)}],
    }


def build_fabric_subgraph():
    graph = StateGraph(ExpertState)
    graph.add_node("retrieve", _retrieve)
    graph.add_node("plan", _quote_and_plan)
    graph.set_entry_point("retrieve")
    graph.add_edge("retrieve", "plan")
    graph.add_edge("plan", END)
    return graph.compile(name="fabric_expert")