// 避雷名單：不能正常買賣的，和公司本身出過事的。先看自己有沒有，再看全部。資料是官方公布的，每天跟著更新
import { $, esc, load, all, go, lists, store, md, flags, delta } from '../util.js';
import { TRAP } from '../core/trap.js';
import { mine } from '../book.js';
import { subnav, how } from './parts.js';

const LOCK = /stop|alter|punish/, day = d => (d || '').replaceAll('-', '/'), MORE = 30, short = t => { const c = [...t]; return c.length > 60 ? c.slice(0, 60).join('') + '…' : t; };
export default async function (box) {
  const [T, by] = await Promise.all([load('trap').catch(() => null), all()]); if (!T) { box.innerHTML = `${subnav('pick', 'trap')}<h1>避雷名單</h1><p class="card" style="margin-top:14px">這次沒有取得名單，下次更新再看。</p>`; return; }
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
  <div class="chips slide" id="tpk" style="margin-top:16px;margin-bottom:12px" role="group" aria-label="哪一種"></div><div id="traps" aria-live="polite"></div>
  ${how('資料都是證交所和櫃買中心的公開資料，跟著每天的更新一起抓：金管會證期局裁罰、違反資訊申報或重大訊息規定、經營權異動、營業範圍重大變更、董監事持股不足法定成數。前四種留最近一年，董監事持股看官方最新一份名單。選股頁可以加「公司沒有出過事」這個條件，把它們排除。', '資料從哪裡來')}<small>${md(T.asOf)} 的資料。名單由官方公布，可能比事情發生晚幾天到幾個月。</small>`;
  box.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.k != null) { st.k = b.dataset.k; count = MORE; store.set('trap', st); draw(); $(`#tpk [data-k="${st.k}"]`, box)?.focus({ preventScroll: true }); } else if (b.dataset.more != null) { count += MORE; draw(); } }); draw();
}
