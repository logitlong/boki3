import { ico } from './lib/icons.js?v=22';
import { loadVoice, hasVoice, sayBtn, setVoiceSource } from './lib/voice.js?v=22';
import { createCloud, merge3, patch } from './lib/cloud.js?v=22';
import { localDay, addDays, diffDays, weekday, parseAmount, grade, nextReview, inWrongBook, schedule, cellsOf, gradeSheet } from './logic.js?v=22';
import { pickAI, askAPI, mountAI, useRelay } from './lib/aicore.js?v=22';
import { SYSTEM, EXPLAIN, SUBS, TEACHER, PLAN, compose } from './prompt.js?v=22';

const $ = (s, r = document) => r.querySelector(s), app = $('#app');
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const yen = n => Number(n).toLocaleString('en-US');
const mmss = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
const md = day => `${+day.slice(5, 7)}/${+day.slice(8)}（${'日一二三四五六'[weekday(day)]}）`;
const span = t => t.start === t.end ? md(t.end) : `${md(t.start)}～${md(t.end)}`;
const today = () => localDay();
let toastT;
const hash = s => { let h = 5381; for (const c of s) h = Math.imul(h, 33) ^ c.charCodeAt(0); return (h >>> 0).toString(36); };
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('show'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.remove('show'), 2600); };

// ---------- 进度，存在这个浏览器里 ----------
const KEY = 'boki3.v1';
const blank = () => ({ version: 1, exam: '', attempts: [], review: {}, flags: {}, marks: [], pos: {}, watched: {}, steps: {}, done: {}, shift: 0, workDays: {}, rates: {}, mock: '', timer: false, cap: '', side: 'notes', mode: 1, tab: 'md', show: { r: true, zh: true, w: true }, cine: { ja: true, r: true, zh: true, w: false }, below: true, follow: true, next: true, read: {}, cards: {}, chat: {}, days: {}, sheets: {}, mocks: { cur: null, log: [] } });
const valid = s => s && typeof s === 'object' && s.version === 1 && Array.isArray(s.attempts) && Array.isArray(s.marks)
  && ['review', 'flags', 'pos', 'watched', 'steps', 'done', 'workDays', 'rates', 'read', 'cards', 'chat', 'days', 'show', 'cine', 'sheets', 'mocks'].every(k => s[k] && typeof s[k] === 'object' && !Array.isArray(s[k]));
function load() {
  const raw = localStorage.getItem(KEY), fresh = () => { localStorage.removeItem('boki3.cloud.base'); return blank(); }; // 本机没有进度时，忘掉上次同步的样子，不然同步会以为全被删了
  if (!raw) return fresh();
  try { const o = JSON.parse(raw), s = { ...blank(), ...o }; if (!('gloss' in o || 'show' in o)) s.cap = ''; if (valid(s)) return s; } catch {}
  localStorage.setItem(KEY + '.broken', raw); // 读不懂也先留着，不直接丢掉
  return fresh();
}
let S = load();
// 从 127.0.0.1 带过来的进度：比这里的多才采用，原来的可以在「备份」页恢复
if (location.hash.startsWith('#/carry/')) {
  const size = s => s.attempts.length + s.marks.length + [s.pos, s.watched, s.done, s.steps].reduce((a, o) => a + Object.keys(o).length, 0);
  try {
    const x = { ...blank(), ...JSON.parse(decodeURIComponent(location.hash.slice(8))) };
    if (valid(x) && size(x) > size(S)) { localStorage.setItem(KEY + '.before', JSON.stringify(S)); S = x; localStorage.setItem(KEY, JSON.stringify(S)); }
  } catch {}
  history.replaceState(null, '', '#/');
}
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); cloud.touch(); } catch { toast('进度没存上：浏览器空间不足，或正在无痕模式'); } }
const reread = () => patch(S, load()); // 另一个标签页改了进度。原地改，正在做的题不会断开
addEventListener('storage', e => { if (e.key === KEY) reread(); });
document.addEventListener('visibilitychange', () => { if (document.hidden) return; reread(); if (qById && AI.state !== 'ok' && Date.now() - aiAt > 10000) checkAI(); }); // 回到页面时，顺便看看启动窗口开了没有

// ---------- 线上版和同步：内容和进度放在只有本人能读的私有仓库 ----------
// 两台设备都动过同一样东西时：闪卡和错题取更该复习的那个；正在考的模拟题以这台为准
const clash = (p, base, a, b) => {
  if (p[0] === 'mocks' && p[1] === 'cur' && p.length === 2) return a?.start === b?.start ? undefined : a;
  if (p.length === 2 && a && b && p[0] === 'cards') return a.n <= b.n ? a : b;
  if (p.length === 2 && a && b && p[0] === 'review') return a.streak <= b.streak ? a : b;
  if (p[0] === 'sheets' && p[2] === 'res' && a) return a;
};
const cloud = createCloud({
  app: 'boki3', repo: 'logitlong/boki3-study', getState: () => reread(), valid: x => valid({ ...blank(), ...x }),
  setState: x => { patch(S, { ...blank(), ...x }); localStorage.setItem(KEY, JSON.stringify(S)); if (!qById) return; badge(); if (location.hash === '#/data' && !$('#ask')?.firstChild && !$('#aiset form')) setTimeout(data); },
  merge: (base, a, b) => merge3(base, a, b, clash), skip: ['side', 'mode', 'tab', 'show', 'cine', 'below', 'follow', 'cap', 'timer'],
});
setVoiceSource(cloud.get);
function welcome(msg = '') {
  document.body.classList.add('gate');
  app.innerHTML = `<div class="bk gate1"><h1 lang="ja">簿記3級</h1><p class="soft">${msg ? esc(msg) : '这是私人学习网站。填一次访问令牌，这台设备就能打开课程，并同步学习进度。'}</p><section class="pan"><div class="pan-c pad" id="cloud"></div></section></div>`;
  cloud.panel($('#cloud'), ok => ok ? location.reload() : welcome());
}

// ---------- 数据 ----------
const get = async f => { const x = await cloud.get(f); if (x === null) throw Error(f); return x; };
let plan, accounts, acc, content = {}, lec = {}, videos = [], questions = [], qById, jaRe, exam, mockQs = [];
async function boot() {
  if (cloud.online && !cloud.token()) return welcome();
  if (cloud.token()) await Promise.race([cloud.sync(), new Promise(r => setTimeout(r, 5000))]); // 先拿到别的设备的进度，网慢就不等
  [plan, { accounts }, exam] = await Promise.all([get('data/plan.json'), get('data/accounts.json'), get('data/exam.json'), loadVoice()]);
  await Promise.all(plan.contentBlocks.map(async n => { content[n] = await get(`data/block${n}.json`); }));
  for (const b of plan.blocks) for (const v of b.videos) v.block = b.no;
  videos = [...plan.blocks, ...plan.groups].flatMap(g => g.videos);
  await Promise.all(plan.lectures.map(async n => { lec[n] = await get(`data/lec/${String(n).padStart(2, '0')}.json`); }));
  acc = new Map(accounts.map(a => [a.name, a]));
  questions = plan.contentBlocks.flatMap(n => content[n].questions);
  mockQs = Object.values(exam.q1).flat(); // 模拟题做错以后才进错题本，平时练习里不出现
  qById = new Map([...questions, ...mockQs].map(q => [q.id, q]));
  jaRe = new RegExp(`(${accounts.map(a => a.name).sort((a, b) => b.length - a.length).join('|')}|「[^」]+」)`, 'g');
  navigator.storage?.persist?.(); checkAI();
  addEventListener('hashchange', route); route();
}

const cat = c => `<span class="tag c${c}">${c}</span>`;
const ja = s => `<span lang="ja">${esc(s)}</span>`;
// 要点里 {漢字|かな} 显示成带假名的日文；科目名用日文字形
const zh = s => esc(s).split(/(\{[^}]+\})/).map(p => { const m = p.match(/^\{(.+)\|(.+)\}$/); return m ? `<ruby lang="ja">${m[1]}<rt>${m[2]}</rt></ruby>` : p.replace(jaRe, '<span lang="ja">$1</span>'); }).join('');
const ruby = a => `<ruby lang="ja">${esc(a.name ?? a.ja)}<rt>${esc(a.kana)}</rt></ruby>`;
const videoNo = n => videos.find(v => v.no === n);
const groupOf = v => [...plan.blocks, ...plan.groups].find(g => g.videos.includes(v));
const activeQs = qs => qs.filter(q => !S.flags[q.id]);
const dueList = () => activeQs([...questions, ...mockQs]).filter(q => S.review[q.id]?.due <= today());
const wrongList = () => activeQs([...questions, ...mockQs]).filter(q => inWrongBook(S.review[q.id]));
const accuracy = qs => { const ids = new Set(activeQs(qs).map(q => q.id)), a = S.attempts.filter(x => ids.has(x.q)); return { n: a.length, ok: a.filter(x => x.ok).length }; };
const answered = id => S.attempts.some(a => a.q === id);

function record(q, ok, sec) {
  S.attempts.push({ q: q.id, ok, sec, day: today() });
  if (ok ? S.review[q.id] : true) { const r = nextReview(S.review[q.id], ok, today()); if (r) S.review[q.id] = r; else delete S.review[q.id]; }
  touch(); save(); badge();
}
const touch = () => { S.days[today()] = true; };
const badge = () => { $('#due').textContent = dueList().length + dueCards().length || ''; };

// ---------- 页面切换 ----------
let leave = null;
function route() {
  leave?.(); leave = null; closeAsk();
  let [, page = '', arg, arg2] = location.hash.split('/');
  if (page === 'watch') { const v = videos.find(x => x.id === arg); return location.replace(v ? `#/v/${v.no}` : '#/course'); } // 旧网址
  if (page === 'block' && arg2) { const v = videos.find(x => x.id === arg2); if (v) return location.replace(`#/v/${v.no}`); }
  const at = page === 'block' || page === 'v' ? 'course' : page === 'mock' || page === 'drill' ? 'practice' : page;
  document.querySelectorAll('nav a').forEach(a => a.classList.toggle('on', a.hash === '#/' + at));
  badge(); scrollTo(0, 0); if (page !== 'v') onlyVideo = false; app.className = page === 'v' ? 'wide' + (onlyVideo ? ' only' : '') : ''; nav(page === 'v');
  if (page === 'v' && videoNo(+arg)) study(videoNo(+arg), arg2);
  else if (page === 'block' && plan.blocks[arg - 1]) blockPage(plan.blocks[arg - 1]);
  else if (page === 'course') course(arg);
  else if (page === 'mock') mockPage(arg, arg2);
  else if (page === 'drill' && exam.sheets.some(p => p.id === arg && !p.set)) drill(exam.sheets.find(p => p.id === arg));
  else ({ practice, review, data, words, plan: planPage }[page] || home)();
}
app.addEventListener('click', e => { const b = e.target.closest('[data-do]'); if (b) actions[b.dataset.do]?.(b.dataset, b); });
app.addEventListener('change', e => { const b = e.target.closest('[data-change]'); if (b) actions[b.dataset.change]?.(b.dataset, b); });
const actions = {
  workday() { const d = today(); if (S.workDays[d]) delete S.workDays[d]; else S.workDays[d] = true; save(); route(); },
  shift(d) { S.shift += +d.n; save(); route(); },
  exam(_, el) { if (!/^\d{4}-\d{2}-\d{2}$/.test(el.value)) return; S.exam = el.value; save(); route(); },
  taskdone(d) { if (S.done[d.id]) delete S.done[d.id]; else S.done[d.id] = today(); save(); route(); },
  mock(_, el) { const n = parseAmount(el.value); S.mock = n !== null && n <= 100 ? n : ''; save(); route(); },
};

// ---------- 讲义显示 ----------
// marked 遇到「**（中文标点）**汉字」会不加粗，先自己换成 <strong>；代码块不动
const boldMark = s => s.split(/(```[\s\S]*?(?:```|$))/).map((x, k) => k % 2 ? x : x.replace(/\*\*(?!\s)([^*\n]+?)\*\*/g, '<strong>$1</strong>')).join('');
const rubyMark = s => s.replace(/\{([^{}|]+)\|([^{}|]+)\}/g, '<ruby lang="ja">$1<rt>$2</rt></ruby>');
// 讲义和 AI 的回答共用：```仕訳 代码块画成左右两栏
function entryBlock(code) {
  const d = [], c = [], text = [];
  for (const l of code.split('\n')) { const m = l.trim().match(/^(借方?|貸方?|贷方?)[：:\s]+(.+?)[\s¥]+([\d,，]+)円?$/); if (m) (m[1][0] === '借' ? d : c).push([m[2].replace(/[：:]$/, ''), parseAmount(m[3]) ?? 0]); else if (l.trim()) text.push(l.trim()); }
  return d.length || c.length ? `<div class="ex">${text.length ? `<p lang="ja">${esc(text.join(' '))}</p>` : ''}${entryView(d, c)}</div>` : `<pre>${esc(code)}</pre>`;
}
function mdHtml(src) {
  const r = new marked.Renderer(); r.code = (c, lang) => /仕訳|分录/.test(lang || '') || /^\s*(借|貸)方?[：:\s]/m.test(c) ? entryBlock(c) : `<pre>${esc(c)}</pre>`;
  const html = marked.parse(rubyMark(boldMark(src)).replace(/⏱\s*((?:\d+:)?\d+:\d\d)/g, `<button class="t" data-tm="$1">${ico('play')} $1</button>`), { renderer: r, gfm: true });
  const box = document.createElement('div'); box.innerHTML = DOMPurify.sanitize(html, { ADD_ATTR: ['lang', 'data-tm'], FORBID_TAGS: ['img', 'style', 'form', 'iframe', 'video', 'audio'] });
  const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT, n => n.parentElement.closest('[lang],pre,code,button') ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT), ns = [];
  while (w.nextNode()) ns.push(w.currentNode);
  for (const n of ns) { const h = esc(n.data).replace(jaRe, '<span lang="ja">$1</span>'); if (h.includes('<span')) { const s = document.createElement('span'); s.innerHTML = h; n.replaceWith(...s.childNodes); } }
  box.querySelectorAll('table').forEach(t => { const d = document.createElement('div'); d.className = 'scroll'; t.replaceWith(d); d.append(t); });
  return box.innerHTML;
}
const secOf = s => s.split(':').reduce((a, x) => a * 60 + +x, 0);

// ---------- AI 老师：本机登录的 Claude，或者用户自己填的 API（设置页选） ----------
// 线上版在这台电脑上打开、本机服务也开着时，可以借本机的 Claude；手机和平板不试
const HERE = cloud.online ? 'http://localhost:8765' : '', RESTART = '请关掉那个黑色窗口，再双击一次「启动.command」。';
let AI = { state: 'checking' };
const api = () => pickAI('boki3', AI.state === 'ok'), aiReady = () => AI.state === 'ok' || !!api();
if (!cloud.online) useRelay('/api/ai/relay');
function paintAI() {
  const b = $('#ai'), p = api(), [c, t, tip] = p ? ['ok', `${p.name} API`, `AI 用你填的 ${p.name} 密钥，按用量收费`]
    : AI.state === 'checking' ? ['', '正在连接 AI…', ''] : AI.state === 'ok' ? ['ok', 'Claude 已连接', 'AI 用你电脑上登录的 Claude，算在套餐里']
    : AI.state === 'out' ? ['bad', 'Claude 未登录', '请在终端运行 claude 登录一次'] : ['bad', 'AI 没连上', AI.detail || ''];
  b.className = 'ai-dot ' + c; b.lastChild.textContent = t; b.title = tip;
}
// 线上版连不上本机时说清楚原因：Chrome 没放行，还是启动窗口没开（或还是旧的）
async function noLocal() {
  let p = ''; for (const name of ['loopback-network', 'local-network-access']) try { p = (await navigator.permissions.query({ name })).state; break; } catch {}
  return p === 'denied' ? 'Chrome 不让这个网站连本机的 Claude。点地址栏左边的图标，进「网站设置」，把访问本机应用改成允许，再刷新。'
    : p === 'prompt' ? '等你允许：Chrome 问要不要访问这台设备上的应用时，点「允许」。' : '在这台电脑上重新双击「启动.command」，就能用本机的 Claude；也可以在「设置」填 API 密钥。';
}
let probing = null, aiAt = 0;
const checkAI = () => probing ||= probe().finally(() => { probing = null; });
async function probe() {
  paintAI();
  if (cloud.online && matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches) AI = { state: 'none', detail: '请到「设置」选一家 AI，填上 API 密钥。' };
  else try {
    const o = { cache: 'no-store', ...(HERE ? { signal: AbortSignal.timeout(120000) } : {}) }; // 线上版第一次会问要不要允许访问本机，等久一点
    const r = await fetch(HERE + '/api/health', o), h = r.ok ? await r.json() : null;
    AI = h?.app === 'boki3' ? await (await fetch(HERE + '/api/ai-status', o)).json() : { state: 'old', detail: '现在开着的是旧的启动窗口。' + RESTART };
  } catch { AI = cloud.online ? { state: 'none', detail: await noLocal() } : { state: 'old', detail: '启动窗口可能关掉了，请再双击一次「启动.command」。' }; }
  aiAt = Date.now(); paintAI(); if (location.hash === '#/data' && $('#aiset') && !$('#aiset form')) aiPanel();
}
const aiPanel = () => mountAI($('#aiset'), { prefix: 'boki3', local: AI.state === 'ok', noLocal: AI.state === 'checking' ? '正在连接' : '这台设备上没有连上', onChange: paintAI });
async function ask({ prompt, light, onText = () => {}, signal }) {
  const p = api(); let t = '';
  if (p) { for await (const x of askAPI(p, { system: SYSTEM, prompt, light, signal })) onText(t += x); return t; }
  if (AI.state !== 'ok' && AI.state !== 'checking') throw Error(AI.detail || 'AI 没有连上。请到「设置」选一家，填上 API 密钥。');
  const r = await fetch(HERE + '/api/chat', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ prompt, light }), signal });
  if (!r.ok || !r.body) throw Error('AI 没有连上。' + RESTART);
  const rd = r.body.getReader(), dec = new TextDecoder();
  for (;;) { const { done, value } = await rd.read(); if (done) break; t += dec.decode(value, { stream: true }); onText(t); }
  if (t.trim().startsWith('⚠️')) throw Error(t.trim().slice(3));
  return t;
}
// 在某个位置直接显示一次回答（做题、首页建议、划词提问）
async function askInto(out, btn, title, text, md = '') {
  if (btn) btn.disabled = true;
  out.innerHTML = '<div class="bubble md">AI 正在想…</div>'; const b = out.firstChild;
  try { await ask({ prompt: compose({ title, md, history: [{ role: 'user', content: text }] }), onText: t => { b.innerHTML = mdHtml(t); } }); }
  catch (e) { b.textContent = e.message; }
  if (btn) btn.disabled = false;
}
// 划词提问：在讲义里选中一段字
let askBox = null;
const closeAsk = () => { askBox?.remove(); askBox = null; };
document.addEventListener('mouseup', e => {
  if (askBox?.contains(e.target)) return; closeAsk();
  setTimeout(() => {
    const sel = getSelection(), text = sel.toString().trim(), box = sel.anchorNode?.parentElement?.closest('.askable');
    if (!box || text.length < 2 || text.length > 400) return;
    const r = sel.getRangeAt(0).getBoundingClientRect(); askBox = document.createElement('button'); askBox.className = 'askpop pri'; askBox.innerHTML = `${ico('chat')}问 AI`;
    askBox.style.cssText = `left:${Math.max(8, Math.min(innerWidth - 110, r.left))}px;top:${Math.max(8, r.top - 42)}px`;
    askBox.onclick = () => { closeAsk(); dispatchEvent(new CustomEvent('ask', { detail: `讲义里这一段我不懂，请换个更简单的说法，再举一个例子：\n「${text}」` })); };
    document.body.append(askBox);
  }, 0);
});

// ---------- 闪卡 ----------
const cardKey = (no, c) => `${no}-${hash(c.q)}`;
const cardsOf = no => (lec[no]?.cards || []).map(c => ({ ...c, no, key: cardKey(no, c) }));
// 术语页的勘定科目和基本用语也能当闪卡背，和讲义的闪卡一起到期复习
const SIDE = { 资产: '增加写左边', 费用: '增加写左边', 负债: '增加写右边', 净资产: '增加写右边', 收入: '增加写右边' };
let termList;
const allTerms = () => termList ||= (() => { const m = new Map(); for (const [no, b] of Object.entries(content)) { for (const n of b.accounts) { const a = acc.get(n); if (!m.has(n)) m.set(n, { ja: n, kana: a.kana, zh: a.zh, cat: a.cat, acc: true, bs: [] }); m.get(n).bs.push(+no); } for (const t of b.terms) { if (!m.has(t.ja)) m.set(t.ja, { ja: t.ja, kana: t.kana, zh: t.zh, cat: '基本用语', bs: [] }); m.get(t.ja).bs.push(+no); } } return [...m.values()]; })();
const termKey = t => 'w-' + t.ja;
const termCard = (t, back) => { const w = `{${t.ja}|${t.kana}}`, k = t.acc ? `${t.cat}${SIDE[t.cat] ? `，${SIDE[t.cat]}` : ''}` : ''; return { say: t.ja, sayLate: back, key: termKey(t), tag: t.acc ? '勘定科目' : '基本用语', q: back ? t.zh : t.ja, a: `${back ? `**${w}**` : `${w}\n\n**${t.zh}**`}${k ? `\n\n${k}` : ''}` }; };
const lecCards = () => Object.keys(lec).flatMap(n => cardsOf(+n));
const allCards = () => [...lecCards(), ...allTerms().map(t => termCard(t))];
const dueCards = () => allCards().filter(c => S.cards[c.key]?.due <= today());
const knownCards = no => cardsOf(no).filter(c => S.cards[c.key]?.n > 0).length;
function flash(box, list, onEnd, onStep) {
  let queue = [...list], done = 0, open = false;
  const keys = e => { if (e.metaKey || e.ctrlKey || e.altKey || e.target.matches?.('input,select,textarea') || !box.isConnected || !box.querySelector('.fcard') || box.offsetParent === null) return;
    if (e.code === 'Enter') { e.preventDefault(); if (!open) { open = true; draw(); } } else if (open && e.key === '1') rate(false); else if (open && e.key === '2') rate(true); };
  document.addEventListener('keydown', keys);
  function rate(ok) {
    const c = queue.shift(), n = ok ? (S.cards[c.key]?.n || 0) + 1 : 0;
    S.cards[c.key] = { n, due: addDays(today(), ok ? [1, 3, 7, 14, 30][Math.min(n - 1, 4)] : 0) };
    if (ok) done++; else queue.splice(Math.min(3, queue.length), 0, c); // 不记得的，隔几张再出现
    touch(); save(); badge(); open = false; draw();
  }
  function draw() {
    const c = queue[0]; onStep?.(done);
    if (!c) { document.removeEventListener('keydown', keys); box.innerHTML = `<div class="empty"><h3>这一轮翻完了</h3><p>记得的 ${done} 张，明天起会按 1、3、7、14 天再出现。</p><button class="pri">好</button></div>`; $('button', box).onclick = onEnd; return; }
    box.innerHTML = `<div class="soft small fcount">还有 ${queue.length} 张，记得 ${done} 张</div><button class="fcard ${open ? 'open' : ''}"><span class="tag">${esc(c.tag)}</span><div class="q md">${mdHtml(c.q)}</div>${open ? `<div class="a md">${mdHtml(c.a)}</div>` : '<span class="soft small">点一下看答案<span class="kb">（回车）</span></span>'}</button>
      ${c.say && (open || !c.sayLate) ? `<div class="fsay">${sayBtn(c.say, '听发音', 'btn')}</div>` : ''}${open ? '<div class="row mid"><button class="no">不记得 <kbd>1</kbd></button><button class="pri yes">记得 <kbd>2</kbd></button></div>' : ''}`;
    $('.fcard', box).onclick = () => { open = !open; draw(); };
    if (open) { $('.no', box).onclick = () => rate(false); $('.yes', box).onclick = () => rate(true); }
  }
  draw(); return () => document.removeEventListener('keydown', keys);
}

// ---------- 新版式共用的几块 ----------
const head = (title, sub = '', right = '') => `<div class="bh"><div><p>${sub}</p><h1>${title}</h1></div>${right}</div>`;
const pan = (title, sub, right, body, cls = '') => `<section class="pan ${cls}"><div class="pan-h"><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${right || ''}</div>${body}</section>`;
const tabsBar = (xs, on) => `<div class="tb" role="tablist">${xs.map(([k, t, n]) => `<button role="tab" aria-selected="${on === k}" data-tab="${k}" class="${on === k ? 'on' : ''}">${t}${n ? ` <small>${n}</small>` : ''}</button>`).join('')}</div>`;
const tile = (label, big, unit, note) => `<div class="tl"><small>${label}</small><b>${big}<i>${unit}</i></b><span>${note}</span></div>`;
// 做一套仕訳题，做完或中途退出都回到 back
function runQs(qs, from, back) {
  app.innerHTML = `<div class="bk run"><div class="run-h"><span class="crumb"><button class="link quit">${from}</button> › 仕訳</span><button class="quit">结束练习</button></div><div class="pan-l"><em></em></div><div id="q"></div></div>`;
  const stop = quiz($('#q'), qs, { onStep: i => { $('.pan-l em').style.width = i / qs.length * 100 + '%'; }, onEnd: rs => {
    $('.pan-l em').style.width = '100%'; $('#q').innerHTML = `<div class="card">${summary(rs)}<div class="row"><button class="pri back">回到${from}</button>${rs.some(x => !x.ok) ? '<button class="redo">把错的再做一遍</button>' : ''}</div></div>`;
    $('.back').onclick = back; if ($('.redo')) $('.redo').onclick = () => runQs(rs.filter(x => !x.ok).map(x => x.q), from, back); } });
  leave = stop; app.querySelectorAll('.quit').forEach(b => b.onclick = () => { stop(); leave = null; back(); }); scrollTo(0, 0);
}
function runCards(cards, from, back) {
  app.innerHTML = `<div class="bk run"><div class="run-h"><span class="crumb"><button class="link quit">${from}</button> › 闪卡</span><button class="quit">结束</button></div><div class="pan-l"><em></em></div><div id="q"></div></div>`;
  const end = () => { leave?.(); leave = null; back(); };
  leave = flash($('#q'), cards, end, done => { $('.pan-l em').style.width = done / cards.length * 100 + '%'; });
  app.querySelectorAll('.quit').forEach(b => b.onclick = end); scrollTo(0, 0);
}

// ---------- 首页 ----------
const examDay = () => S.exam || plan.defaultExam;
const agenda = () => schedule(plan.tasks, S.done, today(), S.shift, S.workDays);
function mockAdvice() {
  if (S.mock === '') return '';
  const last = addDays(examDay(), -3);
  if (S.mock < 70) return '还不到 70 分：把考试日往后改（原计划的备选是 1/16～17 和 1/24），先补错得最多的部分。';
  return today() <= last ? `70 分以上：今天就去预约 ${md(examDay())} 的考试，最晚 ${md(last)} 前要约好。` : `70 分以上，但 ${md(examDay())} 已经过了预约期限（考前 3 天），请把考试日往后改。`;
}
function examWarn(list) {
  const last = list.filter(t => !t.done).at(-1), e = examDay();
  if (e > '2027-03-31') return `${md(e)} 已经是新的考试范围（4/1 起），这套内容按旧范围做的，不能直接用。`;
  if (last && last.end >= e) return `按现在的进度，日程会排到 ${md(last.end)}，赶不上 ${md(e)} 的考试。可以改考试日，或把日程提前。`;
  return '';
}

const qsOf = no => questions.filter(q => q.video === no);
const videoPct = v => { const c = cardsOf(v.no), q = qsOf(v.no), p = [S.watched[v.id] ? 1 : 0]; if (lec[v.no]) p.push(S.read[v.no] ? 1 : 0); if (c.length) p.push(knownCards(v.no) / c.length); if (q.length) p.push(q.filter(x => answered(x.id)).length / q.length); return Math.round(100 * p.reduce((a, x) => a + x, 0) / p.length); };
const blockPct = b => S.done['b' + b.no] ? 100 : Math.round(b.videos.reduce((a, v) => a + videoPct(v), 0) / b.videos.length);
const nextVideo = () => { const b = plan.blocks.find(x => !S.done['b' + x.no] && x.videos.some(v => videoPct(v) < 100)); return b?.videos.find(v => videoPct(v) < 100); };
const panel = (title, body, sub = '', cls = '') => `<section class="card ${cls}"><div class="ph"><h2>${title}</h2>${sub ? `<span class="soft small">${sub}</span>` : ''}</div>${body}</section>`;
function progressText() {
  const wrong = {}; for (const a of S.attempts) if (!a.ok) { const q = qById.get(a.q); if (q) wrong[q.topic] = (wrong[q.topic] || 0) + 1; }
  return `今天 ${today()}，考试日 ${examDay()}，${S.workDays[today()] ? '今天打工，只能做 15 分钟仕訳' : '今天不打工'}。
日程：${agenda().map(t => `${t.title}（${t.start}～${t.end}${t.done ? '，已完成' : ''}）`).join('；')}
视频进度：${plan.blocks.map(b => `第${b.no}块 ${b.videos.map(v => `${v.no}号「${v.t}」${videoPct(v)}%`).join('，')}`).join('；')}
做题 ${S.attempts.length} 次，对 ${S.attempts.filter(a => a.ok).length} 次。错得多的主题：${Object.entries(wrong).sort((a, b) => b[1] - a[1]).slice(0, 8).map(x => x.join(' ')).join('，') || '还没有'}。今天到期错题 ${dueList().length} 道，闪卡 ${dueCards().length} 张。`;
}
function home() {
  const d = today(), list = agenda(), open = list.filter(t => !t.done), work = S.workDays[d], due = dueList().length, dc = dueCards().length;
  const now = open.filter(t => t.start <= d), next = open.find(t => t.start > d), left = diffDays(d, examDay()), warn = examWarn(list), nv = nextVideo(), cur = S.mocks.cur;
  const item = (h, p, b) => ({ h, p, b }), go = (href, t) => `<a class="btn pri" href="${href}">${t}</a>`;
  const task = t => {
    if (t.block) { const b = plan.blocks[t.block - 1]; return item(t.title, `${b.videos.length} 个视频${content[t.block] ? `，${content[t.block].questions.length} 道题` : ''}，已完成 ${blockPct(b)}%`, go(`#/block/${t.block}`, '打开')); }
    const extra = t.kind === 'mock' ? `<label class="small">模拟题分数 <input type="text" inputmode="numeric" data-change="mock" value="${esc(S.mock)}" style="width:70px"></label>` : '';
    return item(t.title, `${span(t)}${t.kind === 'mock' && mockAdvice() ? '<br><strong>' + mockAdvice() + '</strong>' : ''}`, `${extra}<button data-do="taskdone" data-id="${t.id}">做完了</button>${t.kind === 'mock' ? go('#/mock', '去考') : go('#/practice', '去练')}`);
  };
  const xs = [cur && item(`模拟考试第 ${cur.set} 套正在进行`, '时间还在走', go(`#/mock/${cur.set}`, '回去继续')),
    nv && !work && item(`接着学 ${nv.no} 号　<span lang="ja">${esc(nv.t)}</span>`, `${nv.len}，已完成 ${videoPct(nv)}%`, go(`#/v/${nv.no}`, '继续')),
    (due || dc) && item('复习今天到期的', [due && `错题 ${due} 道`, dc && `闪卡 ${dc} 张`].filter(Boolean).join('，'), go('#/review', '开始')),
    work && item('仕訳 15 题', '15 分钟，对 12 题以上', go('#/practice', '去练')), ...now.filter(t => !work || t.kind === 'journal').map(task)].filter(Boolean);
  if (!xs.length) xs.push(next ? item('今天没有安排', `下一项是 ${md(next.start)} 的「${next.title}」`, next.block ? go(`#/block/${next.block}`, '提前开始') : go('#/practice', '去练')) : item('日程都做完了', '考前每天做 15 题保持手感', go('#/practice', '去练')));
  const did = S.attempts.filter(a => a.day === d), okn = did.filter(a => a.ok).length, vs = plan.blocks.flatMap(b => b.videos), full = vs.filter(v => videoPct(v) === 100).length;
  const wrong = {}; for (const a of S.attempts) { const t = qById.get(a.q); if (!t) continue; const w = wrong[t.topic] ||= { n: 0, bad: 0, q: t }; w.n++; if (!a.ok) w.bad++; }
  const weak = Object.entries(wrong).filter(x => x[1].bad).sort((a, b) => b[1].bad - a[1].bad).slice(0, 5);
  // 日程条：从今天到考试日，一天一格
  const strip = Array.from({ length: Math.min(28, Math.max(0, left) + 1) }, (_, i) => { const x = addDays(d, i), t = open.filter(t => t.start <= x && x <= t.end), e = x === examDay(); return `<li class="${i ? '' : 'now'} ${e ? 'exam' : ''}"><b>${+x.slice(8)}</b><span>${e ? '考试' : [...new Set(t.map(t => t.block ? `块${t.block}` : { journal: '仕訳', mock: '模拟' }[t.kind] || (t.title.match(/第 ?(\d) ?問/) || [])[0]?.replace(/ /g, '') || '练习'))].join('<br>')}</span></li>`; }).join('');
  const sq = v => { const p = videoPct(v); return `<a href="#/v/${v.no}" class="sq ${p === 100 ? 'full' : p ? 'part' : ''}" title="${esc(v.t)}　${p}%"><span class="vh">${esc(v.t)} </span>${v.no}</a>`; };
  app.innerHTML = `<div class="bk">${head('今天', md(d), `<label class="chk"><input type="checkbox" data-change="workday" ${work ? 'checked' : ''}>今天打工，只做仕訳</label>`)}
  ${weekday(d) === 2 ? '<p class="warn">周二只有中午 12:30 前能学习，先做最上面的一项。</p>' : ''}${warn ? `<p class="warn">${warn}</p>` : ''}
  ${pan(xs[0].h, xs[0].p, `<div class="row hero">${xs[0].b}</div>`, `<div class="pan-c">${xs.slice(1).map(x => `<div class="todo"><div><h3>${x.h}</h3><p class="soft small">${x.p}</p></div><div class="row">${x.b}</div></div>`).join('')}
    <div class="todo"><div><h3>不知道先做哪个？</h3><p class="soft small">AI 会看你的进度、错题和考试日，排出今天的顺序。</p></div><div class="row"><button class="plan">让 AI 排一下</button></div></div><div class="aiout"></div></div>`)}
  <div class="tls">${tile(`离 ${md(examDay())} 的考试`, Math.max(0, left), ' 天', left > 3 ? `最晚 ${md(addDays(examDay(), -3))} 前预约` : '按确认邮件上的时间去')}${tile('今天做题', did.length, ' 题', did.length ? `做对 ${okn} 题，${Math.round(okn / did.length * 100)}%` : '还没做题')}${tile('学完的视频', full, ` / ${vs.length}`, '看、读、卡、题四步都做完')}${tile('今天到期的复习', due + dc, ' 个', due + dc ? `错题 ${due} 道，闪卡 ${dc} 张` : '没有要复习的')}</div>
  <div class="sec"><h2>到考试前的安排</h2><a href="#/plan">看整个日程</a></div><a class="stripbox" href="#/plan" aria-label="看整个日程"><ol class="strip">${strip}</ol></a>
  <div class="sec"><h2>五块讲义</h2><span class="soft small">一格是一个视频，涂满表示学完</span></div>
  <div class="qt1">${plan.blocks.map(b => { const qs = content[b.no]?.questions || []; return `<div class="br"><a href="#/block/${b.no}"><small>第 ${b.no} 块</small><b>${b.name}</b></a><div class="sqs">${b.videos.map(sq).join('')}</div><span class="soft small">题目 ${qs.filter(q => answered(q.id)).length} / ${qs.length}</span><span class="pc">${blockPct(b)}%</span></div>`; }).join('')}</div>
  ${weak.length ? `<div class="sec"><h2>错得最多的</h2></div><div class="qt1">${weak.map(([n, w]) => `<div class="br wk"><b>${esc(n)}</b><span class="soft small">错 ${w.bad} 次，共做 ${w.n} 次</span><a class="small" href="#/v/${w.q.video}${w.q.at == null ? '' : '/' + w.q.at}">回看 ${w.q.video} 号</a></div>`).join('')}</div>` : ''}</div>`;
  $('.plan').onclick = e => askInto($('.aiout'), e.target, '安排今天的学习', `${PLAN}\n\n${progressText()}`);
}
// ---------- 日程和考试日 ----------
function planPage() {
  const d = today(), list = agenda(), open = list.filter(t => !t.done), warn = examWarn(list), left = diffDays(d, examDay()), quick = ['2027-01-10', '2027-01-17', '2027-01-24'].filter(x => x >= d);
  app.innerHTML = `<div class="bk">${head('日程', `一共 ${list.length} 项，做完 ${list.length - open.length} 项`)}${warn ? `<p class="warn">${warn}</p>` : ''}
  ${pan('考试日期', left > 0 ? `还有 ${left} 天，最晚 ${md(addDays(examDay(), -3))} 前预约` : '考试日到了', '', `<div class="pan-c pad"><div class="sg date3" role="group">${quick.map(x => `<button data-exam="${x}" class="${x === examDay() ? 'on' : ''}" aria-pressed="${x === examDay()}">${md(x)}</button>`).join('')}<label class="${quick.includes(examDay()) ? '' : 'on'}">自己选 <input type="date" data-change="exam" aria-label="考试日期" value="${examDay()}" min="${d}"></label></div></div>`)}
  <div class="sec"><h2>每天的安排</h2><div class="row"><button data-do="shift" data-n="1">没做完的推后 1 天</button><button data-do="shift" data-n="-1" ${open[0] && open[0].end > d ? '' : 'disabled'}>提前 1 天</button></div></div>
  <div class="qt1">${list.map(t => `<div class="pr ${t.done ? 'off' : t.start <= d ? 'cur' : ''}"><span class="q-y">${t.done ? md(t.done) : span(t)}</span><b>${t.block ? `<a href="#/block/${t.block}">${t.title}</a>` : t.title}</b><span class="q-m ${t.done ? 'ok' : ''}">${t.done ? '已完成' : t.start <= d ? '现在' : ''}</span><button class="lk" data-do="taskdone" data-id="${t.id}">${t.done ? '撤销' : '标为完成'}</button></div>`).join('')}<div class="pr ex1"><span class="q-y">${md(examDay())}</span><b>考试</b><span></span><span></span></div></div>
  <p class="note2">当天没做完的，第二天会自动整块顺延。</p></div>`;
  app.querySelectorAll('[data-exam]').forEach(b => b.onclick = () => { S.exam = b.dataset.exam; save(); planPage(); });
}


// ---------- 课程 ----------
const dots = v => `<span class="dots small">${[['看', S.watched[v.id]], ...(lec[v.no] ? [['读', S.read[v.no]], ['卡', knownCards(v.no) === cardsOf(v.no).length]] : []), ...(qsOf(v.no).length ? [['题', qsOf(v.no).every(q => answered(q.id))]] : [])].map(([n, on]) => `<i class="${on ? 'on' : ''}" title="${{ 看: '视频看完', 读: '讲义读过', 卡: '闪卡都记得', 题: '题都做过' }[n]}">${n}</i>`).join('')}</span>`;
const vrows = vs => `<ul class="vrows">${vs.map(v => `<li><a href="#/v/${v.no}"><span class="no">${v.no}</span><span class="nm" lang="ja">${esc(v.t)}</span>${v.must ? '<b class="must">必看</b>' : ''}${dots(v)}<span class="soft small len">${v.len}</span></a></li>`).join('')}</ul>`;
function course(tab = 'lec') {
  const tabs = [['lec', '讲义'], ...plan.groups.map(g => [g.key, g.name.split('　')[0]])]; if (!tabs.some(t => t[0] === tab)) tab = 'lec';
  const g = plan.groups.find(x => x.key === tab);
  app.innerHTML = `<h1>课程</h1><p class="soft">播放列表的 ${videos.length} 个视频都在这里，看完 ${videos.filter(v => S.watched[v.id]).length} 个。每个视频按「看、读、卡、题」四步学完。</p>
  <div class="tabs">${tabs.map(([k, n]) => `<a href="#/course/${k}" class="${k === tab ? 'on' : ''}" lang="ja">${n}</a>`).join('')}</div>
  ${g ? panel(g.name, vrows(g.videos), g.note) : plan.blocks.map(b => panel(`<a href="#/block/${b.no}">第 ${b.no} 块　${b.name}</a>`, vrows(b.videos), S.done['b' + b.no] ? '已完成' : blockPct(b) + '%', '')).join('')}`;
}
let blockTab = 'videos';
function blockPage(b) {
  const c = content[b.no], ms = S.marks.filter(m => b.videos.some(v => v.id === m.v)), wrong = c ? c.questions.filter(q => !S.flags[q.id] && inWrongBook(S.review[q.id])) : [];
  let stop = null; leave = () => stop?.();
  const five = `<div class="tee"><div><h4>家在左边（<span lang="ja">借方</span>）</h4><p>${cat('资产')} 手里有的东西和收钱的权利</p><p>${cat('费用')} 为了赚钱花掉的</p></div><div><h4>家在右边（<span lang="ja">貸方</span>）</h4><p>${cat('负债')} 将来要还的</p><p>${cat('净资产')} 股东的本钱和留下的利润</p><p>${cat('收入')} 赚进来的</p></div></div>`;
  const tbl = r => `<div class="scroll"><table><tr>${r[0].map(x => `<th>${zh(x)}</th>`).join('')}</tr>${r.slice(1).map(x => `<tr>${x.map(y => `<td>${zh(y)}</td>`).join('')}</tr>`).join('')}</table></div>`;
  const parts = { videos: ['路线', () => panel('按顺序学这几个视频', vrows(b.videos), '看视频 → 读讲义 → 翻闪卡 → 做题', '')] };
  if (c) Object.assign(parts, {
    points: ['5 分钟要点', () => c.points.map((p, i) => panel(`${i + 1}　${zh(p.h)}`, `${p.table === 'five' ? five : ''}${p.rows ? tbl(p.rows) : ''}${p.flow ? `<ol class="flow">${p.flow.map(x => `<li lang="ja">${x}</li>`).join('')}</ol>` : ''}${p.example ? `<div class="ex"><p lang="ja">${esc(p.example.ja)}</p>${entryView(p.example.debit, p.example.credit)}</div>` : ''}${(p.p || []).map(x => `<p>${zh(x)}</p>`).join('')}`)).join('')],
    acc: [`勘定科目 ${c.accounts.length}`, () => accTables(c.accounts)],
    mix: ['易混对比', () => panel('容易混的词', mixTable(c.confusing))],
    quiz: [`题目 ${c.questions.length}`, () => panel('这一块的题', `<p>做过 ${c.questions.filter(q => answered(q.id)).length} 题，还剩 ${c.questions.filter(q => !answered(q.id)).length} 题。</p><div class="row"><button class="pri go" data-k="new">做没做过的</button><button class="go" data-k="all">全部重做</button>${wrong.length ? `<button class="go" data-k="wrong">重做错题 ${wrong.length}</button>` : ''}</div>`) + '<div id="q"></div>'],
    marks: [`没听懂和错题 ${ms.length + wrong.length || ''}`, () => panel('没听懂的地方', markList(ms)) + panel('错题', wrong.length ? `<ul class="marks">${wrong.map(q => `<li><span lang="ja">${esc(q.question_ja)}</span><a class="btn" href="#/v/${q.video}${q.at == null ? '' : '/' + q.at}">${q.video} 号${q.at == null ? '讲义' : ' ' + mmss(q.at)}</a></li>`).join('')}</ul>` : '<p class="soft">没有错题。</p>')],
  });
  if (!parts[blockTab]) blockTab = 'videos';
  app.innerHTML = `<p class="crumb"><a href="#/course">课程</a> › 第 ${b.no} 块</p><div class="row between"><h1>第 ${b.no} 块　${b.name}</h1><button class="fin ${blockPct(b) === 100 && !S.done['b' + b.no] ? 'pri' : ''}">${S.done['b' + b.no] ? `${ico('check')}已完成，点此撤销` : '标为学完'}</button></div>${c ? '' : '<p class="warn">这一块我还没写讲义和题目。视频可以先看，也可以在视频页让 AI 先写一份。</p>'}
    <div class="tabs">${Object.entries(parts).map(([k, [n]]) => `<button data-p="${k}" class="${k === blockTab ? 'on' : ''}">${n}</button>`).join('')}</div>${parts[blockTab][1]()}`;
  app.querySelectorAll('[data-p]').forEach(x => x.onclick = () => { stop?.(); blockTab = x.dataset.p; blockPage(b); });
  $('.fin').onclick = () => { if (S.done['b' + b.no]) delete S.done['b' + b.no]; else S.done['b' + b.no] = today(); save(); blockPage(b); };
  app.querySelectorAll('.go').forEach(x => x.onclick = () => { const qs = { new: c.questions.filter(q => !answered(q.id)), all: c.questions, wrong }[x.dataset.k]; if (!qs.length) return toast('都做过了，可以点「全部重做」'); stop?.(); stop = quiz($('#q'), qs, { onEnd: rs => { $('#q').innerHTML = `<div class="card">${summary(rs)}<button class="pri">好</button></div>`; $('#q button').onclick = () => blockPage(b); } }); });
  bindMarks(app, () => blockPage(b));
}
const accTables = names => { const as = names.map(n => acc.get(n)); return `<div class="accs">${[...new Set(as.map(a => a.cat))].map(k => panel(cat(k), `<table>${as.filter(a => a.cat === k).map(a => `<tr><td style="width:46%">${ruby(a)}${sayBtn(a.name)}</td><td>${a.zh}</td></tr>`).join('')}</table>`, { 资产: '增加写左边', 费用: '增加写左边', 负债: '增加写右边', 净资产: '增加写右边', 收入: '增加写右边' }[k] || '')).join('')}</div>`; };
const mixTable = l => `<div class="scroll"><table class="mixt">${l.map(x => `<tr><td lang="ja" style="min-width:150px">${esc(x.ja)}</td><td>${x.zh}</td><td>${zh(x.diff)}</td></tr>`).join('')}</table></div>`;
function words() {
  const all = allTerms(), F = mem('boki3.terms', { c: '', b: '', st: 'new', d: 'ja', n: 20 }), mix = Object.values(content).flatMap(b => b.confusing), cats = [...new Set(accounts.map(a => a.cat))].filter(c => all.some(t => t.cat === c));
  const rec = t => S.cards[termKey(t)], TS = { new: ['没背过', t => !rec(t)], due: ['今天该复习', t => rec(t)?.due <= today()], done: ['记住了', t => rec(t)?.n > 0], all: ['全部', () => true] };
  if (!TS[F.st]) F.st = 'new';
  let w = '', open = '';
  app.innerHTML = `<div class="bk">${head('术语', `<span lang="ja">勘定科目</span> ${all.filter(t => t.acc).length} 个，基本用语 ${all.filter(t => !t.acc).length} 个，点开看解释和例题`)}<div id="tcs"></div><div class="tbar tt"><input type="search" class="tq" placeholder="日文、假名、中文都能搜，例如：売掛金" aria-label="查找"></div><div id="tfs"></div><div id="w"></div></div>`;
  const flat = x => x.normalize('NFKC').toLowerCase().replace(/[ァ-ヶ]/g, c => String.fromCharCode(c.charCodeAt(0) - 96)).replace(/\s/g, '');
  const detail = t => { const qs = questions.filter(q => [...q.debit, ...q.credit].some(r => r.account === t.ja)), m = mix.filter(x => x.ja.split('／').includes(t.ja));
    return `<div class="tdt"><div class="row between"><h3>${ruby(t)}${sayBtn(t.ja)}</h3><button class="lk" data-open="">收起</button></div><p>${zh(t.zh)}</p>${t.acc ? `<p>${cat(t.cat)}　${SIDE[t.cat] || (t.cat === '临时科目' ? '临时占位，最后要转走' : `增加写${acc.get(t.ja).normal === 'debit' ? '左' : '右'}边`)}</p>` : ''}${m.map(x => `<p class="mx"><b lang="ja">${esc(x.ja)}</b>　${zh(x.diff)}</p>`).join('')}
      ${qs.slice(0, 2).map(q => `<div class="ex"><p lang="ja">${esc(q.question_ja)}</p>${entryView(q.debit, q.credit)}</div>`).join('')}<div class="row">${qs.length ? `<button class="pri tgo">练用到它的 ${qs.length} 题</button><a class="btn" href="#/v/${qs[0].video}">讲解视频 ${qs[0].video} 号</a>` : t.bs.map(b => `<a class="btn" href="#/block/${b}">在第 ${b} 块讲</a>`).join('')}</div></div>`; };
  const draw = () => {
    const k = flat(w), base = all.filter(t => (!F.c || F.c === 'mix' || t.cat === F.c) && (!F.b || t.bs.includes(+F.b))), list = base.filter(t => !k || [t.ja, t.kana, t.zh].some(x => flat(x).includes(k))), pool = base.filter(TS[F.st][1]), n = F.n ? Math.min(F.n, pool.length) : pool.length, dn = base.filter(TS.done[1]).length;
    $('#tcs').innerHTML = `<section class="pan"><div class="pan-h"><div><h2>用闪卡背</h2><p>${F.c || F.b ? '现在筛出的' : '全部'} ${base.length} 个里，记住了 ${dn} 个</p></div><button class="pri big go" ${n ? '' : 'disabled'}>${n ? `背 ${n} 张` : F.st === 'due' ? '今天没有' : '没有卡片'}</button></div><div class="pan-l"><em style="width:${base.length ? dn / base.length * 100 : 0}%"></em></div>
      <div class="pan-b">${field('背哪些', pick1('st', F.st, Object.entries(TS).map(([a, v]) => [a, v[0], base.filter(v[1]).length])))}${field('这次背几张', numPick('n', F.n, [10, 20, 30, 50], '张'))}${field('方向', pick1('d', F.d, [['ja', '看日文想中文'], ['zh', '看中文想日文']]))}${field('范围', `<select data-sel="b" aria-label="块"><option value="">全部五块</option>${plan.blocks.map(b => `<option value="${b.no}" ${F.b === String(b.no) ? 'selected' : ''}>第 ${b.no} 块　${b.name}</option>`).join('')}</select>`)}</div></section>`;
    $('#tfs').innerHTML = `<div class="chips">${['', ...cats, '基本用语', 'mix'].map(c => `<button data-f="c" data-v="${c}" class="${F.c === c ? 'on' : ''}" aria-pressed="${F.c === c}">${c === '' ? '全部' : c === 'mix' ? '容易混的' : c}</button>`).join('')}</div>`;
    const groups = F.c === 'mix' ? [] : [...cats, '基本用语'].map(c => [c, list.filter(t => t.cat === c)]).filter(x => x[1].length), mm = !F.c || F.c === 'mix' ? mix.filter(x => k ? flat(x.ja + x.zh + x.diff).includes(k) : F.c === 'mix') : [];
    $('#w').innerHTML = groups.map(([c, xs]) => `<div class="sec"><h2>${c} <small>${xs.length}</small></h2><span class="soft small">${SIDE[c] || ''}</span></div><div class="tg">${xs.map(t => open === t.ja ? detail(t) : `<div class="tcw"><button class="tc1" data-open="${esc(t.ja)}"><span>${ruby(t)}</span><small>${esc(t.zh)}</small>${rec(t)?.n > 0 ? '<i>记住了</i>' : ''}</button>${sayBtn(t.ja)}</div>`).join('')}</div>`).join('') + (mm.length ? `<div class="sec"><h2>容易混的 <small>${mm.length}</small></h2></div><div class="qt1">${mm.map(x => `<div class="mr"><b lang="ja">${esc(x.ja)}</b><span>${zh(x.zh)}</span><span>${zh(x.diff)}</span></div>`).join('')}</div>` : '') || '<div class="none1"><h2>没有找到</h2><p>换个说法，或者放宽筛选。</p></div>';
    const all1 = (s, f) => app.querySelectorAll(s).forEach(f), set = (a, v) => { const y = scrollY; F[a] = a === 'n' ? +v : v; open = ''; draw(); scrollTo(0, y); };
    all1('[data-f]', x => x.onclick = () => set(x.dataset.f, x.dataset.v)); all1('[data-sel]', x => x.onchange = () => set(x.dataset.sel, x.value)); $('[data-own]').onchange = e => { const v = Math.floor(+e.target.value); if (v > 0) set('n', v); };
    all1('[data-open]', x => x.onclick = () => { const y = scrollY; open = x.dataset.open; draw(); scrollTo(0, y); $('.tdt')?.scrollIntoView({ block: 'nearest' }); });
    $('.go').onclick = () => runCards(shuffle(pool).slice(0, n).map(t => termCard(t, F.d === 'zh')), '术语', words);
    if ($('.tgo')) $('.tgo').onclick = () => runQs(shuffle(questions.filter(q => [...q.debit, ...q.credit].some(r => r.account === open))), '术语', words);
  };
  const q = $('.tq'); q.oninput = e => { if (e.isComposing) return; w = q.value; open = ''; draw(); }; q.addEventListener('compositionend', () => q.oninput({})); draw();
}

// ---------- 笔记：没听懂的时间点，可以写字 ----------
const markList = ms => ms.length ? `<ul class="marks">${ms.map(m => { const v = videos.find(x => x.id === m.v); return `<li><a class="btn sm" href="#/v/${v.no}/${Math.max(0, m.t - 5)}" data-t="${Math.max(0, m.t - 5)}" data-no="${v.no}">${v.no} 号 ${mmss(m.t)}</a><div class="mk">${m.q ? `<p lang="ja" class="small soft">${esc(m.q)}</p>` : ''}<textarea rows="1" data-mark="${m.id}" placeholder="写点笔记（可以不写）">${esc(m.x || '')}</textarea></div><button class="link" data-clear="${m.id}">懂了，去掉</button></li>`; }).join('')}</ul>` : '<p class="soft">没有标记。看视频时按 M，当前位置就会记下来。</p>';
function bindMarks(box, redraw) {
  box.querySelectorAll('[data-clear]').forEach(x => x.onclick = () => { S.marks = S.marks.filter(m => m.id !== +x.dataset.clear); save(); redraw(); });
  box.querySelectorAll('[data-mark]').forEach(x => x.oninput = () => { const m = S.marks.find(k => k.id === +x.dataset.mark); if (m) { m.x = x.value; save(); } });
}

// ---------- 仕訳答题 ----------
const seeded = s => { let h = 7; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 2654435761) >>> 0; return h; };
const optionsFor = q => [...new Set([...q.debit, ...q.credit].map(r => r.account).concat(q.distractors))].sort((a, b) => seeded(q.id + a) - seeded(q.id + b));
const entryView = (d, c) => `<div class="tee">${[['借方', d], ['貸方', c]].map(([h, r]) => `<div><h4 lang="ja">${h}</h4>${r.map(x => `<div class="ln"><span lang="ja">${esc(x.account ?? x[0])}</span><span>${yen(x.amount ?? x[1])}</span></div>`).join('')}</div>`).join('')}</div>`;

const docHtml = d => d ? `<div class="doc scroll" lang="ja"><h4>${esc(d.t)}</h4><table>${d.rows.map((x, i) => `<tr>${x.map(c => i ? `<td>${esc(c)}</td>` : `<th>${esc(c)}</th>`).join('')}</tr>`).join('')}</table><p class="small">${esc(d.note)}</p></div>` : '';
// 科目、增减、左右的说明表
const effTable = q => { const eff = [...q.debit.map(r => [r, 'debit']), ...q.credit.map(r => [r, 'credit'])].map(([r, s]) => { const a = acc.get(r.account); return `<tr><td>${ruby(a)}${sayBtn(a.name)}<br><small class="soft">${a.zh}</small></td><td>${cat(a.cat)}</td><td>${a.cat === '临时科目' ? '临时占位，不分增减' : a.normal === s ? '增加' : '减少'}</td><td>${s === 'debit' ? '左（<span lang="ja">借方</span>）' : '右（<span lang="ja">貸方</span>）'}</td><td style="text-align:right">${yen(r.amount)}</td></tr>`; }).join(''); return `<div class="scroll"><table class="efft"><tr><th>科目</th><th>类别</th><th>增减</th><th>放哪边</th><th>金额</th></tr>${eff}</table></div>`; };
function quiz(box, qs, { onEnd, onStep, endLabel = '看结果' }) {
  let i = 0, t0, tick, results = [], stopped = false;
  const stop = () => { stopped = true; clearInterval(tick); };
  function ask() {
    if (stopped) return;
    onStep?.(i); const q = qs[i], opts = optionsFor(q), rows = { debit: 3, credit: 3 };
    const line = side => `<div class="ent"><select data-side="${side}" aria-label="${side === 'debit' ? '借方' : '貸方'}科目" lang="ja"><option value=""></option>${opts.map(o => `<option>${esc(o)}</option>`).join('')}</select><input type="text" inputmode="numeric" autocomplete="off" aria-label="金额"></div>`;
    box.innerHTML = `<div class="card quiz"><div class="qhead"><span class="soft">第 ${i + 1} 题，共 ${qs.length} 题</span><span class="row"><label class="chk small"><input type="checkbox" class="tm" ${S.timer ? 'checked' : ''}>计时</label><span class="clock"></span></span></div>
      <p class="qtext" lang="ja">${esc(q.question_ja)}</p>${docHtml(q.doc)}
      <form><div class="tee">${['debit', 'credit'].map(s => `<div data-col="${s}"><h4 lang="ja">${s === 'debit' ? '借方' : '貸方'}</h4>${line(s).repeat(rows[s])}<button type="button" class="link add" data-side="${s}">加一行</button></div>`).join('')}</div>
      <div class="row acts"><button class="pri">确认答案</button><button type="button" class="giveup">不会，看答案</button><span class="soft small">用不到的行空着就行</span></div></form><div class="out"></div></div>`;
    const form = $('form', box), clock = $('.clock', box);
    t0 = Date.now(); clearInterval(tick);
    const show = () => { const s = (Date.now() - t0) / 1000; clock.textContent = S.timer ? `${mmss(s)} / 1:00` : ''; clock.classList.toggle('over', s > 60); };
    show(); tick = setInterval(show, 500);
    $('.tm', box).onchange = e => { S.timer = e.target.checked; save(); if (tick) show(); };
    box.querySelectorAll('.add').forEach(b => b.onclick = () => b.insertAdjacentHTML('beforebegin', line(b.dataset.side)));
    form.addEventListener('focusout', e => { if (e.target.matches('input')) { const n = parseAmount(e.target.value); if (n !== null) e.target.value = yen(n); } });
    const read = side => [...box.querySelectorAll(`[data-col=${side}] .ent`)].map(r => ({ account: $('select', r).value, raw: $('input', r).value.trim() })).filter(r => r.account || r.raw).map(r => ({ account: r.account, amount: parseAmount(r.raw) }));
    form.onsubmit = e => {
      e.preventDefault();
      const d = read('debit'), c = read('credit');
      if (!d.length || !c.length) return toast('借方和貸方都要填，至少各一行');
      if ([...d, ...c].some(r => !r.account || r.amount === null)) return toast('有一行没填完：科目和金额要成对，金额只能是数字');
      finish(grade(q, d, c), d, c);
    };
    $('.giveup', box).onclick = () => finish(false, null);
    function finish(ok, d, c) {
      const sec = Math.round((Date.now() - t0) / 1000); clearInterval(tick); tick = null;
      record(q, ok, sec); results.push({ q, ok, sec });
      form.querySelectorAll('select,input,button').forEach(x => x.disabled = true); $('.acts', box).remove();
      const sum = r => r.reduce((a, x) => a + x.amount, 0), same = x => [...q.debit, ...q.credit].some(r => r.account === x.account);
      const why = !d || ok ? '' : sum(d) !== sum(c) ? '你填的左右金额不相等。' : grade(q, c, d) ? '科目和金额都对，但左右放反了。' : [...d, ...c].every(same) ? '科目选对了，再看看金额或左右。' : '有科目选错了。';
      const v = videoNo(q.video);
      $('.out', box).innerHTML = `<div class="res ${ok ? 'ok' : 'no'}" tabindex="-1"><h3>${ok ? '对了' : d ? '不对' : '答案'}${S.timer ? `<span class="small soft">　用时 ${sec} 秒</span>` : ''}</h3>${why ? `<p>${why}</p>` : ''}${ok ? '' : entryView(q.debit, q.credit)}
        ${effTable(q)}<p>${zh(q.explain_zh)}</p>
        <div class="row"><button class="pri nx">${i + 1 < qs.length ? '下一题' : endLabel}</button><button class="ai">${ico('chat')}让 AI 讲这题</button><button class="fl"></button>${v ? `<a class="small" href="#/v/${v.no}${q.at == null ? '' : '/' + q.at}">讲这个的视频：${v.no} 号${q.at == null ? '' : ' ' + mmss(q.at)}</a>` : ''}</div><div class="aiout"></div></div>`;
      $('.ai', box).onclick = e => { const rows = r => (r || []).map(x => `${x.account} ${x.amount}`).join('、') || '没写'; askInto($('.aiout', box), e.target, `仕訳题「${q.topic}」`, `请讲这道题。\n题干：${q.question_ja}\n正确答案：借 ${rows(q.debit)}；貸 ${rows(q.credit)}\n${d ? `我的答案：借 ${rows(d)}；貸 ${rows(c)}（${ok ? '对' : '错'}）` : '我不会做。'}\n按三步讲清楚${ok ? '' : '，指出我错在哪一步'}，最后给一个记忆的办法。`, v && lec[v.no]?.md); };
      const fl = $('.fl', box), paint = () => fl.textContent = S.flags[q.id] ? '已标记有疑问，点此取消' : '这题有疑问'; paint();
      fl.onclick = () => { if (S.flags[q.id]) delete S.flags[q.id]; else S.flags[q.id] = today(); save(); badge(); paint(); toast(S.flags[q.id] ? '已标记，不计入正确率' : '已取消标记'); };
      const nx = $('.nx', box); nx.onclick = () => { if (++i < qs.length) { ask(); box.scrollIntoView({ block: 'start' }); } else { stop(); onEnd(results); } }; nx.focus({ preventScroll: true });
      $('.res', box).scrollIntoView({ block: 'nearest' });
    }
  }
  ask(); return stop;
}
function summary(rs) {
  const r = rs.filter(x => !S.flags[x.q.id]), ok = r.filter(x => x.ok).length, avg = r.length ? Math.round(r.reduce((a, x) => a + x.sec, 0) / r.length) : 0;
  return `<h2>${r.length} 题对了 ${ok} 题</h2><p>平均每题 ${avg} 秒，标准是 60 秒以内。${r.length >= 15 ? ok / r.length >= .8 ? '达到「15 题对 12 题」的标准了。' : '还没到「15 题对 12 题」的标准。' : ''}${ok < r.length ? '错题明天会再出现。' : ''}</p>`;
}


// ---------- 字幕 ----------
let ytReady;
const youtube = () => ytReady ||= new Promise((res, rej) => {
  if (window.YT?.Player) return res();
  window.onYouTubeIframeAPIReady = res;
  const s = document.createElement('script'); s.src = 'https://www.youtube.com/iframe_api';
  s.onerror = () => { ytReady = null; s.remove(); rej(); }; document.head.append(s);
  setTimeout(() => { if (!window.YT?.Player) { ytReady = null; rej(); } }, 15000);
});


// 从 YouTube「文字稿」复制来的文字：时间一行、句子一行，或写在同一行
function parseTranscript(raw) {
  const out = []; let cur = null;
  for (let l of raw.split(/\r?\n/)) {
    l = l.trim(); const m = l.match(/^((?:\d+:)?\d{1,2}:\d{2})(?:\s+(.*))?$/);
    if (m) { cur = { t: secOf(m[1]), ja: '' }; out.push(cur); l = m[2] || ''; }
    if (!cur || !l || /^(\d+\s*(小时|時間|hours?|分钟?|minutes?|秒钟?|seconds?)[\s,、，]*)+$/i.test(l)) continue;
    cur.ja += l.replace(/^(\d+\s*(分钟|minutes?|秒钟|seconds?)[\s,、，]*)+/i, '').replace(/\[[^\]]*\]/g, '');
  }
  return out.filter(x => x.ja.trim());
}
const plain = s => s.replace(/\{([^{}|]+)\|[^{}|]+\}/g, '$1');
const subsCache = {};
// 自己导入的字幕、AI 写的讲义：电脑上存在 data 文件夹，线上版存在私有仓库的同一个位置
const loadOwn = (kind, no) => cloud.online ? cloud.get(`data/${kind}/${no}.json`).catch(e => { toast(e.message); return null; }) : fetch(`/api/${kind}/${no}`).then(r => r.ok ? r.json() : null).catch(() => null);
const saveOwn = (kind, no, d) => cloud.online ? cloud.put(`data/${kind}/${no}.json`, d) : fetch(`/api/${kind}/${no}`, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(d) }).then(r => { if (!r.ok) throw Error('没存上'); });
const loadSubs = async no => subsCache[no] ??= await loadOwn('subs', no);
const saveSubs = (no, d) => { subsCache[no] = d; return saveOwn('subs', no, d); };

// ---------- 学习页：一个视频一页 ----------
let onlyVideo = false;
function study(v, arg) {
  const g = groupOf(v), i = g.videos.indexOf(v), prev = g.videos[i - 1], next = g.videos[i + 1], L = lec[v.no], rateKey = g.key || g.no, qs = qsOf(v.no);
  let alive = true, player = null, ready = false, loading = false, capUp = false, capSet = false, last = -2, subs = null, lines = [], stops = [], gen = null, chatStop = null, busySubs = false;
  const autoplay = arg === 'play', startAt = /^\d+$/.test(arg || '') ? +arg : S.watched[v.id] ? 0 : S.pos[v.id] || 0;
  const tabs = [['md', '中文讲义'], ['cards', '闪卡'], ['quiz', '题目'], ['notes', '笔记'], ['ai', 'AI 老师']];
  app.innerHTML = `<div class="row between crumb"><span><a href="#/course/${g.key || 'lec'}">课程</a> › ${g.no ? `<a href="#/block/${g.no}">第 ${g.no} 块　${g.name}</a>` : `<span lang="ja">${g.name}</span>`} › ${v.no} 号视频</span><span class="row">${prev ? `<a href="#/v/${prev.no}">← 上一个</a>` : ''}${next ? `<a href="#/v/${next.no}">下一个 →</a>` : ''}</span></div>
    <div class="row between"><h1 lang="ja">${esc(v.t)}</h1><div class="row stat4"></div></div>
    <div class="row modes"><div class="seg">${[['听懂', 1], ['讲义', 2], ['对照', 3]].map(([n, k]) => `<button data-m="${k}">${'①②③'[k - 1]} ${n}</button>`).join('')}</div><span class="soft small mtip"></span><button class="sm theater" title="隐藏字幕和讲义，把视频放大（V 键）">${ico('expand')}只看视频</button></div>
    <div class="study"><section class="card left">
      <div class="lbar"><div class="play"><button class="pp sm" title="播放或暂停（空格）" aria-label="播放或暂停">${ico('play')}</button><button class="back sm" title="后退 5 秒" aria-label="后退 5 秒">−5</button><button class="fwd sm" title="前进 5 秒" aria-label="前进 5 秒">+5</button>
        <select class="rate sm" aria-label="速度">${[.75, 1, 1.25, 1.5, 1.75, 2].map(r => `<option value="${r}">${r}×</option>`).join('')}</select><button class="lost sm hot" title="在这里做个标记（M 键）">${ico('pen')}<span>没听懂</span></button></div>
        <div class="capt"><div class="seg gl" role="group" aria-label="字幕显示"><button class="below" title="在视频下面显示正在说的这一句">视频下字幕</button>${[['r', '假名', '汉字上标假名'], ['zh', '中文', '每句下面的中文'], ['w', '单词和语法', '每句里的单词和语法']].map(([k, n, t]) => `<button data-g="${k}" title="${t}">${n}</button>`).join('')}</div><button class="gear sm" aria-expanded="false">设置</button><button class="sm pri theater off" title="恢复字幕和讲义（V 键或 Esc 键）">退出只看视频</button></div></div>
      <div class="lset" hidden><label class="chk"><input type="checkbox" data-opt="follow">字幕跟着视频滚动</label><label class="chk"><input type="checkbox" data-opt="next">放完自动放下一个</label><label class="chk">视频画面里的字幕 <select class="cap sm"><option value="">关</option><option value="ja">日文</option><option value="zh">中文</option></select></label><button class="sm imp">更换这个视频的字幕</button></div>
      <div class="lgrid"><div class="vcol"><div class="frame"><div class="yt"></div></div><div class="capbig" aria-live="off"></div><div class="capw"><div class="capline"></div><button class="capdot" title="选择字幕显示什么" aria-label="选择字幕显示什么" aria-expanded="false">字</button><div class="capmenu" hidden><b>字幕显示</b>${[['ja', '原文'], ['r', '假名'], ['zh', '中文'], ['w', '单词和语法']].map(([k, n]) => `<label class="chk"><input type="checkbox" data-cine="${k}">${n}</label>`).join('')}</div></div><div class="endbar" hidden></div></div>
      <div class="tcol"><div class="shead"></div><div class="lines"></div></div></div></section>
    <section class="card right"><div class="stabs">${tabs.map(([k, n]) => `<button data-tab="${k}">${n}</button>`).join('')}</div><div class="rbody"></div></section></div>`;
  const q = s => $(s, app), rb = q('.rbody'), rateOf = () => v.rate ?? S.rates[rateKey] ?? g.rate ?? 1.5;
  const mdOf = () => L?.md || gen?.md || '';

  // ----- 顶部状态和三种学习方式 -----
  function stat() {
    const c = cardsOf(v.no); q('.stat4').innerHTML = [[S.watched[v.id] ? `${ico('check')}看完` : '看视频', S.watched[v.id], 'w'], ...(mdOf() ? [[S.read[v.no] ? `${ico('check')}讲义读过` : '读讲义', S.read[v.no], 'r']] : []), ...(c.length ? [[`闪卡 ${knownCards(v.no)}/${c.length}`, knownCards(v.no) === c.length, 'c']] : []), ...(qs.length ? [[`题目 ${qs.filter(x => answered(x.id)).length}/${qs.length}`, qs.every(x => answered(x.id)), 'q']] : [])].map(([n, on, k]) => `<button class="chip ${on ? 'done' : ''}" data-st="${k}">${n}</button>`).join('');
    app.querySelectorAll('[data-st]').forEach(x => x.onclick = () => { const k = x.dataset.st; if (k === 'w') { if (S.watched[v.id]) delete S.watched[v.id]; else S.watched[v.id] = true; save(); stat(); } else { if (S.mode === 1) mode(2); tab({ r: 'md', c: 'cards', q: 'quiz' }[k]); } });
  }
  function mode(m) {
    S.mode = m; save(); q('.study').dataset.m = m; app.querySelectorAll('[data-m]').forEach(b => b.classList.toggle('on', +b.dataset.m === m));
    q('.mtip').textContent = ['先开「中文」听懂，再关掉中文听一遍。点任意一句就从那里播放。', '听懂以后，读讲义、翻闪卡、做题。', '左边听，右边看讲义。'][m - 1];
    if (m === 2) player?.pauseVideo?.(); last = -2; tallBig = 0;
  }
  // 只看视频：只换样式，不动播放器，所以不会打断播放。换到下一个视频时保持
  function theater(on) { onlyVideo = on; app.classList.toggle('only', on); capMenu(false); tall = 0; last = -2; follow(); if (!on) { if (S.mode === 2) player?.pauseVideo?.(); } }
  // 只看视频时画面下面的一句字幕。高度只增不减，免得每换一句画面就跳一下；改选项或窗口大小时重新算
  let tall = 0;
  const capMenu = on => { q('.capmenu').hidden = !on; q('.capdot').setAttribute('aria-expanded', on); };
  function capline() {
    if (!onlyVideo) return; const s = lines[last], c = S.cine, box = q('.capline');
    box.innerHTML = s ? txHtml(s, c) : '';
    tall = Math.max(tall, 16 + (c.ja ? 38 : 0) + (c.zh ? 26 : 0) + (c.w ? 60 : 0), 52, Math.min(box.scrollHeight, innerHeight * .4)); q('.left').style.setProperty('--h', Math.ceil(tall) + 'px');
  }
  // 视频下字幕放不下时（比如开了单词和语法），画面缩小一点让出位置，同样只增不减
  let tallBig = 0;
  function fitBig() {
    const f = q('.frame'), c = q('.vcol'); if (onlyVideo) return;
    if (S.mode !== 1 || !S.below || innerWidth <= 1000) { f.style.maxWidth = ''; return; }
    tallBig = Math.max(tallBig, Math.min(q('.capbig').offsetHeight, c.clientHeight * .45)); f.style.maxWidth = Math.floor((c.clientHeight - tallBig) * 16 / 9) + 'px';
  }
  const refit = () => { tall = tallBig = 0; fitBig(); capline(); };
  app.querySelectorAll('[data-cine]').forEach(b => { b.checked = S.cine[b.dataset.cine]; b.onchange = () => { S.cine[b.dataset.cine] = b.checked; save(); refit(); b.blur(); }; });
  q('.capdot').onclick = () => { capMenu(q('.capmenu').hidden); q('.capdot').blur(); }; q('.left').addEventListener('click', e => { if (!e.target.closest('.capmenu,.capdot')) capMenu(false); });
  app.querySelectorAll('.theater').forEach(b => b.onclick = () => { theater(!onlyVideo); b.blur(); });
  app.querySelectorAll('[data-m]').forEach(b => { if (b.tagName === 'BUTTON') b.onclick = () => mode(+b.dataset.m); });

  // ----- 右边：讲义、闪卡、题目、笔记、AI -----
  function tab(k) {
    stops.forEach(f => f()); stops = []; S.tab = k; save();
    app.querySelectorAll('[data-tab]').forEach(b => b.classList.toggle('on', b.dataset.tab === k)); rb.className = 'rbody t-' + k;
    ({ md: tabMd, cards: tabCards, quiz: tabQuiz, notes: tabNotes, ai: tabAI })[k](); rb.scrollTop = 0;
  }
  function tabMd() {
    const src = mdOf();
    if (!src) {
      rb.innerHTML = `<div class="empty"><h3>这个视频还没有写好的讲义</h3><p class="soft">可以让 AI 先写一份，大约 1 到 2 分钟。AI 写的没有人工核对过，金额和科目以视频为准。</p><button class="pri">让 AI 写讲义</button><div class="md askable"></div></div>`;
      const b = $('button', rb); b.onclick = async () => { b.disabled = true; const out = $('.md', rb); out.textContent = 'AI 正在写…'; try { const t = await ask({ prompt: compose({ title: titleOf(), subs: subsText(), history: [{ role: 'user', content: EXPLAIN }] }), onText: t => { if (out.isConnected) out.innerHTML = mdHtml(t); } }); gen = { md: t }; await fetch('/api/gen/' + v.no, { method: 'PUT', headers: { 'content-type': 'application/json' }, body: JSON.stringify(gen) }); if (alive) { stat(); if (S.tab === 'md') tabMd(); } } catch (e) { out.textContent = e.message; b.disabled = false; } };
      return;
    }
    const heads = [...src.matchAll(/^### (.+)$/gm)].map(m => m[1]);
    rb.innerHTML = `<div class="toc">${heads.map((h, i) => `<button data-h="${i}">${esc(h)}</button>`).join('')}</div>${L ? '' : '<p class="warn">这份是 AI 写的，没有人工核对过。</p>'}${subs?.teacher ? `<details class="teacher md" open><summary>老师怎么讲 <span class="soft small">AI 从你导入的字幕整理，点时间跳到视频</span></summary>${mdHtml(subs.teacher)}</details>` : ''}<div class="md askable main">${mdHtml(src)}</div>
      <div class="row foot"><button class="${S.read[v.no] ? '' : 'pri'} rd">${S.read[v.no] ? `${ico('check')}读过了` : '读完了，去翻闪卡'}</button><span class="soft small">选中看不懂的字，可以直接问 AI。</span></div>`;
    const hs = [...rb.querySelectorAll('.main h3')]; rb.querySelectorAll('[data-h]').forEach(b => b.onclick = () => hs[b.dataset.h]?.scrollIntoView({ behavior: 'smooth' }));
    $('.rd', rb).onclick = () => { S.read[v.no] = today(); touch(); save(); stat(); tab(cardsOf(v.no).length ? 'cards' : 'quiz'); };
  }
  function tabCards() {
    const cs = cardsOf(v.no); if (!cs.length) { rb.innerHTML = '<p class="empty soft">这个视频还没有闪卡。</p>'; return; }
    rb.innerHTML = `<div class="row"><button class="pri a">翻一遍（${cs.length} 张）</button>${cs.some(c => !S.cards[c.key]?.n) && knownCards(v.no) ? '<button class="b">只翻不记得的</button>' : ''}</div><div class="clist">${cs.map(c => `<details><summary><span class="tag">${esc(c.tag)}</span> ${mdHtml(c.q).replace(/^<p>|<\/p>\s*$/g, '')}${S.cards[c.key]?.n ? ` <b class="okc">${ico('check')}</b>` : ''}</summary><div class="md">${mdHtml(c.a)}</div></details>`).join('')}</div>`;
    const go = l => stops.push(flash(rb, l, () => { stat(); tabCards(); }));
    $('.a', rb).onclick = () => go(cs); const b = $('.b', rb); if (b) b.onclick = () => go(cs.filter(c => !S.cards[c.key]?.n));
  }
  function tabQuiz() {
    if (!qs.length) { rb.innerHTML = '<div class="empty"><p class="soft">这个视频还没有配套的题。可以让 AI 老师出一题。</p><button class="pri">让 AI 出题</button></div>'; $('button', rb).onclick = () => { tab('ai'); send('请就这一节出一道题考我。只出题，先不要给答案。'); }; return; }
    const todo = qs.filter(x => !answered(x.id)), wrong = qs.filter(x => !S.flags[x.id] && inWrongBook(S.review[x.id])), a = accuracy(qs);
    rb.innerHTML = `<h3>这个视频的仕訳题</h3><p>${qs.length} 题，做过 ${qs.length - todo.length} 题${a.n ? `，正确率 ${Math.round(a.ok / a.n * 100)}%` : ''}。</p><div class="row">${todo.length ? `<button class="pri" data-k="0">开始做（${todo.length} 题）</button>` : ''}<button data-k="1" class="${todo.length ? '' : 'pri'}">全部${todo.length < qs.length ? '重' : ''}做</button>${wrong.length ? `<button data-k="2">重做错题 ${wrong.length}</button>` : ''}<button data-k="3">${ico('chat')}让 AI 出新题</button></div>`;
    rb.querySelectorAll('[data-k]').forEach(b => b.onclick = () => { const k = +b.dataset.k; if (k === 3) { tab('ai'); return send('请仿照这一节的内容出一道新的仕訳题考我。只出题，先不要给答案。'); }
      player?.pauseVideo?.(); stops.push(quiz(rb, [todo, qs, wrong][k], { onEnd: rs => { stat(); rb.innerHTML = summary(rs) + '<div class="row"><button class="pri ok">好</button>' + (next ? `<a class="btn" href="#/v/${next.no}">下一个视频 →</a>` : '') + '</div>'; $('.ok', rb).onclick = tabQuiz; } })); });
  }
  const mine = () => S.marks.filter(m => m.v === v.id).sort((a, b) => a.t - b.t);
  function tabNotes() { rb.innerHTML = `<h3>没听懂的地方和笔记</h3>${markList(mine())}${mine().length ? `<div class="row foot"><button class="pri">${ico('chat')}让 AI 一次讲清楚</button></div>` : ''}`; bindMarks(rb, () => { paintLines(); tabNotes(); });
    rb.querySelectorAll('[data-t]').forEach(x => x.onclick = e => { e.preventDefault(); if (S.mode === 2) mode(3); seek(+x.dataset.t); });
    const b = $('.foot button', rb); if (b) b.onclick = () => { tab('ai'); send(`下面是我没听懂的地方，请逐个讲清楚：\n${mine().map(m => `・${mmss(m.t)} ${m.q || ''} ${m.x ? `（我的笔记：${m.x}）` : ''}`).join('\n')}`); }; }

  // ----- AI 老师 -----
  const titleOf = () => `第 ${v.no} 号视频「${v.t}」${g.no ? `（第 ${g.no} 块 ${g.name}）` : `（${g.name}）`}${v.ch ? `。章节：${v.ch.map(([t, n]) => `${mmss(t)} ${n}`).join('、')}` : ''}`;
  const subsText = () => subs?.segs?.map(s => `${mmss(s.t)} ${plain(s.ja)}`).join('\n').slice(0, 30000) || '';
  const hist = () => S.chat[v.no] ||= [];
  function tabAI() {
    rb.innerHTML = `<div class="quick">${['用更简单的话讲一遍这一节', '出一道仕訳题考我', '考试会怎么考这一节', '这一节最容易错在哪', '帮我和前面学的区分开'].map(x => `<button class="sm">${x}</button>`).join('')}${hist().length ? '<button class="sm link clr">清空对话</button>' : ''}</div><div class="msgs"></div><form class="composer"><textarea rows="2" placeholder="哪里不懂，直接问。回车发送，Shift＋回车换行"></textarea><button class="pri">发送</button></form>`;
    if (!aiReady() && AI.state !== 'checking') rb.insertAdjacentHTML('afterbegin', `<p class="warn">${esc(AI.detail || 'AI 还没有连上。')} 其他功能不受影响。</p>`);
    msgs();
    rb.querySelectorAll('.quick button:not(.clr)').forEach(b => b.onclick = () => send(b.textContent)); const c = $('.clr', rb); if (c) c.onclick = () => { S.chat[v.no] = []; save(); tabAI(); };
    const ta = $('textarea', rb), f = $('form', rb); f.onsubmit = e => { e.preventDefault(); if (ta.value.trim() && !chatStop) { send(ta.value.trim()); ta.value = ''; } };
    ta.onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229) { e.preventDefault(); f.requestSubmit(); } };
  }
  const bubble = m => `<div class="msg ${m.role}"><div class="bubble ${m.role === 'user' ? '' : 'md askable'}">${m.role === 'user' ? esc(m.content) : mdHtml(m.content)}</div></div>`;
  function msgs() { const b = $('.msgs', rb); if (!b) return; b.innerHTML = hist().map(bubble).join('') || '<p class="soft empty">这位老师知道你正在看哪个视频，也读过这一节的讲义、你的笔记和你导入的字幕。</p>'; b.scrollTop = b.scrollHeight; }
  async function send(text) {
    if (chatStop) return toast('上一个问题还在回答'); const h = hist(); h.push({ role: 'user', content: text }); touch(); save(); msgs();
    const put = html => { const b = $('.t-ai .msgs', app); if (!b) return; let x = $('.live', b); if (!x) { x = document.createElement('div'); x.className = 'msg assistant live'; x.innerHTML = '<div class="bubble md askable"></div>'; b.append(x); } const near = b.scrollHeight - b.scrollTop - b.clientHeight < 90; x.firstChild.innerHTML = html; if (near) b.scrollTop = b.scrollHeight; };
    chatStop = new AbortController(); put('AI 正在想…');
    try { const t = await ask({ prompt: compose({ title: titleOf(), md: mdOf(), subs: subsText(), notes: mine().map(m => `${mmss(m.t)} ${m.x || ''}`).join('\n'), history: h.slice(-13) }), onText: t => put(mdHtml(t)), signal: chatStop.signal }); h.push({ role: 'assistant', content: t }); S.chat[v.no] = h.slice(-40); save(); if (S.tab === 'ai' && alive) msgs(); }
    catch (e) { if (alive) { h.pop(); save(); put(esc(e.message)); } } finally { chatStop = null; }
  }
  const onAsk = e => { if (S.mode === 1) mode(3); tab('ai'); send(e.detail); }; addEventListener('ask', onAsk);

  // ----- 字幕 -----
  const txHtml = (s, o) => {
    const full = o.w, ja = o.r ? rubyMark(esc(s.ja)) : esc(plain(s.ja));
    return `${o.ja === false ? '' : `<p lang="ja">${ja}</p>`}${o.zh && s.zh ? `<p class="lz">${esc(s.zh)}</p>` : ''}${full && s.w?.length ? `<p class="lw">${s.w.map(([w, r, z]) => `<span><b lang="ja">${esc(w)}</b>${r && r !== w ? ` <i lang="ja">${esc(r)}</i>` : ''} ${esc(z)}</span>`).join('')}</p>` : ''}${full && s.g?.length ? `<p class="lg">${s.g.map(([a, z]) => `<i>语法</i> <b lang="ja">${esc(a)}</b>　${esc(z)}`).join('<br>')}</p>` : ''}`;
  };
  const lineHtml = (s, k) => `<div class="line" data-i="${k}"><span class="ts">${mmss(s.t)}</span><div class="tx">${txHtml(s, S.show)}</div><button class="ln" data-ask="${k}" title="问 AI：这句什么意思">问</button><button class="ln" data-note="${k}" title="在这一句记笔记">${ico('pen')}</button></div>`;
  function paintLines() {
    lines = subs?.segs?.length ? subs.segs : L ? L.sync : (v.ch || []).map(([t, n]) => ({ t, ja: n }));
    const own = !!subs?.segs?.length, rough = own && subs.next < subs.raw.length, by = subs?.by;
    q('.shead').innerHTML = own ? rough ? `<div class="note">${busySubs ? `<b>AI 正在整理字幕：${Math.round(subs.next / subs.raw.length * 100)}%</b>　可以先看，不用等。` : `${subs.next ? `字幕整理到 ${Math.round(subs.next / subs.raw.length * 100)}%。` : '<b>现在是 YouTube 自动字幕，还没校对</b>，会有错字，也没有中文。'}<button class="sm pri cont">${subs.next ? '继续整理' : '现在让 Claude 整理这一个'}</button>`}<span class="err"></span></div>` : by ? `<p class="soft small by">自动字幕，经 ${/sonnet/.test(by.proof) ? 'Sonnet' : 'Gemini'} 全部校对，Opus ${by.full ? '全部检查' : `抽查 ${by.checked} 句`}</p>` : ''
      : `<div class="note"><b>现在显示的是${L ? '章节导读，不是老师的原话' : '章节'}。</b>逐句字幕做好后，刷新页面就会换成老师的原话。</div>`;
    const marks = new Set(mine().map(m => segAt(m.t)));
    q('.lines').innerHTML = lines.map(lineHtml).join('') || '<p class="soft empty">作者没有给这个视频标章节。</p>'; q('.lines').querySelectorAll('.line').forEach(x => x.classList.toggle('has', marks.has(+x.dataset.i)));
    const a = $('.imp2', app), c = $('.cont', app); if (a) a.onclick = importer; if (c) c.onclick = refine; last = -2; follow();
  }
  const segAt = t => lines.findLastIndex(s => s.t <= t + .3);
  function follow() {
    if (!alive) return; const t = ready ? player.getCurrentTime() : startAt, k = segAt(t); if (k === last || loading) return; last = k;
    q('.line.cur')?.classList.remove('cur'); const el = app.querySelector(`.line[data-i="${k}"]`); el?.classList.add('cur');
    q('.capbig').innerHTML = S.below && el ? el.querySelector('.tx').innerHTML : ''; fitBig(); capline();
    if (el && S.follow) { const b = q('.lines'), h = b.clientHeight;
      // 当前句停在第二行：上面留一句。上一句太长、或当前句放不下时，上面少留一点
      const gap = Math.min(el.previousElementSibling?.offsetHeight || 0, h * .4, Math.max(0, h - el.offsetHeight));
      const top = el.offsetTop - gap; b.scrollTo({ top, behavior: playing() && Math.abs(top - b.scrollTop) < h * 1.5 ? 'smooth' : 'auto' }); }
  }
  function toggles() {
    app.querySelectorAll('[data-g]').forEach(b => { b.classList.toggle('on', S.show[b.dataset.g]); b.setAttribute('aria-pressed', !!S.show[b.dataset.g]); }); q('.below').classList.toggle('on', S.below); q('.below').setAttribute('aria-pressed', S.below); q('.capbig').hidden = !S.below;
    app.querySelectorAll('[data-opt]').forEach(b => { b.checked = S[b.dataset.opt]; }); q('.cap').value = S.cap; q('.rate').value = rateOf();
  }
  function importer() {
    const d = document.createElement('dialog'); d.className = 'imp-d';
    d.innerHTML = `<form method="dialog"><h2>导入 ${v.no} 号视频的字幕</h2><ol><li><a href="https://www.youtube.com/watch?v=${v.id}" target="_blank" rel="noopener">在 YouTube 打开这个视频 ↗</a></li><li>点视频下面说明栏的「…更多」，拉到最下面，点「内容转文字」（日文界面是「文字起こしを表示」）</li><li>右边出现带时间的文字。从第一行拖选到最后一行，复制</li><li>粘贴到下面</li></ol><textarea rows="9" placeholder="0:00&#10;はい、それでは…"></textarea><p class="small soft">字幕${cloud.online ? '只存在你的私有仓库里' : '只存在你这台电脑的 boki3/data/subs 里'}，供自己学习用。AI 会改错字、断句，再加上假名、中文和单词。</p><p class="msg2"></p><div class="row"><button type="button" class="pri ok">导入</button><button>取消</button></div></form>`;
    document.body.append(d); d.showModal(); d.onclose = () => d.remove(); $('ol a', d).onclick = () => player?.pauseVideo?.();
    $('.ok', d).onclick = async () => {
      const raw = parseTranscript($('textarea', d).value); if (raw.length < 5) { $('.msg2', d).textContent = '没有认出带时间的字幕。要连左边的时间（如 0:12）一起复制。'; return; }
      const [m, s] = v.len.split(':').map(Number); if (raw.at(-1).t > m * 60 + s + 5) { $('.msg2', d).textContent = `这份字幕比视频还长（到 ${mmss(raw.at(-1).t)}，视频是 ${v.len}），可能复制成了别的视频。`; return; }
      try { subs = { no: v.no, raw, segs: raw, next: 0, teacher: '' }; await saveSubs(v.no, subs); d.close(); paintLines(); refine(); } catch (e) { $('.msg2', d).textContent = '没存上。' + (cloud.online ? e.message : '请关掉黑色窗口，再双击一次「启动.command」。'); }
    };
  }
  // 分段交给 AI：整理好一段就换上一段，中途关掉也能接着来
  async function refine() {
    if (busySubs) return; busySubs = true; const S0 = subs, N = 70; paintLines();
    try {
      while (S0.next < S0.raw.length) {
        const part = S0.raw.slice(S0.next, S0.next + N), end = S0.raw[S0.next + N]?.t ?? Infinity;
        const t = await ask({ light: true, prompt: `${SUBS}\n\n【视频】${v.t}\n【字幕】\n${part.map(x => `${x.t} ${x.ja}`).join('\n')}` });
        const ok = []; for (const l of t.split('\n')) { try { const x = JSON.parse(l.trim().replace(/,$/, '')); if (typeof x.ja === 'string' && x.ja && Number.isFinite(+x.t)) ok.push({ t: Math.max(part[0].t, Math.min(+x.t, end)), ja: x.ja, zh: String(x.zh || ''), w: (Array.isArray(x.w) ? x.w : []).filter(Array.isArray).slice(0, 4), g: (Array.isArray(x.g) ? x.g : []).filter(Array.isArray).slice(0, 1) }); } catch {} }
        if (ok.length < 2 && part.length > 10) throw Error('AI 这一段没有整理好，可以点「继续整理」再试。');
        S0.done = [...(S0.done || []), ...ok].sort((a, b) => a.t - b.t); S0.next += part.length; S0.segs = [...S0.done, ...S0.raw.slice(S0.next)]; await saveSubs(v.no, S0); if (alive) paintLines();
      }
      if (!S0.teacher) { S0.teacher = await ask({ prompt: compose({ title: titleOf(), md: L?.md, subs: S0.segs.map(s => `${mmss(s.t)} ${plain(s.ja)}`).join('\n'), history: [{ role: 'user', content: TEACHER }] }) }); await saveSubs(v.no, S0); if (alive) { toast('字幕整理好了，讲义里多了「老师怎么讲」'); if (S.tab === 'md') tabMd(); } }
    } catch (e) { busySubs = false; if (alive) { paintLines(); const x = q('.shead .err'); if (x) x.textContent = '　' + e.message; else toast(e.message); } return; }
    busySubs = false; if (alive) paintLines();
  }
  q('.lines').onclick = e => {
    const a = e.target.closest('[data-ask]'), n = e.target.closest('[data-note]'), l = e.target.closest('.line'); if (!l || getSelection().toString()) return; const s = lines[l.dataset.i];
    if (a) { player?.pauseVideo?.(); if (S.mode === 1) mode(3); tab('ai'); return send(`视频 ${mmss(s.t)} 这句我没听懂：「${plain(s.ja)}」\n请讲：① 什么意思 ② 里面的单词和语法 ③ 和簿記的哪条规则有关。`); }
    if (n) return mark(s.t, true); seek(s.t);
  };

  // ----- 播放器 -----
  const playing = () => player?.getPlayerState?.() === 1;
  const keep = () => { if (!ready || loading) return; const t = player.getCurrentTime(); if (t > 1 && !S.watched[v.id]) { S.pos[v.id] = Math.floor(t); save(); } };
  const seek = t => { if (!ready) return boot(t, true); q('.endbar').hidden = true; player.seekTo(t, true); player.playVideo(); };
  function mark(t, open) {
    if (t == null) { if (!ready) return toast('视频还没开始播放'); t = Math.floor(player.getCurrentTime()); }
    const s = lines[segAt(t)]; S.marks.push({ id: Date.now(), block: g.no || 0, v: v.id, t, q: subs?.segs?.length && s ? plain(s.ja) : '', day: today() }); touch(); save(); toast(`记下了：${mmss(t)}`); paintLines();
    if (open) { if (S.mode === 1) mode(3); player?.pauseVideo?.(); tab('notes'); [...rb.querySelectorAll('textarea')].at(-1)?.focus(); } else if (S.tab === 'notes') tabNotes();
  }
  // 字幕组件没载入时先载入，等它准备好再选语言；刚载入就选会被忽略
  function caption() {
    if (!player?.setOption || !alive) return; if (!capUp) { if (S.cap) { capUp = true; player.loadModule('captions'); setTimeout(caption, 2500); } return; }
    player.setOption('captions', 'track', !S.cap ? {} : S.cap === 'zh' ? { languageCode: 'ja', translationLanguage: { languageCode: 'zh-Hans', languageName: 'Chinese (Simplified)' } } : { languageCode: 'ja' });
  }
  function ended() {
    S.watched[v.id] = true; delete S.pos[v.id]; touch(); save(); stat(); const e = q('.endbar'); e.hidden = false;
    e.innerHTML = `看完了。${mdOf() ? '<button class="pri sm rd2">读讲义</button>' : ''}${next ? `<a class="btn sm" href="#/v/${next.no}/play">下一个视频 →</a>` : ''}`; const b = $('.rd2', e); if (b) b.onclick = () => { mode(2); tab('md'); };
    if (S.next && next && S.mode === 1) { let n = 8; const w = document.createElement('span'); w.className = 'small soft'; e.append(w); const tk = setInterval(() => { if (!alive || e.hidden || S.mode !== 1 || !S.next) return clearInterval(tk), w.remove(); w.textContent = `${n} 秒后放下一个`; if (n-- <= 0) { clearInterval(tk); location.hash = `#/v/${next.no}/play`; } }, 1000); }
  }
  let booting = false;
  async function boot(at, go) {
    if (booting) return; booting = true;
    try { await youtube(); } catch { booting = false; if (alive) q('.frame').insertAdjacentHTML('beforeend', `<div class="fb"><p>视频没能加载，请检查网络。<br><a target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${v.id}&t=${at}s">在 YouTube 打开</a></p></div>`); return; }
    if (!alive) return;
    const p = new YT.Player(q('.yt'), { videoId: v.id, width: '100%', height: '100%', playerVars: { start: Math.floor(at), playsinline: 1, rel: 0, origin: location.origin }, events: {
      onReady() { if (!alive) return; player = p; ready = true; p.setPlaybackRate(rateOf()); if (go) p.playVideo(); },
      onApiChange() { capUp = true; },
      onStateChange(e) { q('.pp').innerHTML = ico(e.data === 1 || e.data === 3 ? 'pause' : 'play'); if (e.data === 1) { p.setPlaybackRate(rateOf()); touch(); if (!capSet) { capSet = true; setTimeout(caption, 1500); } } if (e.data === 2) keep(); if (e.data === 0) ended(); },
      onError(e) { q('.frame').insertAdjacentHTML('beforeend', `<div class="fb"><p>${e.data === 101 || e.data === 150 ? '这个视频不允许在别的网页里播放。' : `视频播放出错（代码 ${e.data}）。`}<br><a target="_blank" rel="noopener" href="https://www.youtube.com/watch?v=${v.id}">在 YouTube 打开</a></p></div>`); } } });
  }
  const toggle = () => { if (ready) playing() ? player.pauseVideo() : player.playVideo(); }, skip = n => { if (ready) player.seekTo(Math.max(0, player.getCurrentTime() + n), true); };
  q('.pp').onclick = toggle; q('.back').onclick = () => skip(-5); q('.fwd').onclick = () => skip(5); q('.lost').onclick = () => mark();
  q('.rate').onchange = e => { S.rates[rateKey] = +e.target.value; save(); player?.setPlaybackRate?.(+e.target.value); };
  q('.cap').onchange = e => { S.cap = e.target.value; save(); caption(); };
  app.querySelectorAll('[data-g]').forEach(b => b.onclick = () => { S.show[b.dataset.g] = !S.show[b.dataset.g]; save(); toggles(); tallBig = 0; paintLines(); last = -2; follow(); });
  q('.below').onclick = () => { S.below = !S.below; save(); toggles(); tallBig = 0; last = -2; follow(); };
  app.querySelectorAll('[data-opt]').forEach(b => b.onchange = () => { S[b.dataset.opt] = b.checked; save(); }); q('.imp').onclick = () => { importer(); };
  q('.gear').onclick = () => { const o = q('.lset').hidden; q('.lset').hidden = !o; q('.gear').classList.toggle('on', o); q('.gear').setAttribute('aria-expanded', o); };
  app.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => tab(b.dataset.tab));
  rb.onclick = e => { const b = e.target.closest('[data-tm]'); if (b) { if (S.mode === 2) mode(3); seek(secOf(b.dataset.tm)); } };
  const keys = e => {
    if (e.metaKey || e.ctrlKey || e.altKey || e.isComposing || document.querySelector('dialog[open]')) return;
    if (e.code === 'Escape' && onlyVideo) return q('.capmenu').hidden ? theater(false) : capMenu(false);
    if (e.target.matches?.('input,select,textarea')) return;
    if (e.code === 'KeyV') { if (!e.repeat) theater(!onlyVideo); return; }
    if (S.mode === 2 && !onlyVideo) return;
    if (e.code === 'KeyM') { if (!e.repeat) mark(); } else if (e.code === 'Space') { e.preventDefault(); toggle(); } else if (e.code === 'ArrowLeft') skip(-5); else if (e.code === 'ArrowRight') skip(5); else return;
    document.activeElement?.blur();
  };
  // 点过视频画面后键盘会归 YouTube 管，这里把它拿回来，M 键才一直有效
  const refocus = () => setTimeout(() => { if (alive && document.activeElement?.tagName === 'IFRAME') { capMenu(false); document.activeElement.blur(); window.focus(); } }, 0);
  document.addEventListener('keydown', keys); addEventListener('blur', refocus); addEventListener('pagehide', keep); addEventListener('resize', refit);
  const saver = setInterval(() => { if (playing()) keep(); }, 5000), sync = setInterval(follow, 300);
  leave = () => { keep(); alive = false; stops.forEach(f => f()); clearInterval(saver); clearInterval(sync); document.removeEventListener('keydown', keys); removeEventListener('blur', refocus); removeEventListener('pagehide', keep); removeEventListener('ask', onAsk); removeEventListener('resize', refit); player?.destroy?.(); };
  stat(); toggles(); mode(autoplay || startAt && arg ? S.mode === 2 ? 1 : S.mode : S.mode); paintLines(); tab(S.tab); boot(startAt, autoplay || /^\d+$/.test(arg || ''));
  loadSubs(v.no).then(x => { if (x && alive) { subs = x; paintLines(); if (S.tab === 'md') tabMd(); } });
  if (!L) loadOwn('gen', v.no).then(x => { if (x && alive) { gen = x; stat(); if (S.tab === 'md') tabMd(); } });
}

// ---------- 练习 ----------
const shuffle = a => { a = [...a]; for (let i = a.length; i-- > 1;) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
// 筛选条件、页签、页码记在浏览器里，下次打开还在原处（和进度分开存）
const mem = (k, d) => { let o = {}; try { o = JSON.parse(localStorage.getItem(k)) || {}; } catch {} return new Proxy({ ...d, ...o }, { set(t, p, v) { t[p] = v; try { localStorage.setItem(k, JSON.stringify(t)); } catch {} return true; } }); };
// 下面四个小组件和 ITパスポート 那套的做法一样：分段按钮、可以自己填的数量、带标题的一栏、分页
const pick1 = (k, v, xs) => `<div class="sg" role="group">${xs.map(([a, t, n]) => `<button data-f="${k}" data-v="${a}" aria-pressed="${String(v) === String(a)}" class="${String(v) === String(a) ? 'on' : ''}">${t}${n == null ? '' : `<small>${n}</small>`}</button>`).join('')}</div>`;
const numPick = (k, v, xs, unit) => { const own = v && !xs.includes(v); return `<div class="sg num1" role="group">${xs.map(a => `<button data-f="${k}" data-v="${a}" aria-pressed="${v === a}" class="${v === a ? 'on' : ''}">${a}</button>`).join('')}<button data-f="${k}" data-v="0" aria-pressed="${!v}" class="${v ? '' : 'on'}">全部</button><label class="${own ? 'on' : ''}"><input type="number" inputmode="numeric" min="1" max="999" data-own="${k}" value="${own ? v : ''}" placeholder="自己填" aria-label="自己填数量">${unit}</label></div>`; };
const field = (label, body, cls = '') => `<div class="fd ${cls}"><span class="lb">${label}</span>${body}</div>`;
const pageNos = (p, n) => { const s = [...new Set([1, n, p - 1, p, p + 1, ...(p < 4 ? [2, 3, 4] : []), ...(p > n - 3 ? [n - 1, n - 2, n - 3] : [])])].filter(x => x >= 1 && x <= n).sort((a, b) => a - b), o = []; for (const x of s) { if (o.length && x - o.at(-1) > 1) o.push(0); o.push(x); } return o; };
const pager = (p, n, size, sizes, unit) => `<div role="navigation" class="pgr" aria-label="翻页"><div class="pg-n"><button data-pg="${p - 1}" ${p <= 1 ? 'disabled' : ''}>上一页</button>${pageNos(p, n).map(x => x ? `<button data-pg="${x}" class="${x === p ? 'on' : ''}" ${x === p ? 'aria-current="page"' : ''}>${x}</button>` : '<i>…</i>').join('')}<button data-pg="${p + 1}" ${p >= n ? 'disabled' : ''}>下一页</button></div><label class="pg-o">每页 <select data-size>${sizes.map(x => `<option ${x === size ? 'selected' : ''}>${x}</option>`).join('')}</select> ${unit}</label></div>`;

const BANK = { b: '', v: '', st: 'all', n: 15, o: 'mix', w: '', tab: 'list', p: 1, size: 20 };
const QST = { all: ['全部', q => !S.flags[q.id]], new: ['没做过', (q, l) => !S.flags[q.id] && !l.has(q.id)], wrong: ['错题', q => !S.flags[q.id] && inWrongBook(S.review[q.id])], ok: ['做对过', (q, l) => !S.flags[q.id] && l.has(q.id) && !inWrongBook(S.review[q.id])], due: ['今天该复习', q => !S.flags[q.id] && S.review[q.id]?.due <= today()], flag: ['有疑问', q => S.flags[q.id]] };
function practice() {
  const [, , arg, vid] = location.hash.split('/'), only = arg === 'v' && qsOf(+vid).length ? +vid : 0;
  // 从看课页点进来的，只临时按这个视频筛，不改掉记住的条件
  const kept = mem('boki3.bank', BANK), F = only ? { ...BANK, b: String(videoNo(only).block), v: String(only), n: 0, size: kept.size } : kept;
  const flat = s => s.normalize('NFKC').toLowerCase().replace(/[\s,]/g, '');
  const sheets = n => exam.sheets.filter(p => p.part === n && !p.set);
  if (!QST[F.st]) F.st = 'all';

  const run = qs => runQs(qs, '练习', practice);

  const card = p => { const s = S.sheets[p.id], r = s?.res, half = !r && s && Object.keys(s.ans).length, no = sheets(p.part).indexOf(p) + 1;
    return `<article class="yc ${r?.score === p.points ? 'full' : ''}"><div class="yc-h"><b lang="ja">${esc(p.title)}</b><span>${no}</span></div><div class="yc-p"><i><em style="width:${r ? r.score / p.points * 100 : 0}%"></em></i><small>${S.flags[p.id] ? '标了疑问　' : ''}${r ? `上次 ${r.score} / ${p.points} 分，${md(r.day)}${s.best > r.score ? `，最高 ${s.best} 分` : ''}` : half ? '做到一半' : '还没做'}${p.level ? `<span class="lv">${p.level}</span>` : ''}</small></div><footer><a class="lk" href="#/drill/${p.id}">${r ? '看结果，重做' : half ? '接着做' : '开始'}</a><a class="lk" href="#/v/${p.video}">讲解视频 ${p.video} 号</a></footer></article>`; };
  const tabSheets = n => { const need = n === 3 ? [34, 36].filter(x => !S.watched[videoNo(x).id]) : [];
    return `<p class="lead1">${n === 2 ? '考试出两小题，每题 10 分，两题一共用 15 分钟。' : '考试出一题，35 分，目标 25 分钟。先做「基础」的三题。'}${need.length ? `做之前先看${need.map(x => ` <a href="#/v/${x}">${x} 号视频</a>`).join('、')}。` : ''}</p><div class="ycs">${sheets(n).map(card).join('')}</div>`; };
  const tabMock = () => { const cur = S.mocks.cur; return `<section class="mkb"><div><h2>60 分钟，满分 100 分，70 分合格</h2><p>第1問 45 分，第2問 20 分，第3問 35 分。题目和平时的练习不重复，考完会列出弱点。</p></div><a class="btn pri big" href="#/mock${cur ? '/' + cur.set : ''}">${cur ? '回到正在考的' : '去考'}</a></section><div class="ycs four">${Object.keys(exam.q1).map(n => { const l = S.mocks.log.filter(x => x.set === +n), x = l.at(-1);
    return `<article class="yc"><div class="yc-h"><b>第 ${n} 套</b><span>${x ? `${x.total} 分` : ''}</span></div><div class="yc-p"><i><em style="width:${x?.total || 0}%"></em></i><small>${x ? `${md(x.day)}，用时 ${mmss(x.sec)}${l.length > 1 ? `，考过 ${l.length} 次` : ''}` : '还没考'}</small></div><footer class="one">${x?.ans ? `<a class="lk" href="#/mock/${n}/r">看结果</a>` : '<a class="lk" href="#/mock">去考</a>'}</footer></article>`; }).join('')}</div>`; };

  const draw = () => {
    const last = new Map(S.attempts.map(a => [a.q, a])), blocks = plan.blocks.filter(b => content[b.no]), inB = no => questions.filter(q => q.block === no);
    const vs = videos.filter(v => qsOf(v.no).length && (!F.b || v.block === +F.b)); if (F.v && !vs.some(v => v.no === +F.v)) F.v = '';
    const base = questions.filter(q => (!F.b || q.block === +F.b) && (!F.v || q.video === +F.v)), pool = base.filter(q => QST[F.st][1](q, last)), n = F.n ? Math.min(F.n, pool.length) : pool.length;
    const w = flat(F.w), list = w ? pool.filter(q => flat(q.question_ja).includes(w)) : pool, foc = document.activeElement?.id === 'bq' ? $('#bq').selectionStart : null;
    const a = accuracy(questions), pages = Math.max(1, Math.ceil(list.length / F.size)), p = Math.min(Math.max(1, F.p), pages), from = (p - 1) * F.size;
    const state = q => S.flags[q.id] ? ['有疑问', ''] : inWrongBook(S.review[q.id]) ? ['错题', 'ng'] : last.has(q.id) ? ['做对过', 'ok'] : ['没做过', ''];
    const tabList = () => `<div class="tbar"><input id="bq" type="search" value="${esc(F.w)}" placeholder="搜题目里的日文，例如：売掛金" aria-label="搜索题目"><span class="soft">按上面的条件找到 <b>${list.length}</b> 题</span></div>
      ${list.length ? `<div class="qt1"><div class="lr hd"><span>块</span><span>题目</span><span>视频</span><span>状态</span></div>${list.slice(from, from + F.size).map((q, i) => { const [t, c] = state(q); return `<button class="lr" data-one="${from + i}"><span class="q-y">第 ${q.block} 块</span><span class="q-t" lang="ja">${esc(q.question_ja)}</span><span class="q-s">${q.video} 号</span><span class="q-m ${c}">${t}</span></button>`; }).join('')}</div>${pager(p, pages, F.size, [10, 20, 50], '题')}` : '<div class="none1"><h2>没有符合条件的题</h2><p>放宽上面的条件，或者换一个搜索词。</p></div>'}`;
    app.innerHTML = `<div class="bk"><div class="bh"><div><p>仕訳 ${questions.length} 题，第2問 ${sheets(2).length} 题，第3問 ${sheets(3).length} 题，模拟考试 ${Object.keys(exam.q1).length} 套</p><h1>练习</h1></div></div>
    <section class="pan"><div class="pan-h"><div><h2>${only ? `只练 ${only} 号视频的 ${base.length} 题` : '组一套仕訳题'}</h2><p>符合条件的有 ${pool.length} 题${a.n ? `，累计做了 ${a.n} 次，正确率 ${Math.round(a.ok / a.n * 100)}%` : ''}</p></div><button class="pri big go" ${n ? '' : 'disabled'}>${n ? `开始 ${n} 题` : '没有题'}</button></div>
      <div class="pan-b">${field('范围', `<div class="fcs">${blocks.map(b => { const l = inB(b.no), ok = l.filter(q => QST.ok[1](q, last)).length, on = F.b === String(b.no); return `<button class="fc1 ${on ? 'on' : ''}" data-f="b" data-v="${on ? '' : b.no}" aria-pressed="${on}"><small>第 ${b.no} 块</small><b>${esc(b.name)}</b><span>${l.length}<i> 题</i>${ok ? `<i class="dn">做对 ${ok}</i>` : ''}</span></button>`; }).join('')}</div>`, 'all')}
        <div class="col">${field('状态', pick1('st', F.st, Object.entries(QST).map(([k, v]) => [k, v[0], base.filter(q => v[1](q, last)).length])), 'wrap')}
        ${field('视频', `<select data-sel="v" aria-label="视频"><option value="">${F.b ? '这一块的全部视频' : '全部视频'}</option>${vs.map(v => `<option value="${v.no}" ${F.v === String(v.no) ? 'selected' : ''}>${v.no} 号　${esc(v.t)}（${qsOf(v.no).length} 题）</option>`).join('')}</select>`)}</div>
        <div class="col">${field('题数', numPick('n', F.n, [5, 15, 30], '题'))}
        <div class="duo">${field('顺序', pick1('o', F.o, [['mix', '打乱'], ['seq', '按块排']]))}${field('计时', pick1('timer', S.timer ? 1 : 0, [[1, '每题 1 分钟'], [0, '不计时']]))}</div><p class="note1">考试第1問是 15 题 45 分，目标 15 分钟做完，对 12 题以上。</p></div>
      </div></section>
    <div class="tb" role="tablist">${[['list', '仕訳题目表'], ['2', '第2問'], ['3', '第3問'], ['mock', '模拟考试']].map(([k, t]) => `<button role="tab" aria-selected="${F.tab === k}" data-tab="${k}" class="${F.tab === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div class="tb-b">${F.tab === 'mock' ? tabMock() : F.tab === 'list' ? tabList() : tabSheets(+F.tab)}</div></div>`;
    const keep = f => { const y = scrollY; f(); draw(); scrollTo(0, y); };
    const set = (k, v) => keep(() => { if (k === 'timer') { S.timer = v === '1'; save(); return; } F[k] = k === 'n' ? +v : v; if (k !== 'n' && k !== 'o') F.p = 1; if (k === 'b') F.v = ''; });
    const all = (s, f) => app.querySelectorAll(s).forEach(f);
    all('[data-f]', x => x.onclick = () => set(x.dataset.f, x.dataset.v)); all('[data-sel]', x => x.onchange = () => set(x.dataset.sel, x.value));
    $('[data-own]').onchange = e => { const v = Math.floor(+e.target.value); if (v > 0) set('n', v); };
    all('[data-tab]', x => x.onclick = () => keep(() => { F.tab = x.dataset.tab; }));
    $('.go').onclick = () => run((F.o === 'mix' ? shuffle(pool) : pool).slice(0, n));
    if (F.tab !== 'list') return;
    let tm; const q = $('#bq'); q.oninput = e => { if (e.isComposing) return; clearTimeout(tm); tm = setTimeout(() => { if (q.isConnected) set('w', q.value.trim()); }, 250); }; q.addEventListener('compositionend', () => q.oninput({}));
    if (foc != null) { q.focus(); q.setSelectionRange(foc, foc); }
    all('[data-one]', x => x.onclick = () => { const i = +x.dataset.one; run(list.slice(i, i + (F.n || list.length))); });
    const to = v => { F.p = v; draw(); $('.tb').scrollIntoView({ block: 'start' }); };
    all('[data-pg]', x => x.onclick = () => to(+x.dataset.pg)); if ($('[data-size]')) $('[data-size]').onchange = e => { F.size = +e.target.value; to(Math.floor(from / F.size) + 1); };
  };
  draw();
}

// ---------- 第 2、3 問：可以填写的表格 ----------
const NUM = /^[\d,，¥]+$/;
function tableHtml(t, ti, ans, res) {
  const cell = (x, ri, ci) => {
    if (x === null || x === '') return '<td class="nil"></td>';
    if (typeof x === 'number') return `<td class="n">${yen(x)}</td>`;
    if (typeof x === 'string') return ci === (t.mid ?? -1) ? `<td class="nm" lang="ja">${esc(x)}</td>` : `<td class="${NUM.test(x) ? 'n' : ''}" lang="ja">${esc(x)}</td>`;
    const k = `${ti}-${ri}-${ci}`, v = ans?.[k] ?? '', bad = res && !res.ok[k], off = res ? 'disabled' : '', lab = `${t.t}，第 ${ri + 1} 行第 ${ci + 1} 栏`;
    const fix = !bad ? '' : x.c ? `<i class="fix">${x.a ? '要选' : '不选'}</i>` : `<i class="fix" lang="ja">${x.a === null ? '不用填' : x.o ? esc(x.a) : yen(x.a)}</i>`, cls = !res ? '' : bad ? 'bad' : x.a === null || x.c && !x.a ? '' : 'good';
    const mark = res && x.p ? ' key' : '';
    if (x.c) return `<td class="c ${cls}${mark}"><input type="checkbox" data-k="${k}" ${v ? 'checked' : ''} ${off} aria-label="${esc(lab)}">${fix}</td>`;
    if (x.o) return `<td class="s ${cls}${mark}"><select data-k="${k}" ${off} lang="ja" aria-label="${esc(lab)}"><option value=""></option>${x.o.map(o => `<option ${o === v ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select>${fix}</td>`;
    return `<td class="i ${cls}${mark}"><input type="text" inputmode="numeric" autocomplete="off" data-k="${k}" value="${esc(v)}" ${off} aria-label="${esc(lab)}">${fix}</td>`;
  };
  return `<div class="sheet ${t.wide ? 'big' : ''} ${t.text ? 'text' : ''}"><h4 lang="ja">${esc(t.t)}</h4>${t.note ? `<p class="qtext" lang="ja">${esc(t.note).replace('\n', '<br>')}</p>` : ''}<div class="scroll"><table class="${t.T ? 'tacc' : ''} ${t.check ? 'chkt' : ''}">${t.heads.map(h => `<tr>${h.map(([n, w]) => `<th colspan="${w}" lang="ja" class="${/^(借方|借方科目)$/.test(n) ? 'dr' : /^(貸方|貸方科目)$/.test(n) ? 'cr' : ''}">${esc(n)}</th>`).join('')}</tr>`).join('')}${t.rows.map((r, ri) => `<tr class="${ri === t.rows.length - 1 && (t.T || r.includes('合計') || /計算書|対照表/.test(t.t)) ? 'sum' : ''}">${r.map((x, ci) => cell(x, ri, ci)).join('')}</tr>`).join('')}</table></div></div>`;
}
const entryOf = it => entryView(it.entry[0], it.entry[1]);
// 题目：左边资料，右边要填的表。第 2 問没有资料，上下排
function sheetHtml(p, ans, res) {
  const list = p.items.filter(i => i.ja);
  return `<div class="ques ${p.part === 3 ? 'two' : ''}"><div class="src">${p.ja.map(x => `<p class="qtext" lang="ja">${esc(x)}</p>`).join('')}${p.q ? `<ol class="plain" lang="ja">${p.q.map(x => `<li>${esc(x)}</li>`).join('')}</ol>` : ''}
    ${p.src.map((t, i) => `<h4 lang="ja">［資料${i + 1}］</h4>${tableHtml(t, 's' + i)}`).join('')}${list.length ? `<h4 lang="ja">${p.src.length ? '［資料2］' : ''}決算整理事項等</h4><ol lang="ja">${list.map(i => `<li>${esc(i.ja)}</li>`).join('')}</ol>` : ''}</div>
    <div class="fill">${p.tables.map((t, i) => tableHtml(t, i, ans, res)).join('')}</div></div>`;
}
function bindSheet(box, ans, onChange) {
  box.addEventListener('input', e => { const k = e.target.dataset?.k; if (!k) return; const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value.trim(); if (v) ans[k] = v; else delete ans[k]; onChange?.(); });
  box.addEventListener('focusout', e => { if (e.target.matches('input[type=text][data-k]')) { const n = parseAmount(e.target.value); if (n !== null) e.target.value = yen(n); e.target.classList.toggle('odd', !!e.target.value && n === null); } });
  // 回车跳到同一栏的下一行
  box.addEventListener('keydown', e => { if (e.key !== 'Enter' || !e.target.dataset?.k || e.target.tagName === 'SELECT' || e.isComposing) return; e.preventDefault(); const [t, r, c] = e.target.dataset.k.split('-').map(Number), next = [...box.querySelectorAll('[data-k]')].find(x => { const y = x.dataset.k.split('-').map(Number); return y[0] === t && y[2] === c && y[1] > r; }); next?.focus(); next?.select?.(); });
}
const rowName = x => { const f = x.t.rows[x.ri], n = f.map((c, i) => i === x.ci ? null : typeof c === 'string' && !NUM.test(c) ? c : c?.o ? c.a : null).find(c => c) || `第 ${x.ri + 1} 行`; return n.length > 24 ? n.slice(0, 24) + '…' : n; };
const colName = x => x.t.heads.map(h => { let i = 0; for (const [n, w] of h) { if (x.ci < i + w) return n; i += w; } return ''; }).filter(Boolean).join(' ');
const wrongCells = (p, ans, res) => cellsOf(p).filter(x => !res.ok[x.k]).map(x => ({ ...x, label: `${x.t.t.replace(/（.*/, '')}「${rowName(x)}」${colName(x)}`, mine: x.c ? (ans[x.k] ? '选了' : '没选') : ans[x.k] || '没填', right: x.c ? (x.a ? '要选' : '不选') : x.a === null ? '不用填' : typeof x.a === 'number' ? yen(x.a) : x.a }));
// 判分以后的解析
function sheetAnswer(box, p, ans, res) {
  const wrong = wrongCells(p, ans, res), n = p.items.map((_, i) => wrong.filter(x => x.w?.includes(i)).length), copy = wrong.filter(x => !x.w?.length).length, first = p.part === 3;
  box.innerHTML = `<div class="res ${res.score >= p.points * .7 ? 'ok' : 'no'}" tabindex="-1"><h3>${res.score} / ${p.points} 分</h3><p>该填的 ${res.need} 格里对了 ${res.right} 格。${first ? '和考试一样，只有一部分格子计分（右上角有绿点的格子），其余的也判了对错。' : ''}红色的格子下面写着正确答案。</p>
    ${copy && first ? `<p>另外有 ${copy} 格和整理事项没有关系：把残高原样抄到该去的地方，或者加总。先看是不是抄错了边，再看${wrong.some(x => x.w?.length) ? '前面的错会不会带到合计里' : '合计'}。</p>` : ''}
    <div class="ans">${p.items.map((it, i) => `<details ${n[i] ? 'open' : ''}><summary>${it.ja ? `${i + 1}. ` : ''}<span lang="ja">${esc(it.h)}</span>${n[i] ? `<b class="miss">错 ${n[i]} 格</b>` : '<span class="soft small">　对了</span>'}</summary>${it.entry ? entryOf(it) : ''}<p>${zh(it.zh)}</p>${videoNo(it.v) ? `<a class="small" href="#/v/${it.v}">讲这个的视频：${it.v} 号</a>` : ''}</details>`).join('')}</div>
    <div class="row"><button class="ai">${ico('chat')}让 AI 讲我错的地方</button><button class="fl"></button><a class="small" href="#/v/${p.video}">解这类题的视频：${p.video} 号</a></div><div class="aiout"></div></div>`;
  $('.ai', box).onclick = e => askInto($('.aiout', box), e.target, `${p.title}`, `请讲这道题里我错的地方。\n题目：${p.ja.join('\n')}\n${p.items.map((it, i) => `${i + 1}. ${it.ja || it.h}（解析：${it.zh}）`).join('\n')}\n我错的格子：${wrong.length ? wrong.slice(0, 20).map(x => `${x.label}，我写 ${x.mine}，正确 ${x.right}`).join('；') : '没有'}\n先说最先出错的是哪一步，再说后面哪些错是它带出来的，最后给一个下次检查的办法。`);
  const fl = $('.fl', box), paint = () => fl.textContent = S.flags[p.id] ? '已标记有疑问，点此取消' : '这题有疑问'; paint();
  fl.onclick = () => { if (S.flags[p.id]) delete S.flags[p.id]; else S.flags[p.id] = today(); save(); paint(); toast(S.flags[p.id] ? '已标记，在「复习」页能看到' : '已取消标记'); };
}
const keyCells = p => { const ks = new Set(p.pts.flatMap(x => x[1])); for (const t of p.tables) t.rows.forEach((r, ri) => r.forEach((x, ci) => { if (x && typeof x === 'object') x.p = p.part === 3 && ks.has(`${p.tables.indexOf(t)}-${ri}-${ci}`); })); return p; };
const wideOn = p => { app.className = p.part === 3 ? 'wide work' : 'work'; };

function drill(p) {
  keyCells(p); wideOn(p); const s = S.sheets[p.id] ||= { ans: {}, sec: 0, best: 0, n: 0 }, goal = p.part === 3 ? 25 : 7.5; let tick, last = Date.now();
  const list = exam.sheets.filter(x => x.part === p.part && !x.set), next = list[list.indexOf(p) + 1];
  const count = () => { const now = Date.now(); if (!document.hidden && now - last < 5000) s.sec += (now - last) / 1000; last = now; const c = $('.clock'); if (c) { c.textContent = `${mmss(s.sec)} / ${mmss(goal * 60)}`; c.classList.toggle('over', s.sec > goal * 60); } };
  function draw(check) {
    clearInterval(tick); const res = s.res && !check ? gradeSheet(p, s.ans) : null;
    app.innerHTML = `<div class="row between crumb"><span><a href="#/practice">练习</a> › 第 ${p.part} 問</span><span class="row">${next ? `<a href="#/drill/${next.id}">下一题 →</a>` : ''}</span></div><div class="bk dh"><div><h1 lang="ja">${esc(p.title)}</h1><p>${p.points} 分，目标 ${mmss(goal * 60)}${p.level ? `，${p.level}` : ''}</p></div><span class="clock"></span></div>
      <section class="card qz">${sheetHtml(p, s.ans, res)}<div class="row acts">${res ? '<button class="pri redo">清空，重做一遍</button>' : '<button class="pri done">判分</button><button class="clear">清空</button><span class="soft small">回车跳到下一行。填到一半离开也会保存。</span>'}</div></section><div class="out"></div>`;
    if (res) { $('.clock').textContent = `用时 ${mmss(s.sec)}，目标 ${mmss(goal * 60)}`; sheetAnswer($('.out'), p, s.ans, res); }
    else { last = Date.now(); count(); tick = setInterval(count, 1000); bindSheet($('.qz'), s.ans, save); $('.done').onclick = () => { const r = gradeSheet(p, s.ans); if (!Object.keys(s.ans).length) return toast('还什么都没填'); s.n++; s.best = Math.max(s.best, r.score); s.res = { score: r.score, day: today() }; touch(); save(); draw(); $('.out .res').scrollIntoView({ block: 'start' }); }; }
    const re = $('.redo') || $('.clear'); re.onclick = () => { s.ans = {}; s.sec = 0; delete s.res; save(); draw(); scrollTo(0, 0); };
  }
  draw(); leave = () => { clearInterval(tick); save(); };
}

// ---------- 60 分钟模拟考试 ----------
const EXAM_SEC = 3600, setSheets = n => exam.sheets.filter(p => p.set === n).map(keyCells);
const readRows = a => ['d', 'c'].map(k => (a?.[k] || []).filter(r => r && (r[0] || r[1])).map(([account, v]) => ({ account, amount: parseAmount(v) })));
const okQ = (q, a) => { const [d, c] = readRows(a); return grade(q, d, c); };
function markExam(cur) {
  const qs = exam.q1[cur.set], ss = setSheets(cur.set), bad = [], add = (video, topic, lost, where) => { const x = bad.find(b => b.video === video); if (x) { x.lost += lost; if (!x.topic.includes(topic)) x.topic.push(topic); if (!x.where.includes(where)) x.where.push(where); } else bad.push({ video, topic: [topic], lost, where: [where] }); };
  const s = [0, 0, 0]; for (const q of qs) if (okQ(q, cur.ans[q.id])) s[0] += 3; else add(q.video, q.topic, 3, '第1問');
  for (const p of ss) { const a = cur.ans[p.id] || {}, r = gradeSheet(p, a), by = new Map(cellsOf(p).map(x => [x.k, x])); s[p.part - 1] += r.score;
    for (const [n, ks] of p.pts) { const k = ks.find(k => !r.ok[k]); if (k === undefined) continue; const w = by.get(k).w || [], it = p.items[w.at(-1)]; add(it?.v ?? p.video, it && p.part === 3 ? it.h : p.title, n, `第${p.part}問`); } }
  return { score: s, total: s[0] + s[1] + s[2], weak: bad.sort((a, b) => b.lost - a.lost) };
}
function submitExam(auto) {
  const cur = S.mocks.cur; if (!cur) return; const m = markExam(cur), sec = Math.min(EXAM_SEC, Math.round((Date.now() - cur.start) / 1000));
  for (const q of exam.q1[cur.set]) record(q, okQ(q, cur.ans[q.id]), 0);
  for (const x of S.mocks.log) if (x.set === cur.set) delete x.ans; // 每套只留最近一次的作答，分数都留着
  S.mocks.log.push({ set: cur.set, day: today(), sec, score: m.score, total: m.total, ans: cur.ans }); S.mocks.cur = null; S.mock = m.total; touch(); save();
  if (auto) toast('60 分钟到了，已自动交卷'); const h = `#/mock/${cur.set}/r`; if (location.hash === h) route(); else location.hash = h;
}
function mockPage(arg, arg2) {
  const cur = S.mocks.cur, set = +arg;
  if (cur && Date.now() - cur.start >= EXAM_SEC * 1000) return submitExam(true);
  if (exam.q1[set] && arg2 === 'r' && S.mocks.log.some(x => x.set === set && x.ans)) return mockResult(set);
  if (cur && cur.set === set) return mockRun(cur);
  const cards = Object.keys(exam.q1).map(Number).map(n => { const l = S.mocks.log.filter(x => x.set === n), x = l.at(-1), on = cur?.set === n; return `<article class="yc"><div class="yc-h"><b>第 ${n} 套</b><span>${on ? '正在考' : x ? (x.total >= 70 ? '合格' : '没到 70 分') : ''}</span></div>${x && !on ? `<p class="n1">${x.total}<i> 分</i></p>` : ''}<div class="yc-p"><i><em style="width:${x?.total || 0}%"></em></i><small>${on ? '时间还在走' : x ? `${md(x.day)}，用时 ${mmss(x.sec)}${l.length > 1 ? `，考过 ${l.length} 次` : ''}` : '还没考'}</small></div><footer class="${on || x?.ans ? '' : 'one'}">${on ? `<a class="lk" href="#/mock/${n}">继续</a><button class="lk" data-stop>放弃这次</button>` : `${x?.ans ? `<a class="lk" href="#/mock/${n}/r">看结果</a>` : ''}<button class="lk" data-go="${n}" ${cur ? 'disabled' : ''}>${x ? '再考一次' : '开始考'}</button>`}</footer></article>`; }).join('');
  app.innerHTML = `<div class="bk"><div class="crumb"><a href="#/practice">练习</a> › 模拟考试</div>${head('模拟考试', `4 套题，和平时的练习不重复`)}${mockAdvice() ? `<p class="warn">最近一次 ${S.mock} 分。${mockAdvice()}</p>` : ''}
    <div class="tls">${tile('时间', 60, ' 分钟', '开始以后一直走，到时间自动交卷')}${tile('第1問　仕訳', 45, ' 分', '15 题，建议先做，15 分钟')}${tile('第3問　决算', 35, ' 分', '建议第二个做，25 分钟')}${tile('第2問　帐簿和理论', 20, ' 分', '最后做，15 分钟，留 5 分钟检查')}</div>
    <p class="note2">满分 100 分，70 分合格。准备好计算器和草稿纸。作答会自动保存，中途关掉网页也能接着考，但时间不停。</p>
    <div class="sec"><h2>选一套开始</h2></div><div class="ycs four">${cards}</div></div>`;
  app.querySelectorAll('[data-go]').forEach(b => b.onclick = () => { S.mocks.cur = { set: +b.dataset.go, start: Date.now(), ans: {}, at: '1', q: 0 }; save(); location.hash = `#/mock/${b.dataset.go}`; });
  const st = $('[data-stop]'); if (st) st.onclick = () => { if (st.dataset.sure) { S.mocks.cur = null; save(); mockPage(); } else { st.dataset.sure = 1; st.textContent = '再点一次放弃'; } };
}
function mockRun(cur) {
  const qs = exam.q1[cur.set], ss = setSheets(cur.set); let tick;
  const doneQ = q => { const [d, c] = readRows(cur.ans[q.id]); return d.length && c.length; }, doneS = p => { const n = cellsOf(p).filter(x => x.c ? x.a : x.a !== null).length, k = Object.keys(cur.ans[p.id] || {}).length; return Math.min(100, Math.round(k / n * 100)); };
  const bar = () => { for (const b of app.querySelectorAll('[data-at]')) { const n = +b.dataset.at, t = n === 1 ? `${qs.filter(doneQ).length} / 15` : `${Math.round(ss.filter(p => p.part === n).reduce((a, p, _, l) => a + doneS(p) / l.length, 0))}%`; b.innerHTML = `第${n}問 <small>${t}</small>`; b.classList.toggle('on', b.dataset.at === cur.at); } app.querySelectorAll('[data-q]').forEach(b => { b.classList.toggle('on', +b.dataset.q === cur.q); b.classList.toggle('done', !!doneQ(qs[b.dataset.q])); }); };
  const clock = () => { const left = EXAM_SEC - (Date.now() - cur.start) / 1000; if (S.mocks.cur?.start !== cur.start) { clearInterval(tick); return mockPage(); } if (left <= 0) { clearInterval(tick); return submitExam(true); } const c = $('.clock'); c.textContent = `剩 ${mmss(left)}`; c.classList.toggle('over', left < 300); };
  function body() {
    const box = $('.paper'), fresh = document.createElement('div'); fresh.className = 'paper'; box.replaceWith(fresh); const part = +cur.at; app.className = part === 3 ? 'wide work' : 'work';
    if (part === 1) {
      const q = qs[cur.q], a = cur.ans[q.id] ||= { d: [], c: [] }, opts = optionsFor(q);
      const line = (k, i) => `<div class="ent"><select data-r="${k}-${i}-0" lang="ja" aria-label="${k === 'd' ? '借方' : '貸方'}科目"><option value=""></option>${opts.map(o => `<option ${a[k][i]?.[0] === o ? 'selected' : ''}>${esc(o)}</option>`).join('')}</select><input type="text" inputmode="numeric" autocomplete="off" data-r="${k}-${i}-1" value="${esc(a[k][i]?.[1] ?? '')}" aria-label="金额"></div>`;
      fresh.innerHTML = `<div class="pills">${qs.map((_, i) => `<button data-q="${i}">${i + 1}</button>`).join('')}</div><section class="card quiz"><p class="qtext" lang="ja">${esc(q.question_ja)}</p>${docHtml(q.doc)}<div class="tee">${['d', 'c'].map(k => `<div><h4 lang="ja">${k === 'd' ? '借方' : '貸方'}</h4>${[0, 1, 2].map(i => line(k, i)).join('')}</div>`).join('')}</div><div class="row acts"><button class="pv" ${cur.q ? '' : 'disabled'}>← 上一题</button><button class="pri nx">${cur.q < 14 ? '下一题 →' : '去第3問 →'}</button></div></section>`;
      fresh.oninput = e => { const r = e.target.dataset.r; if (!r) return; const [k, i, j] = r.split('-'); (a[k][i] ||= ['', ''])[j] = e.target.value.trim(); save(); bar(); };
      fresh.addEventListener('focusout', e => { if (e.target.matches('input')) { const n = parseAmount(e.target.value); if (n !== null) e.target.value = yen(n); } });
      const go = i => { cur.q = i; save(); body(); }; fresh.querySelectorAll('[data-q]').forEach(b => b.onclick = () => go(+b.dataset.q)); $('.pv', fresh).onclick = () => go(cur.q - 1); $('.nx', fresh).onclick = () => { if (cur.q < 14) go(cur.q + 1); else { cur.at = '3'; save(); body(); scrollTo(0, 0); } };
    } else fresh.innerHTML = ss.filter(p => p.part === part).map((p, i, l) => `<section class="card" data-p="${p.id}">${l.length > 1 ? `<h2>(${i + 1})　<span lang="ja">${esc(p.title)}</span></h2>` : ''}${sheetHtml(p, cur.ans[p.id])}</section>`).join('');
    fresh.querySelectorAll('[data-p]').forEach(b => bindSheet(b, cur.ans[b.dataset.p] ||= {}, () => { save(); bar(); })); bar();
  }
  app.innerHTML = `<div class="exbar"><b>第 ${cur.set} 套</b><div class="seg">${[1, 2, 3].map(n => `<button data-at="${n}"></button>`).join('')}</div><span class="clock"></span><button class="pri hand">交卷</button></div><div class="sure" hidden></div><div class="paper"></div>`;
  app.querySelectorAll('[data-at]').forEach(b => b.onclick = () => { cur.at = b.dataset.at; save(); body(); scrollTo(0, 0); });
  $('.hand').onclick = () => { const n = 15 - qs.filter(doneQ).length, s = $('.sure'); s.hidden = false; s.innerHTML = `<div class="warn row between"><span>${n ? `第1問还有 ${n} 题没做。` : ''}现在交卷吗？交了就不能再改。</span><span class="row"><button class="pri yes">交卷</button><button class="no2">再看看</button></span></div>`; $('.yes').onclick = () => { clearInterval(tick); submitExam(); }; $('.no2').onclick = () => { s.hidden = true; }; };
  body(); clock(); if (S.mocks.cur) tick = setInterval(clock, 1000); leave = () => clearInterval(tick);
}
function mockResult(set) {
  const x = S.mocks.log.findLast(l => l.set === set && l.ans), qs = exam.q1[set], ss = setSheets(set), { weak } = markExam(x), full = [45, 20, 35], pass = x.total >= 70, other = Object.keys(exam.q1).map(Number).find(n => !S.mocks.log.some(l => l.set === n));
  app.innerHTML = `<div class="crumb"><a href="#/practice">练习</a> › <a href="#/mock">模拟考试</a> › 第 ${set} 套的结果</div><div class="bk">${head(`${x.total} 分　${pass ? '合格' : '还差 ' + (70 - x.total) + ' 分合格'}`, `${md(x.day)}，用时 ${mmss(x.sec)}`)}</div>${mockAdvice() && x === S.mocks.log.at(-1) ? `<p class="warn">${mockAdvice()}</p>` : ''}
    <div class="parts">${full.map((f, i) => `<div class="card"><h3>第${i + 1}問</h3><p class="big2">${x.score[i]}<small> / ${f}</small></p><div class="bar"><i style="width:${x.score[i] / f * 100}%"></i></div></div>`).join('')}</div>
    ${panel('弱点：先补丢分最多的', weak.length ? weak.slice(0, 8).map(w => { const v = videoNo(w.video), n = qsOf(w.video).length; return `<div class="todo"><div><h3>丢 ${w.lost} 分　<span lang="ja">${w.topic.slice(0, 3).map(esc).join('、')}</span></h3><p class="soft small">${w.where.join('、')}，对应 ${v.no} 号视频「<span lang="ja">${esc(v.t)}</span>」</p></div><div class="row"><a class="btn" href="#/v/${v.no}">看讲解</a>${n ? `<a class="btn" href="#/practice/v/${v.no}">练 ${n} 题</a>` : ''}</div></div>`; }).join('') : '<p>全对，没有弱点。</p>')}
    <div class="row" style="margin-bottom:16px">${other ? `<a class="btn pri" href="#/mock">去考第 ${other} 套</a>` : '<a class="btn" href="#/mock">回到模拟考试</a>'}</div>
    ${panel('第1問　逐题看', qs.map((q, i) => { const a = x.ans[q.id], ok = okQ(q, a), [d, c] = readRows(a); return `<details class="qr"><summary><span class="mk2 ${ok ? 'y' : 'n'}">${ico(ok ? 'check' : 'cross')}</span>${i + 1}. ${esc(q.topic)}</summary><p class="qtext" lang="ja">${esc(q.question_ja)}</p>${docHtml(q.doc)}${ok ? '' : `<h4>你的答案</h4>${d.length || c.length ? entryView(d.map(r => [r.account || '（没选）', r.amount ?? 0]), c.map(r => [r.account || '（没选）', r.amount ?? 0])) : '<p class="soft">没做</p>'}`}<h4>正确答案</h4>${effTable(q)}<p>${zh(q.explain_zh)}</p><button class="sm" data-f="${q.id}"></button></details>`; }).join(''), '错的题明天会出现在「复习」里')}
    ${ss.map(p => `<section class="card" data-p="${p.id}"><h2>第${p.part}問　<span lang="ja">${esc(p.title)}</span></h2>${sheetHtml(p, x.ans[p.id] || {}, gradeSheet(p, x.ans[p.id] || {}))}<div class="out"></div></section>`).join('')}`;
  app.className = 'wide work result';
  app.querySelectorAll('[data-p]').forEach(b => { const p = ss.find(s => s.id === b.dataset.p), a = x.ans[p.id] || {}; sheetAnswer($('.out', b), p, a, gradeSheet(p, a)); });
  app.querySelectorAll('[data-f]').forEach(b => { const paint = () => b.textContent = S.flags[b.dataset.f] ? '已标记有疑问，点此取消' : '这题有疑问'; paint(); b.onclick = () => { if (S.flags[b.dataset.f]) delete S.flags[b.dataset.f]; else S.flags[b.dataset.f] = today(); save(); badge(); paint(); }; });
}

// ---------- 错题本 ----------
function review() {
  const F = mem('boki3.review', { tab: 'wrong', p: 1, size: 20, cs: 'due', cb: '', cv: '', cn: 20, co: 'mix' }), pool0 = [...questions, ...mockQs];
  const due = dueList(), wrong = wrongList().sort((a, b) => S.review[a.id].due < S.review[b.id].due ? -1 : 1), flags = [...pool0, ...exam.sheets.map(p => ({ id: p.id, question_ja: p.title }))].filter(q => S.flags[q.id]), check = activeQs(pool0).filter(q => S.review[q.id]?.streak >= 2);
  const when = d => d <= today() ? '今天' : diffDays(today(), d) === 1 ? '明天' : md(d), rec = c => S.cards[c.key], CS = { due: ['今天到期', c => rec(c)?.due <= today()], new: ['没背过', c => !rec(c)], done: ['记住了', c => rec(c)?.n > 0], all: ['全部', () => true] };
  const draw = () => {
    const dc = dueCards(), vs = videos.filter(v => cardsOf(v.no).length && (!F.cb || v.block === +F.cb)); if (F.cv && !vs.some(v => v.no === +F.cv)) F.cv = '';
    const base = [...lecCards().filter(c => (!F.cb || videoNo(c.no).block === +F.cb) && (!F.cv || c.no === +F.cv)), ...(F.cv ? [] : allTerms().filter(t => !F.cb || t.bs.includes(+F.cb)).filter(t => S.cards[termKey(t)]).map(t => termCard(t)))], pool = base.filter((CS[F.cs] || CS.due)[1]), n = F.cn ? Math.min(F.cn, pool.length) : pool.length;
    const pages = Math.max(1, Math.ceil(wrong.length / F.size)), p = Math.min(Math.max(1, F.p), pages), from = (p - 1) * F.size;
    const tabs = {
      wrong: () => `<p class="lead1">答错后隔 1 天再出现，做对再隔 3 天。连续对 2 次就移出，7 天后再抽查一次。${check.length ? `现在有 ${check.length} 题等着抽查。` : ''}</p>${wrong.length ? `<div class="qt1"><div class="lr wq hd"><span>题目</span><span>下次出现</span><span>错过</span><span>连对</span></div>${wrong.slice(from, from + F.size).map((q, i) => { const r = S.review[q.id]; return `<button class="lr wq" data-one="${from + i}"><span class="q-t" lang="ja">${esc(q.question_ja)}</span><span class="q-s ${r.due <= today() ? 'now' : ''}">${when(r.due)}</span><span class="q-s">${r.wrong} 次</span><span class="q-m">${r.streak} / 2</span></button>`; }).join('')}</div>${pager(p, pages, F.size, [10, 20, 50], '题')}` : '<div class="none1"><h2>没有错题</h2><p>做错的题会自动收进来。</p></div>'}`,
      cards: () => `<section class="pan"><div class="pan-h"><div><h2>背闪卡</h2><p>符合条件的有 ${pool.length} 张，做过的术语卡也在里面</p></div><button class="pri big cgo" ${n ? '' : 'disabled'}>${n ? `背 ${n} 张` : F.cs === 'due' ? '今天没有到期的' : '没有卡片'}</button></div><div class="pan-b">${field('背哪些', pick1('cs', F.cs, Object.entries(CS).map(([k, v]) => [k, v[0], base.filter(v[1]).length])))}${field('这次背几张', numPick('cn', F.cn, [10, 20, 30, 50], '张'))}
        ${field('范围', `<div class="two2"><select data-sel="cb" aria-label="块"><option value="">全部五块</option>${plan.blocks.map(b => `<option value="${b.no}" ${F.cb === String(b.no) ? 'selected' : ''}>第 ${b.no} 块　${b.name}</option>`).join('')}</select><select data-sel="cv" aria-label="视频"><option value="">全部视频</option>${vs.map(v => `<option value="${v.no}" ${F.cv === String(v.no) ? 'selected' : ''}>${v.no} 号　${esc(v.t)}</option>`).join('')}</select></div>`)}${field('顺序', pick1('co', F.co, [['mix', '打乱'], ['seq', '按视频排']]))}</div></section>`,
      marks: () => `<section class="pan"><div class="pan-c pad">${markList(S.marks)}</div></section>`,
      flags: () => flags.length ? `<p class="lead1">这些题不计入正确率，也不会出现在练习里。</p><div class="qt1">${flags.map(q => `<div class="lr fq"><span class="q-t" lang="ja">${esc(q.question_ja)}</span><button class="lk" data-un="${q.id}">没问题了，恢复</button></div>`).join('')}</div>` : '<div class="none1"><h2>没有标记的题</h2><p>做题时觉得答案不对，可以点「这题有疑问」。</p></div>',
    }; if (!tabs[F.tab]) F.tab = 'wrong';
    app.innerHTML = `<div class="bk">${head('复习', due.length + dc.length ? `今天到期 ${due.length + dc.length} 个` : '今天没有到期的')}
      <div class="ycs duo2"><article class="yc st"><div class="yc-h"><b>到期的错题</b></div><p class="n1">${due.length}<i> 题</i></p><button class="pri big go" ${due.length ? '' : 'disabled'}>${due.length ? '开始重做' : '今天没有'}</button></article><article class="yc st"><div class="yc-h"><b>到期的闪卡</b></div><p class="n1">${dc.length}<i> 张</i></p><button class="pri big fc" ${dc.length ? '' : 'disabled'}>${dc.length ? '开始背' : '今天没有'}</button></article></div>
      ${tabsBar([['wrong', '错题本', wrong.length], ['cards', '闪卡'], ['marks', '没听懂的地方', S.marks.length], ['flags', '有疑问的题', flags.length]], F.tab)}<div class="tb-b">${tabs[F.tab]()}</div></div>`;
    const all = (s, f) => app.querySelectorAll(s).forEach(f), keep = f => { const y = scrollY; f(); draw(); scrollTo(0, y); };
    all('[data-tab]', x => x.onclick = () => keep(() => { F.tab = x.dataset.tab; })); all('[data-f]', x => x.onclick = () => keep(() => { F[x.dataset.f] = x.dataset.f === 'cn' ? +x.dataset.v : x.dataset.v; })); all('[data-sel]', x => x.onchange = () => keep(() => { F[x.dataset.sel] = x.value; if (x.dataset.sel === 'cb') F.cv = ''; }));
    const own = $('[data-own]'); if (own) own.onchange = () => { const v = Math.floor(+own.value); if (v > 0) keep(() => { F.cn = v; }); };
    $('.go').onclick = () => runQs(shuffle(due), '复习', review); $('.fc').onclick = () => runCards(shuffle(dc), '复习', review);
    if ($('.cgo')) $('.cgo').onclick = () => runCards((F.co === 'mix' ? shuffle(pool) : pool).slice(0, n), '复习', review);
    all('[data-one]', x => x.onclick = () => runQs([wrong[x.dataset.one]], '复习', review)); all('[data-un]', x => x.onclick = () => { delete S.flags[x.dataset.un]; save(); badge(); review(); });
    const to = v => { F.p = v; draw(); $('.tb').scrollIntoView({ block: 'start' }); }; all('[data-pg]', x => x.onclick = () => to(+x.dataset.pg)); if ($('[data-size]')) $('[data-size]').onchange = e => { F.size = +e.target.value; to(Math.floor(from / F.size) + 1); };
    bindMarks(app, review);
  };
  draw();
}

// ---------- 设置：同步、备份 ----------
function data() {
  const prev = localStorage.getItem(KEY + '.before');
  const vs = plan.blocks.flatMap(b => b.videos);
  app.innerHTML = `<div class="bk">${head('设置', cloud.token() ? '进度存在这台设备上，并同步到你的私有仓库' : '进度只存在这台设备的这个浏览器里')}
    ${pan('AI 老师用哪一个', '本机的 Claude，或者填自己的 API 密钥', '', '<div class="pan-c pad" id="aiset"></div>')}
    ${pan('在几台设备之间同步', '填一次访问令牌，进度就会自动合并', '', '<div class="pan-c pad" id="cloud"></div>')}
    ${pan('导出备份文件', '换浏览器、清除网站数据之前，先导出一份', '<button class="pri big expo">导出</button>', `<div class="pan-c pad"><div class="tls in">${tile('做过的题', S.attempts.length, ' 次', '仕訳')}${tile('看完的视频', vs.filter(v => S.watched[v.id]).length, ` / ${vs.length}`, '五块讲义')}${tile('背过的闪卡', Object.keys(S.cards).length, ' 张', '讲义和术语')}${tile('模拟考试', S.mocks.log.length, ' 次', S.mock === '' ? '还没考' : `最近 ${S.mock} 分`)}</div></div>`)}
    ${pan('导入备份文件', '会替换现在的进度，替换以前会先让你确认', '<button class="big im">选择文件</button><input type="file" accept=".json,application/json" hidden>', '<div id="ask"></div>', 'gap1')}${prev ? '<p><button class="link undo">撤销上次导入，恢复导入前的进度</button></p>' : ''}</div>`;
  aiPanel(); cloud.panel($('#cloud'), () => cloud.online ? location.reload() : cloud.sync().then(data));
  $('.expo').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify({ app: 'boki3', saved: today(), state: S }, null, 1)], { type: 'application/json' })); a.download = `boki3-备份-${today()}.json`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  const f = $('input[type=file]'); $('.im').onclick = () => f.click();
  f.onchange = async () => {
    let x; try { x = JSON.parse(await f.files[0].text()); } catch {} f.value = '';
    const st = x?.app === 'boki3' ? { ...blank(), ...x.state } : null;
    if (!valid(st)) return toast('这不是本系统的备份文件，进度没有改动');
    $('#ask').innerHTML = `<div class="warn ask1"><p>备份是 ${esc(x.saved)} 的，做过 ${st.attempts.length} 次题。现在的进度做过 ${S.attempts.length} 次，会被它替换。</p><div class="row"><button class="pri yes">替换</button><button class="no">不换</button></div></div>`;
    $('.no').onclick = () => { $('#ask').innerHTML = ''; };
    $('.yes').onclick = () => { localStorage.setItem(KEY + '.before', JSON.stringify(S)); S = st; save(); badge(); data(); toast('已导入'); };
  };
  const u = $('.undo'); if (u) u.onclick = () => { S = { ...blank(), ...JSON.parse(prev) }; localStorage.removeItem(KEY + '.before'); save(); badge(); data(); toast('已恢复'); };
}

$('#ai').onclick = async () => { if (!api()) await checkAI(); if (aiReady()) return toast($('#ai').title); toast(AI.detail || 'AI 没连上'); location.hash = '#/data'; };
// ---------- 窄屏：选中的页签滚进画面，放不下的宽表标出来 ----------
let fitJob = 0; const fitted = new WeakMap(); // 每个页签只在选中时滚一次，不和手指抢
const fitPage = () => { fitJob = 0;
  for (const b of app.querySelectorAll('.tabs>.on,.tb>.on,.stabs>.on')) { const p = b.parentElement; if (fitted.get(p) === b) continue; fitted.set(p, b); if (p.scrollWidth > p.clientWidth + 1) p.scrollLeft = b.offsetLeft - p.offsetLeft - (p.clientWidth - b.offsetWidth) / 2; }
  for (const x of app.querySelectorAll('.scroll')) x.classList.toggle('more', x.scrollWidth > x.clientWidth + 8); };
const fitSoon = () => { fitJob ||= requestAnimationFrame(fitPage); };
new MutationObserver(fitSoon).observe(app, { childList: true, subtree: true }); addEventListener('resize', fitSoon);

// ---------- 左侧菜单：可以收起。看课页和其他页各记各的选择，看课页默认收起 ----------
const NAV = 'boki3.nav'; let navStudy = false, navTimer = 0;
const navState = () => { try { return JSON.parse(localStorage.getItem(NAV)) || {}; } catch { return {}; } };
const navOpen = () => navState()[navStudy ? 'study' : 'page'] ?? !navStudy;
const peek = on => { clearTimeout(navTimer); document.body.classList.toggle('navpeek', on && !navOpen()); };
function nav(isStudy = navStudy) {
  navStudy = isStudy; const o = navOpen(), b = $('#navbtn'), t = o ? '收起菜单' : '展开菜单';
  document.body.classList.toggle('navoff', !o); peek(false); b.setAttribute('aria-expanded', o); b.title = t; b.setAttribute('aria-label', t);
}
$('#navbtn').onclick = () => { localStorage.setItem(NAV, JSON.stringify({ ...navState(), [navStudy ? 'study' : 'page']: !navOpen() })); nav(); };
$('#edge').onmouseenter = () => { navTimer = setTimeout(() => peek(true), 120); };
$('#edge').onmouseleave = () => clearTimeout(navTimer);
$('#side').onmouseleave = e => { if (e.relatedTarget?.closest?.('#navbtn')) return; navTimer = setTimeout(() => peek(false), 200); };
$('#side').onmouseenter = () => clearTimeout(navTimer);
addEventListener('keydown', e => { if (e.key === 'Escape') peek(false); });

$('#theme').onclick = () => { const r = document.documentElement, dark = r.dataset.theme ? r.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme:dark)').matches; r.dataset.theme = dark ? 'light' : 'dark'; localStorage.setItem('boki3.theme', r.dataset.theme); };
if (location.hostname === '127.0.0.1') location.replace(`http://localhost:${location.port}/#/carry/${encodeURIComponent(JSON.stringify(S))}`);
else boot().catch(e => { console.error(e); if (cloud.online) return welcome(`没能打开：${e.message}`); app.innerHTML = '<h1>题目没能读出来</h1><p>请双击文件夹里的「启动.command」打开，不要直接双击 index.html。</p>'; });
