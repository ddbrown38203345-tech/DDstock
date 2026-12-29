// 我的持股：總覽、健檢、每檔該續抱還是該賣、配置圖與壓力測試。只做紀錄，不會下單
import { $, $$, esc, load, all, n, px, pc, delta, cls, go, md, flags, toast, copy, trail, store, twDay, short, amt, veil, settings } from '../util.js';
import { setLook } from '../prefs.js';
import { mine } from '../book.js';
import { checkup } from '../checkup.js';
import { stance } from '../core/health.js';
import { dupes, HELD, missing, parsePaste } from '../core/ledger.js';
import { etfKind } from '../core/stock.js';
import { donut } from '../charts.js';
import { finderOf } from '../lookup.js';
import { priority, subnav, listTable, nameCell, sortRows, turn, wideBtn, easyNote } from './parts.js';
import { record, planForm, noteForm, addDivs, modal } from './forms.js';
import { askBox, holdText } from '../ai.js';
import { live } from '../board.js';
import { holdNow } from '../core/day.js';
import { guard } from '../core/guide.js';
import { pair, pal } from '../sprite.js';

const LV = { critical: '立刻處理', serious: '要處理', warning: '留意' }, sign = v => v == null ? '—' : `<span class="num amt ${cls(v)}">${v > 0 ? '+' : ''}${n(v)}</span>`;
export const stanceTag = s => `<span class="tag ${s.k}" title="${esc(s.why)}">${s.name}</span>`;
const COLS = [['price', '現價', r => r.do.k === 'unknown' ? '缺報價' : px(r.price), null, 'a'], ['pnlPct', '報酬率', r => r.do.k === 'unknown' ? '—' : `<b class="num ${cls(r.pnl)}">${pc(r.pnlPct)}</b>`, null, 'b'], ['todo', '該做的', r => stanceTag(r.do), r => ({ out: 3, cut: 2, keep: 1, unknown: 0 })[r.do.k], 'c'], ['pnl', '損益', r => r.do.k === 'unknown' ? '—' : sign(r.pnl), null, 'c'], ['room', '離停損', r => r.do.k === 'unknown' ? '—' : r.stop ? (r.room > 0 ? `${n(r.room, 1)}%` : '已跌破') : '沒設', null, 'c'], ['chg', '漲跌', r => r.chg == null ? '—' : delta(r.chg), null, ''], ['shares', '股數', r => amt(n(r.shares)), null, 'pro m'], ['cost', '成本', r => amt(px(r.cost)), null, 'pro m'], ['value', '市值', r => amt(n(r.value)), null, 'm'], ['share', '占比', r => `${n(r.share, 1)}%`, null, '']];

// 同一份 8-K 可能同時列出多個項次，健檢只放一個原文連結。
export function secLinks(check, by = {}) {
  if (check?.k !== 'sec' || !Array.isArray(check.links)) return '';
  const links = new Map();
  for (const { id, date, url } of check.links) {
    if (!/^https:\/\/www\.sec\.gov\/Archives\/edgar\/data\/[1-9]\d{0,9}\/\d{18}\/\d{10}-\d{2}-\d{6}-index\.html$/.test(url)) continue;
    const sec = by[id]?.sec;
    const old = sec?.unavailable ? `<small>${sec.asOf ? '上次查到 ' + esc(sec.asOf) : '沿用上次資料'}</small>` : '';
    links.set(url, `<a class="btn" style="flex-wrap:wrap;gap:0 8px;padding:4px 12px" href="${esc(url)}" target="_blank" rel="noopener" referrerpolicy="no-referrer"><span>${esc(id)} · ${esc(date)}</span><span>SEC 原文</span>${old}</a>`);
  }
  return links.size ? `<div class="row" style="margin-top:8px;gap:8px;flex-wrap:wrap">${[...links.values()].join('')}</div>` : '';
}

export default async function (box) {
  const [m, by, tt] = await Promise.all([load('market'), all(), load('themes')]), st = { sort: '', dir: -1, view: '', ...store.get('hv', {}) }; let dead = false, shown = 'group';
  box.innerHTML = `${subnav('hold', 'hold')}<div class="row between"><h1>我的持股</h1><div class="row" style="gap:8px"><button id="eye" type="button"></button><button class="main" id="add">記一筆</button><button id="many">一次貼上多檔</button></div></div><p class="mute" style="margin-top:6px">這裡只做紀錄，不會下單，也不會碰你的券商帳戶。</p><div id="out"><p class="loading">讀取資料中…</p></div>`;
  let updateAsk, clear;
  const changed = () => updateAsk?.();
  const endAsk = () => { clear?.(); updateAsk = clear = null; };
  const eye = () => { const on = settings().veil === '1'; updateAsk?.(); $('#eye', box).textContent = on ? '顯示金額' : '遮金額'; $('#eye', box).setAttribute('aria-pressed', on); }; eye(); $('#eye', box).onclick = () => { setLook('veil', settings().veil === '1' ? '' : '1'); eye(); }; addEventListener('dd:look', eye); addEventListener('storage', changed);
  $('#add', box).onclick = () => record({}, draw); $('#many', box).onclick = many;

  async function many() {
    const F = await finderOf(), T = twDay(), find = t => { const x = F.pick(t); return x && ['tw', 'us'].includes(x.kind) ? by[x.id] : null; }, read = d => parsePaste($('#pp', d).value, find), off = new Set(), on = new Set(), mark = r => dupes(r.ok, mine.tx(), mine.calc().hold), key = x => `${x.id} ${x.q} ${x.p}`, use = (x, i, m) => off.has(i + key(x)) ? false : m[i] !== 'same' || on.has(i + key(x));
    const d = modal('一次貼上多檔', `<p class="mute" style="margin-top:8px">每行一檔：代號（或名稱）、股數、平均成本，用空白或逗號隔開。股數可以寫「3張」。</p><textarea id="pp" rows="7" placeholder="2330 1000 1850&#10;0050 3張 95.5" style="margin-top:10px" aria-label="持股清單"></textarea><label for="pd" style="margin-top:10px">大約什麼時候買的（不確定就留今天，之後可以改）<input id="pd" type="date" value="${T}" max="${T}"></label><div id="pr" aria-live="polite"></div><p style="margin-top:12px"><button class="main">加入持股</button></p>`, d => {
      const r = read(d), day = $('#pd', d).value || T, W = mark(r), L = r.ok.filter((x, i) => use(x, i, W)); if (!r.ok.length) return '沒有看懂的持股'; if (!L.length) return '沒有勾選要加入的持股'; if (day > T) return '日期不能是未來';
      const { error } = mine.tryAdd(L.map(x => ({ t: 'buy', id: x.id, d: day, q: x.q, p: x.p, n: HELD })));
      if (error) return error;
      draw(); if (!r.bad.length) return void toast(`已加入 ${L.length} 筆`);
      const box = $('#pp', d); box.value = r.bad.map(([s]) => s).join('\n'); box.oninput(); return `已加入 ${L.length} 筆。上面這 ${r.bad.length} 行看不懂、還沒加，改好再按一次`;
    });
    // 可能貼了兩次的，一行一行讓本人決定：一模一樣的先不加，同一檔再買的照加
    const SAID = { same: '已經有一模一樣的一筆，先不加', twice: '上面已經有同一檔，兩行都會加', have: '你已經有這檔，會再加上去' };
    $('#pr', d).onchange = e => { const k = e.target.dataset.w; if (!k) return; (e.target.checked ? on : off).add(k); (e.target.checked ? off : on).delete(k); };
    $('#pp', d).oninput = () => { const r = read(d), W = mark(r), odd = W.some(Boolean); $('#pr', d).innerHTML = `<p style="margin-top:8px">看懂 ${r.ok.length} 檔${r.ok.length && !odd ? `：${r.ok.slice(0, 6).map(x => `${esc(x.name)} ${n(x.q)} 股，成本 ${px(x.p)}`).join('、')}${r.ok.length > 6 ? '…' : ''}` : odd ? '。有重複的，請看一下要不要加：' : ''}</p>${odd ? r.ok.map((x, i) => `<label class="ck" style="margin-top:6px"><input type="checkbox" data-w="${esc(i + key(x))}" ${use(x, i, W) ? 'checked' : ''}><span>${esc(x.name)} ${n(x.q)} 股，成本 ${px(x.p)}${W[i] ? `<br><small class="${W[i] === 'same' ? 'serious' : ''}">${SAID[W[i]]}</small>` : ''}</span></label>`).join('') : ''}${r.bad.map(([s, w]) => `<p class="serious">${esc(s.slice(0, 40))}：${w}</p>`).join('')}`; };
  }

  async function draw() {
    const { H, C, B, avg, hurt } = await checkup(by, { themes: tt.themes, light: m.light }); if (dead) return; const out = $('#out', box), R = H.rows, rules = mine.rules(), cap = mine.cap(), L = m.light, year = twDay().slice(0, 4), fx = id => /^\d/.test(id) ? 1 : H.fx, real = H.closed.filter(c => c.d.startsWith(year)).reduce((s, c) => s + c.pnl * fx(c.id), 0), div = H.divs.filter(c => c.d.startsWith(year)).reduce((s, c) => s + c.a * fx(c.id), 0);
    endAsk();
    const issue = mine.addIssue(0, H.tx);
    if (issue) { out.innerHTML = '<p class="alert" role="alert">' + esc(issue) + '</p>'; return; }
    if (!R.length) { out.innerHTML = `<div class="card" style="margin-top:14px">${pair('hold')}<h3>記下持股，自動檢查三件事</h3><ol class="steps"><li><b>有沒有違反風控。</b>跌破停損、獲利吐回太多、同一族群買太多，都會提醒你。</li><li><b>大盤再跌時會賠多少。</b>先知道最壞的情況，才決定要不要減碼。</li><li><b>每一檔的計畫。</b>停損價、目標價、為什麼買，寫下來才不會臨時改變主意。</li></ol><p class="row"><button class="main" id="first">記下第一檔</button><a class="btn" href="#plan">先設定我的風控規則</a><a class="btn" href="#paper">先用假錢練習</a></p></div>${H.closed.length ? `<p style="margin-top:12px">今年已實現損益 ${sign(real)} 元。<a href="#log">看交易紀錄</a></p>` : ''}`; $('#first', out).onclick = () => record({}, draw); trail.set([]); return; }
    const wrong = C.list.filter(x => x.ok === false), other = wrong.filter(x => !x.items?.length), fine = C.list.filter(x => x.ok), unknown = C.list.filter(x => x.ok === null);
    for (const r of R) { r.do = stance({ ...r, kind: by[r.id]?.lev ? 'lev' : etfKind(r.id), limit: rules.stop }); r.room = r.stop && r.do.k !== 'unknown' ? (1 - r.stop / r.price) * 100 : null; r.share = r.value / C.base * 100; }
    const pending = () => missing(mine.tx(), Object.fromEntries(H.hold.map((h, i) => [h.id, H.D[i]?.div || []])), m.asOf, store.get('skip', []), Object.fromEntries(H.hold.map((h, i) => [h.id, H.K[i]])));
    const top1 = [...R].sort((x, y) => y.value - x.value)[0], total = C.total, paid = R.reduce((s, r) => s + r.paid, 0), pnl = R.reduce((s, r) => s + r.pnl, 0), names = Object.fromEntries(mine.notes('plan').map(x => [x.i, x.t])), gone = pending().filter(x => x.t !== 'split'), miss = [...H.cuts, ...gone.slice(0, 8)], i250 = B ? R.map((r, i) => [r, B[i]]).sort((a, b) => b[0].value * b[1] - a[0].value * a[1])[0] : null, nm = id => esc(by[id]?.name || id);
    // 台股和美股分開列、分開算小計；風控檢查還是合起來看，因為大跌時常常一起跌
    const part = u => { const r = R.filter(x => !!x.us === u); return { r, v: r.reduce((s, x) => s + x.value, 0), p: r.reduce((s, x) => s + x.pnl, 0) }; }, split = R.some(r => r.us) && R.some(r => !r.us) ? { tw: part(false), us: part(true) } : null;
    const urgent = priority(wrong, true), pd = '<div id="pal-d"></div>'; // 頁首已經有急件時，小盾站到健檢旁邊，同一件事不要連著說兩次
    out.innerHTML = `${urgent || pd}${miss.map((x, i) => x.t !== 'split' ? '' : `<div class="alert" style="margin-top:14px"><b class="serious">先補這筆</b><span><b>${nm(x.id)}在 ${esc(x.d.replaceAll('-', '/'))} ${x.q > 1 ? '分割' : '減資'}，1 股變 ${+x.q.toFixed(4)} 股</b><small>你的紀錄還是之前的股數。下面先照新的股數算，記進來之後紀錄才會一致。</small><span class="row" style="gap:8px;margin-top:8px"><button class="main" data-ms="${i}">記進來</button><button data-mn="${i}">不用，股數已經是新的</button></span></span></div>`).join('')}
    <div class="kpis" style="margin-top:14px"><div><small>持股市值</small><b class="num amt">${n(total)}</b><small>${split ? `台股 ${n(split.tw.v / total * 100)}%、美股 ${n(split.us.v / total * 100)}%` : `成本 ${amt(n(paid))}`}</small></div><div><small>未實現損益</small><b>${sign(pnl)}</b><small>${pc(paid ? pnl / paid * 100 : 0)}，已扣費稅</small></div><div><small>${md(m.asOf)} 損益</small><b>${sign(H.day)}</b><small>${pc(total - H.day ? H.day / (total - H.day) * 100 : 0, 2)}</small></div><div class="pro"><small>今年已實現</small><b>${sign(real)}</b><small>股利 ${amt(n(div))}</small></div><div class="pro"><small>持股水位</small><b class="num ${cap && C.expo > L.max + 5 ? 'serious' : ''}">${cap ? n(C.expo) + '%' : '—'}</b><small>${esc(L.name)}上限 ${L.max}%</small></div><div><small>全部跌到停損會賠</small><b class="num amt">${n(C.open)}</b><small>${C.open == null ? '缺少報價' : C.guess ? `${C.guess} 檔沒設停損，先用 ${rules.stop}% 估` : cap ? `占資金 ${n(C.openPct, 1)}%` : '還沒填總資金'}</small></div></div>
    <p id="hnow" style="margin-top:10px" hidden></p><p class="row" style="gap:8px;margin-top:12px"><button type="button" id="jump">直接看每一檔（${R.length} 檔）</button></p>
    ${cap ? `<p class="mute" id="cg" style="margin-top:8px">${cap < total ? `<span class="serious">你的持股現在值 ${amt(n(total))} 元，比總資金 ${amt(n(cap))} 元還多。總資金是股票加現金，請更新。</span>` : `水位和占比用總資金 ${amt(n(cap))} 元計算。`}<button class="text">修改</button></p>` : ''}<form class="card row" id="cf" style="margin-top:12px" ${cap ? 'hidden' : ''}><label for="cv" style="flex:1 1 220px">你總共拿多少錢投資（元，含現金）<input id="cv" type="number" inputmode="numeric" min="1" step="1" value="${cap || ''}"></label><button class="main">存起來</button><small style="flex-basis:100%">先填這個數字，才算得出水位、每檔占多少，和健檢裡的 ${unknown.length || 5} 項。</small></form>
    ${urgent ? pd : ''}<h2>${wrong.length ? `有 ${wrong.length} 件事要處理` : unknown.length ? cap ? `風控健檢：有 ${unknown.length} 項還不能判斷` : '風控健檢：先填總資金' : '風控健檢：都通過'}</h2>${other.length !== wrong.length ? '<small>急件已列在頁首。</small>' : ''}${other.slice(0, 4).map(warn).join('')}${other.length > 4 ? `<details class="more"><summary>再看另外 ${other.length - 4} 項</summary>${other.slice(4).map(warn).join('')}</details>` : ''}${!cap && unknown.length ? `<div class="alert"><b class="warning">還差一步</b><span><b>填了總資金，才知道有沒有買太多</b><br>只看股票的話，${esc(top1.name)}占 ${n(top1.share)}%${top1.etf ? '' : `，你的上限是總資金的 ${rules.one}%`}；現在是${esc(L.name)}，股票最多放總資金的 ${L.max}%。<small>在上面填好，${unknown.length} 項會自動算出來。</small></span></div>` : wrong.length ? '' : '<div class="alert"><b class="good">很好</b><span>目前沒有違反任何一條規則。繼續照計畫走，不用每天操作。</span></div>'}
    ${secLinks(C.list.find(x => x.k === 'sec'), by)}
    <details class="pro"><summary>已通過的 ${fine.length} 項${unknown.length ? `、還算不出來的 ${unknown.length} 項` : ''}</summary><ul class="checks card">${[...fine, ...unknown].map(x => `<li>${x.ok ? '<span class="good" aria-label="通過">✓</span>' : '<span class="mute" aria-label="算不出來">?</span>'}<span>${esc(x.name)}<br><small>${veil(esc(x.why))}</small></span><span></span></li>`).join('')}</ul></details>
    <div class="head" id="each"><h2>每一檔的狀況</h2><span class="row" style="gap:8px;flex-wrap:nowrap" id="hvs"></span></div><div id="hl"></div>
    ${gone.length ? `<div class="head"><h2>可能漏記的股利</h2>${gone.length > 1 && !H.cuts.length ? `<button type="button" id="allin">全部記進來（${gone.length} 筆）</button>` : ''}</div><div class="card">${(L => `<ul class="als" style="padding:0">${L.slice(0, 3).join('')}</ul>${L.length > 3 ? `<details><summary>再看 ${L.length - 3} 筆</summary><ul class="als" style="padding:0">${L.slice(3).join('')}</ul></details>` : ''}`)(miss.map((x, i) => x.t === 'split' ? '' : `<li><span><b>${nm(x.id)}</b>　<b class="num" style="white-space:nowrap">${x.t === 'div' ? `${amt(n(x.p * x.q))} 元` : `配股 ${amt(n(x.q))} 股`}</b><br><small>${esc(x.d.replaceAll('-', '/'))} 除權息${x.t === 'div' ? `，每股約 ${+x.p.toFixed(3)} 元 × ${amt(n(x.q))} 股` : ''}</small></span><button data-ms="${i}">記進來</button><button data-mn="${i}">不用</button></li>`).filter(Boolean))}</div><small>用你的持有日期和除權息紀錄推算，金額請以入帳通知為準。</small>` : ''}
    <div class="pro"><h2>錢放在哪裡</h2><div class="card"><span class="seg" id="dk" role="group" aria-label="配置圖分類">${[['group', '依族群'], ['name', '依個股']].map(([k, t]) => `<button data-k="${k}" aria-pressed="${k === shown}">${t}</button>`).join('')}</span><div class="alloc"><div id="dn"></div><div id="dl"></div></div></div></div>
    ${B ? `<h2>如果大盤再跌，你大約會賠多少</h2><div class="card">${avg < 0.1 ? `<p><b>你的持股${avg < -0.1 ? '和大盤走反方向' : '幾乎不跟著大盤動'}</b>（大盤動 1%，平均動 ${n(avg, 2)}%），用大盤的跌幅估不出會賠多少。真的大跌時常常還是會一起跌，請看每一檔自己的停損價。</p><small>用近 250 個交易日的連動程度估算。</small></div>` : `<div class="kpis in k3">${[-0.05, -0.1, -0.2].map(d => `<div><small>大盤跌 ${Math.abs(d * 100)}%</small><b class="num dn amt">${short(hurt(d))}</b><small>占${cap ? '資金' : '持股'} ${n(Math.abs(hurt(d)) / C.base * 100, 1)}%</small></div>`).join('')}</div><p style="margin-top:10px">大盤動 1%，你的持股平均動 ${n(avg, 2)}%。影響最大的是${esc(i250[0].name)}（${n(i250[1], 2)} 倍）。</p><small>用近 250 個交易日的連動程度估算。真的大跌時股票會跌得更整齊，實際損失常比估計大。</small></div>`}` : ''}
    <p class="row" style="gap:8px;margin-top:20px"><a class="btn" href="#plan">改我的風控規則</a></p>
    <div class="pro card" style="margin-top:12px"><p id="askScope"></p><details id="askPreview"><summary>先看看內容</summary><pre style="white-space:pre-wrap;overflow-wrap:anywhere;font:inherit"></pre></details><button id="ask"></button></div><section id="ai" class="pro"></section>${easyNote('水位、已實現損益、配置圖和已通過的檢查')}`;
    // 小盾：同一份健檢，換成一句一句說。已經在這一頁，不用再給連結
    { const G = guard(wrong, { count: R.length, rows: R, asOf: m.asOf, cap, light: L }); for (const x of G.lines) if (x.to === 'hold') delete x.to; pal($('#pal-d', out), 'd', G); }
    // 今天的收盤資料還沒到：先說盤中賺賠多少（慢約 20 分鐘）。上面的數字和風控照最近一次收盤
    live(m.asOf).then(B => { const d = B && holdNow(H.hold, B.rows), e = $('#hnow', out); if (!d || !e) return; e.hidden = false; e.innerHTML = `${B.word}：${split ? '台股' : '持股'}現值 <b class="num amt">${n(d.v)}</b>，今天 <b class="num amt ${cls(d.day)}">${d.day > 0 ? '+' : ''}${n(d.day)}</b>。<a href="#live">看每一檔盤中</a>`; });
    $('#jump', out).onclick = () => $('#each', out).scrollIntoView({ behavior: 'smooth', block: 'start' });
    alloc(R, C, rules); $$('#dk button', out).forEach(b => b.onclick = () => { shown = b.dataset.k; $$('#dk button', out).forEach(x => x.setAttribute('aria-pressed', x === b)); alloc(R, C, rules); });
    // 檔數多時預設用清單，一眼看完；想看計畫和進度就切成卡片
    const list = () => { const view = st.view || (R.length > 4 ? 'list' : 'card'); store.raw('hv', st); $('#hvs', out).innerHTML = `${view === 'list' ? wideBtn() : ''}<span class="seg" role="group" aria-label="顯示方式">${[['list', '清單'], ['card', '卡片']].map(([k, t]) => `<button data-hv="${k}" aria-pressed="${k === view}">${t}</button>`).join('')}</span>`; const V = st.sort ? sortRows(R, COLS, st) : R, show = l => view === 'list' ? listTable({ first: r => nameCell({ ...r, ind: r.group }), cols: COLS, rows: l, st, href: r => go(r.id) + '/my' }) : `<div class="hold">${l.map(r => card({ ...r, last0: m.asOf }, names)).join('')}</div>`; $('#hl', out).innerHTML = split ? [split.tw, split.us].map((x, i) => `<div class="mkh"><h3>${i ? '美股' : '台股'}（${x.r.length} 檔）</h3><span>${amt(n(x.v))} 元${i ? `<small>（${amt(n(x.v / H.fx))} 美元）</small>` : ''}　${sign(x.p)}</span></div>${show(V.filter(r => !!r.us === !!i))}`).join('') : show(V); trail.set(split ? [...V.filter(r => !r.us), ...V.filter(r => r.us)].map(r => r.id) : V.map(r => r.id)); }; list();
    out.onclick = e => { const b = e.target.closest('button'); if (!b) return; const d = b.dataset, r = R.find(x => x.id === d.id); if (d.hv) { st.view = d.hv; list(); } else if (d.sort) { turn(st, d.sort); list(); } else if (d.act === 'plan') planForm(r.id, r.name, { price: r.price, stop: r.stopHint }, draw); else if (d.act) record({ t: d.act, id: r.id, p: r.price, q: d.act === 'sell' ? r.shares : '' }, draw); };
    $('#cf', out).onsubmit = e => { e.preventDefault(); const v = +$('#cv', out).value; if (!(v > 0)) return; if (v < total) { $('#cf small', out).innerHTML = `<b class="serious">總資金是股票加現金，你的持股現在就值 ${amt(n(total))} 元，要填比這個大的數字。</b>`; return; } store.set('cap', v); draw(); }; if (cap) $('#cg button', out).onclick = () => { $('#cg', out).hidden = true; $('#cf', out).hidden = false; $('#cv', out).select(); };
    const refresh = () => { if (!dead) draw(); };
    if ($('#allin', out)) $('#allin', out).onclick = () => addDivs(gone, pending, refresh);
    $$('[data-ms]', out).forEach(b => b.onclick = () => addDivs([miss[+b.dataset.ms]], pending, refresh, true));
    $$('[data-mn]', out).forEach(b => b.onclick = () => { const x = miss[+b.dataset.mn], old = store.get('skip', []); store.set('skip', [...new Set([...old, `${x.id}|${x.d}`])].slice(-300)); draw(); toast('不再提醒這一筆', ['復原', () => { store.set('skip', old); if (!dead) draw(); }]); });
    const preview = $('#askPreview', out), pre = $('pre', preview), scope = $('#askScope', out);
    // 另一個分頁可能剛開啟遮金額。畫面或設定只要有一邊仍遮住，就先不帶個人資料。
    const hidden = () => settings().veil === '1' || document.documentElement.hasAttribute('data-veil');
    let last;
    const say = () => holdText({ m, rows: R, cap, summary: C }, hidden());
    updateAsk = () => {
      const on = hidden();
      if (on === last) return;
      last = on; clear?.(); preview.open = false; pre.textContent = '';
      $('#ask', out).textContent = on ? '複製一般風險問題' : '複製給 AI 再檢查一次';
      scope.textContent = on ? '已遮金額。只提供大盤燈號和一般風險問題，不含個人持股。' : '內容包含持股明細、股數、成本、報酬率、停損、總資金與健檢結果，不含筆記。只想問一般問題，請先遮金額。';
    };
    updateAsk();
    preview.ontoggle = () => { pre.textContent = preview.open ? say() : ''; };
    $('#ask', out).onclick = () => copy(say(), '已複製，請先確認內容再送出');
    askBox($('#ai', out), { title: '請 Claude 說明風險', note: '送出上方可預覽的內容。', label: '請 Claude 檢查', make: say, prepared: true, shown: reset => { clear = reset; }, save: b => noteForm('note', { t: `Claude 持股健檢 ${m.asOf}`, b }, by, () => {}) });
  }
  function alloc(R, C, rules) {
    const items = shown === 'group' ? C.groups.map(g => ({ name: g.name, v: g.value, lim: g.name === 'ETF' ? null : rules.group })) : R.map(r => ({ name: r.name, v: r.value, lim: r.etf ? null : rules.one })), cash = Math.max(0, C.base - C.total); if (cash > 0) items.push({ name: '現金', v: cash, cash: true });
    const old = $('#dn', box), e = old.cloneNode(false); old.replaceWith(e); const color = donut(e, items.map(x => ({ name: x.name, v: x.v, mute: x.cash })), { mid: cash > 0 ? [`${n(C.expo)}%`, '股票水位'] : [`${R.length} 檔`, '持股'], label: '資產配置圓環圖' });
    $('#dl', box).innerHTML = `<table class="al"><tbody>${items.map((x, i) => { const p = x.v / C.base * 100, over = x.lim && mine.cap() && p > x.lim; return `<tr><td><i class="sw" style="background:${color(i)}"></i>${esc(x.name)}</td><td class="w"><span class="track"><i style="width:${Math.min(100, p)}%"></i>${x.lim && mine.cap() ? `<u style="left:${x.lim}%"></u>` : ''}</span></td><td class="num ${over ? 'serious' : ''}">${n(p, 1)}%${over ? ' 超過' : ''}</td></tr>`; }).join('')}</tbody></table><small>${mine.cap() ? '占總資金的比例，直線是你設定的上限。' : '占持股市值的比例。填了總資金，才會標出有沒有超過你設定的上限。'}</small>`;
  }
  await draw(); return () => { dead = true; endAsk(); removeEventListener('dd:look', eye); removeEventListener('storage', changed); };
}

// 健檢沒通過的一項
const warn = x => `<div class="alert ${x.lv}"><b class="${x.lv}">${LV[x.lv]}</b><span><b>${esc(x.name)}</b><br>${veil(esc(x.why))}<small>${veil(esc(x.todo))}</small></span></div>`;
// 一檔一張卡：損益、該做什麼、離停損多遠、計畫
function card(r, names) {
  if (r.do.k === 'unknown') return `<article class="card"><div><b>${esc(r.name)}</b> ${flags(r.w)} ${stanceTag(r.do)}</div><p>${esc(r.do.why)}</p><p class="row" style="gap:8px;margin-top:10px"><button data-act="plan" data-id="${esc(r.id)}">計畫</button><button data-act="buy" data-id="${esc(r.id)}">加買</button><button data-act="sell" data-id="${esc(r.id)}">賣出</button></p></article>`;
  const lo = Math.min(r.stop || r.price, r.price, r.cost), hi = Math.max(r.target || 0, r.price, r.cost, r.peak && r.peak.pct > 0 ? r.price * (1 + r.peak.pct / 100) / (1 + r.peak.now / 100) : 0), pos = v => ((v - lo) / (hi - lo || 1) * 100).toFixed(1), days = !r.peak || r.first >= r.last0 ? '' : r.peak.pct <= 0 ? '買進後還沒有賺過' : `最多曾賺 ${pc(r.peak.pct)}（${md(r.peak.d)}），現在 ${pc(r.peak.now)}`;
  return `<article class="card"><div class="row between title"><div><a href="${go(r.id)}/my"><b>${esc(r.name)}</b></a> ${flags(r.w)}<br><small>${esc(r.id)}・${esc(r.group)}${names[r.plan.s] ? `・${esc(names[r.plan.s])}` : ''}</small></div><div style="text-align:right"><b class="num gain ${cls(r.pnl)}">${pc(r.pnlPct)}</b><br><small class="num">${amt(`${r.pnl > 0 ? '+' : ''}${n(r.pnl)}`)} 元</small></div></div>
  <p class="row between" style="margin-top:8px"><small>${amt(n(r.shares))} 股，成本 ${amt(px(r.cost))}</small><span>${px(r.price)} ${r.chg == null ? '' : delta(r.chg)}</span></p>
  <div class="scale" role="img" aria-label="現價 ${px(r.price)}，成本 ${px(r.cost)}${r.stop ? `，停損 ${px(r.stop)}` : ''}${r.target ? `，目標 ${px(r.target)}` : ''}"><i class="${r.pnl >= 0 ? 'u' : 'd'}" style="left:${pos(Math.min(r.cost, r.price))}%;width:${(Math.abs(pos(r.price) - pos(r.cost))).toFixed(1)}%"></i>${r.stop ? `<u class="s" style="left:${pos(r.stop)}%"></u>` : ''}<u class="c" style="left:${pos(r.cost)}%"></u>${r.target ? `<u class="t" style="left:${pos(r.target)}%"></u>` : ''}<b style="left:${pos(r.price)}%"></b></div>
  <p>${stanceTag(r.do)} ${esc(r.do.why)}${r.target ? `目標 ${px(r.target)}。` : ''}</p>${days ? `<p><small>${days}${r.trail && r.pnl > 0 ? `。移動停利參考價 ${px(r.trail)}${r.price < r.trail ? '，已跌破' : ''}` : ''}</small></p>` : ''}${r.plan.why ? `<p class="why">${esc(r.plan.why.slice(0, 120))}${r.plan.why.length > 120 ? '…' : ''}</p>` : ''}
  <p class="row" style="gap:8px;margin-top:10px;justify-content:flex-end"><button data-act="plan" data-id="${esc(r.id)}">計畫</button><button data-act="buy" data-id="${esc(r.id)}">加買</button><button data-act="sell" data-id="${esc(r.id)}">賣出</button></p></article>`;
}
