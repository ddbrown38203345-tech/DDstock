// 避雷名單：不能正常買賣的，和公司本身出過事的。先看自己有沒有，再看全部。資料是官方公布的，每天跟著更新
import { TRAP } from '../core/trap.js';

// 165 只公開網域。輸入在裝置比對，不連到輸入的網址，也不把整個網址交給查詢服務。
const clean = input => typeof input === 'string' && input.length <= 4096 ?
  input.trim().normalize('NFKC').replace(/[。｡]/g, '.').toLowerCase() : '';
const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
// 不能把「www.com.tw」縮成「com.tw」後把所有台灣公司都算進去。
const shared = /^(?:(?:com|net|org|edu|gov|mil|idv|game|ebiz|club|商業|組織|網路)\.tw|(?:co|com|org|net|gov|ac|edu)\.[a-z]{2})$/;
export const isDomain = s => typeof s === 'string' && s.length <= 253 && domain.test(s) && !shared.test(s);

export function hostOf(input) {
  const value = clean(input);
  if (!value || /[\u0000-\u001f\\]/.test(value)) return '';
  try {
    const u = new URL(/^https?:\/\//.test(value) ? value : 'https://' + value.replace(/^\/\//, ''));
    const host = u.hostname.replace(/\.$/, ''), root = host.replace(/^www\./, '');
    return isDomain(root) ? root : isDomain(host) ? host : '';
  } catch { return ''; }
}

// 先核對完整網域和每一層上層網域。近似字形另外提示，不能誤稱另一個站已被警政署列入。
const look = s => s.replace(/[0οо]/gu, 'o').replace(/[μм]/gu, 'm').replace(/[аα]/gu, 'a')
  .replace(/[еε]/gu, 'e').replace(/[рρ]/gu, 'p').replace(/[с]/gu, 'c').replace(/[і1]/gu, 'l');
const cache = new WeakMap();
function lookup(domains) {
  if (cache.has(domains)) return cache.get(domains);
  if (!domains.every(isDomain)) return null;
  const index = { exact: new Set(domains), near: new Set(domains.map(look)) };
  cache.set(domains, index); return index;
}
function listed(host, set) {
  while (host.includes('.')) {
    if (set.has(host)) return true;
    host = host.slice(host.indexOf('.') + 1);
  }
  return false;
}

export function matchSite(input, data) {
  const text = clean(input), host = hostOf(text);
  const name = !host && /^[\p{L}\p{N}][\p{L}\p{N} -]{0,62}$/u.test(text);
  if (!host && !name) return { kind: 'invalid' };
  if (!Array.isArray(data?.domains) || !data.domains.length) return { kind: 'unavailable' };
  const index = lookup(data.domains);
  if (!index) return { kind: 'unavailable' };
  const { exact, near } = index;
  if (name) {
    // 這份資料沒有品牌名。只比對一整節，不用一兩個字就判為同一家。
    const label = hostOf(text + '.invalid').split('.')[0];
    const close = hostOf(look(text) + '.invalid').split('.')[0];
    const part = (set, key) => {
      if (key) for (const d of set) if (d.startsWith(key + '.') || d.includes('.' + key + '.')) return true;
      return false;
    };
    return { kind: part(exact, label) ? 'name' : part(near, close) ? 'similar' : 'noName' };
  }
  if (listed(host, exact)) return { kind: 'listed' };
  // 把使用者輸入的形似字換成 ASCII 再取網域，處理瀏覽器先轉成 punycode 的情況。
  const alias = hostOf(look(text));
  if (listed(look(host), near) || (alias && listed(look(alias), near))) return { kind: 'similar' };
  return { kind: 'miss' };
}

const messages = {
  listed: '在名單上。這個網域或它的上層網域已列入，請停止操作，不要匯款。',
  similar: '近似拼字的網域在名單上。請先停下，用完整網址逐字核對。',
  name: '名稱相符的網域在名單上。名稱可能相同，請貼完整網址核對。',
  noName: '查不到相符的名稱。165 只公布網域，無法用品牌名確認，請貼完整網址。',
  miss: '不在名單上。名單有時間差，新網站或改名的網站可能還沒列入。',
  invalid: '請輸入網站名稱或正確的網頁網址，例如 morepay.invalid。',
  unavailable: '這次查不到名單，無法判斷。請直接撥 165 查證。',
};
export const guidance = '「不在名單上」不等於安全。可撥 165 查證。到金管會證期局網站查合法券商和投顧名單，再用名單上的電話核實網址。';
export const resultText = r => (messages[r?.kind] || messages.unavailable) + ' ' + guidance;

export function exampleScam(today) {
  return { demo: true, asOf: today.slice(0, 7), checked: today, stale: false, domains: ['bonusclub.invalid', 'morepay.invalid', 'vip.trade.invalid'] };
}

const LOCK = /stop|alter|punish/, day = d => (d || '').replaceAll('-', '/'), MORE = 30, short = t => { const c = [...t]; return c.length > 60 ? c.slice(0, 60).join('') + '…' : t; };
// 不因查網站而拖慢原本的避雷名單。使用者按查詢才讀入網域檔，不會送出輸入內容。
function mountCheck(box, market, { $, load, PACK }) {
  const area = $('#check165', box);
  area.innerHTML = `<form class="card" style="margin-top:14px" autocomplete="off">
    <label>查 165 涉詐網站<input id="url165" type="text" maxlength="4096" autocapitalize="none" spellcheck="false" enterkeyhint="search" placeholder="貼網址或輸入網站名稱"></label>
    <div class="row between" style="margin:10px 0;flex-wrap:wrap"><button type="submit">查名單</button><small>只在本機比對</small></div>
    ${market?.demo ? '<p>示意名單，不能查真實網站。可試 morepay.invalid</p>' : ''}
    <div role="status" aria-live="polite" aria-atomic="true"><p id="answer165"></p><p id="date165" class="mute"></p></div>
    <details><summary style="min-height:44px;line-height:1.5;padding-top:10px">查證方式與名單來源</summary>
    <p>到<a href="https://www.sfb.gov.tw/" target="_blank" rel="noopener" referrerpolicy="no-referrer">金管會證期局</a>查證券商、投顧事業名單，核對公司全名和登記電話。不要只找對方提供的客服。</p>
    <p>警政署 <span id="released165"></span><a href="https://data.gov.tw/dataset/176455" target="_blank" rel="noopener" referrerpolicy="no-referrer">165 反詐騙諮詢專線「遭停止解析涉詐網站」</a>，按月更新，只取網域。依<a href="https://data.gov.tw/license" target="_blank" rel="noopener" referrerpolicy="no-referrer">政府資料開放授權條款第 1 版</a>公開利用。名稱只比對網域內的完整一段，請優先貼網址。</p></details>
  </form>`;
  const input = $('#url165', area), answer = $('#answer165', area), date = $('#date165', area);
  let turn = 0;
  function clear() { turn++; answer.textContent = '「不在名單上」不等於安全。有疑慮請撥 165。'; date.textContent = ''; }
  clear(); input.addEventListener('input', clear);
  $('form', area).addEventListener('submit', async e => {
    e.preventDefault();
    const value = input.value, id = ++turn;
    answer.textContent = '正在比對名單…'; date.textContent = '';
    const data = market?.demo ? exampleScam(market.asOf) : await load('scam').catch(() => null);
    if (id !== turn || !area.isConnected) return;
    const result = matchSite(value, data?.demo && !market?.demo ? null : data);
    answer.textContent = (PACK && !data ? '這份快照沒有附 165 名單。' : '') + resultText(result);
    if (result.kind !== 'unavailable' && result.kind !== 'invalid' && data?.checked) {
      if (!data.demo) $('#released165', area).textContent = data.checked.slice(0, 4) + ' 年 ';
      date.textContent = data.demo ? '本次使用 3 筆示意網域。' :
        (data.stale ? '這次更新未取得新檔，沿用前次名單。' : '') + `資料至 ${data.asOf}，取得日 ${data.checked}。`;
    }
  });
}

export default async function (box) {
  // 只有實際開啟這一頁才讀取畫面及帳本。資料程式也能用同一份網域規則，不需要瀏覽器。
  const [util, { mine }, { subnav, how }] = await Promise.all([import('../util.js'), import('../book.js'), import('./parts.js')]);
  const { $, esc, load, all, go, lists, store, md, flags, delta } = util;
  const [T, by, market] = await Promise.all([load('trap').catch(() => null), all(), load('market').catch(() => null)]);
  if (!T) {
    box.innerHTML = `${subnav('pick', 'trap')}<h1>避雷名單</h1><p class="card" style="margin-top:14px">這次沒有取得公司名單，下次更新再看。</p><div id="check165"></div>`;
    mountCheck(box, market, util); return;
  }
  const L = new Map(T.rows.map(r => [r.id, r.l])), R = Object.values(by).filter(r => /^[1-9]\d{3}$/.test(r.id) && (L.has(r.id) || LOCK.test(r.w || ''))).map(r => ({ ...r, l: L.get(r.id) || [], k: [...(LOCK.test(r.w || '') ? ['lock'] : []), ...new Set((L.get(r.id) || []).map(x => x.k))] })).sort((a, b) => b.k.length - a.k.length || (b.amt || 0) - (a.amt || 0));
  const KIND = [['', '全部'], ['lock', '不能正常買賣'], ...Object.entries(TRAP).map(([k, v]) => [k, v[0]])].map(([k, t]) => [k, t, k ? R.filter(r => r.k.includes(k)).length : R.length]).filter(x => x[2]), st = { k: '', ...store.get('trap', {}) }; if (!KIND.some(x => x[0] === st.k)) st.k = ''; let count = MORE;
  const held = new Set(mine.calc().hold.map(h => h.id)), own = R.filter(r => held.has(r.id) || lists.ids().includes(r.id));
  // 同一種事只列最近一次，其他的說次數
  const item = r => `<article class="card"><div class="row between"><h3><a href="${go(r.id)}/risk">${esc(r.name)}</a> <small>${esc(r.id)}${r.ind ? `・${esc(r.ind)}` : ''}</small></h3>${delta(r.chg)}</div><p style="margin-top:6px">${held.has(r.id) ? '<span class="tag">持有</span> ' : ''}${flags((r.w || '').split(' ').filter(k => LOCK.test(k)).join(' '))}${r.k.filter(k => k !== 'lock').map(k => ` <span class="tag warn">${TRAP[k][0]}</span>`).join('')}</p>${Object.keys(TRAP).filter(k => (!st.k || st.k === 'lock' || st.k === k) && r.k.includes(k)).map(k => { const l = r.l.filter(x => x.k === k), x = l[0], s = short(x.t); return `<p style="margin-top:8px"><b>${day(x.d)}</b>${l.length > 1 ? ` <small>最近一年 ${l.length} 次</small>` : ''}${x.n >= 3 ? ` <small>連續不足${x.n > 12 ? '超過 12' : ` ${x.n}`} 個月</small>` : ''}<br>${esc(s)}</p>${s === x.t ? '' : `<details><summary>看全文</summary><p class="mute">${esc(x.t)}</p></details>`}`; }).join('')}</article>`;
  const draw = () => {
    const v = R.filter(r => !st.k || r.k.includes(st.k)); $('#tpk', box).innerHTML = KIND.map(([k, t, c]) => `<button type="button" data-k="${k}" aria-pressed="${k === st.k}">${t} ${c}</button>`).join('');
    $('#traps', box).innerHTML = `${st.k ? `<p class="mute" style="margin-bottom:10px">${st.k === 'lock' ? '被處置、變更交易或停止交易，想賣不一定賣得掉。' : TRAP[st.k][2]}</p>` : ''}<div class="grid">${v.slice(0, count).map(item).join('')}</div>${v.length > count ? `<p style="margin-top:12px"><button type="button" data-more>再看 ${Math.min(MORE, v.length - count)} 家</button></p>` : ''}`;
  };
  box.innerHTML = `${subnav('pick', 'trap')}<h1>避雷名單</h1><p class="lead">這 ${R.length} 家公司目前不能正常買賣，或最近一年出過事。在名單上不代表一定會跌，只是買之前要先知道。</p>
  ${own.length ? `<h2>你的持股和自選裡有 ${own.length} 家</h2><div class="alert serious"><b class="serious">先看這幾家</b><span>${own.map(r => `<a href="${go(r.id)}/risk"><b>${esc(r.name)}</b></a>${held.has(r.id) ? '（持有）' : ''}`).join('、')}</span></div>` : '<p class="good" style="margin-top:12px">你的持股和自選都不在名單上。</p>'}
  <div id="check165"></div>
  <div class="chips slide" id="tpk" style="margin-top:16px;margin-bottom:12px" role="group" aria-label="哪一種"></div><div id="traps" aria-live="polite"></div>
  ${how('資料都是證交所和櫃買中心的公開資料，跟著每天的更新一起抓：金管會證期局裁罰、違反資訊申報或重大訊息規定、經營權異動、營業範圍重大變更、董監事持股不足法定成數。前四種留最近一年，董監事持股看官方最新一份名單。選股頁可以加「公司沒有出過事」這個條件，把它們排除。', '資料從哪裡來')}<small>${md(T.asOf)} 的資料。名單由官方公布，可能比事情發生晚幾天到幾個月。</small>`;
  mountCheck(box, market, util);
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.k != null) { st.k = b.dataset.k; count = MORE; store.set('trap', st); draw(); $(`#tpk [data-k="${st.k}"]`, box)?.focus({ preventScroll: true }); } else if (b.dataset.more != null) { count += MORE; draw(); } }); draw();
}
