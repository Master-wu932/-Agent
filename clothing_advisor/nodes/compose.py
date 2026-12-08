"""合成节点：只使用 evidence 中的事实组织答复，不新增任何数字。"""

from __future__ import annotations

from typing import Any

from ..config import MAX_CITATIONS
from ..rag import search_rules, to_citation
from ..schemas import Citation
from ..state import AdvisorState

SLOT_LABEL = {
    "top": "上装",
    "bottom": "下装",
    "outerwear": "外套",
    "dress": "连衣裙",
    "shoes": "鞋",
    "accessory": "配饰",
}


def _fmt_size(evidence: dict[str, Any]) -> str:
    if evidence.get("degraded"):
        return "【尺码】" + (evidence.get("note") or "暂无该品牌尺码表，仅能提供通用参考。")
    scores = evidence.get("fit_scores", {})
    score_text = " / ".join(f"{size} {score}" for size, score in scores.items())
    lines = [
        f"【尺码】推荐 {evidence.get('recommended')} 码"
        + (f"，备选 {', '.join(evidence['alternatives'])}" if evidence.get("alternatives") else "")
        + f"（贴合分：{score_text}）"
    ]
    product = evidence.get("product") or {}
    if product:
        brand = product.get("brand", "")
        category = product.get("category", "")
        lines.append(f"对应商品：{brand} {category} · {product.get('name', '')}")
    if evidence.get("risk"):
        lines.append(f"注意：{evidence['risk']}")
    return "\n".join(lines)


def _fmt_style(evidence: dict[str, Any]) -> str:
    lines = ["【搭配】"]
    for item in evidence.get("outfit", []):
        label = SLOT_LABEL.get(item["slot"], item["slot"])
        lines.append(f"- {label}：{item['name']}（¥{item['price']:.0f}，{item['color']}）— {item['reason']}")
    if evidence.get("total_price") is not None:
        lines.append(f"整套合计约 ¥{evidence['total_price']:.0f}")
    for reason in evidence.get("rationale", []):
        lines.append(f"依据：{reason}")
    if evidence.get("note"):
        lines.append(evidence["note"])
    return "\n".join(lines)


def _fmt_fabric(evidence: dict[str, Any]) -> str:
    lines = ["【面料与价格】"]
    for row in evidence.get("fabric_rows", []):
        lines.append(f"- {row['name']}：{row['summary']}")
    for quote in evidence.get("quotes", []):
        lines.append(f"- {quote['name']}：¥{quote['price']:.0f}（查询于 {quote['queried_at']}）")
    if evidence.get("budget_note"):
        lines.append(evidence["budget_note"])
    if evidence.get("plan"):
        lines.append(evidence["plan"])
    if evidence.get("note"):
        lines.append(evidence["note"])
    return "\n".join(lines)


def compose_node(state: AdvisorState) -> dict[str, Any]:
    intent = state.get("intent")
    evidence = state.get("evidence") or {}
    citations = list(state.get("citations") or [])
    sections: list[str] = []

    if state.get("insufficient"):
        missing = "、".join((intent.missing if intent else []) or ["更多信息"])
        sections.append(f"目前还缺少：{missing}。为避免给出错误结论，我先不提供具体数值。")
        sections.append("可以先按平时的尺码选择，或补充上面的信息后我再精确计算。")
    elif intent and any(item.intent == "after_sale" for item in intent.intents):
        hits = search_rules("退货 换货 物流 售后", top_k=2)
        if hits:
            doc = hits[0][0]
            citations.append(to_citation(doc))
            sections.append("【售后】" + doc.text)
        else:
            sections.append("【售后】暂未查到对应的售后条款，请以订单页说明为准。")
    else:
        if evidence.get("size"):
            sections.append(_fmt_size(evidence["size"]))
        if evidence.get("style"):
            sections.append(_fmt_style(evidence["style"]))
        if evidence.get("fabric"):
            sections.append(_fmt_fabric(evidence["fabric"]))
        if not sections:
            sections.append("暂未查到可支撑结论的信息。可以补充品类、品牌或预算后我再查。")

    errors = state.get("errors") or []
    if errors:
        sections.append("部分信息暂不可用：" + "；".join(err.get("message", err.get("code", "")) for err in errors))

    sections.append("以上尺码与价格结论仅供参考，价格以查询时间点为准，尺码建议以试穿为准。")

    unique: dict[str, Citation] = {}
    for citation in citations:
        unique.setdefault(citation.doc_id, citation)
    ordered = sorted(unique.values(), key=lambda c: (c.kind, c.doc_id))[:MAX_CITATIONS]
    if ordered:
        refs = "\n".join(f"- [{c.doc_id}] {c.title}" for c in ordered)
        sections.append("引用：\n" + refs)

    return {
        "answer": "\n\n".join(sections),
        "citations": ordered,
        "trace": [{"node": "compose", "evidence_keys": sorted(evidence.keys())}],
    }