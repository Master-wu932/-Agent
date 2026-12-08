/** 合成节点：只使用 evidence 中的事实组织答复，不新增任何数字。 */

import { MAX_CITATIONS } from "./config.js";
import { searchRules, toCitation } from "./rag.js";

const SLOT_LABEL = {
  top: "上装",
  bottom: "下装",
  outerwear: "外套",
  dress: "连衣裙",
  shoes: "鞋",
  accessory: "配饰",
};

function fmtSize(evidence) {
  if (evidence.degraded) {
    return `【尺码】${evidence.note || "暂无该品牌尺码表，仅能提供通用参考。"}`;
  }
  const scoreText = Object.entries(evidence.fit_scores || {})
    .map(([size, score]) => `${size} ${score}`)
    .join(" / ");
  const lines = [
    `【尺码】推荐 ${evidence.recommended} 码` +
      (evidence.alternatives?.length ? `，备选 ${evidence.alternatives.join(", ")}` : "") +
      `（贴合分：${scoreText}）`,
  ];
  const product = evidence.product || {};
  if (Object.keys(product).length) {
    lines.push(`对应商品：${product.brand ?? ""} ${product.category ?? ""} · ${product.name ?? ""}`);
  }
  if (evidence.risk) lines.push(`注意：${evidence.risk}`);
  return lines.join("\n");
}

function fmtStyle(evidence) {
  const lines = ["【搭配】"];
  for (const item of evidence.outfit || []) {
    lines.push(`- ${SLOT_LABEL[item.slot] ?? item.slot}：${item.name}（¥${Math.round(item.price)}，${item.color}）— ${item.reason}`);
  }
  if (evidence.total_price !== null && evidence.total_price !== undefined) {
    lines.push(`整套合计约 ¥${Math.round(evidence.total_price)}`);
  }
  for (const reason of evidence.rationale || []) lines.push(`依据：${reason}`);
  if (evidence.note) lines.push(evidence.note);
  return lines.join("\n");
}

function fmtFabric(evidence) {
  const lines = ["【面料与价格】"];
  for (const row of evidence.fabric_rows || []) lines.push(`- ${row.name}：${row.summary}`);
  for (const quote of evidence.quotes || []) {
    lines.push(`- ${quote.name}：¥${Math.round(quote.price)}（查询于 ${quote.queried_at}）`);
  }
  if (evidence.budget_note) lines.push(evidence.budget_note);
  if (evidence.plan) lines.push(evidence.plan);
  if (evidence.note) lines.push(evidence.note);
  return lines.join("\n");
}

/** 针对「这张照片是什么风格 / 好看吗」这类问题，直接按识图结果作答，不进入商品搭配。 */
export function composeImageAnswer(analysis) {
  if (!analysis?.ok) return "";
  const lines = [analysis.summary ? `【照片分析】${analysis.summary}` : "【照片分析】"];
  if (analysis.style?.length) lines.push(`· 风格：${analysis.style.join(" / ")}`);
  if (analysis.items?.length) lines.push(`· 可见单品：${analysis.items.join("、")}`);
  if (analysis.palette?.length) lines.push(`· 配色：${analysis.palette.join(" + ")}`);
  if (analysis.fit) lines.push(`· 版型：${analysis.fit}`);
  if (analysis.occasion?.length) lines.push(`· 适合场合：${analysis.occasion.join("、")}`);

  const blocks = [lines.join("\n")];
  if (analysis.advice) blocks.push(`建议：${analysis.advice}`);
  blocks.push("以上只基于照片里的可见信息，没有引用你之前填写的身材数据。想按这身风格挑具体单品，可以说「帮我按这身风格搭一套通勤」。");
  return blocks.join("\n\n");
}

/**
 * @param {{intent: any, evidence?: object, citations?: any[], errors?: any[], insufficient?: boolean}} input
 */
export function composeAnswer({ intent = null, evidence = {}, citations = [], errors = [], insufficient = false }) {
  const sections = [];
  const collected = [...citations];

  if (insufficient) {
    const missing = intent?.missing?.length ? intent.missing.join("、") : "更多信息";
    sections.push(`目前还缺少：${missing}。为避免给出错误结论，我先不提供具体数值。`);
    sections.push("可以先按平时的尺码选择，或补充上面的信息后我再精确计算。");
  } else if (intent && intent.intents.some((item) => item.intent === "after_sale")) {
    const hits = searchRules("退货 换货 物流 售后", 2);
    if (hits.length) {
      const [doc] = hits[0];
      collected.push(toCitation(doc));
      sections.push(`【售后】${doc.text}`);
    } else {
      sections.push("【售后】暂未查到对应的售后条款，请以订单页说明为准。");
    }
  } else {
    if (evidence.size) sections.push(fmtSize(evidence.size));
    if (evidence.style) sections.push(fmtStyle(evidence.style));
    if (evidence.fabric) sections.push(fmtFabric(evidence.fabric));
    if (!sections.length) {
      sections.push("暂未查到可支撑结论的信息。可以补充品类、品牌或预算后我再查。");
    }
  }

  if (errors?.length) {
    sections.push(`部分信息暂不可用：${errors.map((err) => err.message ?? err.code ?? "").join("；")}`);
  }

  sections.push("以上尺码与价格结论仅供参考，价格以查询时间点为准，尺码建议以试穿为准。");

  const unique = new Map();
  for (const citation of collected) {
    if (!unique.has(citation.doc_id)) unique.set(citation.doc_id, citation);
  }
  const ordered = [...unique.values()]
    .sort((left, right) => (left.kind === right.kind ? (left.doc_id < right.doc_id ? -1 : left.doc_id > right.doc_id ? 1 : 0) : left.kind < right.kind ? -1 : 1))
    .slice(0, MAX_CITATIONS);
  if (ordered.length) {
    sections.push(`引用：\n${ordered.map((citation) => `- [${citation.doc_id}] ${citation.title}`).join("\n")}`);
  }

  return { answer: sections.join("\n\n"), citations: ordered };
}