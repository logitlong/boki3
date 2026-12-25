// AI 的 API 方式（ITパスポート 和 簿記 共用同一份，本机版和线上版都用它；改了要两边一起换）。不依赖别的文件。
// 密钥只存在这台设备的浏览器里（localStorage 的「前缀.ai」），不进学习记录、备份和同步，不写日志。
// 没用官方 SDK：网站没有打包步骤，从别处加载 SDK 等于让第三方脚本碰到密钥，所以直接用 fetch。
// 地址和模型名查自各家官方文档（2026-12-25）。model＝讲解、答疑，fast＝要快的活；设置里都能改
export const PROVIDERS = {
  openai: { name: "OpenAI", base: "https://api.openai.com/v1", model: "gpt-6.2-sol", fast: "gpt-6-luna", page: "https://platform.openai.com/api-keys" },
  deepseek: { name: "DeepSeek", base: "https://api.deepseek.com", model: "deepseek-v4-pro", fast: "deepseek-flash", page: "https://platform.deepseek.com/api_keys", blind: /v4-pro/ },
  claude: { name: "Claude", base: "https://api.anthropic.com/v1", model: "claude-opus-5-6", fast: "claude-sonnet-5-6", page: "https://platform.claude.com/settings/keys" },
  gemini: { name: "Gemini", base: "https://generativelanguage.googleapis.com/v1beta/openai", model: "gemini-4-argon", fast: "gemini-3.8-flash", page: "https://aistudio.google.com/apikey" },
  custom: { name: "其他", base: "", model: "", fast: "", page: "" },
};

// ---------- 设置 ----------
// { use: "local" 或服务商, last: 最近一次测试成功的服务商, keys: { openai: { key, base, model, fast } } }
function load(prefix) { let c; try { c = JSON.parse(localStorage.getItem(`${prefix}.ai`)); } catch {} return { use: c?.use || "local", last: c?.last || "", keys: c?.keys || {} }; }
function store(prefix, c) { try { localStorage.setItem(`${prefix}.ai`, JSON.stringify(c)); } catch { throw new ApiError("浏览器不让保存，密钥没存上。"); } }
function conf(c, id) {
  const p = PROVIDERS[id], k = c.keys[id] || {};
  return { id, name: p.name, blind: p.blind, key: k.key || "", base: id === "custom" ? k.base || "" : p.base, model: k.model || p.model, fast: k.fast || k.model || p.fast };
}
// 现在该用哪一个。返回 null＝用本机 Claude（或者什么都没有）。
// 选了服务商就用它；选「本机」而连不上本机 Claude 时，改用最近测试成功的那一个
export function pickAI(prefix, localOK) {
  const c = load(prefix), id = c.use !== "local" ? c.use : localOK ? "" : c.last;
  return PROVIDERS[id] && c.keys[id]?.key ? conf(c, id) : null;
}
function goodBase(s) {
  let u; try { u = new URL(String(s).trim()); } catch { throw new ApiError("地址不对，要以 https:// 开头。"); }
  const mine = ["localhost", "127.0.0.1", "[::1]"].includes(u.hostname);
  if (!(u.protocol === "https:" || (u.protocol === "http:" && mine)) || u.username || u.password) throw new ApiError("地址要以 https:// 开头。只有这台电脑上的服务可以用 http://localhost。");
  return (u.origin + u.pathname).replace(/\/+$/, "").replace(/\/chat\/completions$/, "");
}
// 检查填的内容，返回更新后的那一份（还没保存）
function edit(c, id, { key, base, model, fast }) {
  const old = c.keys[id] || {}, x = { ...old };
  if (id === "custom") { x.base = goodBase(base); if (x.base !== old.base) delete x.key; } // 密钥只给填它时的那个地址
  if (key) { const k = key.trim(); if (!/^[\x21-\x7e]{8,400}$/.test(k)) throw new ApiError("密钥的格式不对，请重新复制一次。"); x.key = k; }
  for (const [n, v] of [["model", model], ["fast", fast]]) { const s = String(v ?? "").trim(); if (s && s !== PROVIDERS[id][n]) x[n] = s; else delete x[n]; }
  if (!x.key) throw new ApiError(id === "custom" && old.key ? "地址改了，密钥要重新填一次。" : "请先填密钥。");
  if (id === "custom" && !x.model) throw new ApiError("请填模型名。");
  return x;
}

// ---------- 请求 ----------
export class ApiError extends Error {}
const clean = (s, key) => String(s || "").split(key || "\0").join("（密钥）").replace(/\b(sk|AIza)[-\w*.]{6,}/g, "（密钥）").slice(0, 300);
async function fail(r, p) {
  let t = await r.text().catch(() => ""), m = t; try { const j = JSON.parse(t), e = (Array.isArray(j) ? j[0] : j).error; m = e?.message || (typeof e === "string" ? e : t); } catch {}
  m = clean(m, p.key); const s = r.status, low = m.toLowerCase();
  const say = s === 401 || s === 403 || /api.?key/.test(low) ? `${p.name} 不认这个密钥。请到设置里检查，或重新生成一个。`
    : s === 402 || /insufficient|quota|credit|billing/.test(low) ? `${p.name} 的余额或额度不够了。请到它的官网充值，或换一家。`
    : s === 429 ? `${p.name} 说请求太频繁，请过一会儿再试。`
    : s === 404 || /model.*(not (found|exist|supported)|does not exist)/.test(low) ? `${p.name} 找不到这个模型。请到设置里点「读取可用模型」，换一个。`
    : s >= 500 ? `${p.name} 的服务器暂时出了问题，请过一会儿再试。` : `${p.name} 返回了错误（${s}）：${m}`;
  return Object.assign(new ApiError(say), { status: s, raw: m });
}
// 本机版开着时，网页直接连不上的服务商改由本机服务转发（tools/ai-relay.mjs）
let relay = ""; export const useRelay = (url) => { relay = url || ""; };
async function call(p, url, init, signal) {
  const head = p.id === "claude" ? { "x-api-key": p.key, "anthropic-version": "2026-10-21", "anthropic-dangerous-direct-browser-access": "true" } : { Authorization: `Bearer ${p.key}` };
  const headers = { ...(init.body ? { "Content-Type": "application/json" } : {}), ...head, ...init.headers };
  try { return await fetch(p.base + url, { ...init, redirect: "error", referrerPolicy: "no-referrer", signal, headers }); } catch (e) { if (signal?.aborted) throw e; }
  if (relay) try {
    const r = await fetch(relay, { method: "POST", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ url: p.base + url, method: init.method, headers, body: init.body }) });
    if (r.headers.get("x-relay")) return r;
  } catch (e) { if (signal?.aborted) throw e; }
  // OpenAI 拒绝密钥时，浏览器只看得到「连不上」。用列模型的接口确认一下是不是密钥的问题
  if (p.id === "openai" && url !== "/models") { let r; try { r = await fetch(`${p.base}/models`, { signal, headers: head }); } catch (e) { if (signal?.aborted) throw e; } if (r && !r.ok) return r; }
  throw new ApiError(navigator.onLine === false ? "现在没有网络。" : `连不上 ${p.name}。请检查网络${p.id === "custom" ? "和地址，也可能是它不允许网页直接连接" : ""}。`);
}
async function* events(r, beat) {
  const d = new TextDecoder(), rd = r.body.getReader(); let buf = "";
  for (;;) {
    const { done, value } = await rd.read(); beat(); buf += done ? "\n" : d.decode(value, { stream: true });
    const ls = buf.split(/\r?\n/); buf = ls.pop();
    for (const l of ls) if (l.startsWith("data:")) { const s = l.slice(5).trim(); if (s && s !== "[DONE]") yield JSON.parse(s); }
    if (done) return;
  }
}
// 逐字返回答案。p 来自 pickAI；images 是 PNG 的 base64；light＝要快的活。出错时抛 ApiError，message 可以直接给人看
export async function* askAPI(p, { system, prompt, images = [], light, signal = new AbortController().signal }) {
  let model = light ? p.fast : p.model; if (images.length && p.blind?.test(model)) model = p.fast; // 这个模型看不了图，换成同一家能看图的
  const mine = new AbortController(), stop = () => mine.abort(); if (signal.aborted) return; signal.addEventListener("abort", stop);
  let idle, late = false; const beat = () => { clearTimeout(idle); idle = setTimeout(() => { late = true; stop(); }, 240_000); }; beat();
  const effort = light ? "low" : "medium", claude = p.id === "claude"; let r, plain = p.id === "custom", got = false;
  try {
    for (;;) {
      const extra = plain ? {} : claude ? { ...(/^claude-(opus|sonnet|haiku|fable|mythos)-5/.test(model) ? { output_config: { effort } } : {}), ...(/^claude-(opus-5|fable-5-[12]|sonnet-5-[56])/.test(model) ? { fallbacks: "default" } : {}) } : { reasoning_effort: effort };
      const body = claude
        ? { model, max_tokens: 32000, stream: true, system, messages: [{ role: "user", content: [...images.map((data) => ({ type: "image", source: { type: "base64", media_type: "image/png", data } })), { type: "text", text: prompt }] }], ...extra }
        : { model, stream: true, messages: [{ role: "system", content: system }, { role: "user", content: images.length ? [...images.map((x) => ({ type: "image_url", image_url: { url: `data:image/png;base64,${x}` } })), { type: "text", text: prompt }] : prompt }], ...extra };
      r = await call(p, claude ? "/messages" : "/chat/completions", { method: "POST", body: JSON.stringify(body), headers: extra.fallbacks ? { "anthropic-beta": "server-side-fallback-2026-07-01" } : {} }, mine.signal);
      if (r.ok) break;
      const e = await fail(r, p); if (r.status === 400 && !plain && /effort|fallback|output_config/i.test(e.raw)) { plain = true; continue; } // 旧模型不认这些可选项，去掉再试一次
      if (images.length && r.status === 400 && /image|vision|multimodal/i.test(e.raw)) throw new ApiError(`这个模型看不了图片。请到设置里换一个能看图的模型。`);
      throw e;
    }
    for await (const x of events(r, beat)) {
      if (x.error) throw new ApiError(`${p.name} 中途出错：${clean(x.error.message, p.key)}`);
      const t = claude ? (x.type === "content_block_delta" && x.delta.type === "text_delta" ? x.delta.text : "") : x.choices?.[0]?.delta?.content;
      if (t) { got = true; yield t; }
      const end = claude ? x.type === "message_delta" && x.delta.stop_reason : x.choices?.[0]?.finish_reason;
      if (end === "refusal" || end === "content_filter") throw new ApiError(`${p.name} 拒绝回答这个问题，请换个说法。`);
      if (end === "max_tokens" || end === "length") yield "\n\n（答案太长，到这里被截断了。）";
    }
    if (!got) throw new ApiError(`${p.name} 没有返回内容，请再试一次。`);
  } catch (e) { if (late) throw new ApiError(`${p.name} 太久没有回应，请再试一次。`); if (e instanceof ApiError || signal.aborted) throw e; throw new ApiError(`和 ${p.name} 的连接断了，请再试一次。`); }
  finally { clearTimeout(idle); signal.removeEventListener("abort", stop); mine.abort(); }
}
async function models(p, signal) {
  const r = await call(p, p.id === "claude" ? "/models?limit=100" : "/models", { method: "GET" }, signal); if (!r.ok) throw await fail(r, p);
  const ids = ((await r.json()).data || []).map((x) => String(x.id).replace(/^models\//, ""));
  return ids.filter((x) => !/embed|tts|audio|realtime|live|image|imagen|whisper|transcribe|moderation|veo|lyria|dall|sora|robotics|aqa/i.test(x)).sort();
}
async function test(p, signal) {
  const names = [...new Set([p.model, p.fast])];
  await Promise.all(names.map(async (m) => {
    try { for await (const _ of askAPI({ ...p, model: m, fast: m }, { system: "你在做连接测试。", prompt: "只回复两个字：可以", light: true, signal })) break; }
    catch (e) { throw new ApiError(names.length > 1 ? `${m}：${e.message}` : e.message); }
  }));
}

// ---------- 设置面板 ----------
// mountAI(放在哪个元素里, { prefix: "itpass", local: 本机 Claude 能不能用, noLocal: 不能用时显示的话, onChange: 换了以后做什么 })
const CSS = `.ais{display:grid;gap:14px;line-height:1.6}.ais p{margin:0}.ais-l{border:1px solid var(--line);border-radius:8px;overflow:hidden}.ais-r+.ais-r{border-top:1px solid var(--line)}.ais-h{display:flex;align-items:center;gap:12px;padding:11px 14px;cursor:pointer;min-height:46px;box-sizing:border-box}.ais-h:hover{background:var(--sunk)}.ais-h input{margin:0;width:17px;height:17px;flex:none;accent-color:var(--accent)}.ais-h b{font-weight:600}.ais-h span{margin-left:auto;color:var(--muted);font-size:13px;text-align:right}.ais-h .on{color:var(--accent);font-weight:600}
.ais-f{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px 14px;padding:10px 14px 16px 43px}.ais-f label{display:grid;gap:4px;font-size:13px;color:var(--muted);min-width:0}.ais-f .w{grid-column:1/-1}.ais-f input{width:100%;box-sizing:border-box;height:40px;padding:0 12px;border:1px solid var(--line-2,var(--line));border-radius:6px;background:var(--panel);color:var(--ink);font-size:15px}.ais-f input:read-only{background:var(--sunk);color:var(--muted)}.ais-b{display:flex;flex-wrap:wrap;gap:10px;align-items:center}.ais-m{font-size:14px;color:var(--muted)}.ais-m.ng{color:var(--bad)}.ais-m.ok{color:var(--good)}.ais-n{font-size:13px;color:var(--muted)}
@media(max-width:760px){.ais-f{grid-template-columns:minmax(0,1fr);padding-left:14px}.ais-f input{font-size:16px}.ais-h{padding:11px 12px}}`;
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export function mountAI(el, { prefix, local, noLocal = "这台设备上没有连上", onChange = () => {} }) {
  if (!document.getElementById("ais-css")) { const s = document.createElement("style"); s.id = "ais-css"; s.textContent = CSS; document.head.append(s); }
  let open = "", busy = null; const lists = {};
  const draw = (msg = "", cls = "") => {
    const c = load(prefix), now = pickAI(prefix, local)?.id || (local ? "local" : "");
    const row = (id, name, note, body = "") => `<div class="ais-r"><label class="ais-h"><input type="radio" name="ais-${prefix}" value="${id}" ${(open || now) === id ? "checked" : ""}><b>${name}</b><span class="${now === id ? "on" : ""}">${now === id ? "正在用" : note}</span></label>${body}</div>`;
    const form = (id) => { const x = conf(c, id), p = PROVIDERS[id]; return `<form class="ais-f" autocomplete="off">
      ${id === "custom" ? `<label class="w">接口地址（要兼容 OpenAI 的格式）<input name="base" value="${esc(x.base)}" placeholder="https://…/v1" inputmode="url" autocomplete="off" spellcheck="false"></label>` : `<label class="w">接口地址<input value="${esc(p.base)}" readonly></label>`}
      <label class="w">密钥（API key）<input name="key" type="password" placeholder="${x.key ? `已经填好，末四位 ${esc(x.key.slice(-4))}。要换才重新填` : "粘贴到这里"}" autocomplete="new-password" spellcheck="false"></label>
      <label>讲解和答疑用的模型<input name="model" value="${esc(x.model)}" list="ais-ls" autocomplete="off" spellcheck="false"></label><label>简单的活用的模型（更快更便宜）<input name="fast" value="${esc(x.fast)}" list="ais-ls" autocomplete="off" spellcheck="false"></label>
      <datalist id="ais-ls">${(lists[id] || []).map((m) => `<option value="${esc(m)}">`).join("")}</datalist>
      <div class="ais-b w"><button class="btn primary">保存并测试</button>${x.key ? `<button type="button" class="btn" data-do="models">读取可用模型</button><button type="button" class="btn" data-do="remove">删除密钥</button>` : ""}${p.page ? `<a href="${p.page}" target="_blank" rel="noopener">去 ${p.name} 拿密钥</a>` : ""}</div>
      <p class="ais-m w ${cls}" role="status">${esc(msg)}</p></form>`; };
    el.innerHTML = `<div class="ais"><div class="ais-l">${row("local", "本机 Claude", local ? "用套餐额度，不另外收费" : esc(noLocal))}${Object.entries(PROVIDERS).map(([id, p]) => row(id, id === "claude" ? "Claude API" : p.name, c.keys[id]?.key ? `已填密钥 ••••${esc(c.keys[id].key.slice(-4))}` : id === "custom" ? "自己填地址" : "没填密钥", open === id ? form(id) : "")).join("")}</div>
      ${open ? "" : `<p class="ais-m ${cls}" role="status">${esc(msg)}</p>`}<p class="ais-n">API 按用量另外收费，和 ChatGPT、Claude 的会员套餐是两回事。你的问题和正在看的讲义、字幕、题目会发给选中的服务商。密钥只存在这台设备的浏览器里，不会备份，也不会同步。</p></div>`;
    el.querySelectorAll("input[type=radio]").forEach((r) => (r.onchange = () => {
      busy?.abort(); const id = r.value, k = load(prefix); open = id === "local" ? "" : id;
      if (id === "local" ? local : k.keys[id]?.key) { k.use = id; store(prefix, k); onChange(); }
      draw(id === "local" && !local ? "本机 Claude 现在连不上。" + (k.last ? `先继续用 ${PROVIDERS[k.last].name}。` : "请选一家服务商，填上密钥。") : "");
    }));
    const f = el.querySelector("form"); if (!f) return; const say = (t, k = "") => { const m = f.querySelector(".ais-m"); m.textContent = t; m.className = `ais-m w ${k}`; };
    const work = async (text, job) => {
      busy?.abort(); const me = (busy = new AbortController()), id = open; f.querySelectorAll("button").forEach((b) => (b.disabled = true)); say(text);
      try { await job(id, me.signal); } catch (e) { if (busy === me && !me.signal.aborted) say(e.message, "ng"); } finally { if (f.isConnected) f.querySelectorAll("button").forEach((b) => (b.disabled = false)); }
    };
    f.onsubmit = (e) => { e.preventDefault(); const v = Object.fromEntries(new FormData(f)); work("正在测试，几秒就好…", async (id, signal) => {
      const k = load(prefix); k.keys[id] = edit(k, id, v); await test(conf(k, id), signal); if (signal.aborted) return; // 测试成功才保存
      const n = load(prefix); n.keys[id] = k.keys[id]; n.use = n.last = id; store(prefix, n); onChange(); draw("可以用了，现在开始用这一家。", "ok");
    }); };
    const on = (k, fn) => { const b = f.querySelector(`[data-do="${k}"]`); if (b) b.onclick = fn; };
    on("models", () => work("正在读取…", async (id, signal) => { lists[id] = await models(conf(load(prefix), id), signal); f.querySelector("datalist").innerHTML = lists[id].map((m) => `<option value="${esc(m)}">`).join(""); say(`读到 ${lists[id].length} 个。清空模型那一格，再点一下就能选。`, "ok"); }));
    on("remove", () => { const k = load(prefix), id = open; delete k.keys[id]; if (k.use === id) k.use = "local"; if (k.last === id) k.last = Object.keys(k.keys)[0] || ""; store(prefix, k); onChange(); draw("密钥已经从这台设备删掉。要彻底作废，请到服务商的网站上删除。", "ok"); });
  };
  draw();
}
