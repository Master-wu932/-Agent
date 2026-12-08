"""极简 BM25 风格的内存关键词索引。

说明：骨架阶段不引入向量库，用「字符二元组 + BM25」模拟混合检索中的稀疏召回；
接口与真实检索层一致（add/search/filters），后续可替换为 dense + BM25 混合召回。
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass, field
from typing import Any

_ASCII_WORD = re.compile(r"[a-zA-Z0-9_]+")
_CJK = re.compile(r"[\u4e00-\u9fff]+")


def tokenize(text: str) -> list[str]:
    """中文切字符二元组，英文切单词，兼顾中文短查询与英文术语。"""
    text = (text or "").lower()
    tokens: list[str] = [w for w in _ASCII_WORD.findall(text) if len(w) > 1]
    for chunk in _CJK.findall(text):
        if len(chunk) == 1:
            tokens.append(chunk)
        else:
            tokens.extend(chunk[i : i + 2] for i in range(len(chunk) - 1))
    return tokens


@dataclass
class Doc:
    doc_id: str
    title: str
    text: str
    kind: str = "knowledge"
    updated_at: str | None = None
    metadata: dict[str, Any] = field(default_factory=dict)

    def snippet(self, limit: int = 90) -> str:
        body = self.text.strip().replace("\n", " ")
        return body if len(body) <= limit else body[:limit] + "…"


class KeywordIndex:
    """一个索引实例只承载一类文档，严禁跨类混库。"""

    def __init__(self, name: str) -> None:
        self.name = name
        self.docs: list[Doc] = []
        self._tf: list[dict[str, int]] = []
        self._lengths: list[int] = []
        self._df: dict[str, int] = {}

    def add(self, docs: list[Doc]) -> None:
        for doc in docs:
            tokens = tokenize(f"{doc.title} {doc.text}")
            tf: dict[str, int] = {}
            for token in tokens:
                tf[token] = tf.get(token, 0) + 1
            self.docs.append(doc)
            self._tf.append(tf)
            self._lengths.append(len(tokens))
            for token in set(tf):
                self._df[token] = self._df.get(token, 0) + 1

    @staticmethod
    def _passes_filters(doc: Doc, filters: dict[str, Any] | None) -> bool:
        if not filters:
            return True
        for key, expected in filters.items():
            if expected in (None, [], ""):
                continue
            actual = doc.metadata.get(key)
            if isinstance(actual, list):
                if isinstance(expected, list):
                    if not set(expected) & set(actual):
                        return False
                elif expected not in actual:
                    return False
            elif isinstance(expected, list):
                if actual not in expected:
                    return False
            elif actual != expected:
                return False
        return True

    def search(
        self,
        query: str,
        top_k: int = 5,
        filters: dict[str, Any] | None = None,
    ) -> list[tuple[Doc, float]]:
        if not self.docs:
            return []
        tokens = tokenize(query)
        if not tokens:
            return []
        n_docs = len(self.docs)
        avg_len = sum(self._lengths) / max(n_docs, 1)
        k1, b = 1.5, 0.75
        scored: list[tuple[Doc, float]] = []
        for idx, doc in enumerate(self.docs):
            if not self._passes_filters(doc, filters):
                continue
            tf = self._tf[idx]
            score = 0.0
            for token in tokens:
                freq = tf.get(token)
                if not freq:
                    continue
                df = self._df.get(token, 1)
                idf = math.log(1 + (n_docs - df + 0.5) / (df + 0.5))
                norm = 1 - b + b * (self._lengths[idx] / max(avg_len, 1e-6))
                score += idf * (freq * (k1 + 1)) / (freq + k1 * norm)
            if score > 0:
                # 标题命中的文档额外加权，提升「风格/面料」这类主题词的召回准确率
                if any(token in tokenize(doc.title) for token in tokens):
                    score *= 1.15
                scored.append((doc, round(score, 4)))
        scored.sort(key=lambda item: item[1], reverse=True)
        return scored[:top_k]