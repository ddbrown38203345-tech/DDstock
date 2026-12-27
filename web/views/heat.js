// 資金區塊圖：一格一檔股票，裝在產業或族群的框裡。選股首頁和資金地圖共用
import { $, $$, esc, load, n, md, go, press, store, settings, delta, money } from '../util.js';
import { heat } from '../charts.js';
import { live } from '../board.js';
import { nowRows } from '../core/day.js';
import { BY, FULL, MODE, heatOf, shade, short } from '../core/heat.js';
import { how } from './parts.js';

const yi = v => `${n(v, Math.abs(v) < 10 ? 1 : 0)} 億`, sign = v => `${v > 0 ? '+' : ''}${n(v, 1)}%`;
export async function heatBox(el, { tall = false } = {}) {
  const [S, T] = await Promise.all([load('stocks'), load('themes')]), names = Object.fromEntries(T.themes.filter(t => t.id !== 'etf').map(t => [t.id, t.name])), B = await live(S.asOf); if (!el.isConnected) return;
  const st = { by: 'ind', mode: 'chg', ...store.get('heat', {}) }, tone = { us: ['綠', '紅'], cb: ['橘', '藍'] }[settings().color] || ['紅', '綠'], touch = matchMedia('(hover:none)').matches || innerWidth <= 760; let L = null;
  if (!BY.some(x => x[0] === st.by)) st.by = 'ind'; if (!MODE.some(x => x[0] === st.mode)) st.mode = 'chg';
  const seg = (k, list, label) => `<span class="seg" role="group" aria-label="${label}">${list.map(([v, t]) => `<button data-${k}="${v}" aria-pressed="${st[k] === v}">${t}</button>`).join('')}</span>`;
  el.innerHTML = `<div class="row between" style="gap:8px;margin-top:14px"><h2 style="margin:0">今天錢在哪裡</h2><span class="row" style="gap:8px">${seg('mode', MODE, '看什麼')}${seg('by', BY, '怎麼分組')}</span></div><p class="mute" data-when style="margin-top:6px"></p><div class="heat${tall ? ' tall' : ''}"></div><div data-card aria-live="polite"></div><p data-sum style="margin-top:10px"></p>
  ${how('盤中有快照時，價格和成交金額大約慢 20 到 60 分鐘：報價來源慢 20 分鐘，加上每 20 分鐘才放一次、排程有時會晚。13:30 收盤後，大約 14:00 到 15:00 會換成收盤價；三大法人要等官方公布，傍晚那次更新才有。成交金額大只代表很多人在買賣，不代表會漲。', '多久更新一次、怎麼看')}`;
  const draw = () => {
    store.set('heat', st); const now = B && st.mode === 'chg', rows = now ? nowRows(S.rows, B.rows) : S.rows, H = heatOf(rows, { ...st, names, most: innerWidth < 760 ? 60 : 120 }), box = $('.heat', el), e = box.cloneNode(false); box.replaceWith(e); $('[data-card]', el).innerHTML = ''; L = H;
    $('[data-when]', el).innerHTML = `${now ? `<b>今天 ${B.when} 的盤中價</b>。` : `${md(S.asOf)} 收盤。${B ? '大戶買賣要等收盤後公布，今天的傍晚才有。' : ''}`}${st.mode === 'chg' ? `格子越大成交越多，${tone[0]}漲${tone[1]}跌。` : `外資加投信。格子越大買賣超越多，${tone[0]}色買、${tone[1]}色賣，顏色越深占當天成交越多。`}`;
    if (!H.groups.length) { e.classList.add('none'); e.innerHTML = '<p class="card">這次沒有取得資料。</p>'; $('[data-sum]', el).textContent = ''; return; }
    const val = x => st.mode === 'big' ? `${x.net > 0 ? '+' : ''}${yi(x.net)}` : sign(x.chg ?? x.r.chg ?? 0);
    heat(e, H.groups.map(g => ({ name: short(g.name), val: val(g), items: [...g.in.map(x => ({ name: x.r.name, v: x.v, k: shade({ ...x, amt: x.r.amt }, st.mode), val: val(x), tip: `${sign(x.r.chg || 0)}　成交 ${yi(x.r.amt)}${x.net == null || now ? '' : `　外資加投信 ${x.net > 0 ? '買' : '賣'} ${yi(Math.abs(x.net))}`}`, href: go(x.r.id), x })), ...(g.rest.length ? [rest(g)] : [])] })), { full: FULL[st.mode], label: `資金區塊圖，${st.mode === 'chg' ? '依成交金額' : '依外資加投信買賣超'}` });
    e.onclick = v => { const a = v.target.closest('[data-k]'); if (!a || !touch && a.hasAttribute('href')) return; v.preventDefault(); const g = H.groups[+a.dataset.g], x = g.in[+a.dataset.k]; $$('a', e).forEach(q => q.classList.toggle('on', q === a)); $('[data-card]', el).innerHTML = x ? one(x, now) : some(g); };
    // 一句話：錢最集中在哪
    const top = H.groups.filter(g => g.name !== '其他').slice(0, 3), ten = heatTop(rows, st.mode);
    $('[data-sum]', el).innerHTML = st.mode === 'chg' ? `成交最多的是 ${top.map(g => `<b>${esc(short(g.name))}</b> ${n(g.v / H.total * 100)}%（${delta(g.chg, 1)}）`).join('、')}。前 10 檔就占了全市場 ${n(ten / H.total * 100)}%。` : (() => { const a = [...H.groups].filter(g => g.name !== '其他').sort((x, y) => y.net - x.net), b = a.filter(g => g.net > 0).slice(0, 2), s = a.filter(g => g.net < 0).slice(-2).reverse(), w = l => l.map(g => `<b>${esc(short(g.name))}</b> ${money(g.net, 1)} 億`).join('、'); return `${b.length ? `大戶買最多：${w(b)}。` : ''}${s.length ? `賣最多：${w(s)}。` : ''}`; })();
  };
  const rest = g => { const amt = g.rest.reduce((s, x) => s + x.r.amt, 0), net = g.rest.reduce((s, x) => s + (x.net || 0), 0), chg = g.rest.reduce((s, x) => s + (x.r.chg || 0) * x.r.amt, 0) / amt; return { name: `其他 ${g.rest.length} 檔`, v: g.rest.reduce((s, x) => s + x.v, 0), k: shade({ net, amt, chg }, st.mode), val: st.mode === 'big' ? `${net > 0 ? '+' : ''}${yi(net)}` : sign(chg), tip: `成交 ${yi(amt)}`, dim: true }; };
  const heatTop = (rows, mode) => rows.filter(r => r.ind !== 'ETF').map(r => mode === 'big' ? Math.abs((r.f1 || 0) + (r.t1 || 0)) : r.amt || 0).sort((a, b) => b - a).slice(0, 10).reduce((a, b) => a + b, 0);
  const one = ({ r, net }, now) => `<div class="card" style="margin-top:10px"><div class="row between"><h3>${esc(r.name)} <small>${esc(r.id)}</small></h3><b>${delta(r.chg)}</b></div><p class="few"><span><small>成交</small>${yi(r.amt)}</span><span><small>產業</small>${esc(r.ind)}</span>${net == null || now ? '' : `<span><small>外資加投信</small>${money(net, 1)} 億</span>`}</p><p style="margin-top:10px"><a class="btn main" href="${go(r.id)}">看這檔股票</a></p></div>`;
  const some = g => `<div class="card" style="margin-top:10px"><h3>${esc(g.name)}，其他 ${g.rest.length} 檔</h3><div class="chips" style="margin-top:8px">${g.rest.slice(0, 12).map(({ r }) => `<a class="btn" href="${go(r.id)}">${esc(r.name)} ${delta(r.chg, 1)}</a>`).join('')}</div></div>`;
  $$('[data-mode],[data-by]', el).forEach(b => b.onclick = () => { press(b.parentNode, b); if (b.dataset.mode) st.mode = b.dataset.mode; else st.by = b.dataset.by; draw(); }); draw();
}
