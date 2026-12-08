/** 极简 BM25 关键词索引：中文二元组 + 英文单词，三类索引严格隔离。 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATA_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "data");

function load(name) {
  return JSON.parse(fs.readFileSync(path.join(DATA_DIR, name), "utf8"));
}

let _products = null;
let _sizeCharts = null;
let _policies = null;
let _knowledge = null;

export function products() {
  if (_products === null) _products = load("products.json");
  return _products;
}

export function sizeCharts() {
  if (_sizeCharts === null) _sizeCharts = load("size_charts.json");
  return _sizeCharts;
}

export function policies() {
  if (_policies === null) _policies = load("policies.json");
  return _policies;
}

export function knowledgeDocs() {
  if (_knowledge === null) _knowledge = load("knowledge.json");
  return _knowledge;
}

/** 中文切字符二元组，英文切单词。 */
export function tokenize(text) {
  const lowered = String(text || "").toLowerCase();
  const tokens = (lowered.match(/[a-zA-Z0-9_]+/g) || []).filter((word) => word.length > 1);
  for (const chunk of lowered.match(/[\u4e00-\u9fff]+/g) || []) {
    if (chunk.length === 1) {
      tokens.push(chunk);
    } else {
      for (let i = 0; i < chunk.length - 1; i += 1) tokens.push(chunk.slice(i, i + 2));
    }
  }
  return tokens;
}

export function makeDoc({ doc_id, title, text, kind = "knowledge", updated_at = null, metadata = {} }) {
  return { doc_id, title, text, kind, updated_at, metadata };
}

export function docSnippet(doc, limit = 90) {
  const body = String(doc.text || "").trim().replace(/\n/g, " ");
  return body.length <= limit ? body : `${body.slice(0, limit)}…`;
}

export class KeywordIndex {
  constructor(name) {
    this.name = name;
    this.docs = [];
    this._tf = [];
    this._lengths = [];
    this._df = {};
  }

  add(docs) {
    for (const doc of docs) {
      const tokens = tokenize(`${doc.title} ${doc.text}`);
      const tf = {};
      for (const token of tokens) tf[token] = (tf[token] || 0) + 1;
      this.docs.push(doc);
      this._tf.push(tf);
      this._lengths.push(tokens.length);
      for (const token of new Set(Object.keys(tf))) {
        this._df[token] = (this._df[token] || 0) + 1;
      }
    }
  }

  static passesFilters(doc, filters) {
    if (!filters) return true;
    for (const [key, expected] of Object.entries(filters)) {
      if (expected === null || expected === undefined || expected === "" || (Array.isArray(expected) && expected.length === 0)) {
        continue;
      }
      const actual = doc.metadata[key];
      if (Array.isArray(actual)) {
        if (Array.isArray(expected)) {
          if (!expected.some((item) => actual.includes(item))) return false;
        } else if (!actual.includes(expected)) {
          return false;
        }
      } else if (Array.isArray(expected)) {
        if (!expected.includes(actual)) return false;
      } else if (actual !== expected) {
        return false;
      }
    }
    return true;
  }

  search(query, topK = 5, filters = null) {
    if (!this.docs.length) return [];
    const tokens = tokenize(query);
    if (!tokens.length) return [];
    const nDocs = this.docs.length;
    const avgLen = this._lengths.reduce((sum, len) => sum + len, 0) / Math.max(nDocs, 1);
    const k1 = 1.5;
    const b = 0.75;
    const scored = [];
    this.docs.forEach((doc, idx) => {
      if (!KeywordIndex.passesFilters(doc, filters)) return;
      const tf = this._tf[idx];
      let score = 0;
      for (const token of tokens) {
        const freq = tf[token];
        if (!freq) continue;
        const df = this._df[token] || 1;
        const idf = Math.log(1 + (nDocs - df + 0.5) / (df + 0.5));
        const norm = 1 - b + b * (this._lengths[idx] / Math.max(avgLen, 1e-6));
        score += (idf * (freq * (k1 + 1))) / (freq + k1 * norm);
      }
      if (score > 0) {
        const titleTokens = new Set(tokenize(doc.title));
        if (tokens.some((token) => titleTokens.has(token))) score *= 1.15;
        scored.push([doc, Math.round(score * 10000) / 10000]);
      }
    });
    scored.sort((left, right) => right[1] - left[1]);
    return scored.slice(0, topK);
  }
}

let _productIndex = null;
let _knowledgeIndex = null;
let _ruleIndex = null;

/** 商品索引：属性强过滤 + 描述文本稀疏召回。 */
export function productIndex() {
  if (_productIndex) return _productIndex;
  const index = new KeywordIndex("product");
  index.add(
    products().map((p) =>
      makeDoc({
        doc_id: p.sku,
        title: p.name,
        text: [p.name, p.description, p.fabric, p.style_tags.join(" "), p.occasions.join(" "), p.colors.join(" ")].join(" "),
        kind: "product",
        updated_at: p.updated_at ?? null,
        metadata: {
          brand: p.brand,
          category: p.category,
          subcategory: p.subcategory,
          price: p.price,
          seasons: p.seasons,
          styles: p.style_tags,
          occasions: p.occasions,
          fabrics: p.fabric_tags,
        },
      }),
    ),
  );
  _productIndex = index;
  return index;
}

/** 知识索引：风格体系、配色、面料属性、体型适配、松量等。 */
export function knowledgeIndex() {
  if (_knowledgeIndex) return _knowledgeIndex;
  const index = new KeywordIndex("knowledge");
  index.add(
    knowledgeDocs().map((item) =>
      makeDoc({
        doc_id: item.doc_id,
        title: item.title,
        text: item.text,
        kind: "knowledge",
        updated_at: item.updated_at ?? null,
        metadata: {
          topic: item.topic ?? null,
          style: item.style ?? null,
          fabric: item.fabric ?? null,
          occasions: item.occasions ?? [],
          body_type: item.body_type ?? null,
        },
      }),
    ),
  );
  _knowledgeIndex = index;
  return index;
}

/** 规则索引：退换政策 + 尺码表版型说明。 */
export function ruleIndex() {
  if (_ruleIndex) return _ruleIndex;
  const index = new KeywordIndex("rule");
  index.add(
    policies().map((item) =>
      makeDoc({
        doc_id: item.doc_id,
        title: item.title,
        text: item.text,
        kind: "rule",
        updated_at: item.updated_at ?? null,
        metadata: { keywords: item.keywords ?? [] },
      }),
    ),
  );
  for (const chart of sizeCharts()) {
    index.add([
      makeDoc({
        doc_id: chart.doc_id,
        title: `${chart.brand} ${chart.category}尺码表 ${chart.version}`,
        text: chart.fit_note,
        kind: "rule",
        updated_at: chart.updated_at ?? null,
        metadata: { brand: chart.brand, category: chart.category, doc_id: chart.doc_id },
      }),
    ]);
  }
  _ruleIndex = index;
  return index;
}

export function searchProducts(query, topK = 5, filters = null) {
  return productIndex().search(query, topK, filters);
}

export function searchKnowledge(query, topK = 5, filters = null) {
  return knowledgeIndex().search(query, topK, filters);
}

export function searchRules(query, topK = 3, filters = null) {
  return ruleIndex().search(query, topK, filters);
}

export function getProduct(sku) {
  return products().find((p) => p.sku === sku) ?? null;
}

/** 尺码表只能精确查询，禁止模型推断或跨品牌换算。 */
export function lookupSizeChart(brand, category) {
  if (!brand || !category) return null;
  return sizeCharts().find((chart) => chart.brand === brand && chart.category === category) ?? null;
}

export function chartDoc(chart) {
  const sizes = chart.sizes
    .map((item) => {
      const ranges = Object.entries(item)
        .filter(([key, value]) => key !== "size" && Array.isArray(value))
        .map(([key, value]) => `${key} ${value[0]}-${value[1]}cm`)
        .join("，");
      return `${item.size} 码 ${ranges}`;
    })
    .join("；");
  return makeDoc({
    doc_id: chart.doc_id,
    title: `${chart.brand} ${chart.category}尺码表 ${chart.version}`,
    text: `${chart.fit_note} ${sizes}`,
    kind: "rule",
    updated_at: chart.updated_at ?? null,
    metadata: { brand: chart.brand, category: chart.category },
  });
}

export function productDoc(product) {
  return makeDoc({
    doc_id: product.sku,
    title: product.name,
    text: `${product.description} 面料：${product.fabric}`,
    kind: "product",
    updated_at: product.updated_at ?? null,
  });
}

export function toCitation(doc) {
  return {
    doc_id: doc.doc_id,
    title: doc.title,
    snippet: docSnippet(doc),
    kind: doc.kind,
    updated_at: doc.updated_at ?? null,
  };
}