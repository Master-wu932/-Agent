"""工具层统一错误约定：永远返回 ToolResult，不向上抛异常中断会话。"""

from __future__ import annotations

import functools
from typing import Any, Callable

from ..schemas import ToolError, ToolResult


def ok(data: Any) -> ToolResult:
    return ToolResult(ok=True, data=data)


def fail(code: str, message: str, retryable: bool = False) -> ToolResult:
    return ToolResult(ok=False, error=ToolError(code=code, message=message, retryable=retryable))


def guard(tool_name: str) -> Callable[[Callable[..., ToolResult]], Callable[..., ToolResult]]:
    """工具异常统一转成可识别错误，避免单点失败拖垮整轮会话。"""

    def decorator(func: Callable[..., ToolResult]) -> Callable[..., ToolResult]:
        @functools.wraps(func)
        def wrapper(*args: Any, **kwargs: Any) -> ToolResult:
            try:
                return func(*args, **kwargs)
            except Exception as exc:  # noqa: BLE001 - 工具边界必须兜底
                return fail(
                    code=f"{tool_name}_error",
                    message=f"{tool_name} 执行失败：{exc}",
                    retryable=True,
                )

        return wrapper

    return decorator