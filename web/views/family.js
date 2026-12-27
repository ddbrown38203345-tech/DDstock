// 「帳號」頁裡的「家人朋友」：網站主人管理名單，把看盤的鑰匙交給名單上的人。不是主人的，雲端規則不給讀，畫面上什麼都不會出現
import { $, $$, esc, copy, store, toast } from '../util.js';
import { current, how, toShare } from '../lock.js';
import * as cloud from '../cloud.js';

const RISK = '<ul class="brief" style="margin-top:12px"><li>只加家人和熟識的朋友。FinMind 和 Yahoo 的資料只開放個人、非商業使用，不要開放給不認識的人，也不要收費。</li><li>移除之後，對方下次連上網打開就進不來。想更保險，就再換一次 SITE_PASSWORD。</li></ul>';
// 按兩次才移除
const sure = (b, fn) => { b.onclick = () => { if (b.dataset.sure) return fn(); b.dataset.sure = 1; b.textContent = '確定移除'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = '移除'; } }, 5000); }; };

export async function family(box, me) {
  const P = cloud.family(); let list, key; try { [list, key] = await Promise.all([P.members(), P.key()]); } catch (e) {
    box.innerHTML = how() !== 'pw' ? '' : `<h2>家人朋友</h2><div class="card"><p>${e.status === 403 ? `雲端規則裡寫的管理員不是 ${esc(me)}。請照最下面的步驟 3 重新貼一次規則，信箱要和現在登入的一樣。` : esc(e.message)}</p></div>`; return false;
  }
  const on = !!key && await current(key), act = async (b, fn, text) => { b.disabled = true; try { await fn(); toast(text); await family(box, me); } catch (e) { b.disabled = false; toast(e.message); } };
  // 註冊好、在等同意的人。規則還是舊版時讀不到，就當作沒有
  const asks = on ? (await P.asks().catch(() => [])).filter(m => !list.includes(m)) : []; store.raw('boss', 1); cloud.note(asks.length);
  const queue = asks.length ? `<div class="wait"><p><b>${asks.length} 個人等你同意</b></p>${asks.map(m => `<p style="overflow-wrap:anywhere">${esc(m)}</p><p class="row" style="gap:8px"><button class="main" data-yes="${esc(m)}">同意</button><button data-no="${esc(m)}">不同意</button></p>`).join('')}<small>不認識的信箱不要按同意。</small></div>` : '';
  const people = list.length ? `<table style="margin-top:6px"><tbody>${list.map(m => `<tr><td style="white-space:normal;word-break:break-all">${esc(m)}</td><td><button data-off="${esc(m)}">移除</button></td></tr>`).join('')}</tbody></table>` : '';
  const row = 'class="row" style="margin-top:12px;gap:8px;align-items:end"', opened = `<p style="margin-top:10px">✓ 已打開，名單上有 ${list.length} 個人。</p>${queue}${people}<form id="fa" ${row}><label style="flex:1 1 200px">先加好對方的信箱，他註冊完就能直接看<input id="fm" type="email" required autocomplete="off" placeholder="名字@gmail.com"></label><button class="main">加進名單</button></form><p style="margin-top:12px"><button id="fl">複製邀請連結</button></p>`;
  const closed = `<form id="fk" ${row}><label style="flex:1 1 200px">${key ? '網站密碼換過了，輸入新的密碼重新打開' : '輸入網站密碼，打開這個功能'}<input id="fp" type="password" required autocomplete="current-password"></label><button class="main">打開</button></form><small>密碼不會上傳。放到雲端的是用密碼算出來的鑰匙，只能打開行情資料，解不開你的手機推播設定。</small>`;
  box.innerHTML = `<h2>家人朋友</h2><div class="card"><p style="margin-bottom:10px"><b>✓ 你是管理員。</b>只有你能改這份名單${on ? '，你自己也可以直接用這個 Google 帳號進來，不用打密碼' : ''}。</p><p>名單上的人用自己的帳號登入，就能看和你一樣的行情，不用知道你的密碼。他們看不到你的持股、停損和筆記，你也看不到他們的。</p>${on ? opened : closed}${RISK}</div>`;
  const fk = $('#fk', box), fa = $('#fa', box); $$('[data-off]', box).forEach(b => sure(b, () => act(b, () => P.remove(b.dataset.off), '已移除')));
  if (cloud.S.look && asks.length) { cloud.S.look = false; $('.wait', box).scrollIntoView({ block: 'center' }); }
  $$('[data-yes]', box).forEach(b => { b.onclick = () => act(b, async () => { await P.invite(b.dataset.yes); await P.unask(b.dataset.yes); }, `${b.dataset.yes} 可以進來了`); });
  $$('[data-no]', box).forEach(b => { b.onclick = () => act(b, () => P.unask(b.dataset.no), '已拒絕'); });
  if (fk) fk.onsubmit = e => { e.preventDefault(); act($('button', fk), async () => { const k = await toShare($('#fp', fk).value); if (!k) throw new Error('密碼不對，請再試一次'); await P.share(k); }, '已打開，可以加人了'); };
  if (fa) { fa.onsubmit = e => { e.preventDefault(); const m = $('#fm', fa).value.trim().toLowerCase(); act($('button', fa), () => P.invite(m), `已把 ${m} 加進名單`); }; $('#fl', box).onclick = () => copy(`${cloud.home()}?openExternalBrowser=1`, '已複製。貼給對方，請他註冊'); }
  return true;
}
