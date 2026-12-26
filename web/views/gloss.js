// 名詞解釋：每個詞一兩句白話，再加上「什麼時候看」和「新手常錯」
// 頁面上點得到的詞，說明在 core/terms.js；其他的詞、什麼時候看、新手常錯，在 know/terms.json
import { $, esc, know, press } from '../util.js';
import { GLOSS } from '../core/terms.js';
import { subnav } from './parts.js';

export default async function (box) {
  const K = (await know('terms').catch(() => ({ rows: [] }))).rows, more = new Map(K.map(r => [r.t, r])), S = {};
  for (const [g, l] of Object.entries(GLOSS)) S[g] = l.map(([t, d]) => ({ t, d, w: more.get(t)?.w, x: more.get(t)?.x }));
  for (const r of K) if (r.d) (S[r.g] ??= []).push(r);
  const G = Object.keys(S), all = G.flatMap(g => S[g].map(r => ({ ...r, g, s: `${r.t}${r.d}${r.w || ''}${r.x || ''}`.toUpperCase() }))), st = { g: G[0], q: '' };
  box.innerHTML = `${subnav('learn', 'gloss')}<h1>名詞解釋</h1><p class="lead">${all.length} 個名詞，用白話說明。在其他頁面看到有虛線底線的詞，直接點它也會跳出說明。</p><p style="margin-top:12px"><label for="gq" class="sr">搜尋名詞</label><input id="gq" type="search" placeholder="找名詞，例如 乖離率" autocomplete="off"></p>
  <div class="chips slide" id="gg" style="margin-top:10px" role="group" aria-label="哪一類">${G.map((g, i) => `<button data-g="${esc(g)}" aria-pressed="${!i}">${esc(g)} ${S[g].length}</button>`).join('')}</div><div id="gl" style="margin-top:12px"></div><p id="gn" class="mute" style="margin-top:12px"></p>${K.length ? '<small>名詞由 AI 整理，內容以 2026 年 12 月的規定為準。稅率、手續費和交易規則會改，要用之前請再查一次證交所或券商的公告。</small>' : ''}`;
  const draw = () => {
    const q = st.q.trim().toUpperCase(), v = q ? all.filter(r => r.s.includes(q)).sort((a, b) => b.t.toUpperCase().includes(q) - a.t.toUpperCase().includes(q)) : all.filter(r => r.g === st.g); $('#gg', box).hidden = !!q;
    $('#gl', box).innerHTML = v.length ? `<div class="card"><dl class="gloss" style="margin-top:-14px">${v.slice(0, 80).map(r => `<div><dt>${esc(r.t)}</dt><dd>${esc(r.d)}${r.w || r.x ? `<details class="q"><summary>什麼時候看、新手常錯</summary>${r.w ? `<p><b>什麼時候看：</b>${esc(r.w)}</p>` : ''}${r.x ? `<p><b>新手常錯：</b>${esc(r.x)}</p>` : ''}</details>` : ''}</dd></div>`).join('')}</dl></div>` : ''; $('#gn', box).textContent = !v.length ? '找不到這個名詞。' : v.length > 80 ? '結果太多，請多打幾個字。' : '';
  };
  $('#gg', box).onclick = e => { const b = e.target.closest('button'); if (b) { st.g = b.dataset.g; press(b.parentNode, b); draw(); } }; $('#gq', box).oninput = e => { st.q = e.target.value; draw(); }; draw();
}
