"""尺码专家子图：精确查尺码表 → 规则计算贴合分 → 输出结论与风险。"""

from __future__ import annotations

from typing import Any

from langgraph.graph import END, StateGraph

from ..config import RETRIEVE_TOP_K
from ..rag import chart_doc, lookup_size_chart, product_doc, search_knowledge, to_citation
from ..schemas import Citation
from ..state import ExpertState
from ..tools import catalog_search, size_calc


def _resolve(state: ExpertState) -> dict[str, Any]:
    slots = state.get("slots") or {}
    chart = lookup_size_chart(slots.get("brand"), slots.get("category"))
    if chart is None:
        # 该品牌无该品类尺码表：明确降级为通用参考，不给假精确值
        hits = search_knowledge("松量 围度 尺码表 选择", top_k=2)
        citations: list[Citation] = [to_citation(doc) for doc, _ in hits]
        note = "该品牌暂无该品类尺码表，只能提供通用尺码参考，不能给出具体码数。"
        return {
            "evidence": {"size": {"degraded": True, "note": note}},
            "citations": citations,
            "trace": [{"node": "size.resolve", "degraded": True}],
        }

    product_result = catalog_search(
        brand=slots.get("brand"),
        category=slots.get("category"),
        budget=slots.get("budget"),
        exclude_fabrics=slots.get("allergen") or [],
        top_k=1,
    )
    product = product_result.data["items"][0] if product_result.ok and product_result.data["items"] else None
    return {
        "scratch": {"chart": chart, "product": product},
        "trace": [{"node": "size.resolve", "chart": chart["doc_id"]}],
    }


def _calculate(state: ExpertState) -> dict[str, Any]:
    scratch = state.get("scratch") or {}
    chart = scratch["chart"]
    slots = state.get("slots") or {}
    profile = state.get("profile") or {}
    result = size_calc(
        chart,
        slots.get("body") or {},
        slots.get("fit_preference"),
        profile.get("return_reasons") or [],
    )
    if not result.ok:
        return {
            "evidence": {"size": {"degraded": True, "note": result.error.message}},
            "errors": [{"node": "size.calc", "code": result.error.code, "message": result.error.message}],
            "trace": [{"node": "size.calculate", "ok": False}],
        }

    evidence = dict(result.data)
    product = scratch.get("product")
    if product:
        evidence["product"] = {
            "sku": product["sku"],
            "name": product["name"],
            "brand": product["brand"],
            "category": product["category"],
            "price": product["price"],
        }
    citations: list[Citation] = [to_citation(chart_doc(chart))]
    if product:
        citations.append(to_citation(product_doc(product)))
    citations.extend(
        to_citation(doc) for doc, _ in search_knowledge("松量 围度 尺码", top_k=RETRIEVE_TOP_K - 1)
    )
    return {
        "evidence": {"size": evidence},
        "citations": citations,
        "trace": [
            {
                "node": "size.calculate",
                "recommended": evidence["recommended"],
                "fit_scores": evidence["fit_scores"],
            }
        ],
    }


def build_size_subgraph():
    graph = StateGraph(ExpertState)
    graph.add_node("resolve", _resolve)
    graph.add_node("calculate", _calculate)
    graph.set_entry_point("resolve")
    graph.add_conditional_edges(
        "resolve",
        lambda state: "end" if (state.get("evidence") or {}).get("size", {}).get("degraded") else "calculate",
        {"end": END, "calculate": "calculate"},
    )
    graph.add_edge("calculate", END)
    return graph.compile(name="size_expert")