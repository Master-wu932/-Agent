/** HTTP 服务：/health、/v1/chat、/v1/chat/resume，以及内置体验页。 */

import http from "node:http";
import { chat, resume } from "./advisor.js";
import { PAGE_HTML } from "./page.js";
import { integrationStatus, MAX_IMAGE_CHARS, readStyleJob, startStyleJob, waitStyleJob } from "./llm.js";

const PORT = Number(process.env.PORT || 8000);
const HOST = process.env.HOST || "0.0.0.0";
const MAX_BODY_BYTES = 6 * 1024 * 1024;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(response, status, payload) {
  const body = JSON.stringify(payload);
  response.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(body),
    "Cache-Control": "no-store",
  });
  response.end(body);
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    request.on("data", (chunk) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        reject(new HttpError(413, "请求体过大"));
        request.destroy();
        return;
      }
      chunks.push(chunk);
    });
    request.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    request.on("error", reject);
  });
}

async function readJson(request) {
  const raw = await readBody(request);
  if (!raw.trim()) throw new HttpError(400, "请求体不能为空");
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") throw new Error("not object");
    return parsed;
  } catch {
    throw new HttpError(400, "请求体必须是合法 JSON 对象");
  }
}

function readImage(body) {
  const raw = typeof body.image === "string" ? body.image.trim() : "";
  if (!raw) return "";
  if (raw.length > MAX_IMAGE_CHARS) throw new HttpError(413, "图片过大，请压缩后再试");
  if (!/^data:image\/(png|jpe?g|webp);base64,[A-Za-z0-9+/=]+$/.test(raw)) {
    throw new HttpError(400, "image 需为 png/jpeg/webp 的 data URL");
  }
  return raw;
}

function readState(body) {
  return typeof body.state === "string" && body.state.trim() ? body.state.trim() : null;
}

const GENDERS = ["女装", "男装", "中性"];

function readGender(body) {
  return GENDERS.includes(body.gender) ? body.gender : null;
}

/** 识图任务号只有本实例认得；任务在本实例就等结果，不在就退回让模型直接看图。 */
async function resolveStyle(styleJob, image) {
  if (!styleJob) return { styleAnalysis: null, image };
  const job = readStyleJob(styleJob);
  if (!job) return { styleAnalysis: null, image };
  if (job.status !== "running") return { styleAnalysis: job.analysis, image: null };
  const analysis = await waitStyleJob(styleJob, 18000);
  return { styleAnalysis: analysis, image: null };
}

async function handleChat(request, response) {
  const body = await readJson(request);
  const message = typeof body.message === "string" ? body.message.trim() : "";
  const image = readImage(body);
  const styleJob = typeof body.style_job === "string" ? body.style_job.trim() : "";
  if (!message && !image && !styleJob) throw new HttpError(400, "message 不能为空");
  const threadId = typeof body.thread_id === "string" && body.thread_id.trim() ? body.thread_id.trim() : null;
  const userId = typeof body.user_id === "string" && body.user_id.trim() ? body.user_id.trim() : "anonymous";
  const prompt = message || "请根据这张穿搭照片判断风格，并给出搭配建议。";
  const { styleAnalysis, image: directImage } = await resolveStyle(styleJob, image || null);
  sendJson(
    response,
    200,
    await chat({
      message: prompt,
      threadId,
      userId,
      image: directImage,
      styleAnalysis,
      state: readState(body),
      gender: readGender(body),
    }),
  );
}

async function handleStyleAnalyze(request, response, url) {
  if (request.method === "GET") {
    const jobId = url.searchParams.get("job_id") || "";
    const job = jobId ? readStyleJob(jobId) : null;
    if (!job) throw new HttpError(404, "识别任务不存在或已过期");
    sendJson(response, 200, job);
    return;
  }
  if (request.method !== "POST") throw new HttpError(405, "仅支持 GET / POST");
  const body = await readJson(request);
  const image = readImage(body);
  if (!image) throw new HttpError(400, "image 不能为空");
  sendJson(response, 200, { job_id: startStyleJob(image) });
}

async function handleResume(request, response) {
  const body = await readJson(request);
  const threadId = typeof body.thread_id === "string" ? body.thread_id.trim() : "";
  const reply = typeof body.reply === "string" ? body.reply.trim() : "";
  const image = readImage(body);
  const styleJob = typeof body.style_job === "string" ? body.style_job.trim() : "";
  if (!threadId) throw new HttpError(400, "thread_id 不能为空");
  if (!reply && !image && !styleJob) throw new HttpError(400, "reply 不能为空");
  const { styleAnalysis, image: directImage } = await resolveStyle(styleJob, image || null);
  const result = await resume({
    threadId,
    reply,
    image: directImage,
    styleAnalysis,
    state: readState(body),
    gender: readGender(body),
  });
  sendJson(response, 200, result);
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url || "/", "http://localhost");
  try {
    if (request.method === "GET" && url.pathname === "/health") {
      sendJson(response, 200, { status: "ok", llm: integrationStatus() });
      return;
    }
    if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/index.html")) {
      response.writeHead(200, {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Length": Buffer.byteLength(PAGE_HTML),
        "Cache-Control": "no-store",
      });
      response.end(PAGE_HTML);
      return;
    }
    if (url.pathname === "/v1/style/analyze") {
      await handleStyleAnalyze(request, response, url);
      return;
    }
    if (url.pathname === "/v1/chat") {
      if (request.method !== "POST") throw new HttpError(405, "仅支持 POST");
      await handleChat(request, response);
      return;
    }
    if (url.pathname === "/v1/chat/resume") {
      if (request.method !== "POST") throw new HttpError(405, "仅支持 POST");
      await handleResume(request, response);
      return;
    }
    sendJson(response, 404, { error: "接口不存在" });
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    if (status >= 500) console.error("[advisor] 请求处理失败", error);
    sendJson(response, status, { error: error?.message ?? "服务内部错误" });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`clothing advisor listening on http://${HOST}:${PORT}`);
});

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    server.close(() => process.exit(0));
  });
}