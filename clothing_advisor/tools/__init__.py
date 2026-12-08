"""工具层：统一返回 ToolResult({ok, data, error})。"""

from .catalog import catalog_search
from .errors import fail, guard, ok
from .pricing import inventory_check, price_quote
from .profile import confirm_pending, profile_read, profile_write
from .sizing import size_calc

__all__ = [
    "catalog_search",
    "size_calc",
    "price_quote",
    "inventory_check",
    "profile_read",
    "profile_write",
    "confirm_pending",
    "ok",
    "fail",
    "guard",
]