// 左上角的三條線：帳號、收藏、最近看過、畫面、學習、設定與說明。從左邊滑出來，按外面、按 Esc 或換頁就關掉。按了才載入
import { $, esc, face, store, toast, PACK } from './util.js';
import { GUEST, SAMPLE, isLink } from './lock.js';
import { S as account } from './cloud.js';
import { lookHTML } from './prefs.js';
import { finderOf, seen } from './lookup.js';
import { SUBS, NEST } from './views/parts.js';
import { install } from './pwa.js';
import * as push from './push.js';

const NAME = Object.fromEntries(Object.values(SUBS).flat()), MAX = 30;
// 現在這一頁的網址和名稱。個股和指數的分頁不分開收藏
export function here() {
  let h = 'home'; try { h = decodeURIComponent(location.hash.slice(1)) || h; } catch { /* 網址打錯就當作速報 */ } if (isLink(location.hash)) h = 'home'; // 專用連結不能存進收藏
  const [k] = h.split('/'), vs = /^vs\/(.+)/.exec(h)?.[1]; if (vs) return { h, t: `比較 ${vs.replaceAll(',', '、')}`.slice(0, 24) };
  return { h: k, t: (NAME[k] || document.title.split('｜')[0]).slice(0, 24) };
}
export const favs = { get: () => store.get('fav', []), has(h) { return this.get().some(x => x.h === h); }, set: l => store.set('fav', l.slice(0, MAX)) || toast('瀏覽器不允許儲存') };
const who = () => {
  if (GUEST) return ['客', '你現在是訪客', `${SAMPLE ? '看到的是示意資料' : '看的是真實行情，不會存'}。按這裡登入`, './']; const n = account.claude ? '我' : account.who?.email || '';
  const lost = account.kind === 'out' && store.get('space', null)?.email; if (lost) return ['！', lost, '登入失效，按這裡重新登入', '#acct'];
  return account.kind === 'in' ? [n, n || '我的帳號', account.ask ? '需要你選擇怎麼合併' : account.err ? '同步沒有成功，點進去看' : account.sync ? (account.busy ? '同步中' : '已同步') : '已登入，紀錄只留在這台', '#acct', account.who?.photo] : ['？', account.kind === 'off' ? '帳號與同步' : '登入與同步', '換手機也看得到自己的紀錄', '#acct'];
};
const rows = l => `<nav class="ml">${l.filter(Boolean).map(([h, t, d]) => `<a href="#${h}"><b>${t}</b>${d ? `<small>${d}</small>` : ''}</a>`).join('')}</nav>`;
export function openMenu(anchor) {
  if ($('#drawer')) return; const d = document.createElement('dialog'), [a, t, s, h, photo] = who(), bad = account.err || account.ask || account.kind === 'out' && store.get('space', null), L = SUBS.learn.filter(([k]) => NEST[k] || !Object.values(NEST).some(x => x[1].includes(k))); d.id = 'drawer'; d.className = 'drawer'; d.setAttribute('aria-label', '選單');
  d.innerHTML = `<div class="row between"><a class="acc" href="${h}">${face(a, photo)}<span><b>${esc(t)}</b><small class="${bad ? 'serious' : ''}">${s}</small></span></a><button type="button" class="text" data-shut>關閉</button></div>
  <section><h2>收藏</h2><div id="dwf"></div></section><section id="dws" hidden><h2>最近看過</h2><div class="chips"></div></section>
  <section><h2>畫面</h2><div class="lks">${lookHTML(['size', 'theme', 'mode', 'veil'], false)}</div><p><a href="#set">更多可以調的選項</a></p></section>
  <section><h2>學習</h2><div class="mg">${L.map(([k, n]) => `<a class="btn" href="#${k}">${NEST[k] ? `${NEST[k][0]}<small>${{ learn: '有沒有用', quiz: '不用真錢' }[k]}</small>` : n}</a>`).join('')}</div></section>
  <section><h2>設定與說明</h2>${rows([['set', '設定與備份', `打開先看哪一頁、速報放什麼${push.can() ? '、手機通知' : ''}`], ['more', '全部功能', '不知道在哪裡的時候，從這裡找'], ['check', '這些判斷準不準'], ['about/data', '資料多久更新、從哪裡來'], ['ver', '更新紀錄'], ['about', '關於和免責聲明']])}</section><div id="dwi"></div>`;
  const star = () => {
    const l = favs.get(), me = here(), on = favs.has(me.h);
    $('#dwf', d).innerHTML = `${l.length ? `<ul class="fv">${l.map((x, i) => `<li><a href="#${esc(x.h)}">${esc(x.t)}</a><button type="button" data-x="${i}" aria-label="把${esc(x.t)}移出收藏">移除</button></li>`).join('')}</ul>` : '<p class="mute">常看的頁面或個股放在這裡，一點就到。</p>'}${on ? '' : `<button type="button" class="wide" data-fav>☆ 收藏「${esc(me.t)}」</button>`}`;
  }; star(); document.body.append(d); anchor.setAttribute('aria-expanded', 'true');
  const shut = () => d.close(); addEventListener('hashchange', shut);
  d.addEventListener('close', () => { removeEventListener('hashchange', shut); anchor.setAttribute('aria-expanded', 'false'); d.remove(); off?.(); });
  d.addEventListener('click', e => {
    if (e.target === d || e.target.closest('[data-shut]') || e.target.closest('a')) { shut(); return; } const b = e.target.closest('[data-fav],[data-x]'); if (!b) return;
    if (b.dataset.x != null) favs.set(favs.get().filter((_, i) => i !== +b.dataset.x)); else favs.set([here(), ...favs.get().filter(x => x.h !== here().h)]); star(); $('#dwf button', d)?.focus();
  });
  const off = install($('#dwi', d)); d.showModal(); d.scrollTop = 0;
  finderOf().then(f => { const l = seen.get().map(id => f.at.get(id)).filter(Boolean).slice(0, 6), e = $('#dws', d); if (!l.length) return; $('.chips', e).innerHTML = l.map(x => `<a class="btn" href="${x.href}">${esc(x.name)}</a>`).join(''); e.hidden = false; }, () => { /* 讀不到就不列 */ });
}
