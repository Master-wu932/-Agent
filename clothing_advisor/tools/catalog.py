"""商品检索工具：强过滤 + 稀疏召回打分，材质过敏为硬过滤。"""

from __future__ import annotations

from typing import Any

from ..config import RETRIEVE_TOP_K
from ..rag import search_products
from ..rag.indexes import products
from ..schemas import ToolResult
from .errors import guard, ok


@guard("catalog_search")
def catalog_search(
    query: str = "",
    brand: str | None = None,
    category: str | None = None,
    subcategory: str | None = None,
    budget: list[float] | None = None,
    styles: list[str] | None = None,
    season: str | None = None,
    occasions: list[str] | None = None,
    exclude_fabrics: list[str] | None = None,
    top_k: int = RETRIEVE_TOP_K,
) -> ToolResult:
    """按品类/品牌/预算/风格/场合过滤候选商品，再按文本相关度排序。"""
    relevance = {doc.doc_id: score for doc, score in search_products(query or " ".join(styles or []), top_k=100)}
    candidates: list[dict[str, Any]] = []
    for product in products():
        if brand and product["brand"] != brand:
            continue
        if category and product["category"] != category:
            continue
        if subcategory and product["subcategory"] != subcategory:
            continue
        # 预算按「总价上限」处理：下限只是建议区间，不应过滤掉更便宜的单品
        if budget and product["price"] > budget[1]:
            continue
        if styles and not set(styles) & set(product["style_tags"]):
            continue
        if season and season not in product["seasons"]:
            continue
        if occasions and not set(occasions) & set(product["occasions"]):
            continue
        # 材质过敏是硬过滤：不能通过「内搭隔开」规避
        if exclude_fabrics and set(exclude_fabrics) & set(product["fabric_tags"]):
            continue
        if product.get("stock", 0) <= 0:
            continue
        candidates.append(product)

    def score(product: dict[str, Any]) -> float:
        base = relevance.get(product["sku"], 0.0)
        style_hit = len(set(styles or []) & set(product["style_tags"]))
        occasion_hit = len(set(occasions or []) & set(product["occasions"]))
        return base + style_hit * 0.6 + occasion_hit * 0.3

    candidates.sort(key=score, reverse=True)
    return ok({"count": len(candidates), "items": candidates[:top_k]})