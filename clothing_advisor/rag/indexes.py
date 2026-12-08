"""三类索引的加载与隔离：商品索引、知识索引、规则索引各自独立实例。"""

from __future__ import annotations

import json
from functools import lru_cache
from pathlib import Path
from typing import Any

from .store import Doc, KeywordIndex

DATA_DIR = Path(__file__).resolve().parent.parent / "data"


def _load(name: str) -> list[dict[str, Any]]:
    with open(DATA_DIR / name, "r", encoding="utf-8") as fh:
        return json.load(fh)


# ---------- 原始结构化数据（工具层直接查询，不经过文本检索） ----------

@lru_cache(maxsize=1)
def products() -> list[dict[str, Any]]:
    return _load("products.json")


@lru_cache(maxsize=1)
def size_charts() -> list[dict[str, Any]]:
    return _load("size_charts.json")


@lru_cache(maxsize=1)
def policies() -> list[dict[str, Any]]:
    return _load("policies.json")


# ---------- 三套独立索引 ----------

@lru_cache(maxsize=1)
def product_index() -> KeywordIndex:
    """商品索引：属性强过滤 + 描述文本稀疏召回。"""
    index = KeywordIndex("product")
    docs = []
    for p in products():
        text = " ".join(
            [
                p["name"],
                p["description"],
                p["fabric"],
                " ".join(p["style_tags"]),
                " ".join(p["occasions"]),
                " ".join(p["colors"]),
            ]
        )
        docs.append(
            Doc(
                doc_id=p["sku"],
                title=p["name"],
                text=text,
                kind="product",
                updated_at=p.get("updated_at"),
                metadata={
                    "brand": p["brand"],
                    "category": p["category"],
                    "subcategory": p["subcategory"],
                    "price": p["price"],
                    "seasons": p["seasons"],
                    "styles": p["style_tags"],
                    "occasions": p["occasions"],
                    "fabrics": p["fabric_tags"],
                },
            )
        )
    index.add(docs)
    return index


@lru_cache(maxsize=1)
def knowledge_index() -> KeywordIndex:
    """知识索引：风格体系、配色、面料属性、体型适配、松量等。"""
    index = KeywordIndex("knowledge")
    docs = [
        Doc(
            doc_id=item["doc_id"],
            title=item["title"],
            text=item["text"],
            kind="knowledge",
            updated_at=item.get("updated_at"),
            metadata={
                "topic": item.get("topic"),
                "style": item.get("style"),
                "fabric": item.get("fabric"),
                "occasions": item.get("occasions", []),
                "body_type": item.get("body_type"),
            },
        )
        for item in _load("knowledge.json")
    ]
    index.add(docs)
    return index


@lru_cache(maxsize=1)
def rule_index() -> KeywordIndex:
    """规则索引：退换政策、版型偏差说明；尺码表另有结构化精确查询入口。"""
    index = KeywordIndex("rule")
    docs = [
        Doc(
            doc_id=item["doc_id"],
            title=item["title"],
            text=item["text"],
            kind="rule",
            updated_at=item.get("updated_at"),
            metadata={"keywords": item.get("keywords", [])},
        )
        for item in policies()
    ]
    index.add(docs)
    for chart in size_charts():
        index.add(
            [
                Doc(
                    doc_id=chart["doc_id"],
                    title=f"{chart['brand']} {chart['category']}尺码表 {chart['version']}",
                    text=chart["fit_note"],
                    kind="rule",
                    updated_at=chart.get("updated_at"),
                    metadata={
                        "brand": chart["brand"],
                        "category": chart["category"],
                        "doc_id": chart["doc_id"],
                    },
                )
            ]
        )
    return index