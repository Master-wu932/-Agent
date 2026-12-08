"""领域模型：所有模型输出与工具返回都以这里的 Pydantic 结构为准，禁止解析自然语言。"""

from __future__ import annotations

from typing import Any, Literal

from pydantic import BaseModel, Field, field_validator, model_validator

IntentName = Literal[
    "size_advice",
    "style_advice",
    "fabric_price",
    "outfit",
    "compare",
    "revise",
    "after_sale",
    "chitchat",
]
NextAction = Literal["answer", "ask", "handoff"]
ExpertName = Literal["size", "style", "fabric"]


class BodyMeasurements(BaseModel):
    """身材数据，单位 cm / kg。None 表示未知，不做推断。"""

    height: float | None = None
    weight: float | None = None
    bust: float | None = None
    waist: float | None = None
    hip: float | None = None
    shoulder: float | None = None

    def known_fields(self) -> list[str]:
        return [k for k, v in self.model_dump().items() if v is not None]

    def is_empty(self) -> bool:
        return not self.known_fields()


class UserProfile(BaseModel):
    """长期画像。pending 存模型抽取、尚未经用户确认的字段，确认后才转正。"""

    user_id: str = "anonymous"
    body: BodyMeasurements = Field(default_factory=BodyMeasurements)
    usual_size: str | None = None
    style_prefs: list[str] = Field(default_factory=list)
    budget: list[float] | None = None
    material_allergy: list[str] = Field(default_factory=list)
    return_reasons: list[str] = Field(default_factory=list)
    wardrobe: list[dict[str, Any]] = Field(default_factory=list)
    pending: dict[str, Any] = Field(default_factory=dict)


class SlotBundle(BaseModel):
    """本轮对话槽位。只存用户明确说过或可安全推断的值。"""

    category: str | None = None
    brand: str | None = None
    occasion: str | None = None
    season: str | None = None
    style: list[str] = Field(default_factory=list)
    budget: list[float] | None = None
    body: BodyMeasurements = Field(default_factory=BodyMeasurements)
    fit_preference: str | None = None  # 修身 / 常规 / 宽松
    allergen: list[str] = Field(default_factory=list)

    @field_validator("budget")
    @classmethod
    def _check_budget(cls, value: list[float] | None) -> list[float] | None:
        if value is not None and (len(value) != 2 or value[0] > value[1]):
            raise ValueError("budget 必须为 [最低, 最高] 且最低不高于最高")
        return value


class IntentItem(BaseModel):
    intent: IntentName
    sub_intent: str | None = None
    confidence: float = Field(ge=0.0, le=1.0)


class IntentResult(BaseModel):
    """一次结构化决策：意图 + 槽位 + 缺失项 + 下一步动作 + 理由。"""

    intents: list[IntentItem] = Field(default_factory=list)
    slots: SlotBundle = Field(default_factory=SlotBundle)
    missing: list[str] = Field(default_factory=list)
    next_action: NextAction = "answer"
    reason: str = ""

    @model_validator(mode="after")
    def _ensure_consistency(self) -> "IntentResult":
        # 无意图时不允许进入专家分支
        if not self.intents and self.next_action == "answer":
            self.next_action = "ask"
            self.missing = self.missing or ["intent"]
        # 需要澄清时必须给出缺失项，便于 clarify 节点提问
        if self.next_action == "ask" and not self.missing:
            self.missing = ["intent"]
        return self

    @property
    def top_confidence(self) -> float:
        return max((i.confidence for i in self.intents), default=0.0)

    def experts(self) -> list[ExpertName]:
        """把意图映射为需要执行的专家集合，去重且保持顺序。"""
        from .config import INTENT_TO_EXPERT

        names: list[ExpertName] = []
        for item in self.intents:
            expert = INTENT_TO_EXPERT.get(item.intent)
            if expert and expert not in names:
                names.append(expert)
        return names


class Citation(BaseModel):
    """事实性结论的出处。合成阶段只展示 citation，不允许无源结论。"""

    doc_id: str
    title: str
    snippet: str
    kind: Literal["product", "knowledge", "rule"] = "knowledge"
    updated_at: str | None = None


class OutfitItem(BaseModel):
    slot: Literal["top", "bottom", "shoes", "accessory", "outerwear", "dress"]
    sku: str
    name: str
    price: float
    color: str
    reason: str


class PriceQuote(BaseModel):
    sku: str
    name: str
    price: float
    currency: str = "CNY"
    queried_at: str


class ToolError(BaseModel):
    """统一错误结构，让上层能区分「查不到」与「服务异常」。"""

    code: str
    message: str
    retryable: bool = False


class ToolResult(BaseModel):
    ok: bool
    data: Any = None
    error: ToolError | None = None


class ChatRequest(BaseModel):
    message: str = Field(min_length=1)
    thread_id: str | None = None
    user_id: str = "anonymous"


class ResumeRequest(BaseModel):
    thread_id: str
    reply: str


class ChatResponse(BaseModel):
    thread_id: str
    status: Literal["answered", "need_input", "handoff", "error"]
    answer: str = ""
    question: str | None = None
    citations: list[Citation] = Field(default_factory=list)
    evidence: dict[str, Any] = Field(default_factory=dict)
    errors: list[dict[str, Any]] = Field(default_factory=list)