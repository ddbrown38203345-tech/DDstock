// 名詞解釋：每個詞用一兩句白話說清楚。內容在 core/terms.js，頁面上點虛線底線的詞也是看同一份
import { $, $$, esc } from '../util.js';
import { GLOSS } from '../core/terms.js';
import { subnav } from './parts.js';
export default function (box) {
  box.innerHTML = `${subnav('learn', 'gloss')}<h1>名詞解釋</h1><p class="mute" style="margin-top:6px">在其他頁面看到有虛線底線的詞，直接點它也會跳出說明。</p><p style="margin-top:12px"><label for="gq" class="sr">搜尋名詞</label><input id="gq" type="search" placeholder="找名詞，例如 乖離率" autocomplete="off"></p><div id="gl">${Object.entries(GLOSS).map(([g, l]) => `<section><h2>${esc(g)}</h2><div class="card"><dl class="gloss" style="margin-top:-14px">${l.map(([t, d]) => `<div><dt>${esc(t)}</dt><dd>${esc(d)}</dd></div>`).join('')}</dl></div></section>`).join('')}</div><p id="gn" class="mute" hidden>找不到這個名詞。</p>`;
  $('#gq', box).oninput = e => { const q = e.target.value.trim().toUpperCase(); let any = false; for (const s of $$('#gl section', box)) { let hit = false; for (const d of $$('dl>div', s)) { const ok = !q || d.textContent.toUpperCase().includes(q); d.hidden = !ok; hit ||= ok; } s.hidden = !hit; any ||= hit; } $('#gn', box).hidden = any; };
}
