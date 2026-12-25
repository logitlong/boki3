// 不碰页面的规则：判分、错题间隔、日程、数据检查。网页和 tools/check.mjs 共用。
const DAY = 86400000;
export const localDay = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const addDays = (day, n) => new Date(Date.parse(day + 'T00:00:00Z') + n * DAY).toISOString().slice(0, 10);
export const diffDays = (a, b) => Math.round((Date.parse(b + 'T00:00:00Z') - Date.parse(a + 'T00:00:00Z')) / DAY);
export const weekday = day => new Date(day + 'T00:00:00Z').getUTCDay();

// 「１，０００」「¥1,000」「1000」都读成 1000；读不懂返回 null
export function parseAmount(s) {
  const t = String(s ?? '').normalize('NFKC').replace(/[,、\s¥円]/g, '').replace(/\\/g, '');
  return /^\d+$/.test(t) ? Number(t) : null;
}

// ---------- 判分：科目和金额全对才算对，行的顺序不影响 ----------
const key = rows => rows.map(r => `${r.account}:${r.amount}`).sort().join('|');
export const grade = (q, debit, credit) => key(q.debit) === key(debit) && key(q.credit) === key(credit);

// ---------- 第 2、3 問的表格：逐格判分 ----------
// 表里的一格：字符串或数字是题目给出的；{a} 填数字；{a, o} 从 o 里选；{a, c} 打勾；a 是 null 表示应该空着
export const cellsOf = p => p.tables.flatMap((t, ti) => t.rows.flatMap((r, ri) => r.flatMap((x, ci) => x && typeof x === 'object' ? [{ ...x, k: `${ti}-${ri}-${ci}`, t, ti, ri, ci }] : [])));
export function cellOk(x, v) {
  if (x.c) return !!v === !!x.a;
  if (x.o) return v === x.a;
  if (x.a === null) return !String(v ?? '').trim() || parseAmount(v) === 0;
  return parseAmount(v) === x.a;
}
export function gradeSheet(p, ans) {
  const ok = {}, cells = cellsOf(p), by = new Map(cells.map(x => [x.k, x]));
  for (const x of cells) ok[x.k] = cellOk(x, ans[x.k]);
  // T 字账户：同一边、同一天的几行，写的顺序不影响对错
  p.tables.forEach((t, ti) => { if (!t.T) return;
    for (const s of [0, 3]) { const days = {}; t.rows.forEach((r, ri) => { if (r[s + 1]?.o) (days[r[s]] ||= []).push(ri); });
      for (const rs of Object.values(days)) {
        const key = (r, c) => `${ti}-${r}-${s + c}`, hit = (r, w) => [1, 2].map(c => cellOk(by.get(key(w, c)), ans[key(r, c)])), free = new Set(rs), pair = new Map();
        for (const n of [2, 1, 0]) for (const r of rs) { if (pair.has(r)) continue; const w = [...free].find(w => hit(r, w).filter(Boolean).length === n); if (w !== undefined) { pair.set(r, w); free.delete(w); } }
        for (const [r, w] of pair) hit(r, w).forEach((v, i) => { ok[key(r, i + 1)] = v; });
      } }
  });
  const need = cells.filter(x => x.c ? x.a : x.a !== null);
  return { ok, right: need.filter(x => ok[x.k]).length, need: need.length, score: p.pts.reduce((s, [n, ks]) => s + (ks.every(k => ok[k]) ? n : 0), 0) };
}

// ---------- 错题本：1 天、3 天、7 天 ----------
// 做错：明天出现。到期做对第 1 次：再过 3 天。连续对 2 次：移出错题本，7 天后抽查一次。
// 还没到期时提前做对不推进，避免当天连做两遍就移出。
export function nextReview(item, ok, today) {
  if (!ok) return { streak: 0, due: addDays(today, 1), wrong: (item?.wrong || 0) + 1 };
  if (!item || item.due > today) return item || null;
  const streak = item.streak + 1;
  if (streak === 1) return { ...item, streak, due: addDays(today, 3) };
  if (streak === 2) return { ...item, streak, due: addDays(today, 7) };
  return null;
}
export const inWrongBook = item => !!item && item.streak < 2;

// ---------- 日程：没做完就把后面整块顺延 ----------
export function schedule(tasks, done, today, manual = 0, workDays = {}) {
  let shift = 0;
  return tasks.map(t => {
    if (done[t.id]) {
      const late = diffDays(addDays(t.end, shift), done[t.id]);
      if (late > 0) shift += late;
      return { ...t, done: done[t.id] };
    }
    let s = shift + manual;
    const late = diffDays(addDays(t.end, s), today);
    if (late > 0) s += late;
    // 打工日只安排仕訳：别的任务挪到下一个不打工的日子
    if (t.kind !== 'journal') while (workDays[addDays(t.end, s)]) s++;
    shift = s - manual;
    return { ...t, start: addDays(t.start, s), end: addDays(t.end, s) };
  });
}

// ---------- 自动检查 ----------
const BANNED = ['定率法', '除却', '割引', '裏書', '仕掛品', '製造', '材料', '工場', '売上原価に振り替'];
export function checkBlock(b, accounts, isJapaneseChar) {
  const err = [], byName = new Map(accounts.map(a => [a.name, a])), ids = new Set(), texts = new Set();
  const ja = (where, s) => { for (const c of s) if (!isJapaneseChar(c)) err.push(`${where}：「${c}」不是日文用字（${s}）`); };
  for (const n of b.accounts) if (!byName.has(n)) err.push(`要点里的「${n}」不在科目表`);
  for (const t of b.terms) { ja('术语', t.ja + t.kana); if (!/^[\u3040-\u30ffー、・]+$/.test(t.kana)) err.push(`${t.ja} 的假名不对`); }
  for (const c of b.confusing) ja('易混词', c.ja);
  for (const [no, list] of Object.entries(b.notes || {})) for (const n of list) if (n.ex) {
    const w = `讲义 ${no} 号「${n.h}」`, sum = r => r.reduce((a, x) => a + x[1], 0);
    ja(w, n.ex.ja);
    if (sum(n.ex.debit) !== sum(n.ex.credit)) err.push(`${w}：例题借贷不相等`);
    for (const [x] of [...n.ex.debit, ...n.ex.credit]) if (!b.accounts.includes(x)) err.push(`${w}：「${x}」不在本块科目里`);
  }
  for (const q of b.questions) {
    const e = m => err.push(`${q.id}：${m}`);
    if (ids.has(q.id)) e('编号重复'); ids.add(q.id);
    if (texts.has(q.question_ja)) e('题干重复'); texts.add(q.question_ja);
    if (q.block !== b.block) e('块号不对');
    const rows = [...q.debit, ...q.credit], sum = r => r.reduce((a, x) => a + x.amount, 0);
    if (!q.debit.length || !q.credit.length) e('缺少一边');
    if (sum(q.debit) !== sum(q.credit)) e(`借贷不相等 ${sum(q.debit)} / ${sum(q.credit)}`);
    if (rows.some(r => !Number.isInteger(r.amount) || r.amount <= 0)) e('金额不是正整数');
    if (new Set(rows.map(r => r.account)).size !== rows.length) e('同一科目出现两次');
    for (const n of [...rows.map(r => r.account), ...q.distractors]) {
      if (!byName.has(n)) e(`「${n}」不在科目表`);
      if (!b.accounts.includes(n)) e(`「${n}」在要点里没教过`);
    }
    if (q.distractors.some(n => rows.some(r => r.account === n))) e('干扰项和答案重复');
    for (const r of rows) if (!q.explain_zh.includes(r.account)) e(`解析没讲「${r.account}」`);
    ja(q.id, q.question_ja);
    for (const w of BANNED) if ((q.question_ja + rows.map(r => r.account)).includes(w)) e(`范围外内容「${w}」`);
  }
  return err;
}

// 第 2、3 問和模拟题：总分、每格、左右平衡、日文用字、科目名
export function checkSheet(p, accounts, isJapaneseChar) {
  const err = [], names = new Set(accounts.map(a => a.name)), cells = cellsOf(p), keys = new Map(cells.map(x => [x.k, x]));
  const ja = s => { for (const c of String(s)) if (!isJapaneseChar(c) && c !== '\n') err.push(`「${c}」不是日文用字（${s}）`); };
  const full = Object.fromEntries(cells.map(x => [x.k, x.c ? x.a : x.a === null ? '' : String(x.a)]));
  if (p.pts.reduce((a, x) => a + x[0], 0) !== p.points) err.push('配分合计不对');
  if (new Set(p.pts.map(x => x[1].join())).size !== p.pts.length) err.push('同一格计了两次分');
  for (const [, ks] of p.pts) for (const k of ks) if (!keys.has(k)) err.push('计分的格子不存在：' + k);
  if (gradeSheet(p, full).score !== p.points) err.push('标准答案没有得满分'); if (gradeSheet(p, {}).score) err.push('空白也能得分');
  for (const x of cells) { if (x.o) { ja(x.o.join('')); if (!x.o.includes(x.a)) err.push(`选项里没有答案 ${x.a}`); if (new Set(x.o).size !== x.o.length) err.push('选项重复'); } else if (!x.c && x.a !== null && !(Number.isInteger(x.a) && x.a > 0)) err.push(`${x.k} 不是正整数：${x.a}`); for (const i of x.w || []) if (!p.items[i]) err.push(`${x.k} 没有解析`); }
  for (const s of [...p.ja, ...(p.q || []), p.title, ...p.items.map(i => i.ja || ''), ...[...p.src, ...p.tables].flatMap(t => [t.t, t.note || '', ...t.heads.flat().map(h => h[0]), ...t.rows.flat().filter(x => typeof x === 'string')])]) { ja(s); for (const w of BANNED) if (s.includes(w)) err.push(`范围外内容「${w}」`); }
  for (const it of p.items) if (it.entry) { const [d, c] = it.entry, sum = r => r.reduce((a, x) => a + x[1], 0); if (sum(d) !== sum(c)) err.push(`${it.h} 左右不相等`); for (const [n] of [...d, ...c]) if (!names.has(n)) err.push(`「${n}」不在科目表`); }
  const val = x => x && typeof x === 'object' ? x.a : x, num = x => typeof val(x) === 'number' ? val(x) : 0, col = (rows, i) => rows.reduce((a, r) => a + num(r[i]), 0);
  for (const t of [...p.src, ...p.tables]) { const body = t.rows.slice(0, -1), last = t.rows.at(-1);
    if (t.T && (col(body, 2) !== last[2] || col(body, 5) !== last[5] || last[2] !== last[5])) err.push(`${t.t} 左右不相等`);
    if (/^(決算整理[前後]残高試算表|仕訳日計表)/.test(t.t) && (col(body, 0) !== num(last[0]) || col(body, 2) !== num(last[2]) || num(last[0]) !== num(last[2]))) err.push(`${t.t} 左右不相等`);
    if (/^精算表/.test(t.t)) { for (let i = 1; i < 9; i++) if (col(body, i) !== num(last[i])) err.push(`精算表第 ${i} 列合计不对`); for (const i of [1, 3, 5, 7]) if (num(last[i]) !== num(last[i + 1])) err.push(`精算表第 ${i} 列左右不相等`);
      // 每一行：残高試算表 ± 修正記入 = 損益計算書或貸借対照表
      for (const r of body.slice(0, -1)) { const v = num(r[1]) - num(r[2]) + num(r[3]) - num(r[4]), w = num(r[5]) - num(r[6]) + num(r[7]) - num(r[8]); if (v !== w) err.push(`精算表「${val(r[0])}」算不拢 ${v} / ${w}`); } }
    if (/^損益計算書/.test(t.t) && (col(body, 1) !== num(last[1]) || col(body, 3) !== num(last[3]) || num(last[1]) !== num(last[3]))) err.push('損益計算書左右不相等');
    if (/^貸借対照表/.test(t.t) && (col(body, 2) !== num(last[2]) || col(body, 4) !== num(last[4]) || num(last[2]) !== num(last[4]))) err.push('貸借対照表左右不相等'); }
  return err;
}
