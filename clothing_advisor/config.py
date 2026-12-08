"""全局配置：阈值、权重、超时。所有可调参数集中在这里，便于评估时统一改动。"""

from __future__ import annotations

# 意图置信度门控：低于该值走澄清，而不是硬答
CONFIDENCE_THRESHOLD = 0.6

# 同一轮会话最多澄清次数，防止澄清死循环
MAX_CLARIFY_ROUNDS = 4

# LangGraph 递归上限，兜底保护
RECURSION_LIMIT = 25

# 尺码贴合分权重：围度匹配 / 版型偏差 / 历史退货反馈
SIZE_WEIGHTS = {
    "circumference": 0.55,
    "pattern": 0.25,
    "returns": 0.20,
}

# 第一码与第二码贴合分差值小于该值时，判定为「临界」，必须给出风险提示
SIZE_TIE_MARGIN = 0.05

# 围度超出尺码区间后，每偏差 1cm 的扣分斜率；超过该容差直接判 0
SIZE_TOLERANCE_CM = 4.0

# 松量偏好到厘米的映射：用户说「修身 / 常规 / 宽松」时对应的目标松量
EASE_PREFERENCE = {
    "修身": 0.0,
    "常规": 4.0,
    "宽松": 8.0,
}

# 工具默认超时（毫秒）。本骨架为本地 mock，仅用于结构化表达契约
TOOL_TIMEOUT_MS = {
    "catalog_search": 1500,
    "size_calc": 1000,
    "price_quote": 1500,
    "inventory_check": 1000,
    "profile_read": 800,
    "profile_write": 800,
}

# 每个专家的检索召回数与最终引用上限
RETRIEVE_TOP_K = 5
MAX_CITATIONS = 8

# 多意图最多并行展开的专家数
MAX_PARALLEL_EXPERTS = 3

# 支持的领域意图 -> 专家节点名
INTENT_TO_EXPERT = {
    "size_advice": "size",
    "style_advice": "style",
    "outfit": "style",
    "fabric_price": "fabric",
    "compare": "fabric",
}

# 需要售后/人工兜底的意图，不进专家子图
HANDOFF_INTENTS = {"after_sale"}

# 可选：设置环境变量后启用真实大模型（OpenAI 兼容协议），否则用规则分析器
LLM_ENV = {
    "api_key": "CLOTHING_LLM_API_KEY",
    "base_url": "CLOTHING_LLM_BASE_URL",
    "model": "CLOTHING_LLM_MODEL",
}