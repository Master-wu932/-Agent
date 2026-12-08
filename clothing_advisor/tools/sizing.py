"""尺码计算工具：纯规则与数值运算，模型不参与推导。

贴合分 = 0.55 · 围度匹配 + 0.25 · 版型偏差 + 0.20 · 历史退货反馈
"""

from __future__ import annotations

from typing import Any

from ..config import (
    EASE_PREFERENCE,
    SIZE_TIE_MARGIN,
    SIZE_TOLERANCE_CM,
    SIZE_WEIGHTS,
)
from ..schemas import ToolResult
from .errors import fail, guard, ok

# 各维度在围度匹配中的占比，只对已知维度归一化
DIMENSION_WEIGHTS = {
    "bust": 0.40,
    "waist": 0.30,
    "hip": 0.30,
    "shoulder": 0.20,
    "stature": 0.10,
}


def _range_score(value: float, bounds: list[float]) -> float:
    """落在区间内得 1 分，超出后按每厘米线性衰减，超过容差归零。"""
    low, high = bounds
    if low <= value <= high:
        return 1.0
    distance = low - value if value < low else value - high
    return max(0.0, 1.0 - distance / SIZE_TOLERANCE_CM)


def _estimate_from_height_weight(body: dict[str, Any]) -> tuple[dict[str, float], list[str]]:
    """缺少围度时用身高体重估算，必须在结果中标注「初步估计」。"""
    estimated: dict[str, float] = {}
    notes: list[str] = []
    height = body.get("height")
    weight = body.get("weight")
    if not (height and weight):
        return estimated, notes
    bust = round(0.55 * weight + 57, 1)
    estimated["bust"] = bust
    estimated["waist"] = round(bust - 18, 1)
    estimated["hip"] = round(bust + 6, 1)
    estimated["shoulder"] = round(0.25 * height - 5.0, 1)
    notes.append("胸围/腰围/臀围由身高体重估算")
    return estimated, notes


def _pattern_score(chart: dict[str, Any], fit_preference: str | None) -> float:
    desired_ease = EASE_PREFERENCE.get(fit_preference or "", EASE_PREFERENCE["常规"])
    actual_ease = chart.get("ease_cm", 4.0) + chart.get("pattern_bias_cm", 0.0)
    return max(0.0, min(1.0, 1 - abs(actual_ease - desired_ease) / 8))


def _returns_score(size_index: int, total: int, return_reasons: list[str]) -> float:
    """无退货历史时给中性 0.7；有「偏小/偏大」反馈时下调对应端尺码的分数。"""
    if not return_reasons:
        return 0.7
    reasons = " ".join(return_reasons)
    penalty = 0.0
    if "偏小" in reasons:
        penalty += 0.35 if size_index == 0 else 0.15 if size_index == 1 else 0.0
    if "偏大" in reasons:
        penalty += 0.35 if size_index == total - 1 else 0.15 if size_index == total - 2 else 0.0
    return max(0.0, 0.7 - penalty)


@guard("size_calc")
def size_calc(
    chart: dict[str, Any],
    body: dict[str, Any],
    fit_preference: str | None = None,
    return_reasons: list[str] | None = None,
) -> ToolResult:
    measured = {key: body.get(key) for key in DIMENSION_WEIGHTS if body.get(key) is not None}
    estimated = False
    estimation_notes: list[str] = []
    if len(measured) < 2:
        estimated_values, notes = _estimate_from_height_weight(body)
        for key, value in estimated_values.items():
            measured.setdefault(key, value)
        estimated = bool(estimated_values)
        estimation_notes = notes
    if not measured:
        return fail(
            "insufficient_body_data",
            "缺少胸围/腰围/臀围等关键围度，无法计算尺码",
            retryable=False,
        )

    sizes = chart["sizes"]
    pattern = _pattern_score(chart, fit_preference)
    return_reasons = return_reasons or []
    fit_scores: dict[str, float] = {}
    breakdown: dict[str, dict[str, float]] = {}

    for index, entry in enumerate(sizes):
        weighted_sum = 0.0
        weight_total = 0.0
        for key, weight in DIMENSION_WEIGHTS.items():
            if key in measured and isinstance(entry.get(key), list):
                weighted_sum += weight * _range_score(measured[key], entry[key])
                weight_total += weight
        circumference = weighted_sum / weight_total if weight_total else 0.0
        returns = _returns_score(index, len(sizes), return_reasons)
        score = (
            SIZE_WEIGHTS["circumference"] * circumference
            + SIZE_WEIGHTS["pattern"] * pattern
            + SIZE_WEIGHTS["returns"] * returns
        )
        fit_scores[entry["size"]] = round(score, 3)
        breakdown[entry["size"]] = {
            "circumference": round(circumference, 3),
            "pattern": round(pattern, 3),
            "returns": round(returns, 3),
        }

    ranked = sorted(fit_scores.items(), key=lambda item: item[1], reverse=True)
    recommended, top_score = ranked[0]
    alternatives = [size for size, score in ranked[1:] if top_score - score >= 0][:2]

    risk_notes: list[str] = []
    if estimated:
        risk_notes.append("缺少实测围度，" + "、".join(estimation_notes) + "，结论仅供初步参考。")
    if len(ranked) > 1 and top_score - ranked[1][1] < SIZE_TIE_MARGIN:
        tie = f"{recommended} / {ranked[1][0]}"
        suggestion = "建议选大一码" if chart.get("pattern_bias_cm", 0) < 0 else "可按松量偏好选择"
        risk_notes.append(f"{tie} 处于临界区间（差值 < {SIZE_TIE_MARGIN}），{suggestion}。")
    if return_reasons:
        risk_notes.append("已结合历史退货反馈调整评分：" + "、".join(return_reasons) + "。")
    risk_notes.append(chart.get("fit_note", ""))

    return ok(
        {
            "recommended": recommended,
            "alternatives": alternatives,
            "fit_scores": fit_scores,
            "breakdown": breakdown,
            "risk": " ".join(note for note in risk_notes if note),
            "estimated": estimated,
            "fit_note": chart.get("fit_note"),
            "source": {
                "doc_id": chart["doc_id"],
                "brand": chart["brand"],
                "category": chart["category"],
                "version": chart.get("version"),
                "updated_at": chart.get("updated_at"),
            },
        }
    )