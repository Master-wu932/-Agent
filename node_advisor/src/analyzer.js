/** 理解层：规则分析器（离线可跑）+ 可选 OpenAI 兼容接口，输出统一走结构校验。 */

import { CONFIDENCE_THRESHOLD, INTENT_TO_EXPERT } from "./config.js";
import {
  BRAND_WORDS,
  CATEGORY_WORDS,
  FABRIC_WORDS,
  INTENT_KEYWORDS,
  OCCASION_WORDS,
  SEASON_WORDS,
  STYLE_WORDS,
  UNDERSTAND_SYSTEM,
} from "./text.js";

export const BODY_KEYS = ["height", "weight", "bust", "waist", "hip", "shoulder"];

function clamp(value, low = 0, high = 1) {
  if (Number.isNaN(value)) return low;
  return Math.min(high, Math.max(low, value));
}

export function normalizeBody(body = {}) {
  const out = {};
  for (const key of BODY_KEYS) out[key] = body?.[key] ?? null;
  return out;
}

export function normalizeSlots(slots = {}) {
  const budget = Array.isArray(slots.budget) && slots.budget.length === 2
    ? [Number(slots.budget[0]), Number(slots.budget[1])]
    : null;
  return {
    category: slots.category ?? null,
    brand: slots.brand ?? null,
    occasion: slots.occasion ?? null,
    season: slots.season ?? null,
    style: Array.isArray(slots.style) ? [...slots.style] : [],
    budget,
    body: normalizeBody(slots.body),
    fit_preference: slots.fit_preference ?? null,
    allergen: Array.isArray(slots.allergen) ? [...slots.allergen] : [],
  };
}

/** 统一校验：无意图时不得进入专家分支；需要澄清时必须有缺失项。 */
export function normalizeIntent(raw = {}) {
  const intents = (Array.isArray(raw.intents) ? raw.intents : [])
    .filter((item) => item && typeof item.intent === "string")
    .map((item) => ({
      intent: item.intent,
      sub_intent: item.sub_intent ?? null,
      confidence: clamp(Number(item.confidence ?? 0.5)),
    }));
  let nextAction = ["answer", "ask", "handoff"].includes(raw.next_action) ? raw.next_action : "answer";
  let missing = Array.isArray(raw.missing) ? [...raw.missing] : [];
  if (!intents.length && nextAction === "answer") {
    nextAction = "ask";
    if (!missing.length) missing = ["intent"];
  }
  if (nextAction === "ask" && !missing.length) missing = ["intent"];
  return {
    intents,
    slots: normalizeSlots(raw.slots ?? {}),
    missing,
    next_action: nextAction,
    reason: raw.reason ?? "",
  };
}

export function topConfidence(intent) {
  return intent.intents.reduce((max, item) => Math.max(max, item.confidence), 0);
}

export function expertsOf(intent) {
  const names = [];
  for (const item of intent.intents) {
    const expert = INTENT_TO_EXPERT[item.intent];
    if (expert && !names.includes(expert)) names.push(expert);
  }
  return names;
}

// ---------- 槽位抽取 ----------

function searchPair(text, labels) {
  for (const label of labels) {
    const match = text.match(new RegExp(`${label}\\s*(?:是|为|[:：])?\\s*(\\d{2,3}(?:\\.\\d)?)`));
    if (match) return Number(match[1]);
  }
  return null;
}

/** 从自然语言里抽取身材数据，只接受带单位或明确关键词的数值。 */
export function extractBody(text) {
  const body = {};

  const heightMatch = text.match(/身高\s*(?:是|为|[:：])?\s*(\d{3})/) || text.match(/(\d{3})\s*(?:cm|厘米)/);
  if (heightMatch) {
    const height = Number(heightMatch[1]);
    if (height >= 140 && height <= 210) body.height = height;
  }

  const weightMatch = text.match(/体重\s*(?:是|为|[:：])?\s*(\d{2,3}(?:\.\d)?)\s*(斤|公斤|kg)?/);
  if (weightMatch) {
    let weight = Number(weightMatch[1]);
    if (weightMatch[2] === "斤") weight /= 2;
    if (weight >= 30 && weight <= 150) body.weight = Math.round(weight * 10) / 10;
  }

  // 兼容「165cm 52kg」这类省略关键词但带单位的写法
  const unitWeight = text.match(/(\d{2,3}(?:\.\d)?)\s*(kg|公斤|斤)/i);
  if (body.weight === undefined && unitWeight) {
    let weight = Number(unitWeight[1]);
    if (unitWeight[2] === "斤") weight /= 2;
    if (weight >= 30 && weight <= 150) body.weight = Math.round(weight * 10) / 10;
  }

  // 兼容「165/52」这种身高体重写法，避免误伤价格区间
  const pair = text.match(/\b(1[4-9]\d)\s*[/、]\s*(\d{2,3})\b/);
  if (pair && Number(pair[2]) >= 30 && Number(pair[2]) <= 150) {
    if (body.height === undefined) body.height = Number(pair[1]);
    if (body.weight === undefined) body.weight = Number(pair[2]);
  }

  const pairs = {
    bust: ["胸围", "胸"],
    waist: ["腰围", "腰"],
    hip: ["臀围", "臀"],
    shoulder: ["肩宽", "肩"],
  };
  for (const [key, labels] of Object.entries(pairs)) {
    const value = searchPair(text, labels);
    if (value !== null && value >= 30 && value <= 130) body[key] = value;
  }
  return body;
}

export function extractBudget(text) {
  const cleaned = text.replace(/，/g, ",");
  const rangeMatch = cleaned.match(/(\d{2,5})\s*(?:-|~|到|至)\s*(\d{2,5})/);
  if (rangeMatch) {
    const low = Number(rangeMatch[1]);
    const high = Number(rangeMatch[2]);
    if (low <= high) return [low, high];
  }
  const single = cleaned.match(/预算\s*(?:大概|大约|在|是|[:：])?\s*(\d{2,5})/);
  if (single) {
    const value = Number(single[1]);
    return [Math.round(value * 0.7), Math.round(value * 1.2)];
  }
  return null;
}

export function extractAllergens(text) {
  if (!text.includes("过敏") && !text.includes("不能穿") && !text.includes("不要")) return [];
  return FABRIC_WORDS.filter((fabric) => text.includes(fabric));
}

/** 「不要羊毛」这类否定表达是硬过滤条件，不应再算作面料价格意图。 */
export function stripNegatedFabrics(text) {
  let cleaned = text;
  for (const fabric of FABRIC_WORDS) {
    for (const prefix of ["不要", "不能穿", "不能", "别买", "避开", "拒绝"]) {
      cleaned = cleaned.split(`${prefix}${fabric}`).join("");
    }
  }
  return cleaned;
}

/** 识图结果是我们附加的上下文，不能当成用户说的话去命中意图（例如「版型合身」会误触尺码咨询）。 */
export function stripVisionContext(text) {
  return String(text ?? "").replace(/（顾客上传了穿搭照片，视觉识别结果：[^）]*）/g, " ").trim();
}

// ---------- 决策 ----------

export function missingFor(intentName, slots) {
  const missing = [];
  if (intentName === "size_advice") {
    if (!slots.category) missing.push("category");
    if (!slots.brand) missing.push("brand");
    const known = ["bust", "waist", "hip"].filter((key) => slots.body[key]);
    const hasHeightWeight = Boolean(slots.body.height && slots.body.weight);
    if (!known.length && !hasHeightWeight) missing.push("body.bust", "body.waist");
  } else if (intentName === "style_advice" || intentName === "outfit") {
    if (!slots.occasion && !slots.style.length) missing.push("occasion");
  } else if (intentName === "fabric_price" || intentName === "compare") {
    if (!slots.category) missing.push("category");
  }
  return missing;
}

/** 把本轮抽取合并到已有槽位：新值覆盖，身材数据逐字段合并。 */
export function mergeSlots(previous, extracted) {
  const base = normalizeSlots(previous || {});
  const fresh = normalizeSlots(extracted || {});
  const body = { ...base.body };
  for (const key of BODY_KEYS) {
    if (fresh.body[key] !== null) body[key] = fresh.body[key];
  }
  const merged = { ...base, body };
  for (const key of ["category", "brand", "occasion", "season", "fit_preference"]) {
    if (fresh[key] !== null && fresh[key] !== "") merged[key] = fresh[key];
  }
  if (fresh.style.length) merged.style = fresh.style;
  if (fresh.budget) merged.budget = fresh.budget;
  if (fresh.allergen.length) merged.allergen = fresh.allergen;
  return merged;
}

/** 槽位被澄清补齐后，重新计算缺失项与下一步动作，避免重复澄清。 */
export function refreshDecision(intent, slots) {
  const missing = [];
  for (const item of intent.intents) {
    for (const field of missingFor(item.intent, slots)) {
      if (!missing.includes(field)) missing.push(field);
    }
  }
  const handoff = intent.intents.some((item) => item.intent === "after_sale");
  const nextAction = handoff ? "handoff" : missing.length ? "ask" : "answer";
  return { ...intent, slots, missing, next_action: nextAction };
}

/** 离线规则分析器：用于本地开发、单测与 LLM 超时兜底。 */
export function analyzeRuleBased(message, history = "", profile = null, filledSlots = null) {
  const text = String(message ?? "").trim();
  const intentText = stripVisionContext(stripNegatedFabrics(text));
  let hits = {};
  for (const [intent, keywords] of Object.entries(INTENT_KEYWORDS)) {
    const count = keywords.filter((keyword) => intentText.includes(keyword)).length;
    if (count) hits[intent] = count;
  }
  if (!Object.keys(hits).length) hits = { chitchat: 1 };

  // 同一句话里「帮我搭一套通勤」同时命中 style 与 outfit，去掉被包含的泛意图
  if (hits.outfit && hits.style_advice) delete hits.style_advice;

  const intents = Object.entries(hits)
    .sort((left, right) => right[1] - left[1])
    .map(([intent, count]) => ({ intent, sub_intent: null, confidence: Math.min(0.95, 0.62 + 0.08 * Math.min(count, 4)) }));

  const slots = normalizeSlots({
    category: Object.entries(CATEGORY_WORDS).find(([word]) => text.includes(word))?.[1] ?? null,
    brand: BRAND_WORDS.find((brand) => text.includes(brand)) ?? null,
    occasion: OCCASION_WORDS.find((word) => text.includes(word)) ?? null,
    season: SEASON_WORDS.find((word) => text.includes(word)) ?? null,
    style: STYLE_WORDS.filter((word) => text.includes(word)),
    budget: extractBudget(text),
    body: extractBody(text),
    allergen: extractAllergens(text),
    fit_preference: ["修身", "合身", "贴身"].some((word) => text.includes(word))
      ? "修身"
      : ["宽松", "oversize", "Oversize"].some((word) => text.includes(word))
        ? "宽松"
        : null,
  });

  // 画像只补空槽位，不覆盖用户本轮明确说出的值
  const source = profile || {};
  const merged = mergeSlots(filledSlots || {}, slots);
  if (!merged.style.length && Array.isArray(source.style_prefs)) merged.style = [...source.style_prefs];
  const bodyKnown = BODY_KEYS.some((key) => merged.body[key] !== null);
  if (!bodyKnown && source.body) {
    merged.body = normalizeBody(
      Object.fromEntries(Object.entries(source.body).filter(([, value]) => value !== null && value !== undefined)),
    );
  }
  if (!merged.allergen.length && Array.isArray(source.material_allergy)) merged.allergen = [...source.material_allergy];

  const primary = intents[0].intent;
  const missing = missingFor(primary, merged);
  const confidence = topConfidence({ intents });

  let nextAction;
  if (hits.after_sale) nextAction = "handoff";
  else if (missing.length || confidence < CONFIDENCE_THRESHOLD) nextAction = "ask";
  else nextAction = "answer";

  return normalizeIntent({
    intents,
    slots: merged,
    missing,
    next_action: nextAction,
    reason: `关键词命中：${intents.map((item) => `${item.intent}×${hits[item.intent]}`).join(", ")}`,
  });
}

/** 模型连续失败时的兜底结果：标记低置信度，交给澄清节点。 */
export function fallbackResult(message, error) {
  const result = analyzeRuleBased(message);
  result.reason = `${result.reason}；模型降级：${error}`;
  result.next_action = "ask";
  if (!result.missing.length) result.missing = ["intent"];
  return result;
}

async function analyzeWithOpenAI(apiKey, message, history, profile, filledSlots) {
  const baseUrl = (process.env.CLOTHING_LLM_BASE_URL || "https://api.openai.com/v1").replace(/\/+$/, "");
  const model = process.env.CLOTHING_LLM_MODEL || "gpt-4o-mini";
  const user = [
    `用户画像（可空）：${JSON.stringify(profile || {})}`,
    `已有槽位（可空）：${JSON.stringify(filledSlots || {})}`,
    `对话摘要（最近几轮）：${history || "无"}`,
    `用户最新消息：${message}`,
    "请输出 IntentResult JSON。",
  ].join("\n");

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      temperature: 0,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: UNDERSTAND_SYSTEM },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(8000),
  });
  if (!response.ok) throw new Error(`LLM HTTP ${response.status}`);
  const body = await response.json();
  const content = body?.choices?.[0]?.message?.content;
  return normalizeIntent(JSON.parse(content));
}

/** 统一入口：配置了 API Key 走大模型，失败自动回退规则分析器。 */
export async function analyzeMessage(message, history = "", profile = null, filledSlots = null) {
  const apiKey = process.env.CLOTHING_LLM_API_KEY;
  if (apiKey) {
    try {
      return { result: await analyzeWithOpenAI(apiKey, message, history, profile, filledSlots), errors: [] };
    } catch (error) {
      const text = error?.message ?? String(error);
      return {
        result: fallbackResult(message, text),
        errors: [{ node: "understand", code: "llm_fallback", message: text }],
      };
    }
  }
  return { result: analyzeRuleBased(message, history, profile, filledSlots), errors: [] };
}