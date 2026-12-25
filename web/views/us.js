// 美股：國際指數與追蹤的美股
import { esc, load, n, delta, act, go, trail } from '../util.js';
import { spark } from '../charts.js';
export default async function (box) {
  const [u, m] = await Promise.all([load('us'), load('market')]);
  box.innerHTML = `<h1>美股</h1><p class="mute">台股隔天的方向常跟著費半與輝達走，睡前看這一頁就好。</p><div class="kpis" style="margin-top:14px">${m.indices.filter(g => g.group !== '台灣').map(g => `<a class="tile" href="#i-${g.k}"><small>${esc(g.name)}　${esc(g.date.slice(5))}</small><b class="num">${n(g.c, 2)}</b>${delta(g.chg)}<br>${spark(g.spark)}</a>`).join('')}</div>
  <h2>追蹤的美股</h2><div class="card scroll"><table><thead><tr><th>股票</th><th>燈號</th><th>收盤</th><th>今日</th><th>20 日</th><th>60 日</th><th>風險</th></tr></thead><tbody>${u.rows.map(r => `<tr data-go="${go(r.id)}"><td><a href="${go(r.id)}"><b>${esc(r.name)}</b> <small>${esc(r.id)}</small><br><small>${esc(r.desc)}</small></a></td><td>${act(r.act, 1)}</td><td class="num">${n(r.c, 2)}</td><td>${delta(r.chg)}</td><td>${delta(r.r20, 1)}</td><td>${delta(r.r60, 1)}</td><td class="num">${n(r.risk)}</td></tr>`).join('') || '<tr><td>這次沒有取得美股資料。</td></tr>'}</tbody></table></div><p class="mute" style="margin-top:10px">價格單位是美元。美股目前只有技術面、風險和機率，還沒有本益比與財報，所以燈號不包含「體質好不好」。</p>`;
  box.addEventListener('click', e => { if (e.target.closest('tr[data-go]')) trail.set(u.rows.map(r => r.id)); });
}
