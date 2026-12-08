"""编排图：理解 → 路由（澄清 / 并行专家）→ 合成。"""

from __future__ import annotations

from typing import Any

from langgraph.checkpoint.memory import MemorySaver
from langgraph.checkpoint.serde.jsonplus import JsonPlusSerializer
from langgraph.graph import END, StateGraph
from langgraph.graph.state import CompiledStateGraph

from .nodes import ROUTE_MAP, clarify_node, compose_node, route_intent, understand_node
from .schemas import BodyMeasurements, IntentResult, SlotBundle, UserProfile
from .state import AdvisorState
from .subgraphs import build_fabric_subgraph, build_size_subgraph, build_style_subgraph

_EXPERT_OUTPUT_KEYS = ("evidence", "citations", "errors", "trace")


def _as_dict(value: Any) -> dict[str, Any]:
    """兼容 Pydantic 模型与已反序列化的普通 dict。"""
    if value is None:
        return {}
    if isinstance(value, dict):
        return value
    if hasattr(value, "model_dump"):
        return value.model_dump()
    return dict(value)


def _run_expert(subgraph: CompiledStateGraph, state: AdvisorState | dict[str, Any]) -> dict[str, Any]:
    """专家子图只接收与本专家相关的输入，输出过滤后回写全局 State。

    节点既可能收到完整全局 State，也可能收到 Send 派发的 {slots, profile} 载荷。
    """
    if "slots" in state:
        slots = _as_dict(state.get("slots"))
        profile = _as_dict(state.get("profile"))
    else:
        intent = state.get("intent")
        if isinstance(intent, dict):
            intent = IntentResult.model_validate(intent)
        slots = intent.slots.model_dump() if intent else {}
        profile = _as_dict(state.get("profile"))
    result = subgraph.invoke({"slots": slots, "profile": profile})
    return {key: result[key] for key in _EXPERT_OUTPUT_KEYS if key in result}


def _memory_saver() -> MemorySaver:
    """显式放行领域模型，避免 checkpoint 反序列化时退化为 dict。"""
    serde = JsonPlusSerializer(
        allowed_msgpack_modules=[IntentResult, UserProfile, SlotBundle, BodyMeasurements]
    )
    return MemorySaver(serde=serde)


def build_graph(checkpointer: Any | None = None) -> CompiledStateGraph:
    size_graph = build_size_subgraph()
    style_graph = build_style_subgraph()
    fabric_graph = build_fabric_subgraph()

    def size_node(state: AdvisorState) -> dict[str, Any]:
        return _run_expert(size_graph, state)

    def style_node(state: AdvisorState) -> dict[str, Any]:
        return _run_expert(style_graph, state)

    def fabric_node(state: AdvisorState) -> dict[str, Any]:
        return _run_expert(fabric_graph, state)

    graph = StateGraph(AdvisorState)
    graph.add_node("understand", understand_node)
    graph.add_node("clarify", clarify_node)
    graph.add_node("size", size_node)
    graph.add_node("style", style_node)
    graph.add_node("fabric", fabric_node)
    graph.add_node("compose", compose_node)

    graph.set_entry_point("understand")
    graph.add_conditional_edges("understand", route_intent, ROUTE_MAP)
    graph.add_edge("clarify", "understand")
    graph.add_edge("size", "compose")
    graph.add_edge("style", "compose")
    graph.add_edge("fabric", "compose")
    graph.add_edge("compose", END)

    return graph.compile(checkpointer=checkpointer or _memory_saver(), name="clothing_advisor")


_GRAPH: CompiledStateGraph | None = None


def get_graph() -> CompiledStateGraph:
    """进程内单例：MemorySaver 保存在线会话状态，支持 interrupt 与多轮。"""
    global _GRAPH
    if _GRAPH is None:
        _GRAPH = build_graph()
    return _GRAPH