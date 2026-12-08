/** 内置单页界面：用于人工体验顾问对话，不引入任何外部资源。 */

export const PAGE_HTML = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="color-scheme" content="dark" />
<title>服装顾问室 · 尺码 / 搭配 / 面料</title>
<style>
:root {
  --bg: #0f1013;
  --panel: #171920;
  --panel-2: #1c1f27;
  --raised: #14161c;
  --ink: #f1ece2;
  --ink-2: #a8a397;
  --ink-3: #77746c;
  --line: #2b2e37;
  --line-strong: #3b3f4a;
  --accent: #c9a96b;
  --accent-ink: #1a160f;
  --accent-soft: rgba(201, 169, 107, 0.1);
  --user-bg: #c9a96b;
  --user-ink: #1a160f;
  --radius: 12px;
  --radius-sm: 8px;
  --serif: Georgia, "Times New Roman", "Songti SC", "SimSun", serif;
  --sans: "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", system-ui, sans-serif;
  --mono: ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace;
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html { -webkit-text-size-adjust: 100%; }
body {
  margin: 0;
  min-height: 100vh;
  background: var(--bg);
  background-image: radial-gradient(80% 50% at 50% -12%, rgba(201, 169, 107, 0.1), transparent 70%);
  color: var(--ink);
  font-family: var(--sans);
  font-size: 16px;
  line-height: 1.7;
  -webkit-font-smoothing: antialiased;
}
body::before, body::after { content: none !important; }
::selection { background: rgba(201, 169, 107, 0.3); }

.shell {
  position: relative;
  max-width: 1180px;
  margin: 0 auto;
  padding: 28px 20px 48px;
  display: grid;
  grid-template-columns: 300px minmax(0, 1fr);
  gap: 20px;
  align-items: start;
}

/* ---------- 左栏 ---------- */
.rail {
  position: sticky;
  top: 24px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35);
}
.masthead { display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; padding-bottom: 14px; border-bottom: 1px solid var(--line); }
.kicker { font-size: 11px; letter-spacing: 0.18em; color: var(--accent); }
.wordmark { margin: 6px 0 0; font-family: var(--serif); font-size: 26px; font-weight: 600; line-height: 1.25; letter-spacing: 0.01em; color: var(--ink); }
.wordmark-en { display: block; margin-top: 5px; font-family: var(--mono); font-size: 10.5px; font-weight: 400; letter-spacing: 0.24em; text-transform: uppercase; color: var(--ink-2); }
.stamp {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 54px;
  height: 54px;
  border: 1.5px solid var(--accent);
  border-radius: 50%;
  color: var(--accent);
  font-family: var(--mono);
  font-size: 9.5px;
  letter-spacing: 0.1em;
  line-height: 1.6;
  text-align: center;
}
.lede { margin: 0; font-size: 13.5px; line-height: 1.8; color: var(--ink-2); }
.lede strong { color: var(--ink); font-weight: 600; }

.panel { padding: 14px 0 0; border-top: 1px solid var(--line); background: none; box-shadow: none; }
.rail .panel:first-of-type { padding-top: 0; border-top: 0; }
.panel-title {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 10px;
  font-family: var(--sans);
  font-size: 12px;
  font-weight: 500;
  letter-spacing: 0.08em;
  color: var(--ink-2);
}
.panel-title::after { content: ""; flex: 1; border-top: 1px solid var(--line); }

/* 性别偏好 */
.seg { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 4px; background: var(--raised); border: 1px solid var(--line); border-radius: 12px; }
.seg button { padding: 8px 0; border: 0; border-radius: var(--radius-sm); background: transparent; color: var(--ink-2); font: inherit; font-size: 13.5px; cursor: pointer; transition: background 0.15s ease, color 0.15s ease; }
.seg button:hover { color: var(--ink); }
.seg button.on { background: var(--accent); color: var(--accent-ink); font-weight: 600; }
.seg-note { margin: 8px 0 0; font-size: 12px; line-height: 1.6; color: var(--ink-2); }

/* 表单 */
.grid-2 { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.field { display: block; margin-bottom: 9px; }
.field > span { display: block; margin-bottom: 5px; font-size: 12px; letter-spacing: 0.04em; color: var(--ink-2); }
.field input, .field select {
  width: 100%;
  padding: 9px 11px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--raised);
  color: var(--ink);
  font-family: var(--sans);
  font-size: 15px;
  line-height: 1.5;
}
.field input::placeholder { color: var(--ink-3); }
.field input:focus, .field select:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.field-item { grid-column: 1 / -1; }
.btn-ink {
  width: 100%;
  margin-top: 4px;
  padding: 10px;
  border: 1px solid var(--accent);
  border-radius: 10px;
  background: var(--accent);
  color: var(--accent-ink);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: filter 0.15s ease;
}
.btn-ink:hover { filter: brightness(1.07); }

/* 快捷话题 */
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip {
  padding: 7px 11px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--raised);
  color: var(--ink-2);
  font: inherit;
  font-size: 13px;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease, background 0.15s ease;
}
.chip:hover { border-color: var(--accent); color: var(--accent); background: var(--accent-soft); }
.chip:active { transform: none; }
.rail-note { margin: 0; padding-top: 12px; border-top: 1px solid var(--line); font-size: 11.5px; line-height: 1.8; color: var(--ink-3); }

/* ---------- 对话区 ---------- */
.stage {
  display: flex;
  flex-direction: column;
  min-height: 720px;
  background: var(--panel);
  border: 1px solid var(--line);
  border-radius: var(--radius);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.35);
  overflow: hidden;
}
.stage-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 20px; border-bottom: 1px solid var(--line); }
.stage-title { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; }
.stage-title h2 { margin: 0; font-size: 16px; font-weight: 600; letter-spacing: 0.01em; }
.status { display: inline-flex; align-items: center; gap: 6px; font-size: 12.5px; color: var(--ink-2); }
.status::before { content: ""; width: 7px; height: 7px; border-radius: 50%; background: #58b98a; }
.status[data-mode="busy"]::before { background: var(--accent); }
.status[data-mode="waiting"]::before { background: var(--accent); }
.status[data-mode="error"]::before { background: #d8796a; }
.btn-ghost {
  padding: 7px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--ink-2);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease;
}
.btn-ghost:hover { border-color: var(--accent); color: var(--accent); }

.messages {
  flex: 1;
  display: flex;
  flex-direction: column;
  gap: 16px;
  padding: 22px 20px;
  overflow-y: auto;
  min-height: 320px;
  max-height: 60vh;
  scroll-behavior: smooth;
}
.messages::-webkit-scrollbar { width: 9px; }
.messages::-webkit-scrollbar-thumb { background: var(--line-strong); border: 2px solid var(--panel); border-radius: 999px; }

.msg { display: flex; flex-direction: column; gap: 6px; max-width: 100%; animation: rise 0.22s ease both; }
.msg.user { align-items: flex-end; }
@keyframes rise { from { opacity: 0; transform: translateY(5px); } to { opacity: 1; transform: none; } }

.bubble {
  max-width: 80%;
  padding: 13px 16px;
  background: var(--panel-2);
  border: 1px solid var(--line);
  border-radius: 12px;
  color: var(--ink);
  font-size: 15.5px;
  line-height: 1.8;
  white-space: pre-wrap;
  word-break: break-word;
}
.bot .bubble { border-bottom-left-radius: 4px; }
.user .bubble {
  background: var(--user-bg);
  border-color: transparent;
  border-bottom-right-radius: 4px;
  color: var(--user-ink);
  font-weight: 500;
}
.msg-tag {
  display: inline-block;
  margin-right: 7px;
  padding: 1px 6px;
  border: 1px solid var(--accent);
  border-radius: 999px;
  color: var(--accent);
  font-size: 11px;
  letter-spacing: 0.04em;
  vertical-align: 1px;
}
.quiet { font-size: 12px; letter-spacing: 0.02em; color: var(--ink-2); }
.msg-meta { display: flex; align-items: center; gap: 12px; padding-left: 3px; font-size: 11.5px; color: var(--ink-3); }
.copy-btn {
  padding: 0;
  border: none;
  border-bottom: 1px solid rgba(201, 169, 107, 0.35);
  background: none;
  color: var(--accent);
  font: inherit;
  font-size: 11.5px;
  cursor: pointer;
}
.copy-btn:hover { border-bottom-color: var(--accent); }

.cites { max-width: 80%; padding: 10px 12px; border: 1px solid var(--line); border-radius: 10px; background: var(--raised); }
.cites summary { cursor: pointer; font-size: 12px; letter-spacing: 0.04em; color: var(--accent); list-style: none; }
.cites summary::-webkit-details-marker { display: none; }
.cites summary::before { content: "+ "; }
.cites[open] summary::before { content: "- "; }
.cites[open] summary { margin-bottom: 8px; }
.cites ol { margin: 0; padding-left: 16px; color: var(--ink-2); font-size: 13px; line-height: 1.8; }
.cites li { margin-bottom: 4px; }
.cites .doc { font-family: var(--mono); font-size: 11px; color: var(--ink-3); }
.badge { display: inline-block; margin-right: 6px; padding: 0 5px; border: 1px solid currentColor; border-radius: 4px; font-size: 11px; color: var(--ink-2); }
.badge.product { color: #d8a48f; }
.badge.knowledge { color: #a9c6e8; }
.badge.rule { color: var(--accent); }

.typing { display: inline-flex; align-items: center; gap: 5px; }
.typing span { width: 5px; height: 5px; border-radius: 50%; background: var(--accent); animation: blink 1.1s ease-in-out infinite; }
.typing span:nth-child(2) { animation-delay: 0.16s; }
.typing span:nth-child(3) { animation-delay: 0.32s; }
@keyframes blink { 0%, 100% { opacity: 0.2; transform: translateY(0); } 50% { opacity: 1; transform: translateY(-2px); } }

/* 识图结果卡 */
.stylecard {
  align-self: flex-start;
  width: min(80%, 460px);
  padding: 14px 16px;
  border: 1px solid var(--line);
  border-radius: 12px;
  background: var(--raised);
  color: var(--ink);
  font-size: 13.5px;
  line-height: 1.8;
}
.stylecard .summary { margin-bottom: 8px; color: var(--ink); font-size: 13.5px; }
.stylecard .row { display: grid; grid-template-columns: 56px 1fr; gap: 10px; padding: 4px 0; align-items: start; }
.stylecard .k { font-size: 12.5px; color: var(--ink-2); }
.stylecard .v { font-size: 13.5px; color: var(--ink); }
.stylecard .tags { display: flex; flex-wrap: wrap; gap: 5px; }
.stylecard .tag { padding: 1px 9px; border: 1px solid var(--line); border-radius: 999px; background: var(--panel-2); color: var(--ink); font-size: 12.5px; }

/* 输入区 */
.composer { margin-top: auto; padding: 16px 20px 18px; border-top: 1px solid var(--line); background: var(--panel); }
.composer-label { display: none; }
.composer-top { display: flex; align-items: baseline; gap: 10px; margin-bottom: 9px; }
.composer-top strong { font-size: 13.5px; font-weight: 600; }
.composer-top span { font-size: 12.5px; color: var(--ink-2); }
.attach-row { display: block; margin: 0; }

.uploader {
  display: flex;
  align-items: center;
  gap: 14px;
  width: 100%;
  padding: 14px 16px;
  margin-bottom: 10px;
  background: var(--raised);
  border: 1.5px dashed var(--line-strong);
  border-radius: 12px;
  cursor: pointer;
  transition: border-color 0.15s ease, background 0.15s ease;
}
.uploader:hover, .uploader.drag { border-color: var(--accent); background: var(--accent-soft); }
.uploader.has-file { border-style: solid; border-color: var(--line); background: #181b22; }
.up-icon {
  flex: 0 0 auto;
  display: grid;
  place-items: center;
  width: 46px;
  height: 46px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--panel-2);
  color: var(--accent);
}
.up-icon svg { width: 24px; height: 24px; }
.thumb { display: block; flex: 0 0 auto; width: 48px; height: 48px; overflow: hidden; border: 1px solid var(--line); border-radius: var(--radius-sm); background: #23262f; }
.thumb img { display: block; width: 100%; height: 100%; object-fit: cover; }
.up-text { flex: 1; min-width: 0; }
.up-title { display: block; font-size: 14.5px; font-weight: 600; color: var(--ink); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.up-sub { display: block; margin-top: 3px; font-size: 12.5px; color: var(--ink-2); }
.up-cta {
  flex: 0 0 auto;
  padding: 7px 12px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: var(--panel-2);
  color: var(--ink-2);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
  transition: border-color 0.15s ease, color 0.15s ease;
}
.uploader:hover .up-cta { border-color: var(--accent); color: var(--accent); }
.file-remove {
  flex: 0 0 auto;
  padding: 6px 10px;
  border: 1px solid var(--line);
  border-radius: var(--radius-sm);
  background: transparent;
  color: var(--accent);
  font: inherit;
  font-size: 12.5px;
  cursor: pointer;
}
.file-remove:hover { border-color: var(--accent); }

#input {
  display: block;
  width: 100%;
  min-height: 78px;
  max-height: 180px;
  padding: 12px 14px;
  border: 1px solid var(--line);
  border-radius: 10px;
  background: var(--raised);
  color: var(--ink);
  font-family: var(--sans);
  font-size: 15.5px;
  line-height: 1.7;
  resize: vertical;
  overflow-y: auto;
}
#input::placeholder { color: var(--ink-3); }
#input:focus { outline: none; border-color: var(--accent); box-shadow: 0 0 0 3px var(--accent-soft); }
.composer-foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 10px; }
.keys { font-size: 12px; line-height: 1.7; color: var(--ink-2); }
.send-btn {
  flex: 0 0 auto;
  padding: 10px 24px;
  border: 1px solid var(--accent);
  border-radius: 10px;
  background: var(--accent);
  color: var(--accent-ink);
  font: inherit;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  transition: filter 0.15s ease;
}
.send-btn:hover { filter: brightness(1.07); }
.send-btn:disabled { opacity: 0.5; cursor: not-allowed; }

.bubble-photo { display: block; margin-top: 8px; max-width: 180px; border: 1px solid rgba(201, 169, 107, 0.25); border-radius: 8px; }

.toast {
  position: fixed;
  left: 50%;
  bottom: 26px;
  z-index: 50;
  max-width: calc(100vw - 32px);
  padding: 10px 16px;
  transform: translateX(-50%) translateY(12px);
  background: var(--panel-2);
  border: 1px solid var(--line);
  border-left: 3px solid var(--accent);
  border-radius: 10px;
  color: var(--ink);
  font-size: 13.5px;
  line-height: 1.6;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.5);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.18s ease, transform 0.18s ease;
}
.toast.show { opacity: 1; transform: translateX(-50%) translateY(0); }
.toast.err { border-left-color: #d8796a; }

@media (max-width: 940px) {
  .shell { grid-template-columns: 1fr; padding: 16px 12px 32px; }
  .rail { position: static; order: 2; }
  .stage { order: 1; min-height: 560px; }
  .messages { max-height: 56vh; padding: 16px 14px; }
  .bubble, .stylecard { max-width: 96%; width: auto; }
  .composer { padding: 14px; }
  .uploader { padding: 12px; }
  .up-cta { display: none; }
}
@media (prefers-reduced-motion: reduce) {
  * { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; scroll-behavior: auto !important; }
}
</style>
</head>
<body>
<div class="shell">
  <aside class="rail">
    <header class="masthead">
      <div>
        <div class="kicker">EST. 2026 · 顾问室</div>
        <h1 class="wordmark">服装顾问室<span class="wordmark-en">Atelier</span></h1>
      </div>
      <div class="stamp" aria-hidden="true"><span>ATELIER<br />NO.01<br />2026</span></div>
    </header>
    <p class="lede">尺码换算 · 风格搭配 · 面料与价格。每条结论都标注 <strong>商品 / 知识 / 规则</strong> 出处，先问清，再给答案。</p>

    <section class="panel" aria-labelledby="gender-title">
      <h3 class="panel-title" id="gender-title">推荐取向</h3>
      <div class="seg" id="gender" role="group" aria-label="选择推荐取向">
        <button type="button" data-gender="女装" class="on" aria-pressed="true">女装</button>
        <button type="button" data-gender="男装" aria-pressed="false">男装</button>
        <button type="button" data-gender="中性" aria-pressed="false">中性</button>
      </div>
      <p class="seg-note" id="gender-note">默认按女装推荐，切到男装会自动避开连衣裙类单品。</p>
    </section>

    <section class="panel" aria-labelledby="size-title">
      <h3 class="panel-title" id="size-title">尺码快问</h3>
      <form id="size-form">
        <div class="grid-2">
          <label class="field"><span>身高 cm</span><input id="f-height" type="number" min="120" max="220" inputmode="numeric" placeholder="165" /></label>
          <label class="field"><span>体重 kg</span><input id="f-weight" type="number" min="30" max="160" inputmode="numeric" placeholder="52" /></label>
          <label class="field"><span>胸围 cm</span><input id="f-bust" type="number" min="60" max="150" inputmode="numeric" placeholder="84" /></label>
          <label class="field"><span>腰围 cm</span><input id="f-waist" type="number" min="50" max="140" inputmode="numeric" placeholder="68" /></label>
          <label class="field"><span>臀围 cm</span><input id="f-hip" type="number" min="60" max="160" inputmode="numeric" placeholder="92" /></label>
          <label class="field"><span>版型偏好</span>
            <select id="f-fit">
              <option value="">不限</option>
              <option value="合身">合身</option>
              <option value="修身">修身</option>
              <option value="宽松">宽松</option>
            </select>
          </label>
        </div>
        <label class="field field-item"><span>想买的单品（选填）</span><input id="f-item" type="text" placeholder="品牌A 连衣裙" /></label>
        <button class="btn-ink" type="submit">按我的尺码问</button>
      </form>
    </section>

    <section class="panel" aria-labelledby="topic-title">
      <h3 class="panel-title" id="topic-title">快捷话题</h3>
      <div class="chips">
        <button class="chip" type="button" data-send="帮我搭一套通勤极简的造型，预算 800，不要羊毛">通勤极简</button>
        <button class="chip" type="button" data-send="品牌A 连衣裙 165cm 52kg 想合身一点">连衣裙尺码</button>
        <button class="chip" type="button" data-send="我买的裙子想退货怎么操作？">退换流程</button>
        <button class="chip" type="button" data-send="秋冬想买一件不扎的针织衫，有什么面料建议？">针织面料</button>
      </div>
    </section>

    <section class="panel" aria-labelledby="limit-title">
      <h3 class="panel-title" id="limit-title">追加约束</h3>
      <div class="chips">
        <button class="chip" type="button" data-append="预算 800 以内">预算 800</button>
        <button class="chip" type="button" data-append="不要羊毛">不要羊毛</button>
        <button class="chip" type="button" data-append="通勤场景">通勤场景</button>
        <button class="chip" type="button" data-append="想显瘦">想显瘦</button>
        <button class="chip" type="button" data-append="夏季可机洗">夏季可机洗</button>
        <button class="chip" type="button" data-append="偏法式复古">法式复古</button>
      </div>
    </section>

    <p class="rail-note">Answer discipline — 先澄清缺口<br />再给结论 · 缺货不硬荐</p>
  </aside>

  <main class="stage">
    <div class="stage-head">
      <div class="stage-title">
        <h2>顾问对话</h2>
        <span class="status" id="status" data-mode="idle" role="status">就绪 · 等待提问</span>
      </div>
      <button class="btn-ghost" id="reset" type="button">新对话</button>
    </div>

    <div class="messages" id="messages" role="log" aria-live="polite" aria-label="对话记录"></div>

    <form class="composer" id="form">
      <label class="composer-label" for="input">你的问题</label>
      <div class="uploader" id="dropzone" role="button" tabindex="0" aria-label="上传穿搭照片">
        <span class="up-icon" id="up-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="M21 15l-5-5L5 20"/></svg>
        </span>
        <span class="thumb" id="shot" hidden><img id="shot-img" alt="待识别的穿搭照片预览" /></span>
        <span class="up-text">
          <span class="up-title" id="shot-title">上传穿搭照</span>
          <span class="up-sub" id="shot-meta">支持 JPG / PNG，≤6MB；点击或拖拽到这里</span>
        </span>
        <button class="up-cta" id="up-cta" type="button">选择照片</button>
        <button class="file-remove" id="shot-remove" type="button" hidden>移除</button>
        <input id="file" type="file" accept="image/*" hidden />
      </div>
      <textarea id="input" rows="2" autocomplete="off" placeholder="例如：品牌A 连衣裙 165cm 52kg 想合身一点"></textarea>
      <div class="composer-foot">
        <div class="keys" id="hint">Enter 发送 · Shift+Enter 换行 · 可附穿搭照</div>
        <button class="send-btn" id="send" type="submit">发送</button>
      </div>
    </form>
  </main>
</div>

<div class="toast" id="toast" role="status" aria-live="assertive"></div>

<script>
  var messagesEl = document.getElementById('messages');
  var form = document.getElementById('form');
  var input = document.getElementById('input');
  var sendBtn = document.getElementById('send');
  var hintEl = document.getElementById('hint');
  var statusEl = document.getElementById('status');
  var toastEl = document.getElementById('toast');
  var resetBtn = document.getElementById('reset');
  var sizeForm = document.getElementById('size-form');
  var dropzone = document.getElementById('dropzone');
  var upIcon = document.getElementById('up-icon');
  var upCta = document.getElementById('up-cta');
  var shotTitle = document.getElementById('shot-title');
  var fileInput = document.getElementById('file');
  var shotBox = document.getElementById('shot');
  var shotImg = document.getElementById('shot-img');
  var shotMeta = document.getElementById('shot-meta');
  var shotRemove = document.getElementById('shot-remove');
  var genderEl = document.getElementById('gender');
  var genderNote = document.getElementById('gender-note');

  var pendingImage = null;
  var styleJobId = null;
  var styleTimer = null;

  var GENDER_KEY = 'advisor.gender.v1';
  var gender = '女装';
  var GENDER_NOTES = {
    '女装': '默认按女装推荐，切到男装会自动避开连衣裙类单品。',
    '男装': '按男装推荐，连衣裙类单品不再进入方案。',
    '中性': '按中性风格推荐，偏宽松与基础款。'
  };

  var threadId = null;
  var threadState = null;
  var STORE_KEY = 'advisor.thread.v1';
  var waitingReply = false;
  var busy = false;
  var round = 0;
  var toastTimer = null;

  var WELCOME = '你好，我是顾问。先在左侧选好推荐取向（女装 / 男装 / 中性），再告诉我身高、体重和想买的单品；也可以直接问搭配、面料或退换，或上传一张穿搭照让我先看风格。';

  function el(tag, cls, text) {
    var node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
  }

  function scrollDown() {
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function setStatus(text, mode) {
    statusEl.textContent = text;
    statusEl.setAttribute('data-mode', mode || 'idle');
  }

  function saveState() {
    try {
      if (!threadState) {
        window.localStorage.removeItem(STORE_KEY);
        return;
      }
      window.localStorage.setItem(STORE_KEY, JSON.stringify({ thread_id: threadId, state: threadState }));
    } catch (error) { /* 隐私模式下忽略 */ }
  }

  function loadState() {
    try {
      var raw = window.localStorage.getItem(STORE_KEY);
      if (!raw) return false;
      var saved = JSON.parse(raw);
      if (!saved || !saved.state) return false;
      threadState = saved.state;
      threadId = saved.thread_id || null;
      return true;
    } catch (error) {
      return false;
    }
  }

  function showToast(text, isError) {
    toastEl.textContent = text;
    toastEl.className = 'toast show' + (isError ? ' err' : '');
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      toastEl.className = 'toast' + (isError ? ' err' : '');
    }, 2600);
  }

  function applyGender(value) {
    gender = GENDER_NOTES[value] ? value : '女装';
    var buttons = genderEl.querySelectorAll('button');
    for (var k = 0; k < buttons.length; k += 1) {
      var on = buttons[k].getAttribute('data-gender') === gender;
      buttons[k].className = on ? 'on' : '';
      buttons[k].setAttribute('aria-pressed', on ? 'true' : 'false');
    }
    genderNote.textContent = GENDER_NOTES[gender];
    try { window.localStorage.setItem(GENDER_KEY, gender); } catch (error) { /* 隐私模式下忽略 */ }
  }

  genderEl.addEventListener('click', function (event) {
    var button = event.target.closest ? event.target.closest('button') : null;
    if (!button) return;
    var value = button.getAttribute('data-gender');
    if (value && value !== gender) applyGender(value);
  });

  function addBubble(role, text, tag) {
    var wrap = el('div', 'msg ' + role);
    var bubble = el('div', 'bubble');
    if (tag) bubble.appendChild(el('span', 'msg-tag', tag));
    bubble.appendChild(document.createTextNode(text));
    wrap.appendChild(bubble);
    messagesEl.appendChild(wrap);
    scrollDown();
    return wrap;
  }

  function addNotice(text) {
    var node = el('div', 'quiet', text);
    messagesEl.appendChild(node);
    scrollDown();
    return node;
  }

  function addTyping() {
    var wrap = el('div', 'msg bot');
    var bubble = el('div', 'bubble');
    var dots = el('span', 'typing');
    dots.appendChild(el('span'));
    dots.appendChild(el('span'));
    dots.appendChild(el('span'));
    bubble.appendChild(dots);
    wrap.appendChild(bubble);
    messagesEl.appendChild(wrap);
    scrollDown();
    return wrap;
  }

  function kindLabel(kind) {
    if (kind === 'product') return '商品';
    if (kind === 'knowledge') return '知识';
    if (kind === 'rule') return '规则';
    return kind || '出处';
  }

  function buildCitations(citations) {
    var box = el('details', 'cites');
    var summary = el('summary', null, '出处 · ' + citations.length + ' 条');
    box.appendChild(summary);
    var list = el('ol');
    citations.forEach(function (item) {
      var li = el('li');
      var badge = el('span', 'badge ' + (item.kind || ''), kindLabel(item.kind));
      li.appendChild(badge);
      li.appendChild(document.createTextNode((item.title || '未命名') + ' '));
      li.appendChild(el('span', 'doc', '(' + (item.doc_id || '-') + ')'));
      list.appendChild(li);
    });
    box.appendChild(list);
    return box;
  }

  function legacyCopy(text) {
    var area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', 'readonly');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    var ok = false;
    try { ok = document.execCommand('copy'); } catch (error) { ok = false; }
    document.body.removeChild(area);
    return ok;
  }

  function copyAnswer(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(function () {
        showToast('已复制回答');
      }).catch(function () {
        var ok = legacyCopy(text);
        showToast(ok ? '已复制回答' : '复制失败，请手动选择', !ok);
      });
      return;
    }
    showToast(legacyCopy(text) ? '已复制回答' : '复制失败，请手动选择');
  }

  function addAnswer(text, citations) {
    var wrap = addBubble('bot', text);
    var meta = el('div', 'msg-meta');
    var copy = el('button', 'copy-btn', '复制回答');
    copy.type = 'button';
    copy.addEventListener('click', function () { copyAnswer(text); });
    meta.appendChild(copy);
    meta.appendChild(el('span', null, '顾问'));
    wrap.appendChild(meta);
    if (citations && citations.length) wrap.appendChild(buildCitations(citations));
    scrollDown();
    return wrap;
  }

  function addStyleCard(analysis) {
    var card = el('div', 'stylecard');
    if (analysis.summary) card.appendChild(el('div', 'summary', analysis.summary));
    function row(label, values) {
      if (!values || !values.length) return;
      var line = el('div', 'row');
      line.appendChild(el('span', 'k', label));
      var tags = el('div', 'v tags');
      values.forEach(function (value) { tags.appendChild(el('span', 'tag', value)); });
      line.appendChild(tags);
      card.appendChild(line);
    }
    row('风格', analysis.style);
    row('单品', analysis.items);
    row('配色', analysis.palette);
    row('场合', analysis.occasion);
    if (analysis.advice) {
      var line = el('div', 'row');
      line.appendChild(el('span', 'k', '建议'));
      line.appendChild(el('span', 'v', analysis.advice));
      card.appendChild(line);
    }
    var wrap = el('div', 'msg bot');
    wrap.appendChild(card);
    messagesEl.appendChild(wrap);
    scrollDown();
  }

  function clearImage() {
    pendingImage = null;
    styleJobId = null;
    if (styleTimer) {
      clearInterval(styleTimer);
      styleTimer = null;
    }
    fileInput.value = '';
    shotBox.hidden = true;
    shotRemove.hidden = true;
    upIcon.hidden = false;
    upCta.hidden = false;
    shotTitle.textContent = '上传穿搭照';
    shotMeta.textContent = '支持 JPG / PNG，≤6MB；点击或拖拽到这里';
    shotImg.removeAttribute('src');
    dropzone.classList.remove('has-file', 'drag');
  }

  function stopStyleTimer() {
    if (styleTimer) {
      clearInterval(styleTimer);
      styleTimer = null;
    }
  }

  function pollStyleJob() {
    if (!styleJobId) return;
    var jobId = styleJobId;
    fetch('/v1/style/analyze?job_id=' + encodeURIComponent(jobId)).then(function (response) {
      if (!response.ok) return { lost: true };
      return response.json();
    }).then(function (data) {
      if (jobId !== styleJobId || !data || data.status === 'running') return;
      stopStyleTimer();
      styleJobId = null;
      if (data.lost) {
        shotMeta.textContent = '识别未完成 · 发送时顾问直接看图';
        addNotice('图片识别任务已过期，发送时会由顾问直接看图。');
        return;
      }
      if (data.status === 'done' && data.analysis && data.analysis.ok) {
        styleJobId = jobId;
        shotMeta.textContent = '已识别 · ' + (data.analysis.summary || '风格已识别');
      } else {
        shotMeta.textContent = '识别未完成 · 发送时顾问直接看图';
        addNotice('图片识别未完成 · ' + ((data.analysis && data.analysis.error) || '未知原因'));
      }
    }).catch(function () {});
  }

  function startStyleJob(dataUrl) {
    stopStyleTimer();
    styleJobId = null;
    fetch('/v1/style/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ image: dataUrl })
    }).then(function (response) {
      return response.json().then(function (data) {
        return { ok: response.ok, data: data };
      });
    }).then(function (result) {
      if (!result.ok || !result.data || !result.data.job_id) {
        var reason = (result.data && result.data.error) || '提交失败';
        shotMeta.textContent = '识别失败 · 可直接发送';
        addNotice('图片识别未完成 · ' + reason);
        return;
      }
      styleJobId = result.data.job_id;
      pollStyleJob();
      styleTimer = setInterval(pollStyleJob, 2000);
    }).catch(function () {
      shotMeta.textContent = '识别失败 · 可直接发送';
    });
  }

  function readImageFile(file) {
    return new Promise(function (resolve, reject) {
      if (!file || file.type.indexOf('image/') !== 0) {
        reject(new Error('请选择图片文件'));
        return;
      }
      var reader = new FileReader();
      reader.onerror = function () { reject(new Error('读取文件失败')); };
      reader.onload = function () {
        var img = new Image();
        img.onerror = function () { reject(new Error('图片解码失败')); };
        img.onload = function () {
          var limit = 1024;
          var scale = Math.min(1, limit / Math.max(img.width || 1, img.height || 1));
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round((img.width || 1) * scale));
          canvas.height = Math.max(1, Math.round((img.height || 1) * scale));
          var ctx = canvas.getContext('2d');
          ctx.fillStyle = '#ffffff';
          ctx.fillRect(0, 0, canvas.width, canvas.height);
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/jpeg', 0.78));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  function handleFile(file) {
    if (!file) return;
    if (file.type.indexOf('image/') !== 0) {
      showToast('请选择图片文件', true);
      return;
    }
    shotMeta.textContent = '压缩中…';
    readImageFile(file).then(function (dataUrl) {
      pendingImage = dataUrl;
      shotImg.src = dataUrl;
      shotBox.hidden = false;
      shotRemove.hidden = false;
      upIcon.hidden = true;
      upCta.hidden = true;
      dropzone.classList.add('has-file');
      shotTitle.textContent = file.name || '已选择照片';
      shotMeta.textContent = Math.round((dataUrl.length * 3) / 4 / 1024) + ' KB · 识别中…';
      input.focus();
      startStyleJob(dataUrl);
    }).catch(function (error) {
      clearImage();
      showToast(error.message || '图片处理失败', true);
    });
  }

  dropzone.addEventListener('click', function () { fileInput.click(); });

  dropzone.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' && event.key !== ' ') return;
    event.preventDefault();
    fileInput.click();
  });

  dropzone.addEventListener('dragover', function (event) {
    event.preventDefault();
    dropzone.classList.add('drag');
  });

  dropzone.addEventListener('dragleave', function () {
    dropzone.classList.remove('drag');
  });

  dropzone.addEventListener('drop', function (event) {
    event.preventDefault();
    dropzone.classList.remove('drag');
    var files = event.dataTransfer && event.dataTransfer.files;
    if (files && files.length) handleFile(files[0]);
  });

  fileInput.addEventListener('change', function () {
    var file = fileInput.files && fileInput.files[0];
    if (file) handleFile(file);
  });

  shotRemove.addEventListener('click', function (event) {
    event.stopPropagation();
    clearImage();
    showToast('已移除照片');
  });

  function autoGrow() {
    input.style.height = 'auto';
    input.style.height = Math.min(input.scrollHeight, 160) + 'px';
  }

  function submitText() {
    if (typeof form.requestSubmit === 'function') form.requestSubmit();
    else form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true }));
  }

  function sendMessage(raw, useImage) {
    var text = String(raw == null ? '' : raw).trim();
    var attached = useImage && pendingImage ? pendingImage : null;
    var jobId = attached ? styleJobId : null;
    if ((!text && !attached) || busy) return;
    var wrap = addBubble('user', text || '（已上传穿搭照片）');
    if (attached) {
      var photo = el('img', 'bubble-photo');
      photo.src = attached;
      photo.alt = '上传的穿搭照片';
      wrap.firstChild.appendChild(photo);
      clearImage();
      if (!jobId) addNotice('照片识别尚未完成，发送后由顾问直接看图。');
    }
    input.value = '';
    autoGrow();
    busy = true;
    sendBtn.disabled = true;
    setStatus(attached ? '结合照片作答' : waitingReply ? '追问处理中' : '查询中', 'busy');
    var typing = addTyping();

    var useResume = waitingReply && Boolean(threadId);
    var url = useResume ? '/v1/chat/resume' : '/v1/chat';
    var payload = useResume ? { thread_id: threadId, reply: text } : { message: text };
    payload.gender = gender;
    if (attached) payload.image = attached;
    if (jobId) payload.style_job = jobId;
    if (threadState) payload.state = threadState;

    fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (response) {
      return response.json().then(function (data) {
        return { ok: response.ok, data: data };
      });
    }).then(function (result) {
      typing.remove();
      var data = result.data || {};
      if (!result.ok) {
        showToast(data.error || '服务暂时不可用，请稍后再试。', true);
        addBubble('bot', data.answer || data.error || '服务暂时不可用，请稍后再试。');
        setStatus('出错 · 可重试', 'error');
        return;
      }
      if (data.thread_id) threadId = data.thread_id;
      if (data.state) {
        threadState = data.state;
        saveState();
      }
      if (data.image_analysis) {
        if (data.image_analysis.ok) addStyleCard(data.image_analysis);
        else addNotice('图片识别未完成 · ' + (data.image_analysis.error || '未知原因'));
      }
      if (data.question) addBubble('bot', data.question, '追问');
      if (data.answer) addAnswer(data.answer, data.citations);
      if (data.status === 'need_input') {
        waitingReply = true;
        round += 1;
        setStatus('追问待答 · 第 ' + round + ' 轮', 'waiting');
        hintEl.textContent = '直接回复上面的追问，系统会接着算';
      } else if (data.status === 'handoff') {
        waitingReply = false;
        round = 0;
        setStatus('已转人工', 'waiting');
        hintEl.textContent = '已转人工处理，可点「新对话」重新开始';
      } else if (data.status === 'error') {
        waitingReply = false;
        setStatus('出错 · 可重试', 'error');
        hintEl.textContent = '可换个说法再问一次';
      } else {
        waitingReply = false;
        round = 0;
        setStatus('就绪', 'idle');
        hintEl.textContent = 'Enter 发送 · Shift+Enter 换行';
      }
    }).catch(function () {
      typing.remove();
      showToast('网络异常，请稍后再试。', true);
      setStatus('网络异常 · 可重试', 'error');
    }).then(function () {
      busy = false;
      sendBtn.disabled = false;
      input.focus();
    });
  }

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    sendMessage(input.value, true);
  });

  input.addEventListener('keydown', function (event) {
    if (event.key !== 'Enter' || event.shiftKey || event.isComposing) return;
    event.preventDefault();
    submitText();
  });

  input.addEventListener('input', autoGrow);

  resetBtn.addEventListener('click', function () {
    threadId = null;
    threadState = null;
    saveState();
    waitingReply = false;
    round = 0;
    busy = false;
    sendBtn.disabled = false;
    messagesEl.innerHTML = '';
    clearImage();
    setStatus('就绪', 'idle');
    hintEl.textContent = 'Enter 发送 · Shift+Enter 换行';
    addBubble('bot', WELCOME);
    showToast('已开始新对话');
    input.focus();
  });

  var sendChips = document.querySelectorAll('[data-send]');
  for (var i = 0; i < sendChips.length; i += 1) {
    sendChips[i].addEventListener('click', function () {
      sendMessage(this.getAttribute('data-send'));
    });
  }

  var appendChips = document.querySelectorAll('[data-append]');
  for (var j = 0; j < appendChips.length; j += 1) {
    appendChips[j].addEventListener('click', function () {
      var value = this.getAttribute('data-append');
      var current = input.value.trim();
      if (current.indexOf(value) !== -1) {
        showToast('该约束已在输入框内');
        return;
      }
      input.value = current ? current + '，' + value : value;
      autoGrow();
      input.focus();
    });
  }

  sizeForm.addEventListener('submit', function (event) {
    event.preventDefault();
    var parts = [];
    function push(id, label, unit) {
      var value = document.getElementById(id).value.trim();
      if (value) parts.push(label + ' ' + value + unit);
    }
    push('f-height', '身高', 'cm');
    push('f-weight', '体重', 'kg');
    push('f-bust', '胸围', 'cm');
    push('f-waist', '腰围', 'cm');
    push('f-hip', '臀围', 'cm');
    var fit = document.getElementById('f-fit').value;
    if (fit) parts.push('偏好' + fit + '版型');
    var item = document.getElementById('f-item').value.trim();
    if (item) parts.push('想买 ' + item);
    if (!parts.length) {
      showToast('至少填写一项尺码信息', true);
      return;
    }
    sendMessage('我的尺码信息：' + parts.join('，') + '。请据此给出尺码与版型建议。');
  });

  var savedGender = null;
  try { savedGender = window.localStorage.getItem(GENDER_KEY); } catch (error) { /* 忽略 */ }
  applyGender(savedGender || '女装');

  var restoredMemory = loadState();
  addBubble('bot', WELCOME);
  if (restoredMemory) {
    addNotice('已恢复上次对话的记忆，可直接接着问；点「新对话」重新开始。');
  }
</script>
</body>
</html>`;