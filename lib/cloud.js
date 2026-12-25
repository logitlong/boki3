// 线上版共用的部分：访问令牌、从私有仓库读内容、学习进度同步。簿記和 ITパスポート 用同一份，不依赖别的文件。
// 公开的网页里只有代码；讲义、题目、字幕都在私有仓库，没有令牌就读不到。
//
// const cloud = createCloud({ app, repo, getState, setState, valid, merge, skip });
//   app      缓存和键名的前缀，例如 'boki3'        repo  私有仓库，例如 'logitlong/boki3-study'
//   getState 返回现在的进度                         setState(新进度) 写回去（请原地修改，页面手里可能还拿着里面的对象）
//   valid    检查云端的进度读不读得懂               merge(上次同步的, 本机的, 云端的) 默认用下面的 merge3
//   skip     不同步的顶层键（界面上的选择之类）
// cloud.online          是不是线上版（不是 localhost）
// cloud.get(路径, 类型)  读一个文件，类型是 json、text 或 blob；没有这个文件返回 null
// cloud.put(路径, 对象)  把一个 JSON 写进私有仓库（只在线上版用）
// cloud.setToken / cloud.token / cloud.sync / cloud.touch（进度变了就叫一下，会攒一会儿再传）/ cloud.panel(元素)
export const LOCAL = /^(localhost|127\.0\.0\.1|\[::1\]|.+\.localhost)$/.test(globalThis.location?.hostname ?? 'localhost');
const API = 'https://api.github.com/repos/';
const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
const plainObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const sorted = x => Array.isArray(x) ? x.map(sorted) : plainObj(x) ? Object.fromEntries(Object.keys(x).sort().map(k => [k, sorted(x[k])])) : x;
const b64 = s => { const b = new TextEncoder().encode(s); let o = ''; for (let i = 0; i < b.length; i += 0x8000) o += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(o); };

// ---------- 合并：base 是上次同步时的样子，a 是本机，b 是云端 ----------
// 只有一边改过就用改过的那边（删除也算改）；两边都改了，对象逐项合并，列表取并集。
// 数字取大的，其他冲突用本机的。resolve(路径数组, base, a, b) 返回不是 undefined 的值时，以它为准。
export function merge3(base, a, b, resolve = () => undefined, path = []) {
  if (same(a, b) || same(b, base)) return a;
  if (same(a, base)) return b;
  const r = resolve(path, base, a, b); if (r !== undefined) return r;
  if (plainObj(a) && plainObj(b)) {
    const o = {}, p = plainObj(base) ? base : {};
    for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) { const v = merge3(p[k], a[k], b[k], resolve, [...path, k]); if (v !== undefined) o[k] = v; }
    return o;
  }
  if (Array.isArray(a) && Array.isArray(b)) {
    // 有 id 的按 id 认；没有的按内容认，一模一样的第几个也算进去
    const map = l => { const n = {}, m = new Map(); for (const x of Array.isArray(l) ? l : []) { let k = x?.id != null ? 'id:' + x.id : JSON.stringify(sorted(x)); n[k] = (n[k] || 0) + 1; m.set(`${k}#${n[k]}`, x); } return m; };
    const B = map(base), A = map(a), C = map(b), out = [];
    for (const [k, x] of C) if (A.has(k)) out.push(merge3(B.get(k), A.get(k), x, resolve, [...path, k])); else if (!B.has(k) || !same(x, B.get(k))) out.push(x);
    for (const [k, x] of A) if (!C.has(k) && (!B.has(k) || !same(x, B.get(k)))) out.push(x);
    return out;
  }
  if (a === undefined) return b; if (b === undefined) return a; // 一边删了、一边改了：留下改过的
  if (typeof a === 'number' && typeof b === 'number') return Math.max(a, b);
  return a;
}
// 把 src 的内容原地写进 dst，没变的对象还是原来那个
export function patch(dst, src) {
  for (const k of Object.keys(dst)) if (!(k in src)) delete dst[k];
  for (const [k, v] of Object.entries(src)) {
    const d = dst[k];
    if (plainObj(d) && plainObj(v)) patch(d, v);
    else if (Array.isArray(d) && Array.isArray(v)) { if (!same(d, v)) d.splice(0, d.length, ...v); }
    else dst[k] = v;
  }
  return dst;
}

export function createCloud({ app, repo, tokenKey = 'study.token', branch = 'main', progress = 'progress', getState, setState, valid = plainObj, merge = merge3, skip = [], wait = 20000 }) {
  const K = { tree: `${app}.cloud.tree`, base: `${app}.cloud.base` }, CACHE = `${app}-content`, mem = new Map();
  const ls = { get: k => { try { return localStorage.getItem(k) || ''; } catch { return ''; } }, set: (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); return true; } catch { return false; } } };
  const listeners = new Set(), st = { state: 'off', at: 0, error: '' };
  const token = () => ls.get(tokenKey);
  const say = (state, error = '') => { st.state = state; st.error = error; if (state === 'ok') st.at = Date.now(); for (const f of listeners) f(st); };

  async function gh(path, { accept = 'application/vnd.github+json', key = token(), ...o } = {}) {
    if (!key) throw Error('还没有填访问令牌');
    let r;
    try { r = await fetch(API + repo + path, { ...o, cache: 'no-store', headers: { authorization: 'Bearer ' + key, accept, 'x-github-api-version': '2022-11-28', ...(o.body ? { 'content-type': 'application/json' } : {}) } }); }
    catch (e) { if (e.name === 'AbortError') throw e; throw Object.assign(Error('连不上 GitHub，请检查网络'), { offline: true }); }
    if (r.status === 401) throw Error('访问令牌无效或已过期，请重新填写');
    if ((r.status === 403 || r.status === 429) && (r.headers.get('x-ratelimit-remaining') === '0' || r.headers.has('retry-after'))) throw Object.assign(Error('GitHub 请求太频繁，过一会儿再试'), { offline: true });
    return r;
  }
  // 先试过能读能写，再存下来；存的只有这个浏览器
  async function setToken(t) {
    t = String(t || '').trim();
    if (!t) { ls.set(tokenKey, ''); ls.set(K.tree, ''); tree = null; try { await caches.delete(CACHE); } catch {} mem.clear(); say('off'); return; }
    const r = await gh('', { key: t });
    if (r.status === 404 || r.status === 403) throw Error(`这个令牌打不开 ${repo}。生成时请选中这个仓库`);
    if (!r.ok) throw Error(`GitHub 返回 ${r.status}`);
    const j = await r.json();
    if (!j.private) throw Error(`${repo} 是公开仓库，不能放学习内容和进度`);
    if (j.permissions && !j.permissions.push) throw Error('这个令牌只能读。Contents 请选 Read and write');
    if (!ls.set(tokenKey, t)) throw Error('浏览器不让保存，可能正在无痕模式');
    tree = null;
  }

  // ---------- 内容：按文件的指纹缓存，改过的文件才重新下载 ----------
  let tree = null;
  const files = () => tree ||= (async () => {
    const old = (() => { try { return JSON.parse(ls.get(K.tree)); } catch { return null; } })();
    try {
      const c = await gh('/commits/' + branch, { accept: 'application/vnd.github.sha' });
      if (!c.ok) throw Error(`读不到内容仓库（${c.status}）`);
      const sha = (await c.text()).trim(); if (old?.sha === sha) return old.map;
      const t = await (await gh(`/git/trees/${sha}?recursive=1`)).json(); if (!Array.isArray(t.tree) || t.truncated) throw Error('内容目录没有读全');
      const map = Object.fromEntries(t.tree.filter(x => x.type === 'blob' && x.path.startsWith('data/')).map(x => [x.path, x.sha]));
      ls.set(K.tree, JSON.stringify({ sha, map })); prune(new Set(Object.values(map))); return map;
    } catch (e) { if (old && e.offline) return old.map; tree = null; throw e; } // 断网时用缓存过的
  })();
  const keyOf = sha => `https://content.invalid/${sha}`;
  const prune = async keep => { try { const c = await caches.open(CACHE); for (const q of await c.keys()) if (!keep.has(q.url.split('/').pop())) c.delete(q); } catch {} };
  async function blob(path) {
    const sha = (await files())[path]; if (!sha) return null;
    if (mem.has(sha)) return mem.get(sha);
    const job = (async () => {
      let c = null; try { c = await caches.open(CACHE); const hit = await c.match(keyOf(sha)); if (hit) return await hit.blob(); } catch {}
      const r = await gh('/git/blobs/' + sha, { accept: 'application/vnd.github.raw+json' });
      if (!r.ok) throw Error(`${path} 没读出来（${r.status}）`);
      const b = await r.blob(); try { await c?.put(keyOf(sha), new Response(b)); } catch {} return b;
    })();
    mem.set(sha, job); job.then(() => mem.delete(sha), () => mem.delete(sha)); // 同时要同一个文件时只下载一次
    return job;
  }
  async function get(path, as = 'json') {
    let b;
    if (LOCAL) { const r = await fetch(path.split('/').map(encodeURIComponent).join('/'), { cache: 'no-store' }); if (r.status === 404) return null; if (!r.ok) throw Error(`${path} 没读出来（${r.status}）`); b = r; }
    else { b = await blob(path); if (!b) return null; }
    return as === 'blob' ? b.blob?.() ?? b : as === 'text' ? b.text() : JSON.parse(await b.text());
  }
  async function put(path, obj) {
    const map = await files(), text = JSON.stringify(obj);
    const r = await gh('/contents/' + path, { method: 'PUT', body: JSON.stringify({ message: '更新 ' + path, content: b64(text), branch, ...(map[path] ? { sha: map[path] } : {}) }) });
    if (!r.ok) { if (r.status === 409 || r.status === 422) tree = null; throw Error(`没存上（${r.status}），请再试一次`); }
    const sha = (await r.json()).content.sha; map[path] = sha;
    try { await (await caches.open(CACHE)).put(keyOf(sha), new Response(text)); } catch {}
  }

  // ---------- 进度：私有仓库 progress 分支的 progress.json ----------
  const FILE = '/contents/progress.json';
  const cut = s => { const o = { ...s }; for (const k of skip) delete o[k]; return JSON.parse(JSON.stringify(o)); };
  const readBase = () => { try { return JSON.parse(ls.get(K.base)) || {}; } catch { return {}; } };
  async function pull() {
    const r = await gh(`${FILE}?ref=${progress}`);
    if (r.status === 404) return { sha: '', state: null };
    if (!r.ok) throw Error(`云端的进度没读出来（${r.status}）`);
    const { sha } = await r.json(), raw = await gh('/git/blobs/' + sha, { accept: 'application/vnd.github.raw+json' });
    if (!raw.ok) throw Error(`云端的进度没读出来（${raw.status}）`);
    let state; try { state = JSON.parse(await raw.text()); } catch {}
    if (!valid(state)) throw Error('云端的进度读不懂，先不同步，本机的没有改动');
    return { sha, state };
  }
  async function push(state, sha, again) {
    const r = await gh(FILE, { method: 'PUT', body: JSON.stringify({ message: '学习进度', content: b64(JSON.stringify(state)), branch: progress, ...(sha ? { sha } : {}) }) });
    if (r.ok) return true;
    if (r.status === 404 && !again) { // 还没有 progress 分支：建一个
      const c = await gh('/commits/' + branch, { accept: 'application/vnd.github.sha' });
      if (c.ok && (await gh('/git/refs', { method: 'POST', body: JSON.stringify({ ref: 'refs/heads/' + progress, sha: (await c.text()).trim() }) })).ok) return push(state, sha, true);
    }
    if (r.status === 409 || r.status === 422) return false; // 别的设备刚传过
    throw Error(`进度没传上去（${r.status}）`);
  }
  let timer = 0, running = null;
  async function once() {
    for (let i = 0; i < 4; i++) {
      const { sha, state: remote } = await pull(), mine = cut(getState()), base = readBase();
      let next = mine;
      if (remote) {
        next = merge(base, mine, cut(remote));
        if (!same(next, mine)) setState({ ...next, ...Object.fromEntries(skip.filter(k => k in getState()).map(k => [k, getState()[k]])) });
        ls.set(K.base, JSON.stringify(cut(remote))); // 云端这一份已经并进来了
      }
      if (remote && same(next, cut(remote))) return;
      if (await push(next, sha)) { ls.set(K.base, JSON.stringify(next)); return; }
    }
    throw Error('别的设备正在同步，过一会儿会再试');
  }
  // 同一时间只跑一个，开了几个标签页也一样
  function sync() {
    clearTimeout(timer); timer = 0; if (!token()) { say('off'); return Promise.resolve(false); }
    return running ||= (async () => {
      say('busy');
      try { await (navigator.locks ? navigator.locks.request(app + '.sync', once) : once()); say('ok'); return true; }
      catch (e) { say('error', e.message); return false; }
      finally { running = null; }
    })();
  }
  const touch = () => { if (token() && !timer) timer = setTimeout(sync, wait); };
  if (globalThis.document) {
    document.addEventListener('visibilitychange', () => { if (!token()) return; if (document.hidden) { if (timer) sync(); } else if (Date.now() - st.at > 60000) sync(); });
    addEventListener('online', () => { if (token()) sync(); });
  }

  // ---------- 设置面板。两套系统长得一样，颜色跟各自的主题 ----------
  const text = () => ({ off: '没有开启同步', busy: '正在同步……', ok: `已同步（${new Date(st.at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}）`, error: st.error }[st.state]);
  const newToken = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({ name: 'study-sync', description: 'study sites', contents: 'write', expires_in: '365' });
  function panel(el, done = () => {}) {
    const draw = () => {
      el.innerHTML = token() ? '<div class="cloud"><p class="cl-s" role="status"></p><div class="row"><button type="button" class="pri cl-go">现在同步</button><button type="button" class="cl-out">删除这台设备上的令牌</button></div></div>'
        : `<form class="cloud"><label>访问令牌<input type="password" class="cl-t" autocomplete="off" spellcheck="false" placeholder="github_pat_…"></label><div class="row"><button class="pri cl-ok">保存并测试</button><a href="${newToken}" target="_blank" rel="noopener">去 GitHub 生成令牌</a></div><p class="cl-s" role="status"></p><p class="cl-h">Repository access 选 Only select repositories，勾上 ${repo}；Permissions 里的 Contents 选 Read and write。令牌只存在这台设备的浏览器里，不会同步，也不在备份里。</p></form>`;
      const s = el.querySelector('.cl-s'), paint = () => { if (!s.isConnected) return listeners.delete(paint); s.textContent = text(); s.classList.toggle('bad', st.state === 'error'); };
      if (token()) { listeners.add(paint); paint(); el.querySelector('.cl-go').onclick = sync; const x = el.querySelector('.cl-out'); x.onclick = async () => { if (!x.dataset.sure) { x.dataset.sure = 1; x.textContent = '再点一次删除'; return; } await setToken(''); draw(); done(false); }; }
      else el.querySelector('form').onsubmit = async e => { e.preventDefault(); const b = el.querySelector('.cl-ok'), i = el.querySelector('.cl-t'); b.disabled = true; s.classList.remove('bad'); s.textContent = '正在测试……'; try { if (!i.value.trim()) throw Error('请先粘贴令牌'); await setToken(i.value); draw(); done(true); } catch (x) { s.textContent = x.message; s.classList.add('bad'); b.disabled = false; } };
    };
    draw();
  }
  return { online: !LOCAL, repo, token, setToken, get, put, sync, touch, panel, status: st, onChange: f => { listeners.add(f); return () => listeners.delete(f); } };
}
