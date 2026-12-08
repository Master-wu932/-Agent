"""价格与库存工具：价格只能实时查询，模型禁止报数。"""

from __future__ import annotations

from datetime import datetime

from ..rag.indexes import products
from ..schemas import PriceQuote, ToolResult
from .errors import fail, guard, ok


def _now() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


@guard("price_quote")
def price_quote(skus: list[str]) -> ToolResult:
    quotes: list[PriceQuote] = []
    missing: list[str] = []
    for sku in skus:
        product = next((p for p in products() if p["sku"] == sku), None)
        if not product:
            missing.append(sku)
            continue
        quotes.append(
            PriceQuote(
                sku=sku,
                name=product["name"],
                price=product["price"],
                currency=product.get("currency", "CNY"),
                queried_at=_now(),
            )
        )
    if not quotes:
        return fail("price_unavailable", f"未查到价格：{', '.join(missing)}", retryable=True)
    return ok({"quotes": [q.model_dump() for q in quotes], "missing": missing})


@guard("inventory_check")
def inventory_check(skus: list[str]) -> ToolResult:
    result = {}
    for sku in skus:
        product = next((p for p in products() if p["sku"] == sku), None)
        result[sku] = {
            "in_stock": bool(product and product.get("stock", 0) > 0),
            "stock": product.get("stock", 0) if product else 0,
        }
    return ok(result)