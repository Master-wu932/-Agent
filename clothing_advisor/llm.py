"""模型层：意图识别与槽位抽取。

默认使用确定性规则分析器，保证离线可跑、可回归；
设置 CLOTHING_LLM_API_KEY 后切换为 OpenAI 兼容接口，输出仍强制走 IntentResult 校验。
"""

from __future__ import annotations

import json
import os
import re
import urllib.request
from typing import Any, Protocol

from .config import CONFIDENCE_THRESHOLD, LLM_ENV
from .prompts import UNDERSTAND_SYSTEM, UNDERSTAND_USER
from .schemas import BodyMeasurements, IntentItem, IntentName, IntentResult, SlotBundle, UserProfile

CATEGORY_WORDS = {
    "连衣裙": "连衣裙",
    "裙子": "半身裙",
    "半身裙": "半身裙",
    "衬衫": "衬衫",
    "衬衣": "衬衫",
    "T恤": "T恤",
    "t恤": "T恤",
    "针织衫": "针织衫",
    "毛衣": "针织衫",
    "西裤": "裤装",
    "裤子": "裤装",
    "裤装": "裤装",
    "风衣": "风衣",
    "外套": "风衣",
    "鞋": "鞋",
}
BRAND_WORDS = ["品牌A", "品牌B", "品牌C", "品牌D"]
STYLE_WORDS = ["极简", "法式", "街头", "运动", "休闲", "通勤"]
OCCASION_WORDS = ["通勤", "商务", "约会", "聚会", "休闲", "运动"]
SEASON_WORDS = ["春", "夏", "秋", "冬"]
FABRIC_WORDS = ["羊毛", "羊绒", "真丝", "桑蚕丝", "棉", "聚酯纤维", "粘胶纤维", "氨纶", "锦纶", "牛皮"]

INTENT_KEYWORDS: dict[IntentName, list[str]] = {
    "after_sale": ["退货", "换货", "退款", "物流", "售后", "发票"],
    "size_advice": ["尺码", "码数", "穿多大", "多大码", "几码", "哪个码", "什么码", "合身", "偏大", "偏小", "size"],
    "outfit": ["一套", "全套", "整身", "一身", "帮我搭", "怎么搭配"],
    "style_advice": ["搭配", "风格", "显瘦", "显高", "气质", "好看", "怎么穿", "穿搭", "适合我", "法式", "极简", "街头", "通勤", "约会"],
    "fabric_price": ["面料", "材质", "成分", "真丝", "羊毛", "值不值", "多少钱", "价格", "预算", "贵", "性价比"],
    "compare": ["对比", "比较", "哪个好", "选哪", "还是选"],
    "revise": ["换个", "换成", "不要这个", "太贵了", "重新推荐"],
    "chitchat": [],
}


class Analyzer(Protocol):
    def analyze(
        self,
        message: str,
        history: str,
        profile: dict[str, Any],
        filled_slots: dict[str, Any],
    ) -> IntentResult: ...


def _search_pair(text: str, labels: list[str]) -> float | None:
    for label in labels:
        match = re.search(rf"{label}\s*(?:是|为|:|：)?\s*(\d{{2,3}}(?:\.\d)?)", text)
        if match:
            return float(match.group(1))
    return None


def extract_body(text: str) -> dict[str, float]:
    """从自然语言里抽取身材数据，只接受带单位或明确关键词的数值。"""
    body: dict[str, float] = {}

    height_match = re.search(r"身高\s*(?:是|为|:|：)?\s*(\d{3})", text) or re.search(r"(\d{3})\s*(?:cm|厘米)", text)
    if height_match:
        height = float(height_match.group(1))
        if 140 <= height <= 210:
            body["height"] = height

    weight_match = re.search(r"体重\s*(?:是|为|:|：)?\s*(\d{2,3}(?:\.\d)?)\s*(斤|公斤|kg)?", text)
    if weight_match:
        weight = float(weight_match.group(1))
        if weight_match.group(2) == "斤":
            weight /= 2
        if 30 <= weight <= 150:
            body["weight"] = round(weight, 1)

    # 兼容「165cm 52kg」这类省略关键词但带单位的写法
    unit_weight = re.search(r"(\d{2,3}(?:\.\d)?)\s*(kg|公斤|斤)", text, re.IGNORECASE)
    if "weight" not in body and unit_weight:
        weight = float(unit_weight.group(1))
        if unit_weight.group(2) == "斤":
            weight /= 2
        if 30 <= weight <= 150:
            body["weight"] = round(weight, 1)

    # 兼容「165/52」这种身高体重写法，避免误伤价格区间
    pair = re.search(r"\b(1[4-9]\d)\s*[/、]\s*(\d{2,3})\b", text)
    if pair and 30 <= float(pair.group(2)) <= 150:
        body.setdefault("height", float(pair.group(1)))
        body.setdefault("weight", float(pair.group(2)))

    for key, labels in {
        "bust": ["胸围", "胸"],
        "waist": ["腰围", "腰"],
        "hip": ["臀围", "臀"],
        "shoulder": ["肩宽", "肩"],
    }.items():
        value = _search_pair(text, labels)
        if value is not None and 30 <= value <= 130:
            body[key] = value
    return body


def extract_budget(text: str) -> list[float] | None:
    cleaned = text.replace("，", ",")
    range_match = re.search(r"(\d{2,5})\s*(?:-|~|到|至)\s*(\d{2,5})", cleaned)
    if range_match:
        low, high = float(range_match.group(1)), float(range_match.group(2))
        if low <= high:
            return [low, high]
    single = re.search(r"预算\s*(?:大概|大约|在|是|:|：)?\s*(\d{2,5})", cleaned)
    if single:
        value = float(single.group(1))
        return [round(value * 0.7), round(value * 1.2)]
    return None


def extract_allergens(text: str) -> list[str]:
    if "过敏" not in text and "不能穿" not in text and "不要" not in text:
        return []
    return [fabric for fabric in FABRIC_WORDS if fabric in text]


def _strip_negated_fabrics(text: str) -> str:
    """「不要羊毛」这类否定表达是硬过滤条件，不应再算作面料价格意图。"""
    cleaned = text
    for fabric in FABRIC_WORDS:
        for prefix in ("不要", "不能穿", "不能", "别买", "避开", "拒绝"):
            cleaned = cleaned.replace(f"{prefix}{fabric}", "")
    return cleaned


def _missing_for(intent: IntentName, slots: SlotBundle) -> list[str]:
    missing: list[str] = []
    if intent == "size_advice":
        if not slots.category:
            missing.append("category")
        if not slots.brand:
            missing.append("brand")
        known = [key for key in ("bust", "waist", "hip") if getattr(slots.body, key)]
        has_height_weight = bool(slots.body.height and slots.body.weight)
        if not known and not has_height_weight:
            missing.extend(["body.bust", "body.waist"])
    elif intent in ("style_advice", "outfit"):
        if not slots.occasion and not slots.style:
            missing.append("occasion")
    elif intent in ("fabric_price", "compare"):
        if not slots.category:
            missing.append("category")
    return missing


def _merge_slots(previous: dict[str, Any], extracted: SlotBundle) -> SlotBundle:
    """把本轮抽取合并到已有槽位：新值覆盖，身材数据逐字段合并。"""
    try:
        base = SlotBundle.model_validate(previous or {})
    except Exception:  # noqa: BLE001 - 历史槽位异常时退回空槽位
        base = SlotBundle()
    base_body = base.body.model_dump()
    for key, value in extracted.body.model_dump().items():
        if value is not None:
            base_body[key] = value
    merged = base.model_dump()
    for key, value in extracted.model_dump().items():
        if key == "body":
            continue
        if value not in (None, [], ""):
            merged[key] = value
    merged["body"] = base_body
    return SlotBundle.model_validate(merged)


def refresh_decision(intent: IntentResult, slots: SlotBundle) -> IntentResult:
    """槽位被澄清补齐后，重新计算缺失项与下一步动作，避免重复澄清。"""
    missing: list[str] = []
    for item in intent.intents:
        for field in _missing_for(item.intent, slots):
            if field not in missing:
                missing.append(field)
    if any(item.intent == "after_sale" for item in intent.intents):
        next_action = "handoff"
    elif missing:
        next_action = "ask"
    else:
        next_action = "answer"
    return intent.model_copy(update={"slots": slots, "missing": missing, "next_action": next_action})


class RuleBasedAnalyzer:
    """离线规则分析器：用于本地开发、单测与 LLM 超时兜底。"""

    def analyze(
        self,
        message: str,
        history: str = "",
        profile: dict[str, Any] | None = None,
        filled_slots: dict[str, Any] | None = None,
    ) -> IntentResult:
        text = message.strip()
        intent_text = _strip_negated_fabrics(text)
        hits: dict[IntentName, int] = {}
        for intent, keywords in INTENT_KEYWORDS.items():
            count = sum(1 for keyword in keywords if keyword in intent_text)
            if count:
                hits[intent] = count

        if not hits:
            hits = {"chitchat": 1} if text else {"chitchat": 1}

        # 同一句话里「帮我搭一套通勤」同时命中 style 与 outfit，去掉被包含的泛意图
        if "outfit" in hits and "style_advice" in hits:
            hits.pop("style_advice")

        intents = [
            IntentItem(
                intent=intent,
                confidence=min(0.95, 0.62 + 0.08 * min(count, 4)),
            )
            for intent, count in sorted(hits.items(), key=lambda item: item[1], reverse=True)
        ]

        slots = SlotBundle()
        category = next((value for word, value in CATEGORY_WORDS.items() if word in text), None)
        slots.category = category
        slots.brand = next((brand for brand in BRAND_WORDS if brand in text), None)
        slots.occasion = next((word for word in OCCASION_WORDS if word in text), None)
        slots.season = next((word for word in SEASON_WORDS if word in text), None)
        slots.style = [word for word in STYLE_WORDS if word in text]
        slots.budget = extract_budget(text)
        slots.body = BodyMeasurements(**extract_body(text))
        slots.allergen = extract_allergens(text)
        if any(word in text for word in ("修身", "合身", "贴身")):
            slots.fit_preference = "修身"
        elif any(word in text for word in ("宽松", "oversize", "Oversize")):
            slots.fit_preference = "宽松"

        # 画像只补空槽位，不覆盖用户本轮明确说出的值
        profile = profile or {}
        merged = _merge_slots(filled_slots or {}, slots)
        if not merged.style and profile.get("style_prefs"):
            merged.style = list(profile["style_prefs"])
        if not merged.body.known_fields() and profile.get("body"):
            merged.body = BodyMeasurements(**{
                key: value for key, value in profile["body"].items() if value is not None
            })
        if not merged.allergen and profile.get("material_allergy"):
            merged.allergen = list(profile["material_allergy"])

        primary = intents[0].intent
        missing = _missing_for(primary, merged)

        confidence = max(item.confidence for item in intents)
        if "after_sale" in hits:
            next_action: str = "handoff"
        elif missing or confidence < CONFIDENCE_THRESHOLD:
            next_action = "ask"
        else:
            next_action = "answer"

        return IntentResult(
            intents=intents,
            slots=merged,
            missing=missing,
            next_action=next_action,  # type: ignore[arg-type]
            reason=f"关键词命中：{', '.join(f'{i.intent}×{hits[i.intent]}' for i in intents)}",
        )


class OpenAICompatibleAnalyzer:
    """真实大模型接入点。任何异常都由调用方回退到规则分析器。"""

    def __init__(self, api_key: str, base_url: str, model: str) -> None:
        self.api_key = api_key
        self.base_url = base_url.rstrip("/")
        self.model = model

    def analyze(
        self,
        message: str,
        history: str = "",
        profile: dict[str, Any] | None = None,
        filled_slots: dict[str, Any] | None = None,
    ) -> IntentResult:
        user = UNDERSTAND_USER.format(
            profile=json.dumps(profile or {}, ensure_ascii=False),
            slots=json.dumps(filled_slots or {}, ensure_ascii=False),
            history=history or "无",
            message=message,
        )
        payload = {
            "model": self.model,
            "temperature": 0,
            "response_format": {"type": "json_object"},
            "messages": [
                {"role": "system", "content": UNDERSTAND_SYSTEM},
                {"role": "user", "content": user},
            ],
        }
        request = urllib.request.Request(
            f"{self.base_url}/chat/completions",
            data=json.dumps(payload).encode("utf-8"),
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {self.api_key}",
            },
            method="POST",
        )
        with urllib.request.urlopen(request, timeout=8) as response:
            body = json.loads(response.read().decode("utf-8"))
        content = body["choices"][0]["message"]["content"]
        return IntentResult.model_validate_json(content)


_ANALYZER: Analyzer | None = None


def get_analyzer() -> Analyzer:
    global _ANALYZER
    if _ANALYZER is not None:
        return _ANALYZER
    api_key = os.getenv(LLM_ENV["api_key"])
    base_url = os.getenv(LLM_ENV["base_url"], "https://api.openai.com/v1")
    model = os.getenv(LLM_ENV["model"], "gpt-4o-mini")
    _ANALYZER = (
        OpenAICompatibleAnalyzer(api_key, base_url, model) if api_key else RuleBasedAnalyzer()
    )
    return _ANALYZER


def set_analyzer(analyzer: Analyzer) -> None:
    """测试或灰度时替换分析器。"""
    global _ANALYZER
    _ANALYZER = analyzer


def fallback_result(message: str, error: str) -> IntentResult:
    """模型连续失败时的兜底结果：标记低置信度，交给澄清节点。"""
    result = RuleBasedAnalyzer().analyze(message)
    result.reason = f"{result.reason}；模型降级：{error}"
    result.next_action = "ask"
    result.missing = result.missing or ["intent"]
    return result