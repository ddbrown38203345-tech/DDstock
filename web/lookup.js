// 找股票的輸入框：全站共用。打字時列出最接近的幾檔；代號、名稱、俗名、英文都認得，完全找不到就問「你是不是要找」
import { $, $$, esc, px, all, load, loadK, know, store, fileOf } from './util.js';
import { adjust } from './core/kbars.js';
import { finder, norm } from './core/find.js';
import { INDEX } from './core/indices.js';
import { RULES } from './core/strategy.js';

// 頁面也搜得到：名稱、網址、其他說法
const PAGES = [['今日速報', 'home', '首頁 紅綠燈 燈號'], ['新聞', 'news', '財經新聞 公告'], ['行事曆', 'cal', '除權息 法說會 股東會 休市'], ['通知', 'msg', '訊息 提醒 鈴鐺 到價 停損'], ['美股', 'us', ''], ['大盤 K 線', 'index', '加權指數 紅綠燈原因 大跌機率'], ['總經風向', 'macro', '總體經濟 宏觀 利率 美元 聯準會 升息 降息 FED VIX'], ['自選股', 'watch', '自選 我的最愛'], ['族群輪動', 'flow', '類股 產業 資金'], ['題材', 'tag', '概念股 供應鏈 同業 標籤'], ['三大法人', 'inst', '法人 外資 投信 自營商'], ['大戶與散戶', 'crowd', '主力 大戶 散戶 籌碼 千張大戶 股東人數 集保 融資 分點'], ['資金地圖', 'map', '熱力圖'], ['選股', 'pick', '條件選股'], ['排行榜', 'rank', '漲幅 跌幅 排行 成交量 強勢股'], ['哪種買法最賺', 'buy', '定期定額 定額 存股 單筆 一次買 分批 加碼 停扣 無腦 0050 長期 十年 教育 學習'], ['策略教室', 'learn', '策略 回測 勝率 教學'], ['學畫圖看趨勢', 'draw', '畫線 趨勢線 支撐 壓力 通道 黃金分割 技術分析 教學 快捷鍵'], ['K 線型態', 'shape', '型態 吞噬 晨星'], ['說法查證', 'myth', '口訣 SMC 諧波 背離 謠言 洗盤 量價 訂單塊 FVG'], ['歷史大跌', 'crash', '股災 金融海嘯 崩盤 疫情 網路泡沫 熊市'], ['看圖練習', 'quiz', '練習 模擬'], ['觀念測驗', 'exam', '題庫 考試 測驗 練習'], ['個股比較', 'vs', '比較'], ['避雷名單', 'trap', '地雷股 裁罰 處置 全額交割 經營權 董監持股不足 違約金'], ['ETF 專區', 'etf', 'ETF'], ['我的持股', 'hold', '庫存 持股 損益'], ['交易紀錄', 'log', '記帳'], ['績效', 'perf', '報酬率 資產曲線 對帳單 勝率 賺賠比 買賣習慣 成績檢討 股利'], ['模擬帳戶', 'paper', '模擬交易 假錢 練習 紙上交易'], ['筆記和我的規則', 'plan', '策略筆記 風控規則 保命規則'], ['風控工具', 'risk', '算股數 停損 部位'], ['盤中看盤', 'live', '即時 五檔'], ['名詞解釋', 'gloss', '名詞 教學'], ['這些判斷準不準', 'check', '準確率 回測'], ['設定', 'set', '備份 字級 字體大小 淺色 深色 遮金額 隱藏金額 推播 通知 首頁'], ['全部功能', 'more', '更多 選單 功能列表'], ['更新紀錄', 'ver', '新功能 版本'], ['關於', 'about', '隱私 免責 資料來源 多久更新'], ['帳號與同步', 'acct', '登入 同步 GMAIL']];
let F = null;
// 名單只建一次：台股、美股、指數、族群、策略與頁面
export const finderOf = () => F ??= (async () => {
  const [by, tt, T] = await Promise.all([all(), load('themes').catch(() => ({ themes: [] })), know('tags').catch(() => ({ rows: [] }))]);
  const list = [
    ...Object.values(by).map(r => ({ id: r.id, name: r.name, kind: /^\d/.test(r.id) ? 'tw' : 'us', amt: r.amt || 0, c: r.c, chg: r.chg, href: /^\d/.test(r.id) ? `#s-${r.id}` : `#s-us-${r.id}`, note: /^\d/.test(r.id) ? r.id : `${r.id} 美股` })),
    ...INDEX.filter(x => x.k !== 'TSM').map(x => ({ id: x.k, key: 'i-' + x.k, name: x.name, kind: 'index', href: '#i-' + x.k, note: '指數' })),
    ...tt.themes.map(t => ({ id: t.id, key: 't-' + t.id, name: t.name, kind: 'theme', href: '#t-' + t.id, note: '族群', more: t.name.replace(/[／/]/g, ' ') })),
    ...T.rows.map((t, i) => ({ id: 'tag' + i, name: t.n, kind: 'tag', href: '#tag-' + i, note: `題材，${t.core.length} 家`, more: t.d.replace(/[、，／]/g, ' ') })),
    ...RULES.map(r => ({ id: r.id, name: r.name, kind: 'rule', href: '#r-' + r.id, note: '策略' })),
    ...PAGES.map(([name, id, more]) => ({ id, name, kind: 'page', href: '#' + id, note: '頁面', more })),
  ], at = new Map(list.filter(x => x.kind === 'tw' || x.kind === 'us').map(x => [x.id, x]));
  return Object.assign(finder(list), { by, at });
})().catch(e => { F = null; throw e; });

// 打一個名稱，拿到它的還原日線：K 線圖「比較」用。股票、指數、族群都可以
export async function lineOf(q) {
  const x = (await finderOf()).search(q, { limit: 1, kinds: ['tw', 'us', 'index', 'theme'] }).hits[0]; if (!x) return null; const K = await loadK({ index: 'IX_', theme: 'T_' }[x.kind] ? { index: 'IX_', theme: 'T_' }[x.kind] + x.id : fileOf(x.id));
  return { name: x.name, bars: adjust(K.bars, K.factor) };
}

export const seen = { get: () => store.get('seen', []), add(id) { store.raw('seen', [id, ...this.get().filter(x => x !== id)].slice(0, 12)); } };
const CSSID = s => s.replace(/[^\w-]/g, '_');
// 下拉清單裡的一列
export const hitRow = (x, tag = 'a') => `<li>${tag === 'a' ? `<a href="${x.href}"` : `<button type="button" tabindex="-1" data-id="${esc(x.id)}"`}><span><b>${esc(x.name)}</b> <small>${esc(x.note)}</small></span><span class="num">${x.c == null ? '' : px(x.c)}</span></${tag}></li>`;

// 欄位的 HTML；接著呼叫 bindStock 才會動
export const stockField = (id, label, v = '', more = '') => `<div class="sf"><label for="${id}">${label}<input id="${id}" value="${esc(v)}" placeholder="代號或名稱" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="done" role="combobox" aria-expanded="false" aria-autocomplete="list" aria-controls="${id}-l" ${more}></label><ul id="${id}-l" class="drop" role="listbox" hidden></ul></div>`;
// 目前填的是哪一檔：回傳總表的一列，或 null
export const stockOf = input => input.stock?.() ?? null;
// onPick(r)：選定或打對了；onPick(null)：內容改成認不得的；onTake(r)：在清單上點了某一檔，或打對了按 Enter
export async function bindStock(input, { kinds = ['tw', 'us'], onPick = null, onTake = null } = {}) {
  const f = await finderOf();
  // 等待清單時使用者可能已經切頁。只綁目前這個欄位旁的清單，避免同名欄位被重複綁定。
  if (!input?.isConnected) return null;
  const ul = input.closest('.sf')?.querySelector('ul');
  if (!ul || ul.id !== input.id + '-l') return null;
  const show = id => { const r = f.by[id]; return r ? `${r.name} ${r.id}` : ''; }; let cur = null, on = -1;
  const ok = x => x && kinds.includes(x.kind) ? f.by[x.id] : null, set = r => { const was = cur?.id; cur = r; if (was !== r?.id) onPick?.(r); }, close = () => { ul.hidden = true; on = -1; input.setAttribute('aria-expanded', 'false'); };
  // 帶入的初始值可能只有代號，換成看得懂的「名稱 代號」
  const start = ok(f.pick(input.value)); if (start) { cur = start; input.value = show(start.id); }
  const list = () => {
    const t = input.value.trim(); if (!t || cur && norm(t) === norm(show(cur.id))) return close(); const r = f.search(t, { limit: 6, kinds }), L = r.hits.length ? r.hits : r.near;
    ul.innerHTML = `${r.hits.length ? '' : `<li class="none">找不到「${esc(t.slice(0, 20))}」${L.length ? '，你是不是要找：' : ''}</li>`}${L.map((x, i) => hitRow(x, 'button').replace('<li>', `<li role="option" id="${CSSID(input.id)}-${i}">`)).join('')}`; ul.hidden = false; on = -1; input.setAttribute('aria-expanded', 'true');
  };
  const take = id => { input.value = show(id); set(f.by[id]); close(); input.dispatchEvent(new Event('change', { bubbles: true })); onTake?.(f.by[id]); }, settle = () => { const same = cur && norm(input.value) === norm(show(cur.id)), r = same ? cur : input.value.trim() ? ok(f.pick(input.value)) : null; if (r) { input.value = show(r.id); close(); } set(r); return r; };
  input.stock = () => cur && norm(input.value) === norm(show(cur.id)) ? cur : ok(f.pick(input.value));
  input.setStock = id => { input.value = show(id); set(f.by[id] || null); close(); };
  input.addEventListener('input', () => { if (cur && norm(input.value) !== norm(show(cur.id))) set(null); list(); });
  input.addEventListener('focus', () => { input.select(); if (!cur) list(); });
  input.addEventListener('keydown', e => { const B = $$('button', ul); if (ul.hidden || !B.length) return; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); on = (on + (e.key === 'ArrowDown' ? 1 : -1) + B.length) % B.length; B.forEach((b, i) => b.classList.toggle('on', i === on)); } else if (e.key === 'Enter') { const b = B[on], r = b ? null : ok(f.pick(input.value)); if (b || !r || onTake) e.preventDefault(); if (b) take(b.dataset.id); else if (r && onTake) take(r.id); } else if (e.key === 'Escape') { e.stopPropagation(); e.preventDefault(); close(); } });
  ul.addEventListener('pointerdown', e => e.preventDefault()); ul.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) { e.preventDefault(); take(b.dataset.id); } });
  input.addEventListener('blur', () => { if (!settle() && !(input.value.trim() && $('button', ul))) close(); }); return input;
}
