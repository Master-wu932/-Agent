/** 外部模型接入：Agicto 多模态风格识别 + DeepSeek 润色。全部通过环境变量配置，代码中不保存任何密钥。 */

import { randomUUID } from "node:crypto";

const DEFAULT_AGICTO_BASE = "https://api.agicto.cn/v1";
const DEFAULT_AGICTO_MODEL = "qwen3-vl-plus";
const DEFAULT_DEEPSEEK_BASE = "https://api.deepseek.com/v1";
const DEFAULT_DEEPSEEK_MODEL = "deepseek-chat";
const VISION_TIMEOUT_MS = 60000;
const POLISH_TIMEOUT_MS = 15000;
export const MAX_IMAGE_CHARS = 6 * 1024 * 1024;

function env(name, fallback) {
  const value = process.env[name];
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function endpoint(base) {
  return base.replace(/\/+$/, "") + "/chat/completions";
}

async function postChat(base, key, payload, timeoutMs) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(endpoint(base), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: "Bearer " + key,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    const raw = await response.text();
    if (!response.ok) throw new Error("模型服务返回 " + response.status + "：" + raw.slice(0, 180));
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      throw new Error("模型服务返回了非 JSON 内容");
    }
    const content = data?.choices?.[0]?.message?.content;
    if (typeof content !== "string" || !content.trim()) throw new Error("模型未返回内容");
    return content.trim();
  } finally {
    clearTimeout(timer);
  }
}

export function visionReady() {
  return Boolean(env("AGICTO_API_KEY", ""));
}

export function polishReady() {
  return Boolean(env("DEEPSEEK_API_KEY", ""));
}

export function integrationStatus() {
  return {
    vision: visionReady(),
    vision_model: visionReady() ? env("AGICTO_VISION_MODEL", DEFAULT_AGICTO_MODEL) : null,
    polish: polishReady(),
    polish_model: polishReady() ? env("DEEPSEEK_MODEL", DEFAULT_DEEPSEEK_MODEL) : null,
  };
}

function parseJsonBlock(text) {
  const cleaned = text.replace(/```json/gi, "").replace(/```/g, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start === -1 || end <= start) return null;
  try {
    const parsed = JSON.parse(cleaned.slice(start, end + 1));
    return parsed && typeof parsed === "object" ? parsed : null;
  } catch {
    return null;
  }
}

function asList(value, limit) {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => typeof item === "string" && item.trim())
    .map((item) => item.trim().slice(0, 24))
    .slice(0, limit);
}

const VISION_SYSTEM = [
  "你是服装买手与造型师，只做客观的视觉观察，不做推销。",
  "根据照片判断：整体风格、可见单品、主色与配色关系、版型松紧、适合的场合。",
  "只输出 JSON，不要任何解释文字，格式：",
  '{"summary":"一句话总结这身造型","style":["风格词1","风格词2"],"items":["单品1","单品2"],"palette":["主色","辅色"],"occasion":["场合1"],"fit":"版型描述","advice":"一条克制的改进建议"}',
].join("\n");

/** 识别穿搭照片，返回结构化结果；失败时返回 ok:false，调用方降级为纯文本对话。 */
export async function analyzeStyleImage(dataUrl, timeoutMs = VISION_TIMEOUT_MS) {
  if (!visionReady()) return { ok: false, error: "未配置 AGICTO_API_KEY，图片识别未启用" };
  const base = env("AGICTO_BASE_URL", DEFAULT_AGICTO_BASE);
  const key = env("AGICTO_API_KEY", "");
  const model = env("AGICTO_VISION_MODEL", DEFAULT_AGICTO_MODEL);
  try {
    const content = await postChat(
      base,
      key,
      {
        model,
        temperature: 0.2,
        max_tokens: 500,
        messages: [
          { role: "system", content: VISION_SYSTEM },
          {
            role: "user",
            content: [
              { type: "text", text: "请识别这张穿搭照片，按约定 JSON 输出。" },
              { type: "image_url", image_url: { url: dataUrl } },
            ],
          },
        ],
      },
      timeoutMs,
    );
    const parsed = parseJsonBlock(content);
    if (!parsed) return { ok: false, error: "图片识别结果无法解析" };
    return {
      ok: true,
      summary: typeof parsed.summary === "string" ? parsed.summary.slice(0, 160) : "",
      style: asList(parsed.style, 4),
      items: asList(parsed.items, 6),
      palette: asList(parsed.palette, 4),
      occasion: asList(parsed.occasion, 3),
      fit: typeof parsed.fit === "string" ? parsed.fit.slice(0, 60) : "",
      advice: typeof parsed.advice === "string" ? parsed.advice.slice(0, 200) : "",
    };
  } catch (error) {
    const aborted = error?.name === "AbortError";
    const reason = aborted ? "识别超时（模型响应过慢），可换一张更小的照片再试" : String(error?.message ?? "图片识别失败");
    console.warn("[llm] 识图失败：", reason);
    return { ok: false, error: reason };
  }
}

const STYLE_JOBS = new Map();
const STYLE_JOB_TTL_MS = 10 * 60 * 1000;

/** 识图较慢，放到后台执行：先返回任务号，前端轮询拿结果，避免请求被网关超时切断。 */
export function startStyleJob(dataUrl) {
  const jobId = randomUUID();
  const now = Date.now();
  for (const [key, job] of STYLE_JOBS) {
    if (now - job.startedAt > STYLE_JOB_TTL_MS) STYLE_JOBS.delete(key);
  }
  STYLE_JOBS.set(jobId, { status: "running", analysis: null, startedAt: now });
  analyzeStyleImage(dataUrl).then((analysis) => {
    const job = STYLE_JOBS.get(jobId);
    if (!job) return;
    job.status = analysis?.ok ? "done" : "failed";
    job.analysis = analysis;
  });
  return jobId;
}

export function readStyleJob(jobId) {
  const job = STYLE_JOBS.get(jobId);
  if (!job) return null;
  return { job_id: jobId, status: job.status, analysis: job.analysis };
}

/** 发消息时等一会儿后台识别结果；超时则先按纯文本回答。 */
export async function waitStyleJob(jobId, maxMs) {
  const deadline = Date.now() + maxMs;
  for (;;) {
    const job = STYLE_JOBS.get(jobId);
    if (!job) return null;
    if (job.status !== "running") return job.analysis;
    if (Date.now() >= deadline) return null;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
}

/** 把识别结果拼成一段供规则引擎理解的中文上下文。 */
export function formatStyleContext(analysis) {
  if (!analysis || !analysis.ok) return "";
  const parts = [];
  if (analysis.style.length) parts.push("风格 " + analysis.style.join("、"));
  if (analysis.items.length) parts.push("可见单品 " + analysis.items.join("、"));
  if (analysis.palette.length) parts.push("配色 " + analysis.palette.join("、"));
  if (analysis.fit) parts.push("版型 " + analysis.fit);
  if (analysis.occasion.length) parts.push("适合场合 " + analysis.occasion.join("、"));
  if (analysis.summary) parts.push(analysis.summary);
  if (!parts.length) return "";
  return "（顾客上传了穿搭照片，视觉识别结果：" + parts.join("；") + "。）";
}

const POLISH_SYSTEM = [
  "你是中文服装顾问的润稿编辑，只做语言润色，不改变任何结论。",
  "硬性要求：保留原文全部数字、尺码结论、价格、风险提示与保留原文的出处标注；不得新增品牌、商品或数据；不得删除风险提示；不写 Markdown 标题、加粗、表格或代码块；分点统一用「· 」开头；总长度不超过原文的 1.4 倍。",
  "只输出润色后的正文，不要复述顾客问题、输入标签（如「顾客问题」「规则引擎原答案」）或任何前言说明。",
].join("\n");

/** 模型偶尔会连输入标签一起复述，这里把回声剥掉，只留正文。 */
function stripPromptEcho(text) {
  let out = text.trim();
  const markers = ["规则引擎原答案：", "规则引擎原答案:", "原答案："];
  for (const marker of markers) {
    const index = out.lastIndexOf(marker);
    if (index !== -1) {
      out = out.slice(index + marker.length).trim();
      break;
    }
  }
  if (out.startsWith("顾客问题")) {
    const lineEnd = out.indexOf("\n");
    out = lineEnd === -1 ? "" : out.slice(lineEnd + 1).trim();
  }
  return out;
}

/** 让 DeepSeek 润色规则引擎给出的答案；任何异常或质量不达标都回退原文。 */
export async function polishAnswer({ question, draft }) {
  if (!polishReady() || !draft || draft.length < 40) return null;
  const base = env("DEEPSEEK_BASE_URL", DEFAULT_DEEPSEEK_BASE);
  const key = env("DEEPSEEK_API_KEY", "");
  const model = env("DEEPSEEK_MODEL", DEFAULT_DEEPSEEK_MODEL);
  try {
    const content = await postChat(
      base,
      key,
      {
        model,
        temperature: 0.3,
        max_tokens: 900,
        messages: [
          { role: "system", content: POLISH_SYSTEM },
          {
            role: "user",
            content: "顾客问题：" + (question || "（未提供）") + "\n\n规则引擎原答案：\n" + draft,
          },
        ],
      },
      POLISH_TIMEOUT_MS,
    );
    const text = stripPromptEcho(content);
    if (!text || text.length < draft.length * 0.6 || text.length > draft.length * 2.2) return null;
    return text;
  } catch (error) {
    console.warn("[llm] 润色失败，回退规则答案：", error?.message ?? error);
    return null;
  }
}