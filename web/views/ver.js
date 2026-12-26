// 更新紀錄：每一版新增、修改了什麼。內容在 know/ver.json，每次升版號都要在最上面加一筆（測試會檢查）
import { esc, know, VERSION } from '../util.js';
const list = (t, l, gap) => l.length ? `<h3${gap ? ' style="margin-top:14px"' : ''}>${t}</h3><ul class="brief">${l.map(x => `<li>${esc(x)}</li>`).join('')}</ul>` : '';
export default async function (box) {
  const { rows } = await know('ver');
  box.innerHTML = `<h1>更新紀錄</h1><p class="lead">你現在用的是 ${esc(VERSION)} 版。最新的在最上面。</p>${rows.map((r, i) => `<h2>${esc(r.v)} <small>${esc(r.d)}${i ? '' : '・最新'}</small></h2><section class="card">${list('新增', r.add)}${list('修改和修正', r.fix, r.add.length)}</section>`).join('')}`;
}
