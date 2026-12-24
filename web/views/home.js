import { $, esc, load, n, px, pc, delta, store, act, go, quotes, cls } from '../util.js';
import { kline, spark } from '../charts.js';
import { portfolio } from '../core/risk.js';

export function probs(fc, check, note = '') {
  if (!fc) return '<p class="mute">上市時間太短，歷史樣本不夠，不提供機率。</p>';
  const sk = Object.fromEntries((check || []).map(c => [c.h, c.skill]));
  return `<div class="legend"><span><i style="background:var(--up);height:12px"></i>上漲機率</span><span><i style="background:var(--dn);height:12px"></i>下跌機率</span><span><i style="background:#fff;width:2px;height:12px"></i>平常的上漲機率</span></div>${fc.map(f => !f.ok ? `<div class="prob"><span>${esc(f.label)}</span><span class="mute">樣本不足</span><b>—</b></div>` : `<div class="prob"><span>${esc(f.label)}</span><div class="track" role="img" aria-label="上漲機率 ${(f.up * 100).toFixed(0)}%，平常 ${(f.base * 100).toFixed(0)}%"><i style="width:${f.up * 100}%"></i><u style="left:${f.base * 100}%"></u></div><b class="num">${(f.up * 100).toFixed(0)}%</b><p>十次有八次落在 <b class="num">${pc(f.p10, f.h <= 7 ? 1 : 0)}</b> 到 <b class="num">${pc(f.p90, f.h <= 7 ? 1 : 0)}</b>，中間值 ${pc(f.p50)}。可信度${f.conf}（約 ${f.nEff} 段獨立行情）${sk[f.h] != null && sk[f.h] <= 0 ? '；這個天期過去沒有比平常機率準，只看區間就好' : ''}</p></div>`).join('')}${note}`;
}
export const sigCard = g => `<article><h3><span class="dot" style="background:${g.on ? (g.side === 'risk' ? 'var(--crit)' : 'var(--good)') : '#555'}"></span>${esc(g.name)}${g.val ? `<span class="tag">${esc(g.val)}</span>` : ''}${g.on && g.since > 1 ? `<span class="tag">已 ${g.since} 天</span>` : ''}</h3><p>${esc(g.why)}</p>${g.st?.ok ? `<small>歷史上出現後 20 天內，${g.side === 'risk' ? '最深跌超過 5%' : '最高漲超過 5%'}的機率 ${(g.st.p * 100).toFixed(0)}%，平常 ${(g.st.base * 100).toFixed(0)}%：${esc(g.st.grade)}（${g.st.ep} 段）</small>` : '<small>歷史樣本太少，無法檢驗</small>'}</article>`;

export default async function (box) {
  const [m, ck, tt] = await Promise.all([load('market'), load('check'), load('themes')]), L = m.light, on = s => m.signals.filter(g => g.side === s && g.on), off = s => m.signals.filter(g => g.side === s && !g.on);
  const risks = on('risk'), bulls = on('bull'), pos = store.get('pos', []), wl = store.get('wl', []);
  box.innerHTML = `
  <div class="hero"><section class="lamp l${L.level}"><div class="lamps" aria-hidden="true">${[0, 1, 2, 3].map(i => `<i class="${i === L.level ? 'on' : ''}"></i>`).join('')}</div><h1>${esc(L.name)}：${esc(L.title)}</h1><p>${esc(L.act)}</p><div><p>股票最多放資金的 <b>${L.max}%</b></p><div class="meter"><i style="width:${L.max}%"></i></div></div><small>市場溫度 ${n(L.score)} 分（滿分 100），這個燈號已維持 ${L.since} 個交易日。${m.nextOpen ? `下一個交易日 ${esc(m.nextOpen)}。` : ''}</small></section>
  <section class="card"><div class="row between"><div><small>加權指數　${esc(m.asOf)}</small><div class="price num">${n(m.index.close, 2)}</div></div><div style="text-align:right">${delta(m.index.chg)}<br><small>成交 ${n(m.index.amount)} 億</small></div></div><div id="ix" class="chart" style="height:220px"></div><div class="legend"><span><i style="background:#cfcfcf"></i>5 日線</span><span><i style="background:var(--blue)"></i>月線</span><span><i style="background:var(--orange)"></i>季線</span></div></section></div>
  <div id="mine"></div>
  <h2>今日速報</h2><div class="card"><ul class="brief">${m.brief.map(b => `<li>${esc(b)}</li>`).join('')}</ul></div>
  <div class="grid"><section><h2>台股接下來會怎樣</h2><div class="card">${probs(m.fc, ck.index)}</div></section>
  <section><h2>市場溫度怎麼來的</h2><div class="card blocks">${m.blocks.map(b => `<div title="${esc(b.tip)}"><span>${esc(b.name)}</span><div class="bar"><i style="width:${b.v ?? 0}%"></i></div><b class="num" style="text-align:right">${b.v == null ? '—' : n(b.v)}</b></div>`).join('')}<small>${m.blocks.map(b => `${esc(b.name)}：${esc(b.tip)}`).join('；')}。65 分以上綠燈、50 以上黃燈、35 以上橘燈；跌破季線或年線時會強制降級。</small></div>
  <h2>國際盤</h2><div class="card scroll"><table><tbody>${m.globals.map(g => `<tr><td>${esc(g.name)}<br><small>${esc(g.date)}</small></td><td>${spark(g.spark, 80, 26)}</td><td class="num">${n(g.c, 2)}</td><td>${delta(g.chg)}</td></tr>`).join('')}</tbody></table></div></section></div>
  <div class="grid"><section><h2>大跌徵兆：亮了 ${risks.length} 個</h2><div class="sig">${risks.map(sigCard).join('') || '<div class="card">目前沒有任何下跌徵兆亮起。</div>'}</div><details><summary>沒有亮的 ${off('risk').length} 個</summary><div class="sig">${off('risk').map(sigCard).join('')}</div></details></section>
  <section><h2>轉強徵兆：亮了 ${bulls.length} 個</h2><div class="sig">${bulls.map(sigCard).join('') || '<div class="card">目前沒有任何轉強徵兆亮起。</div>'}</div><details><summary>沒有亮的 ${off('bull').length} 個</summary><div class="sig">${off('bull').map(sigCard).join('')}</div></details></section></div>
  ${m.failures.filter(f => !f.name.startsWith('bars/')).length ? `<p class="mute" style="margin-top:20px">這次有 ${m.failures.length} 項資料沒有更新成功，相關數字可能是前一次的：${esc(m.failures.slice(0, 6).map(f => f.name).join('、'))}</p>` : ''}`;
  const kill = kline($('#ix', box), m.index.bars.map(b => [...b.slice(0, 5), b[5] * 1000]), { sub: '', count: 90 });
  // 我的自選與持股警示
  const all = Object.fromEntries((await load('stocks')).rows.map(r => [r.id, r])), us = Object.fromEntries((await load('us')).rows.map(r => [r.id, r]));
  const draw = (lv = {}) => {
    const pf = portfolio(pos.map(p => ({ ...p, name: all[p.id]?.name || us[p.id]?.name || p.id, theme: /^00/.test(p.id) ? 'ETF' : tt.themes.find(t => t.members.some(x => x.id === p.id))?.name || all[p.id]?.ind || '其他', price: lv[p.id]?.price ?? all[p.id]?.c ?? us[p.id]?.c ?? p.cost })), { capital: store.get('cap', 0), exposureMax: L.max });
    $('#mine', box).innerHTML = (pf.alerts.length ? `<h2>你的持股要注意</h2>${pf.alerts.slice(0, 5).map(a => `<div class="alert"><b class="${a[0]}">${{ critical: '立刻處理', serious: '注意', warning: '提醒' }[a[0]]}</b><span>${esc(a[1])}</span></div>`).join('')}<p style="margin-top:8px"><a class="btn" href="#risk">看完整持股體檢</a></p>` : '') + (wl.length ? `<h2>自選股</h2><div class="card scroll"><table><thead><tr><th>股票</th><th>價格</th><th>漲跌</th><th>燈號</th></tr></thead><tbody>${wl.map(id => { const r = all[id] || us[id]; if (!r) return ''; const q = lv[id]; return `<tr data-go="${go(id)}"><td><a href="${go(id)}"><b>${esc(r.name)}</b><br><small>${esc(id)}</small></a></td><td class="num ${cls(q?.chg ?? r.chg)}">${px(q?.price ?? r.c)}</td><td>${delta(q?.chg ?? r.chg)}</td><td>${act(r.d?.act || r.act)}</td></tr>`; }).join('')}</tbody></table></div>` : '');
  };
  draw(); const ids = [...new Set([...wl, ...pos.map(p => p.id)])].filter(id => /^\d/.test(id)), tick = async () => { const lv = await quotes(ids); if (Object.keys(lv).length) draw(lv); }; tick(); const t = setInterval(tick, 15000);
  return () => { clearInterval(t); kill(); };
}
