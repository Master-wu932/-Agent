"""检索入口：商品/知识/规则三条通道彼此独立，外加尺码表的结构化精确查询。"""

from __future__ import annotations

from typing import Any

from ..schemas import Citation
from .indexes import knowledge_index, product_index, products, rule_index, size_charts
from .store import Doc


def search_products(
    query: str,
    top_k: int = 5,
    filters: dict[str, Any] | None = None,
) -> list[tuple[Doc, float]]:
    return product_index().search(query, top_k=top_k, filters=filters)


def search_knowledge(
    query: str,
    top_k: int = 5,
    filters: dict[str, Any] | None = None,
) -> list[tuple[Doc, float]]:
    return knowledge_index().search(query, top_k=top_k, filters=filters)


def search_rules(
    query: str,
    top_k: int = 3,
    filters: dict[str, Any] | None = None,
) -> list[tuple[Doc, float]]:
    return rule_index().search(query, top_k=top_k, filters=filters)


def get_product(sku: str) -> dict[str, Any] | None:
    return next((p for p in products() if p["sku"] == sku), None)


def lookup_size_chart(brand: str | None, category: str | None) -> dict[str, Any] | None:
    """尺码表只能精确查询，禁止模型推断或跨品牌换算。"""
    if not brand or not category:
        return None
    return next(
        (
            chart
            for chart in size_charts()
            if chart["brand"] == brand and chart["category"] == category
        ),
        None,
    )


def chart_doc(chart: dict[str, Any]) -> Doc:
    sizes = "；".join(
        f"{item['size']} 码 " + "，".join(
            f"{key} {value[0]}-{value[1]}cm"
            for key, value in item.items()
            if key != "size" and isinstance(value, list)
        )
        for item in chart["sizes"]
    )
    return Doc(
        doc_id=chart["doc_id"],
        title=f"{chart['brand']} {chart['category']}尺码表 {chart['version']}",
        text=f"{chart['fit_note']} {sizes}",
        kind="rule",
        updated_at=chart.get("updated_at"),
        metadata={"brand": chart["brand"], "category": chart["category"]},
    )


def product_doc(product: dict[str, Any]) -> Doc:
    return Doc(
        doc_id=product["sku"],
        title=product["name"],
        text=f"{product['description']} 面料：{product['fabric']}",
        kind="product",
        updated_at=product.get("updated_at"),
    )


def to_citation(doc: Doc) -> Citation:
    return Citation(
        doc_id=doc.doc_id,
        title=doc.title,
        snippet=doc.snippet(),
        kind=doc.kind,  # type: ignore[arg-type]
        updated_at=doc.updated_at,
    )