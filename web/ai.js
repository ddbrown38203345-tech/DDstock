// 私人快照版才有的「請 Claude 說明」：用看的人自己的 Claude 額度，按了才送出，第一次會先問同不同意。
// 只負責解釋，不參與燈號、分數和停損的計算。一般網站沒有這項功能，區塊不會出現
import { $, esc } from './util.js';

let wait;
const ai = () => wait ??= (async () => { const c = globalThis.claude; if (!c?.use) return null; const ask = await c.use('sample').catch(() => null); if (!ask) return null; const l = await Promise.resolve(ask.limits?.()).catch(() => null); return { ask, web: l?.webSearch === true }; })();

// 回答一律當成純文字：自己認標題、條列和粗體，不當成 HTML
function write(el, text) {
  const out = document.createDocumentFragment(); let ul = null;
  const put = (to, tag, t) => { const e = document.createElement(tag); t.split(/\*\*(.+?)\*\*/).forEach((s, i) => { if (!s) return; if (i % 2) { const b = document.createElement('b'); b.textContent = s; e.append(b); } else e.append(s); }); to.append(e); };
  for (const raw of String(text).split('\n')) { const s = raw.trim(), li = /^[-*•]\s+(.+)/.exec(s), h = /^#{1,6}\s+(.+)/.exec(s); if (!s || /^[-*_]{3,}$/.test(s)) { ul = null; continue; } if (li) { if (!ul) out.append(ul = document.createElement('ul')); put(ul, 'li', li[1]); } else { ul = null; put(out, h ? 'h4' : 'p', h ? h[1] : s); } }
  el.replaceChildren(out);
}
// 存成筆記要的是純文字：小標題改成【】，條列用「・」，粗體符號拿掉
export const plain = t => String(t).replace(/^#{1,6}\s+(.+?)\s*$/gm, '【$1】').replace(/^\s*[-*•]\s+/gm, '・').replace(/\*\*(.+?)\*\*/g, '$1').replace(/^[-*_]{3,}$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
const STYLE = '\n\n請用繁體中文和白話回答，900 字以內。小標題用「## 」開頭，條列用「- 」開頭，不要用表格。不要保證會漲，也不要叫我加碼；我的原則是「不一定賺很多，但風險控制一定做好」。';
const WHY = { not_granted: '你沒有同意使用，這次沒有送出任何內容。', rate_limited: '你的 Claude 使用次數到上限了，晚一點再試。' };

// title 標題、note 一句說明、label 按鈕文字、make() 產生要送出的內容、web 要不要上網查、save(文字) 存成筆記、shown() 區塊真的出現時叫一次
export async function askBox(el, { title, note, label, make, web = false, save, shown }) {
  const A = await ai(); if (!A || !el?.isConnected) return; const net = web && A.web; let ctl = null, full = '';
  el.innerHTML = `<h2>${esc(title)}</h2><div class="card"><p>${esc(note)}${web && !net ? '（這個環境不能上網查，可能不包含最近的新聞）' : ''}</p><p class="row" style="margin-top:12px;gap:8px"><button class="main" data-a="go">${esc(label)}</button><button data-a="save" hidden>存成筆記</button></p><div class="answer" aria-live="polite"></div><p class="mute" data-a="st" role="status"></p><small>用你自己的 Claude 額度，按了才會送出。AI 可能說錯；燈號、分數和停損都不受它影響。</small></div>`;
  shown?.(); const go = $('[data-a=go]', el), keep = $('[data-a=save]', el), out = $('.answer', el), st = $('[data-a=st]', el);
  keep.onclick = () => save(plain(full));
  go.onclick = async () => {
    if (ctl) return ctl.abort(); const c = ctl = new AbortController(); let last = 0; full = ''; go.textContent = '停止'; keep.hidden = true; out.replaceChildren(); out.setAttribute('aria-busy', 'true'); st.textContent = net ? '正在查資料並整理，大約一分鐘…' : '正在整理…';
    try {
      const r = await A.ask(make() + STYLE, { signal: c.signal, ...(net ? { webSearch: true } : {}), onText: ({ text }) => { if (!el.isConnected) return c.abort(); full = text; if (Date.now() - last > 150) { last = Date.now(); write(out, text); } } });
      full = r.text || full; write(out, full); st.textContent = r.truncated ? '回答太長，後面被截斷了。' : ''; const src = (r.sources || []).filter(s => /^https?:\/\//.test(s?.url || '')).slice(0, 12);
      if (src.length) { const h = document.createElement('h4'), ul = document.createElement('ul'); h.textContent = '資料來源'; for (const s of src) { const li = document.createElement('li'), a = document.createElement('a'); a.href = s.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = s.title || s.url; li.append(a); ul.append(li); } out.append(h, ul); }
    } catch (e) { if (e?.text) full = e.text; write(out, full); st.textContent = c.signal.aborted ? '已停止。' : WHY[e?.code] || '這次沒有完成，請再按一次。'; }
    out.removeAttribute('aria-busy'); ctl = null; go.textContent = '再問一次'; keep.hidden = !save || full.length < 20;
  };
}
