// 发音：播放提前生成好的神经语音（tools/voice.py 生成，簿記存在 data/voice-*.json 里，断网也能用）。两套系统共用。
// 用法：await loadVoice()；sayBtn("簿記") 得到按钮的 HTML，没有录音的词得到空字符串；点击由这里统一处理。
import { ico } from "./icons.js";
// 录音从哪里读：默认是网页旁边的 data 文件夹，线上版换成私有仓库
let source = (f) => fetch(f).then((r) => (r.ok ? r.json() : null));
export const setVoiceSource = (f) => { source = f; };
let INDEX = {}, packs = {}, audio = null, cur = null, turn = 0;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export async function loadVoice() { try { INDEX = (await source("data/voice-index.json")) || {}; } catch {} }
export const hasVoice = (w) => Object.hasOwn(INDEX, w);
export const sayBtn = (w, text = "", cls = "say") => (hasVoice(w) ? `<button type="button" class="${cls}" data-say="${esc(w)}" title="听发音" aria-label="听发音：${esc(w)}">${ico("speaker")}${text}</button>` : "");
function stop() { audio?.pause(); audio = null; cur?.classList.remove("on", "wait"); cur = null; }
export async function speak(w, btn) {
  const same = btn && btn === cur; stop(); const me = ++turn; if (same || !hasVoice(w)) return;   // 播放中再点一次 = 停
  cur = btn || null; btn?.classList.add("wait");
  try {
    const p = INDEX[w], pack = await (packs[p] ||= source(`data/voice-${p}.json`).then((r) => { if (!r) throw 0; return r; }));
    if (me !== turn) return;
    audio = new Audio("data:audio/mpeg;base64," + pack[w]); audio.onended = stop; await audio.play();
    if (me === turn) { btn?.classList.remove("wait"); btn?.classList.add("on"); }
  } catch { delete packs[INDEX[w]]; if (me === turn) stop(); }
}
addEventListener("click", (e) => { const b = e.target.closest?.("[data-say]"); if (b) { e.preventDefault(); e.stopPropagation(); speak(b.dataset.say, b); } }, true);
