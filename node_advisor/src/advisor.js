/** 会话编排：理解 -> 澄清 / 专家 -> 合成，对应原 LangGraph 的节点与路由。 */

import { randomUUID } from "node:crypto";
import { MAX_CLARIFY_ROUNDS } from "./config.js";
import {
  BODY_KEYS,
  analyzeMessage,
  expertsOf,
  extractBody,
  extractBudget,
  normalizeIntent,
  normalizeSlots,
  refreshDecision,
  topConfidence,
} from "./analyzer.js";
import { composeAnswer, composeImageAnswer } from "./compose.js";
import { EXPERT_RUNNERS } from "./experts.js";
import { CLARIFY_FALLBACK, CLARIFY_QUESTION, BRAND_WORDS, CATEGORY_WORDS, OCCASION_WORDS, STYLE_WORDS } from "./text.js";
import { profileRead } from "./tools.js";
import { analyzeStyleImage, formatStyleContext, polishAnswer, polishReady } from "./llm.js";

const MAX_SESSIONS = 1000;
const sessions = new Map();
// 部署环境是多实例且无粘性会话，进程内 Map 会丢；把会话快照交给客户端回传，任何实例都能接着聊。
const STATE_VERSION = 1;
const MAX_STATE_CHARS = 262144;
const MAX_REPLAY_MESSAGES = 8;
const IMAGE_WAIT_MS = 22000;
// 带照片的提问里，这些词表示用户要的是成套商品推荐，而不是评价这身造型。
const IMAGE_REQUEST_WORDS = [
  "一套", "整身", "全身", "一身", "帮我搭", "怎么搭", "搭配方案", "换一套",
  "推荐", "买", "预算", "尺码", "码数", "多大码", "几码", "什么码",
  "面料", "材质", "价格", "多少钱", "对比", "平替",
];
// 这些词表示用户在问「这身怎么样」，直接按识图结果描述，不进入商品搭配。
const IMAGE_LOOK_WORDS = [
  "风格", "什么风", "好看", "适合", "场合", "版型", "剪裁", "配色", "颜色",
  "怎么样", "如何", "评价", "点评", "问题", "气质", "显瘦", "显高", "像什么",
];

function shouldAnswerFromImage(analysis, question) {
  if (!analysis?.ok) return false;
  const text = String(question ?? "").trim();
  if (!text) return true;
  if (IMAGE_REQUEST_WORDS.some((word) => text.includes(word))) return false;
  return IMAGE_LOOK_WORDS.some((word) => text.includes(word));
}

const GENDERS = ["女装", "男装", "中性"];

/** 前端选中的推荐取向写进画像，随 state 一起带回，后续轮次与换实例都能复用。 */
function applyGenderPreference(session, gender) {
  if (!GENDERS.includes(gender)) return;
  const profile = session.profile && typeof session.profile === "object" ? session.profile : {};
  profile.gender = gender;
  session.profile = profile;
}

function newSession(threadId, userId) {
  return {
    threadId,
    userId,
    messages: [],
    profile: null,
    intent: null,
    evidence: {},
    citations: [],
    answer: "",
    pendingQuestion: null,
    pendingSlot: null,
    pendingAnswer: null,
    clarifyCount: 0,
    insufficient: false,
    errors: [],
    trace: [],
    imageAnalysis: null,
  };
}

function getSession(threadId, userId = "anonymous") {
  if (!sessions.has(threadId)) {
    if (sessions.size >= MAX_SESSIONS) {
      const oldest = sessions.keys().next().value;
      if (oldest !== undefined) sessions.delete(oldest);
    }
    sessions.set(threadId, newSession(threadId, userId));
  }
  return sessions.get(threadId);
}

function sanitizeState(raw) {
  if (!raw || typeof raw !== "object" || raw.v !== STATE_VERSION || typeof raw.t !== "string" || !raw.t) return null;
  const state = {
    t: raw.t.slice(0, 80),
    u: typeof raw.u === "string" && raw.u ? raw.u.slice(0, 80) : "anonymous",
    m: Array.isArray(raw.m)
      ? raw.m
          .filter((item) => item && (item.role === "user" || item.role === "assistant") && typeof item.content === "string")
          .slice(-MAX_REPLAY_MESSAGES)
          .map((item) => ({ role: item.role, content: item.content.slice(0, 4000) }))
      : [],
    i: raw.i && typeof raw.i === "object" && raw.i.slots ? normalizeIntent(raw.i) : null,
    e: raw.e && typeof raw.e === "object" ? raw.e : {},
    c: Array.isArray(raw.c) ? raw.c.slice(0, 20) : [],
    q: typeof raw.q === "string" ? raw.q : null,
    s: typeof raw.s === "string" ? raw.s : null,
    a: typeof raw.a === "string" ? raw.a : null,
    n: Number.isInteger(raw.n) && raw.n >= 0 ? Math.min(raw.n, 20) : 0,
    f: Boolean(raw.f),
    x: Array.isArray(raw.x) ? raw.x.slice(-6) : [],
    p: raw.p && typeof raw.p === "object" ? raw.p : null,
    im: raw.im && typeof raw.im === "object" ? raw.im : null,
  };
  return state;
}

/** 会话快照编码：base64url(JSON)，随每次响应返回，前端原样回传。 */
export function encodeState(session) {
  const snapshot = {
    v: STATE_VERSION,
    t: session.threadId,
    u: session.userId,
    m: session.messages.slice(-MAX_REPLAY_MESSAGES),
    i: session.intent,
    e: session.evidence,
    c: session.citations,
    q: session.pendingQuestion,
    s: session.pendingSlot,
    a: session.pendingAnswer,
    n: session.clarifyCount,
    f: session.insufficient,
    x: session.errors.slice(-6),
    p: session.profile,
    im: session.imageAnalysis,
  };
  try {
    return Buffer.from(JSON.stringify(snapshot), "utf8").toString("base64url");
  } catch {
    return null;
  }
}

function decodeState(token) {
  if (typeof token !== "string" || !token || token.length > MAX_STATE_CHARS) return null;
  try {
    return sanitizeState(JSON.parse(Buffer.from(token, "base64url").toString("utf8")));
  } catch {
    return null;
  }
}

/** 用客户端带来的快照重建会话；本实例原有会话优先（保证同一实例内状态最新）。 */
function restoreSession(token, fallbackThreadId, fallbackUserId) {
  const state = decodeState(token);
  const threadId = state?.t || fallbackThreadId;
  if (!threadId) return null;
  const cached = sessions.get(threadId);
  if (cached) return cached;
  if (!state) return null;
  const session = newSession(threadId, state.u || fallbackUserId || "anonymous");
  session.messages = state.m;
  session.intent = state.i;
  session.evidence = state.e;
  session.citations = state.c;
  session.pendingQuestion = state.q;
  session.pendingSlot = state.s;
  session.pendingAnswer = state.a;
  session.clarifyCount = state.n;
  session.insufficient = state.f;
  session.errors = state.x;
  session.profile = state.p;
  session.imageAnalysis = state.im;
  sessions.set(threadId, session);
  return session;
}

/** 把本轮识别出的身材/风格写回画像，下一轮（乃至换实例后）都能复用。 */
function rememberProfile(session) {
  const slots = session.intent?.slots;
  if (!slots) return;
  const profile = session.profile && typeof session.profile === "object" ? session.profile : {};
  profile.body = profile.body && typeof profile.body === "object" ? profile.body : {};
  for (const key of BODY_KEYS) {
    const value = slots.body?.[key];
    if (typeof value === "number" && Number.isFinite(value)) profile.body[key] = value;
  }
  if (Array.isArray(slots.style) && slots.style.length) {
    const merged = [...(Array.isArray(profile.style_prefs) ? profile.style_prefs : []), ...slots.style];
    profile.style_prefs = [...new Set(merged)].slice(0, 6);
  }
  if (Array.isArray(slots.allergen) && slots.allergen.length) {
    const merged = [...(Array.isArray(profile.material_allergy) ? profile.material_allergy : []), ...slots.allergen];
    profile.material_allergy = [...new Set(merged)].slice(0, 6);
  }
  session.profile = profile;
}

/** 把照片识别结果并进当前意图槽位，追问阶段拿到照片也能影响结论。 */
function mergeStyleIntoIntent(session, analysis) {
  if (!analysis?.ok || !session.intent) return;
  const slots = normalizeSlots(session.intent.slots);
  const styleHits = STYLE_WORDS.filter((word) =>
    [...(analysis.style || []), ...(analysis.items || [])].some((tag) => tag.includes(word)),
  );
  if (styleHits.length) slots.style = [...new Set([...slots.style, ...styleHits])].slice(0, 4);
  if (!slots.occasion && Array.isArray(analysis.occasion) && analysis.occasion.length) {
    const matched = OCCASION_WORDS.find((word) => analysis.occasion.some((item) => item.includes(word)));
    if (matched) slots.occasion = matched;
  }
  session.intent = refreshDecision(session.intent, slots);
}

function withState(result, session) {
  return { ...result, state: encodeState(session) };
}

async function resolveAnalysis(image, styleAnalysis) {
  if (styleAnalysis) return styleAnalysis;
  if (!image) return null;
  return analyzeStyleImage(image, IMAGE_WAIT_MS);
}

function annotate(text, analysis) {
  if (!analysis?.ok) return text;
  const context = formatStyleContext(analysis);
  if (!context) return text;
  return text ? text + "\n" + context : context;
}

function lastUserText(messages) {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === "user") return messages[i].content;
  }
  return "";
}

function historyText(messages) {
  return messages.slice(-4).map((item) => `${item.role === "user" ? "用户" : "顾问"}：${item.content}`).join("\n");
}

function questionFor(slot) {
  return CLARIFY_QUESTION[slot] ?? CLARIFY_FALLBACK.replace("{slot}", slot);
}

/** 用澄清回答补槽位；只填用户明确回答的这一项，不触碰其它槽位。 */
export function applySlotAnswer(slots, slot, reply) {
  const next = normalizeSlots(slots);
  const key = slot || "intent";
  const text = String(reply ?? "").trim();

  if (key.startsWith("body.")) {
    const field = key.slice(5);
    const value = Number.parseFloat(text.replace(/[^\d.]/g, ""));
    if (BODY_KEYS.includes(field) && Number.isFinite(value)) {
      next.body = { ...next.body, [field]: value };
    }
    return next;
  }
  if (key === "budget") {
    next.budget = extractBudget(text) ?? next.budget;
  } else if (key === "brand") {
    next.brand = BRAND_WORDS.find((brand) => text.includes(brand)) ?? (text.slice(0, 40) || next.brand);
  } else if (key === "category") {
    next.category =
      Object.entries(CATEGORY_WORDS).find(([word]) => text.includes(word))?.[1] ?? (text.slice(0, 40) || next.category);
  } else if (key === "occasion") {
    next.occasion = OCCASION_WORDS.find((word) => text.includes(word)) ?? (text.slice(0, 40) || next.occasion);
  } else if (key === "style") {
    const matched = STYLE_WORDS.filter((word) => text.includes(word));
    next.style = matched.length ? matched : text ? [text.slice(0, 40)] : next.style;
  } else if (key === "body" && text) {
    Object.assign(next.body, extractBody(text));
  }
  return next;
}

async function understand(session) {
  const stored = profileRead(session.userId).data ?? {};
  const carried = session.profile && typeof session.profile === "object" ? session.profile : null;
  session.profile = carried
    ? { ...stored, ...carried, body: { ...(stored.body || {}), ...(carried.body || {}) } }
    : stored;
  session.insufficient = false;
  const previous = session.intent;

  if (session.pendingAnswer && session.pendingSlot && previous) {
    const slots = applySlotAnswer(previous.slots, session.pendingSlot, session.pendingAnswer);
    // 用户回答追问时常顺带补充身材数据，这里一并吸收，下一步不必再问一遍
    const extraBody = extractBody(session.pendingAnswer);
    if (Object.keys(extraBody).length) slots.body = { ...slots.body, ...extraBody };
    const intent = refreshDecision(previous, slots);
    session.intent = intent;
    session.pendingAnswer = null;
    session.pendingSlot = null;
    session.trace.push({ node: "understand", mode: "clarify_merge", missing: intent.missing });
    if (intent.next_action === "ask" && session.clarifyCount >= MAX_CLARIFY_ROUNDS) {
      session.intent = { ...intent, next_action: "answer" };
      session.insufficient = true;
    }
    rememberProfile(session);
    return;
  }

  const message = lastUserText(session.messages);
  const { result, errors } = await analyzeMessage(
    message,
    historyText(session.messages),
    session.profile,
    previous ? previous.slots : {},
  );
  let intent = result;
  if (intent.next_action === "ask" && session.clarifyCount >= MAX_CLARIFY_ROUNDS) {
    intent = { ...intent, next_action: "answer" };
    session.insufficient = true;
  }
  session.intent = intent;
  session.pendingQuestion = null;
  session.pendingSlot = null;
  session.errors.push(...errors);
  session.trace.push({
    node: "understand",
    intents: intent.intents.map((item) => item.intent),
    confidence: Math.round(topConfidence(intent) * 100) / 100,
    missing: intent.missing,
  });
  rememberProfile(session);
}

function mergeCitations(base, incoming) {
  const merged = [...base];
  for (const citation of incoming) {
    if (!merged.some((item) => item.doc_id === citation.doc_id)) merged.push(citation);
  }
  merged.sort((left, right) =>
    left.kind === right.kind
      ? left.doc_id < right.doc_id
        ? -1
        : left.doc_id > right.doc_id
          ? 1
          : 0
      : left.kind < right.kind
        ? -1
        : 1,
  );
  return merged;
}

function runExperts(session, names) {
  for (const name of names) {
    const runner = EXPERT_RUNNERS[name];
    if (!runner) continue;
    const result = runner({ slots: session.intent.slots, profile: session.profile ?? {} });
    for (const [key, value] of Object.entries(result.evidence ?? {})) {
      if (session.evidence[key] === undefined) session.evidence[key] = value;
    }
    session.citations = mergeCitations(session.citations, result.citations ?? []);
    session.errors.push(...(result.errors ?? []));
    session.trace.push(...(result.trace ?? []));
  }
}

async function finish(session, status) {
  const composed = composeAnswer({
    intent: session.intent,
    evidence: session.evidence,
    citations: session.citations,
    errors: session.errors,
    insufficient: session.insufficient,
  });
  let answer = composed.answer;
  if (status === "answered" && polishReady()) {
    const polished = await polishAnswer({ question: lastUserText(session.messages), draft: answer });
    if (polished) answer = polished;
  }
  session.answer = answer;
  session.citations = composed.citations;
  session.messages.push({ role: "assistant", content: answer });
  return {
    thread_id: session.threadId,
    status,
    answer,
    question: null,
    citations: composed.citations,
    evidence: session.evidence,
    errors: session.errors,
    image_analysis: session.imageAnalysis ?? null,
  };
}

function ask(session) {
  const missing = session.intent?.missing?.length ? session.intent.missing : ["intent"];
  const slot = missing[0];
  const question = questionFor(slot);
  session.pendingQuestion = question;
  session.pendingSlot = slot;
  session.trace.push({ node: "clarify", slot, asked: question });
  session.messages.push({ role: "assistant", content: question });
  return {
    thread_id: session.threadId,
    status: "need_input",
    answer: "",
    question,
    citations: session.citations,
    evidence: session.evidence,
    errors: session.errors,
    image_analysis: session.imageAnalysis ?? null,
  };
}

/** 照片风格问答：只描述照片，不推荐商品、不引用历史身材槽位。 */
function answerWithImage(session, analysis, freshAnalysis = analysis) {
  const answer = composeImageAnswer(analysis);
  session.answer = answer;
  session.messages.push({ role: "assistant", content: answer });
  session.trace.push({ node: "answer.image_look" });
  return {
    thread_id: session.threadId,
    status: "answered",
    answer,
    question: null,
    citations: [],
    evidence: {},
    errors: session.errors,
    image_analysis: freshAnalysis ?? null,
  };
}

async function decideAndRun(session) {
  const intent = session.intent;
  if (!intent) return ask(session);
  if (intent.next_action === "handoff") return finish(session, "handoff");
  if (intent.next_action === "ask") return ask(session);
  const names = expertsOf(intent);
  // 无专家可执行的意图（如闲聊）不硬答，转为澄清
  if (!names.length) return ask(session);
  runExperts(session, names);
  return finish(session, "answered");
}

export async function chat({
  message,
  threadId = null,
  userId = "anonymous",
  image = null,
  styleAnalysis = null,
  state = null,
  gender = null,
}) {
  const restored = restoreSession(state, threadId, userId);
  const id = restored ? restored.threadId : threadId || randomUUID();
  const session = restored || getSession(id, userId || "anonymous");
  applyGenderPreference(session, gender);
  let text = String(message ?? "").trim();
  const rawText = text;
  const analysis = await resolveAnalysis(image, styleAnalysis);
  if (analysis) session.imageAnalysis = analysis;
  text = annotate(text, analysis);
  session.messages.push({ role: "user", content: text });
  await understand(session);
  if (shouldAnswerFromImage(analysis || session.imageAnalysis, rawText)) {
    return withState(answerWithImage(session, analysis || session.imageAnalysis, analysis), session);
  }
  return withState(await decideAndRun(session), session);
}

export async function resume({ threadId, reply, image = null, styleAnalysis = null, state = null, gender = null }) {
  const session = restoreSession(state, threadId, null);
  const analysis = await resolveAnalysis(image, styleAnalysis);
  const rawReply = String(reply ?? "").trim();
  // 会话彻底丢失（既没快照也没缓存）时，按新问题直接作答，不让用户卡在报错上。
  if (!session) {
    const prompt = rawReply || "请根据这张穿搭照片判断风格，并给出搭配建议。";
    return chat({ message: prompt, threadId, image, styleAnalysis: analysis, gender });
  }
  applyGenderPreference(session, gender);
  if (analysis) {
    session.imageAnalysis = analysis;
    mergeStyleIntoIntent(session, analysis);
  }
  const userText = annotate(rawReply, analysis) || "（顾客上传了穿搭照片）";
  session.messages.push({ role: "user", content: userText });
  if (rawReply) {
    session.clarifyCount += 1;
    session.pendingAnswer = rawReply;
    await understand(session);
  } else {
    // 只发了照片：不拿占位文案去填槽位，只按照片信息重算下一步
    session.trace.push({ node: "understand", mode: "image_only" });
    if (session.intent) session.intent = refreshDecision(session.intent, normalizeSlots(session.intent.slots));
  }
  if (shouldAnswerFromImage(analysis || session.imageAnalysis, rawReply)) {
    return withState(answerWithImage(session, analysis || session.imageAnalysis, analysis), session);
  }
  return withState(await decideAndRun(session), session);
}