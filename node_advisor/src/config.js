/** 全局配置：阈值、权重、超时。所有可调参数集中在这里。 */

// 意图置信度门控：低于该值走澄清，而不是硬答
export const CONFIDENCE_THRESHOLD = 0.6;

// 同一轮会话最多澄清次数，防止澄清死循环
export const MAX_CLARIFY_ROUNDS = 4;

// 尺码贴合分权重：围度匹配 / 版型偏差 / 历史退货反馈
export const SIZE_WEIGHTS = {
  circumference: 0.55,
  pattern: 0.25,
  returns: 0.20,
};

// 第一码与第二码贴合分差值小于该值时，判定为「临界」，必须给出风险提示
export const SIZE_TIE_MARGIN = 0.05;

// 围度超出尺码区间后，每偏差 1cm 的扣分斜率；超过该容差直接判 0
export const SIZE_TOLERANCE_CM = 4.0;

// 松量偏好到厘米的映射
export const EASE_PREFERENCE = {
  修身: 0.0,
  常规: 4.0,
  宽松: 8.0,
};

// 每个专家的检索召回数与最终引用上限
export const RETRIEVE_TOP_K = 5;
export const MAX_CITATIONS = 8;

// 支持的领域意图 -> 专家节点名
export const INTENT_TO_EXPERT = {
  size_advice: "size",
  style_advice: "style",
  outfit: "style",
  fabric_price: "fabric",
  compare: "fabric",
};

// 需要售后/人工兜底的意图，不进专家子图
export const HANDOFF_INTENTS = new Set(["after_sale"]);