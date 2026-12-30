// 通知中心：自己的持股和自選碰到停損、到價、被警示、趨勢改變、有公告，都記在這裡。打開就算看過
import { $, $$, esc, md, twDay } from '../util.js';
import { GUEST } from '../lock.js';
import { subnav } from './parts.js';
import { box as kept, collect, readAll } from '../tape.js';
import { can } from '../push.js';

const KIND = [['all', '全部', () => true], ['hot', '要處理', x => x.lv !== 'info'], ['info', '知道就好', x => x.lv === 'info']], TAG = { critical: ['bad', '快處理'], serious: ['warn', '要留意'], info: ['', ''] };
export default async function (box) {
  const old = new Set(kept().list.filter(x => x.r).map(x => x.i)), L = await collect(), T = twDay(); let k = 'all';
  box.innerHTML = `${subnav('home', 'msg')}<h1>通知</h1><p class="mute" style="margin-top:6px">你的持股和自選有變化，會記在這裡，最多留 60 則。${GUEST ? '訪客看到的是這次打開才整理的，不會存。' : can() ? '想在手機收到，到<a href="#set">設定</a>打開手機通知。' : ''}</p><div class="chips slide" role="group" aria-label="哪一種通知" id="mk" style="margin-top:12px">${KIND.map(([id, t, f]) => `<button data-k="${id}">${t}（${L.filter(f).length}）</button>`).join('')}</div><div id="ml" aria-live="polite" style="margin-top:10px"></div>`;
  const row = x => { const [c, w] = TAG[x.lv]; return `<li><a href="${esc(x.h)}"><span><b>${esc(x.t)}</b>${old.has(x.i) ? '' : ' <i class="new">新</i>'}<small>${esc(x.s)}</small></span>${w ? `<span class="tag ${c}">${w}</span>` : ''}</a></li>`; };
  const draw = () => {
    const v = L.filter(KIND.find(x => x[0] === k)[2]), days = [...new Set(v.map(x => x.d))]; for (const b of $$('#mk button', box)) b.setAttribute('aria-pressed', b.dataset.k === k);
    $('#ml', box).innerHTML = v.length ? days.map(d => `<h2>${d === T ? '今天' : md(d)}</h2><ul class="card msgs">${v.filter(x => x.d === d).map(row).join('')}</ul>`).join('') : `<div class="card"><p>${L.length ? '這一類沒有通知。' : '目前沒有通知。把股票加進<a href="#watch">自選</a>或<a href="#hold">持股</a>，有變化就會出現在這裡。'}</p></div>`;
  };
  $('#mk', box).onclick = e => { const b = e.target.closest('button'); if (b) { k = b.dataset.k; draw(); } };
  draw(); readAll();
}
