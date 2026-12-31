// 手機從主畫面打開時，沒有瀏覽器的「下拉重新整理」，這裡補一個：在最上面往下拉，放開就更新。一般瀏覽器分頁自己就有，不重複做。按需要才載入
import { $ } from './util.js';

const FAR = 64, MAX = 96;
// 從這些地方開始拉的不算：正在打字、線圖（上下拉是調刻度）、自己會捲而且還沒捲到頂的
const busy = t => { if (t.closest('input,textarea,select,.kc-plot,#hits')) return true; for (let e = t; e && e !== document.body; e = e.parentElement) if (e.scrollTop > 0) return true; return false; };
// go()：去更新，回傳要說的話；回傳空字串代表整頁要重新載入，不用說
export function pullable(go) {
  const e = document.createElement('div'); e.id = 'pull'; e.hidden = true; e.setAttribute('role', 'status'); e.innerHTML = '<i aria-hidden="true"></i><span></span>'; document.body.append(e);
  let from = null, d = 0, run = false, off = 0; const say = t => { const s = $('span', e); if (s.textContent !== t) s.textContent = t; }, at = v => { e.style.setProperty('--d', `${v}px`); e.style.setProperty('--turn', `${v * 4}deg`); };
  const shut = () => { from = null; d = 0; e.hidden = true; };
  addEventListener('touchstart', t => { from = null; if (run || t.touches.length !== 1 || scrollY > 0 || $('dialog[open]') || busy(t.target)) return; const p = t.touches[0]; from = [p.clientX, p.clientY]; }, { passive: true });
  addEventListener('touchmove', t => {
    if (!from) return; const p = t.touches[0], x = p.clientX - from[0], y = p.clientY - from[1];
    // 往上、偏左右、兩指縮放，或頁面已經捲動，就是別的動作
    if (t.touches.length > 1 || scrollY > 0 || !d && (y < 0 || Math.abs(x) > y && Math.abs(x) > 6)) return shut();
    d = Math.max(0, Math.min(MAX, (y - 10) * .5)); if (!d) return; clearTimeout(off); e.hidden = false; e.classList.remove('run'); at(d); say(d >= FAR ? '放開就更新' : '往下拉更新');
  }, { passive: true });
  const end = async t => {
    if (!from) return; from = null; if (t.type === 'touchcancel' || d < FAR) return shut(); d = 0; run = true; e.classList.add('run'); at(FAR); say('更新中…');
    let word = '讀不到，請稍後再試'; try { word = await go(); } catch (x) { console.warn('下拉更新失敗：', x.message); } run = false; if (!word) return; e.classList.remove('run'); e.classList.add('done'); say(word); off = setTimeout(() => { e.classList.remove('done'); shut(); }, 2200);
  };
  addEventListener('touchend', end, { passive: true }); addEventListener('touchcancel', end, { passive: true });
}
