/** 工具层：统一返回 { ok, data, error }，异常不向上抛。 */

import { EASE_PREFERENCE, SIZE_TIE_MARGIN, SIZE_TOLERANCE_CM, SIZE_WEIGHTS, RETRIEVE_TOP_K } from "./config.js";
import { products, searchProducts } from "./rag.js";

export function ok(data) {
  return { ok: true, data, error: null };
}

export function fail(code, message, retryable = false) {
  return { ok: false, data: null, error: { code, message, retryable } };
}

export function guard(toolName, fn) {
  return (...args) => {
    try {
      return fn(...args);
    } catch (error) {
      return fail(`${toolName}_error`, `${toolName} 执行失败：${error?.message ?? error}`, true);
    }
  };
}

function round(value, digits = 3) {
  const factor = 10 ** digits;
  return Math.round((value + Number.EPSILON) * factor) / factor;
}

// ---------- 商品检索 ----------

export const catalogSearch = guard("catalog_search", ({
  query = "",
  brand = null,
  category = null,
  subcategory = null,
  budget = null,
  styles = null,
  season = null,
  occasions = null,
  excludeFabrics = null,
  topK = RETRIEVE_TOP_K,
} = {}) => {
  const relevance = new Map(searchProducts(query || (styles || []).join(" "), 100).map(([doc, score]) => [doc.doc_id, score]));
  const styleSet = new Set(styles || []);
  const occasionSet = new Set(occasions || []);
  const excludeSet = new Set(excludeFabrics || []);

  const candidates = products().filter((product) => {
    if (brand && product.brand !== brand) return false;
    if (category && product.category !== category) return false;
    if (subcategory && product.subcategory !== subcategory) return false;
    // 预算按「总价上限」处理：下限只是建议区间，不应过滤掉更便宜的单品
    if (budget && product.price > budget[1]) return false;
    if (styleSet.size && !product.style_tags.some((tag) => styleSet.has(tag))) return false;
    if (season && !product.seasons.includes(season)) return false;
    if (occasionSet.size && !product.occasions.some((item) => occasionSet.has(item))) return false;
    // 材质过敏是硬过滤：不能通过「内搭隔开」规避
    if (excludeSet.size && product.fabric_tags.some((tag) => excludeSet.has(tag))) return false;
    if ((product.stock ?? 0) <= 0) return false;
    return true;
  });

  const score = (product) => {
    const base = relevance.get(product.sku) ?? 0;
    const styleHit = product.style_tags.filter((tag) => styleSet.has(tag)).length;
    const occasionHit = product.occasions.filter((item) => occasionSet.has(item)).length;
    return base + styleHit * 0.6 + occasionHit * 0.3;
  };

  candidates.sort((left, right) => score(right) - score(left));
  return ok({ count: candidates.length, items: candidates.slice(0, topK) });
});

// ---------- 尺码计算 ----------

const DIMENSION_WEIGHTS = {
  bust: 0.4,
  waist: 0.3,
  hip: 0.3,
  shoulder: 0.2,
  stature: 0.1,
};

function rangeScore(value, bounds) {
  const [low, high] = bounds;
  if (low <= value && value <= high) return 1.0;
  const distance = value < low ? low - value : value - high;
  return Math.max(0, 1 - distance / SIZE_TOLERANCE_CM);
}

function estimateFromHeightWeight(body) {
  const estimated = {};
  const notes = [];
  const height = body.height;
  const weight = body.weight;
  if (!height || !weight) return [estimated, notes];
  const bust = round(0.55 * weight + 57, 1);
  estimated.bust = bust;
  estimated.waist = round(bust - 18, 1);
  estimated.hip = round(bust + 6, 1);
  estimated.shoulder = round(0.25 * height - 5.0, 1);
  notes.push("胸围/腰围/臀围由身高体重估算");
  return [estimated, notes];
}

function patternScore(chart, fitPreference) {
  const desiredEase = EASE_PREFERENCE[fitPreference || ""] ?? EASE_PREFERENCE["常规"];
  const actualEase = (chart.ease_cm ?? 4.0) + (chart.pattern_bias_cm ?? 0.0);
  return Math.max(0, Math.min(1, 1 - Math.abs(actualEase - desiredEase) / 8));
}

function returnsScore(sizeIndex, total, returnReasons) {
  if (!returnReasons || !returnReasons.length) return 0.7;
  const reasons = returnReasons.join(" ");
  let penalty = 0;
  if (reasons.includes("偏小")) {
    penalty += sizeIndex === 0 ? 0.35 : sizeIndex === 1 ? 0.15 : 0;
  }
  if (reasons.includes("偏大")) {
    penalty += sizeIndex === total - 1 ? 0.35 : sizeIndex === total - 2 ? 0.15 : 0;
  }
  return Math.max(0, 0.7 - penalty);
}

export const sizeCalc = guard("size_calc", (chart, body = {}, fitPreference = null, returnReasons = null) => {
  const measured = {};
  for (const key of Object.keys(DIMENSION_WEIGHTS)) {
    if (body[key] !== null && body[key] !== undefined) measured[key] = body[key];
  }
  let estimated = false;
  let estimationNotes = [];
  if (Object.keys(measured).length < 2) {
    const [estimatedValues, notes] = estimateFromHeightWeight(body);
    for (const [key, value] of Object.entries(estimatedValues)) {
      if (measured[key] === undefined) measured[key] = value;
    }
    estimated = Object.keys(estimatedValues).length > 0;
    estimationNotes = notes;
  }
  if (!Object.keys(measured).length) {
    return fail("insufficient_body_data", "缺少胸围/腰围/臀围等关键围度，无法计算尺码", false);
  }

  const sizes = chart.sizes;
  const pattern = patternScore(chart, fitPreference);
  const reasons = returnReasons || [];
  const fitScores = {};
  const breakdown = {};

  sizes.forEach((entry, index) => {
    let weightedSum = 0;
    let weightTotal = 0;
    for (const [key, weight] of Object.entries(DIMENSION_WEIGHTS)) {
      if (measured[key] !== undefined && Array.isArray(entry[key])) {
        weightedSum += weight * rangeScore(measured[key], entry[key]);
        weightTotal += weight;
      }
    }
    const circumference = weightTotal ? weightedSum / weightTotal : 0;
    const returns = returnsScore(index, sizes.length, reasons);
    const score = SIZE_WEIGHTS.circumference * circumference + SIZE_WEIGHTS.pattern * pattern + SIZE_WEIGHTS.returns * returns;
    fitScores[entry.size] = round(score, 3);
    breakdown[entry.size] = {
      circumference: round(circumference, 3),
      pattern: round(pattern, 3),
      returns: round(returns, 3),
    };
  });

  const ranked = Object.entries(fitScores).sort((left, right) => right[1] - left[1]);
  const [recommended, topScore] = ranked[0];
  const alternatives = ranked
    .slice(1)
    .filter(([, score]) => topScore - score >= 0)
    .slice(0, 2)
    .map(([size]) => size);

  const riskNotes = [];
  if (estimated) {
    riskNotes.push(`缺少实测围度，${estimationNotes.join("、")}，结论仅供初步参考。`);
  }
  if (ranked.length > 1 && topScore - ranked[1][1] < SIZE_TIE_MARGIN) {
    const tie = `${recommended} / ${ranked[1][0]}`;
    const suggestion = (chart.pattern_bias_cm ?? 0) < 0 ? "建议选大一码" : "可按松量偏好选择";
    riskNotes.push(`${tie} 处于临界区间（差值 < ${SIZE_TIE_MARGIN}），${suggestion}。`);
  }
  if (reasons.length) {
    riskNotes.push(`已结合历史退货反馈调整评分：${reasons.join("、")}。`);
  }
  riskNotes.push(chart.fit_note ?? "");

  return ok({
    recommended,
    alternatives,
    fit_scores: fitScores,
    breakdown,
    risk: riskNotes.filter(Boolean).join(" "),
    estimated,
    fit_note: chart.fit_note ?? null,
    source: {
      doc_id: chart.doc_id,
      brand: chart.brand,
      category: chart.category,
      version: chart.version ?? null,
      updated_at: chart.updated_at ?? null,
    },
  });
});

// ---------- 价格与库存 ----------

function nowIsoLocal() {
  const date = new Date();
  const pad = (value) => String(value).padStart(2, "0");
  const offset = -date.getTimezoneOffset();
  const sign = offset >= 0 ? "+" : "-";
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}` +
    `${sign}${pad(Math.floor(Math.abs(offset) / 60))}:${pad(Math.abs(offset) % 60)}`
  );
}

export const priceQuote = guard("price_quote", (skus) => {
  const quotes = [];
  const missing = [];
  for (const sku of skus) {
    const product = products().find((item) => item.sku === sku);
    if (!product) {
      missing.push(sku);
      continue;
    }
    quotes.push({
      sku,
      name: product.name,
      price: product.price,
      currency: product.currency ?? "CNY",
      queried_at: nowIsoLocal(),
    });
  }
  if (!quotes.length) return fail("price_unavailable", `未查到价格：${missing.join(", ")}`, true);
  return ok({ quotes, missing });
});

export const inventoryCheck = guard("inventory_check", (skus) => {
  const result = {};
  for (const sku of skus) {
    const product = products().find((item) => item.sku === sku);
    result[sku] = { in_stock: Boolean(product && (product.stock ?? 0) > 0), stock: product?.stock ?? 0 };
  }
  return ok(result);
});

// ---------- 画像（内存存储） ----------

const BODY_KEYS = ["height", "weight", "bust", "waist", "hip", "shoulder"];
const PROFILE_STORE = new Map();

function emptyProfile(userId) {
  return {
    user_id: userId,
    body: { height: null, weight: null, bust: null, waist: null, hip: null, shoulder: null },
    usual_size: null,
    style_prefs: [],
    budget: null,
    material_allergy: [],
    return_reasons: [],
    wardrobe: [],
    pending: {},
  };
}

function getProfile(userId) {
  if (!PROFILE_STORE.has(userId)) PROFILE_STORE.set(userId, emptyProfile(userId));
  return PROFILE_STORE.get(userId);
}

export const profileRead = guard("profile_read", (userId) => ok(getProfile(userId)));

export const profileWrite = guard("profile_write", (userId, patch, confirmed = false) => {
  const profile = getProfile(userId);
  if (!confirmed) {
    Object.assign(profile.pending, patch);
    return ok({ status: "pending", pending: profile.pending });
  }
  applyProfile(profile, patch);
  for (const key of Object.keys(patch)) delete profile.pending[key];
  return ok({ status: "committed", profile });
});

export function confirmPending(userId) {
  const profile = getProfile(userId);
  applyProfile(profile, profile.pending);
  profile.pending = {};
  return profile;
}

function applyProfile(profile, patch) {
  const bodyPatch = patch.body || {};
  if (Object.keys(bodyPatch).length) {
    for (const key of BODY_KEYS) {
      if (bodyPatch[key] !== null && bodyPatch[key] !== undefined) profile.body[key] = bodyPatch[key];
    }
  }
  for (const key of ["usual_size", "style_prefs", "budget", "material_allergy", "return_reasons", "wardrobe"]) {
    const value = patch[key];
    if (value === undefined || value === null || value === "") continue;
    if (Array.isArray(value) && !value.length) continue;
    profile[key] = value;
  }
}