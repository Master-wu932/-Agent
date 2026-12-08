"""本地端到端演示：python -m clothing_advisor

场景一：单意图尺码推荐
场景二：多意图（搭配 + 面料价格）并行专家
场景三：澄清对话（interrupt / resume）
场景四：售后意图直接转人工兜底
"""

from __future__ import annotations

from typing import Any

from langchain_core.messages import HumanMessage
from langgraph.types import Command

from .config import MAX_CLARIFY_ROUNDS, RECURSION_LIMIT
from .graph import build_graph


def _config(thread_id: str) -> dict[str, Any]:
    return {
        "configurable": {"thread_id": thread_id},
        "recursion_limit": RECURSION_LIMIT,
    }


def _print_result(title: str, result: dict[str, Any]) -> None:
    print(f"\n===== {title} =====")
    interrupts = result.get("__interrupt__") or []
    if interrupts:
        payload = interrupts[0].value if hasattr(interrupts[0], "value") else {}
        print(f"[等待用户] {payload.get('question')}")
        return
    print(result.get("answer", "(无答复)"))
    errors = result.get("errors") or []
    if errors:
        print(f"[errors] {errors}")


def _ask(graph: Any, config: dict[str, Any], message: str) -> dict[str, Any]:
    return graph.invoke(
        {
            "messages": [HumanMessage(content=message)],
            "thread_id": config["configurable"]["thread_id"],
            "user_id": config["configurable"]["thread_id"],
            "clarify_count": 0,
        },
        config,
    )


def _resume(graph: Any, config: dict[str, Any], reply: str) -> dict[str, Any]:
    graph.update_state(config, {"messages": [HumanMessage(content=reply)]})
    return graph.invoke(Command(resume=reply), config)


def main() -> None:
    graph = build_graph()

    # 场景一：尺码（无需澄清，含估算与临界风险提示）
    config = _config("demo-size")
    _print_result("场景一：品牌A连衣裙尺码", _ask(graph, config, "我想买品牌A的连衣裙，165cm 52kg，喜欢合身一点"))

    # 场景二：多意图并行（风格 + 面料价格），羊毛为硬过滤
    config = _config("demo-style-fabric")
    _print_result(
        "场景二：通勤极简搭配 + 面料价格",
        _ask(graph, config, "想搭一套通勤极简的造型，预算800，不要羊毛"),
    )

    # 场景三：澄清对话，脚本化回答四个追问
    config = _config("demo-clarify")
    answers = ["连衣裙", "品牌A", "86", "68"]
    result = _ask(graph, config, "我穿多大码？")
    rounds = 0
    while (result.get("__interrupt__") or []) and rounds < MAX_CLARIFY_ROUNDS + 1:
        _print_result(f"场景三：澄清第 {rounds + 1} 轮", result)
        reply = answers[rounds] if rounds < len(answers) else "没有了"
        result = _resume(graph, config, reply)
        rounds += 1
    _print_result("场景三：最终答复", result)

    # 场景四：售后意图直接兜底，不进专家
    config = _config("demo-after-sale")
    _print_result("场景四：售后咨询", _ask(graph, config, "我买的裙子想退货怎么操作？"))


if __name__ == "__main__":
    main()