// 地雷警示：官方公布的「公司出過事」紀錄。和交易所的注意、處置不同，那是股價異常，這裡是公司本身的問題。純函式。
// 一筆紀錄：{ k 種類, d 日期, t 說明, n 董監持股連續不足幾個月 }

// [標籤, 標題, 這代表什麼]
export const TRAP = {
  fine: ['被金管會罰', '被金管會裁罰過', '罰的多半是財報、內部控制或該公告沒公告。金額通常不大，要看的是公司老不老實。'],
  own: ['經營權換人', '經營權換人', '以前的成績是前一批人做的，新的團隊還沒有成績可以看。先等一兩季的財報再評估。'],
  dir: ['董監持股不足', '董監事持股太少，不符合規定', '老闆自己持股少，公司好壞和他的利害關係就比較小。'],
  biz: ['本業大改', '本業大幅改變', '以前的財報和本益比，不能拿來估計以後。'],
  late: ['被罰違約金', '被交易所或櫃買中心罰過違約金', '多半是重要消息晚公布或漏公布，代表你可能比別人晚知道。'],
};
const ORDER = Object.keys(TRAP), KEEP = 365, days = (a, b) => (Date.parse(b) - Date.parse(a)) / 864e5;
// 還要不要提醒：董監持股看最新名單，其他的看最近一年
export const recent = (list, asOf) => (list || []).filter(x => TRAP[x.k] && (x.k === 'dir' || x.d && (!asOf || days(x.d, asOf) <= KEEP))).sort((a, b) => ORDER.indexOf(a.k) - ORDER.indexOf(b.k) || (a.d < b.d ? 1 : -1));
export const kinds = (list, asOf) => [...new Set(recent(list, asOf).map(x => x.k))];
const day = d => (d || '').replaceAll('-', '/'), cut = (t, n) => { const c = [...(t || '')]; return c.length > n ? c.slice(0, n).join('') + '…' : c.join(''); };
// 一種只講一次：最近的那一筆寫清楚，其他的只說幾次
export function trapWarn(list, asOf) {
  const L = recent(list, asOf); return kinds(list, asOf).map(k => { const l = L.filter(x => x.k === k), x = l[0], [, title, why] = TRAP[k], many = l.length > 1 ? `最近一年 ${l.length} 次。` : ''; return [k === 'fine' || k === 'own' || x.n >= 6 ? 'serious' : 'warning', k === 'dir' && x.n >= 3 ? `${title}，已經連續${x.n > 12 ? '超過 12' : ` ${x.n}`} 個月` : title, `${many}${k === 'dir' ? `${day(x.d)} 公布的名單${asOf && days(x.d, asOf) > 60 ? '（官方還沒有更新的）' : ''}：` : `${day(x.d)}：`}${cut(x.t, 70)}${/[。；！…]$/.test(cut(x.t, 70)) ? '' : '。'}${why}`]; });
}
// 每次抓到的名單併進以前的：官方的名單會換年度，舊的要自己留著。董監持股是現況，不累積
export function mergeTraps(old, now, asOf) {
  const m = {}, key = x => `${x.k}|${x.d}|${(x.t || '').slice(0, 40)}`, put = (id, x) => { const l = m[id] ??= []; if (!l.some(y => key(y) === key(x))) l.push(x); };
  for (const [id, l] of Object.entries(now || {})) for (const x of l) put(id, x); for (const [id, l] of Object.entries(old || {})) for (const x of l) if (x.k !== 'dir' && x.d && days(x.d, asOf) <= KEEP) put(id, x); return m;
}
