/** 三个专家：尺码 / 风格搭配 / 面料价格。输入 { slots, profile }，输出 evidence 片段。 */

import { RETRIEVE_TOP_K } from "./config.js";
import {
  chartDoc,
  docSnippet,
  lookupSizeChart,
  productDoc,
  searchKnowledge,
  toCitation,
} from "./rag.js";
import { catalogSearch, priceQuote, sizeCalc } from "./tools.js";

// ---------- 尺码专家 ----------

export function runSizeExpert({ slots = {}, profile = {} } = {}) {
  const chart = lookupSizeChart(slots.brand, slots.category);
  if (!chart) {
    // 该品牌无该品类尺码表：明确降级为通用参考，不给假精确值
    const hits = searchKnowledge("松量 围度 尺码表 选择", 2);
    return {
      evidence: { size: { degraded: true, note: "该品牌暂无该品类尺码表，只能提供通用尺码参考，不能给出具体码数。" } },
      citations: hits.map(([doc]) => toCitation(doc)),
      errors: [],
      trace: [{ node: "size.resolve", degraded: true }],
    };
  }

  const productResult = catalogSearch({
    brand: slots.brand,
    category: slots.category,
    budget: slots.budget ?? null,
    excludeFabrics: slots.allergen ?? [],
    topK: 1,
  });
  const product = productResult.ok && productResult.data.items.length ? productResult.data.items[0] : null;

  const result = sizeCalc(chart, slots.body || {}, slots.fit_preference ?? null, profile.return_reasons ?? []);
  if (!result.ok) {
    return {
      evidence: { size: { degraded: true, note: result.error.message } },
      citations: [],
      errors: [{ node: "size.calc", code: result.error.code, message: result.error.message }],
      trace: [{ node: "size.calculate", ok: false }],
    };
  }

  const evidence = { ...result.data };
  if (product) {
    evidence.product = {
      sku: product.sku,
      name: product.name,
      brand: product.brand,
      category: product.category,
      price: product.price,
    };
  }
  const citations = [toCitation(chartDoc(chart))];
  if (product) citations.push(toCitation(productDoc(product)));
  for (const [doc] of searchKnowledge("松量 围度 尺码", RETRIEVE_TOP_K - 1)) citations.push(toCitation(doc));

  return {
    evidence: { size: evidence },
    citations,
    errors: [],
    trace: [{ node: "size.calculate", recommended: evidence.recommended, fit_scores: evidence.fit_scores }],
  };
}

// ---------- 风格专家 ----------

function bodyType(body) {
  const { bust, waist, hip } = body || {};
  if (!bust || !waist) return null;
  if (waist / bust >= 0.82) return "apple";
  if (hip && hip - bust >= 6) return "pear";
  return "hourglass";
}

export function runStyleExpert({ slots = {}, profile = {} } = {}) {
  const occasion = slots.occasion || "通勤";
  const styles = slots.style?.length ? slots.style : profile.style_prefs?.length ? profile.style_prefs : ["极简"];
  const category = slots.category ?? null;
  const budget = slots.budget ?? profile.budget ?? null;
  const season = slots.season ?? null;
  const male = profile.gender === "男装";

  const query = [occasion, ...styles, category, "搭配"].filter(Boolean).join(" ");
  const knowledge = searchKnowledge(query, 8)
    // 风格知识只保留与用户偏好一致的条目，避免把街头/运动混进通勤方案
    .filter(([doc]) => !doc.metadata.style || styles.includes(doc.metadata.style))
    .slice(0, 4);
  const type = bodyType(slots.body || {});
  if (type) knowledge.push(...searchKnowledge("体型 适配", 1, { body_type: type }));

  let result = catalogSearch({
    query,
    budget,
    season,
    excludeFabrics: slots.allergen ?? [],
    topK: 10,
  });
  let candidates = result.ok ? result.data.items : [];

  // 风格/场合过滤过严导致无候选时，放宽为「同场合」召回，保证有可搭单品
  if (!candidates.length) {
    result = catalogSearch({
      occasions: [occasion],
      budget,
      excludeFabrics: slots.allergen ?? [],
      topK: 10,
    });
    candidates = result.ok ? result.data.items : [];
  }
  if (male) candidates = candidates.filter((product) => product.subcategory !== "dress");

  const citations = knowledge.map(([doc]) => toCitation(doc));
  if (!candidates.length) {
    return {
      evidence: { style: { outfit: [], degraded: true, note: "暂未找到满足条件的商品，建议放宽预算或品类后重试。" } },
      citations,
      errors: [],
      trace: [{ node: "style.retrieve", candidates: 0 }, { node: "style.build", degraded: true }],
    };
  }

  const bySlot = {};
  for (const product of candidates) {
    if (!bySlot[product.subcategory]) bySlot[product.subcategory] = [];
    bySlot[product.subcategory].push(product);
  }

  // 组合策略：连衣裙场景优先整身；其余走上装 + 下装
  const useDress = !male && Boolean(bySlot.dress?.length) && (category === null || category === "连衣裙");
  const needed = useDress ? ["dress"] : ["top", "bottom"].filter((slot) => bySlot[slot]?.length);
  for (const slot of ["outerwear", "shoes", "accessory"]) {
    if (bySlot[slot]?.length) needed.push(slot);
  }

  let remaining = budget ? Number(budget[1]) : null;
  const colors = new Set();
  const outfit = [];
  for (const slot of needed) {
    const product = pickProduct(bySlot[slot] || [], colors, remaining);
    if (!product) continue;
    const color = product.colors[0];
    colors.add(color);
    if (remaining !== null) remaining -= product.price;
    outfit.push({
      slot,
      sku: product.sku,
      name: product.name,
      price: product.price,
      color,
      reason: `风格标签 ${product.style_tags.join("/")} 与「${occasion}」场合匹配；主色 ${color}。`,
    });
    citations.push(toCitation(productDoc(product)));
  }

  if (!outfit.length) {
    return {
      evidence: { style: { outfit: [], degraded: true, note: "候选商品在预算与配色约束下无法组成完整搭配。" } },
      citations,
      errors: [],
      trace: [{ node: "style.build", degraded: true }],
    };
  }

  const total = outfit.reduce((sum, item) => sum + item.price, 0);
  const rationale = knowledge.slice(0, 2).map(([doc]) => `${doc.title}：${docSnippet(doc, 60)}`);
  let note = null;
  if (budget && total <= budget[1]) {
    note = `整套价格 ¥${Math.round(total)}，未超过预算上限 ¥${Math.round(budget[1])}。`;
  } else if (budget) {
    note = `整套价格 ¥${Math.round(total)}，超出预算上限 ¥${Math.round(budget[1])}，可去掉配饰或选择平替。`;
  }
  if (category && category !== "连衣裙") {
    note = `${note ? `${note} ` : ""}搭配以同场合基础款为主。`;
  }

  return {
    evidence: {
      style: {
        outfit,
        total_price: total,
        rationale,
        occasion,
        styles,
        degraded: false,
        note,
      },
    },
    citations,
    errors: [],
    trace: [{ node: "style.build", items: outfit.map((item) => item.sku) }],
  };
}

function pickProduct(candidates, colors, remaining) {
  for (const product of candidates) {
    if (remaining !== null && product.price > remaining) continue;
    if (colors.size >= 3 && !colors.has(product.colors[0])) continue;
    return product;
  }
  return null;
}

// ---------- 面料价格专家 ----------

export function runFabricExpert({ slots = {}, profile = {} } = {}) {
  const category = slots.category ?? null;
  const season = slots.season ?? null;
  const budget = slots.budget ?? profile.budget ?? null;
  const allergens = slots.allergen ?? [];

  const query = [category, season, "面料 成分 价格"].filter(Boolean).join(" ");
  let knowledge = searchKnowledge(query, 8)
    .filter(([doc]) => doc.metadata.topic === "fabric")
    .slice(0, 4);
  if (knowledge.length < 2) {
    knowledge.push(...searchKnowledge("面料 成分 护理", 2, { topic: "fabric" }));
  }

  const result = catalogSearch({
    query,
    category,
    budget,
    season,
    excludeFabrics: allergens,
    topK: 8,
  });
  const candidates = result.ok ? result.data.items : [];

  const citations = knowledge.map(([doc]) => toCitation(doc));
  for (const product of candidates) citations.push(toCitation(productDoc(product)));
  const fabricRows = knowledge.map(([doc]) => ({ name: doc.title, summary: docSnippet(doc, 70) }));

  if (!candidates.length) {
    return {
      evidence: {
        fabric: {
          fabric_rows: fabricRows,
          quotes: [],
          budget_note: null,
          plan: null,
          note: "没有满足品类/预算/材质条件的商品；面料知识仅供参考。",
        },
      },
      citations,
      errors: [],
      trace: [{ node: "fabric.plan", degraded: true }],
    };
  }

  const quoteResult = priceQuote(candidates.map((product) => product.sku));
  if (!quoteResult.ok) {
    // 价格不可用时严禁给估计值
    return {
      evidence: {
        fabric: {
          fabric_rows: fabricRows,
          quotes: [],
          budget_note: null,
          plan: null,
          note: "价格服务暂不可用，本次只提供面料建议，不输出价格估计。",
        },
      },
      citations,
      errors: [{ node: "fabric.price", code: quoteResult.error.code, message: quoteResult.error.message }],
      trace: [{ node: "fabric.plan", price_ok: false }],
    };
  }

  const bySku = new Map(candidates.map((product) => [product.sku, product]));
  const allQuotes = quoteResult.data.quotes;
  const maleQuotes =
    profile.gender === "男装"
      ? allQuotes.filter((item) => bySku.get(item.sku)?.subcategory !== "dress")
      : allQuotes;
  const quotes = maleQuotes.length ? maleQuotes : allQuotes;
  const ranked = [...quotes].sort((left, right) => left.price - right.price);
  const cheapest = ranked[0];
  const premium = ranked[ranked.length - 1];

  const tops = candidates.filter((product) => product.subcategory === "top");
  const bottoms = candidates.filter((product) => product.subcategory === "bottom");
  const planParts = [];
  if (tops.length && bottoms.length && budget) {
    const comboTop = tops[0];
    const comboBottom = bottoms[0];
    const total = comboTop.price + comboBottom.price;
    if (total <= budget[1]) {
      planParts.push(
        `组合方案：${comboTop.name}（¥${Math.round(comboTop.price)}）+ ` +
          `${comboBottom.name}（¥${Math.round(comboBottom.price)}）= ¥${Math.round(total)}。`,
      );
    }
  }
  if (premium.sku !== cheapest.sku) {
    planParts.push(
      `预算内首选 ${premium.name}（¥${Math.round(premium.price)}，` +
        `${bySku.get(premium.sku).fabric}）；` +
        `平替 ${cheapest.name}（¥${Math.round(cheapest.price)}）。`,
    );
  }
  const budgetNote = budget ? `预算上限 ¥${Math.round(budget[1])} 内共 ${quotes.length} 件可选。` : null;
  const note = allergens.length ? `已按材质禁忌（${allergens.join("、")}）硬过滤相关单品。` : null;

  return {
    evidence: {
      fabric: {
        fabric_rows: fabricRows,
        quotes,
        budget_note: budgetNote,
        plan: planParts.join(" ") || null,
        note,
      },
    },
    citations,
    errors: [],
    trace: [{ node: "fabric.plan", quotes: quotes.length }],
  };
}

export const EXPERT_RUNNERS = {
  size: runSizeExpert,
  style: runStyleExpert,
  fabric: runFabricExpert,
};