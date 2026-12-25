// 風控工具：算能買幾股、出場規則回放、六條規則
import { $, esc, load, loadK, all, n, px, pc, store, cls, fileOf } from '../util.js';
import { positionSize, recover, replay } from '../core/risk.js';
import { adjust, indexOf, later, asNow } from '../core/kbars.js';
import { mine, holdings } from '../book.js';
import { subnav } from './parts.js';

export default async function (box) {
  const [m, by] = await Promise.all([load('market'), all()]), L = m.light, R = mine.rules(), held = (await holdings(by)).rows.reduce((s, r) => s + r.value, 0), pick = (list, v) => [...new Set([...list, +v])].sort((a, b) => a - b);
  const c = { ...store.get('calc', {}), capital: mine.cap() || 500000, risk: R.risk, max: R.one }; let dead = false;
  const num = (id, label, v, step = 'any') => `<label for="${id}">${label}<input id="${id}" type="number" inputmode="decimal" min="0" step="${step}" value="${esc(v ?? '')}"></label>`, stockIn = (id, label, v = '') => `<label for="${id}">${label}<input id="${id}" list="sl" value="${esc(v)}" placeholder="例如 2330" autocomplete="off"></label>`, rp = store.get('replay', { id: '3037', date: '', price: '' });
  box.innerHTML = `${subnav('hold', 'risk')}<h1>先決定最多賠多少，再決定買幾股</h1><p class="mute">比例預設用你在<a href="#plan">策略筆記</a>設定的規則。${mine.cap() ? '' : '總資金先用 50 萬舉例，請改成你自己的數字。'}</p><datalist id="sl">${Object.values(by).filter(r => r.score != null).map(r => `<option value="${esc(r.id)}">${esc(r.name)}</option>`).join('')}</datalist>
  <h2>該買幾股</h2><div class="grid"><form class="card fields" id="f">${num('cap', '投資總資金（元）', c.capital)}${stockIn('sid', '股票代號', c.id)}${num('ent', '買進價', c.entry)}${num('stp', '停損價', c.stop)}<label for="rk">這筆最多賠總資金的<select id="rk">${pick([0.5, 1, 1.5, 2], c.risk).map(v => `<option value="${v}" ${+c.risk === v ? 'selected' : ''}>${v}%</option>`).join('')}</select></label><label for="mx">單一個股上限<select id="mx">${pick([10, 15, 20, 30], c.max).map(v => `<option value="${v}" ${+c.max === v ? 'selected' : ''}>${v}%</option>`).join('')}</select></label></form><div class="card" id="res" aria-live="polite"></div></div>
  <h2>如果當時有照規則出場</h2><p class="mute">選一筆過去的買進，看不同出場方法差多少。這就是「抱上去又抱下來」和「漲多回落就先走」的差別。</p><div class="card"><form class="fields" id="rf" style="align-items:end">${stockIn('ri', '股票代號', rp.id)}<label for="rd">買進日期<input id="rd" type="date" value="${esc(rp.date)}"></label>${num('rp', '買進價（空白＝當日收盤）', rp.price)}<button class="main">算給我看</button></form><div id="ro" style="margin-top:14px"></div></div>
  <div class="grid"><section><h2>賠多少要漲多少才回本</h2><div class="card"><table><thead><tr><th>賠掉</th><th>要漲</th></tr></thead><tbody>${[10, 20, 30, 50, 60].map(v => `<tr><td>${v}%</td><td class="num">${n(recover(v))}%</td></tr>`).join('')}</tbody></table><small>所以停損要早：賠 10% 很容易賺回來，賠 60% 要再漲 1.5 倍。</small></div></section>
  <section><h2>六條保命規則</h2><div class="card"><ol style="margin:0;padding-left:1.3em"><li>買之前就寫好停損價，寫不出來就不買。</li><li>一筆最多賠總資金的 1%，一檔不超過 20%。</li><li>同一族群不超過 40%。載板、記憶體這類股票會一起跌。</li><li>賺超過 20% 後，用移動停利跟著走，不要讓獲利變虧損。</li><li>跌破停損不攤平。攤平只會讓最弱的股票占最多錢。</li><li>大盤紅燈或橘燈時，不加碼、不用融資。</li></ol></div></section></div>`;

  // e：使用者改了哪一格才會有。光是打開這頁不存，免得把舉例的 50 萬當成他的總資金，持股水位就會算錯
  const calc = e => {
    const capital = +$('#cap', box).value, id = $('#sid', box).value.trim().toUpperCase(), entry = +$('#ent', box).value, stop = +$('#stp', box).value; Object.assign(c, { capital, id, entry, stop, risk: +$('#rk', box).value, max: +$('#mx', box).value }); if (e?.target.id === 'cap') store.set('cap', capital); if (e) store.set('calc', { id, name: by[id]?.name, entry, stop });
    const inv = held, r = positionSize({ capital, riskPct: c.risk, entry, stop, maxPct: c.max, exposureMax: L.max, invested: inv }), usd = by[id] && !/^\d/.test(id);
    $('#res', box).innerHTML = usd ? '<p>這個試算以台幣和台股費率計算，美股請先用券商的換算工具。</p>' : !r.ok ? `<p>${esc(r.reason)}</p>` : `<small>${esc(by[id]?.name || '這檔股票')}最多買</small><div class="price num">${n(r.shares)} 股</div><p>${r.lots ? `${n(r.lots)} 張${r.odd ? `又 ${n(r.odd)} 股` : ''}` : '用零股買'}，約 ${n(r.amount)} 元，占資金 ${n(r.pct, 1)}%</p><p>跌到停損（${pc(r.stopPct)}）連手續費約賠 <b>${n(r.loss)}</b> 元，占資金 ${n(r.lossPct, 2)}%</p>${by[id]?.w ? '<p class="serious">這檔目前有交易所警示，建議先不要買。</p>' : ''}<small>這次的上限來自：${esc(r.limit)}。目前${esc(L.name)}，總持股上限 ${L.max}%${inv ? `，你已持有 ${n(inv / capital * 100)}%` : ''}。</small>`;
  };
  $('#f', box).addEventListener('input', calc); $('#f', box).onsubmit = e => e.preventDefault();
  $('#sid', box).addEventListener('change', e => { const r = by[e.target.value.trim().toUpperCase()]; if (r?.stop) { $('#ent', box).value = r.c; $('#stp', box).value = +r.stop.toFixed(2); calc(e); } });

  // 回放用還原權息的價格算報酬，畫面上的價格換回當天實際成交價
  const doReplay = async keep => {
    const id = $('#ri', box).value.trim().toUpperCase(), d = $('#rd', box).value, price = +$('#rp', box).value, o = $('#ro', box), K = await loadK(fileOf(id)).catch(() => null); if (dead) return; if (!K || K.bars.length < 80) { o.innerHTML = '<p>這檔沒有足夠的歷史資料。</p>'; return; }
    const B = adjust(K.bars, K.factor), date = d || K.bars.at(-60)[0], fx = x => (K.factor[Math.max(0, indexOf(K.bars, x))] || 1) * later(K.sp, x); $('#rd', box).value = date; const s = K.bars.findIndex(b => b[0] >= date), r = s < 0 ? null : replay(B, date, price > 0 ? price * asNow(K, date, price) * K.factor[s] : 0); if (keep) store.set('replay', { id, date, price: price || '' });
    if (!r) { o.innerHTML = `<p>可回放的日期是 ${K.bars[0][0]} 到 ${K.bars.at(-2)[0]}。</p>`; return; }
    o.innerHTML = `<p><b>${esc(K.name)}</b>　${esc(r.start)} 以 ${px(r.entry / fx(r.start))} 買進，最高收盤曾到 ${px(r.peak.price / fx(r.peak.date))}（${esc(r.peak.date)}，含息 ${pc(r.peak.pct)}）</p><div class="scroll"><table><thead><tr><th>出場方法</th><th>出場日</th><th>價格</th><th>含息、扣費稅</th></tr></thead><tbody>${r.results.map(x => `<tr><td style="white-space:normal">${esc(x.name)}</td><td>${x.held ? '還持有' : esc(x.exit)}</td><td class="num">${px(x.price / fx(x.exit))}</td><td class="num ${cls(x.pct)}"><b>${pc(x.pct)}</b></td></tr>`).join('')}</tbody></table></div><small>收盤觸發、隔天開盤價賣出。單一例子不能證明哪個方法最好，移動停利在盤整時會被洗出場；重點是有規則就不會放著大賠。</small>`;
  };
  $('#rf', box).onsubmit = e => { e.preventDefault(); doReplay(true); }; calc(); doReplay(); return () => { dead = true; };
}
