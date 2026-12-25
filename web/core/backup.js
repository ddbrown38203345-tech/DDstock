// 備份與還原：只收認得的欄位，並逐項檢查格式，避免壞掉或惡意的備份檔弄壞畫面。
export const ID = /^[\w.^=-]{1,12}$/;
const num = v => Number.isFinite(+v) && +v > 0, str = (v, n) => String(v ?? '').slice(0, n), isObj = v => v && typeof v === 'object' && !Array.isArray(v), day = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '');
const flat = (v, depth = 0) => typeof v === 'number' ? (Number.isFinite(v) ? v : 0) : typeof v === 'boolean' ? v : typeof v === 'string' ? (/^[\w.\- ]{0,40}$/.test(v) ? v : '') : Array.isArray(v) && depth < 2 ? v.slice(0, 60).map(x => flat(x, depth + 1)) : isObj(v) && depth < 2 ? Object.fromEntries(Object.entries(v).slice(0, 40).filter(([k]) => /^[\w.]{1,20}$/.test(k)).map(([k, x]) => [k, flat(x, depth + 1)])) : null;
const point = p => isObj(p) && day(p.d) && num(p.p) ? { d: p.d, p: +p.p } : null;
const ink = a => Array.isArray(a) ? a.slice(0, 40).map(s => { const p = point(s?.a), q = s?.t === 'h' ? undefined : point(s?.b); return ['h', 'l', 'f'].includes(s?.t) && p && q !== null ? { id: str(s.id, 20).replace(/\W/g, '') || 'x', t: s.t, a: p, ...(q ? { b: q } : {}) } : null; }).filter(Boolean) : [];
const ids = a => Array.isArray(a) ? [...new Set(a.map(String).filter(x => ID.test(x)))].slice(0, 300) : [];

const RULES = {
  wls: v => { const g = Array.isArray(v?.g) ? v.g.slice(0, 12).map(x => ({ n: str(x?.n, 12) || '自選', ids: ids(x?.ids) })) : []; return g.length ? { cur: Math.min(Math.max(0, Math.floor(+v.cur) || 0), g.length - 1), g } : null; },
  wl: v => ids(v), pos: v => Array.isArray(v) ? v.slice(0, 200).filter(p => ID.test(p?.id || '') && num(p.shares) && num(p.cost)).map(p => ({ id: p.id, shares: +p.shares, cost: +p.cost, stop: num(p.stop) ? +p.stop : null })) : null,
  al: v => Array.isArray(v) ? v.slice(0, 100).filter(a => ID.test(a?.id || '') && ['up', 'dn'].includes(a.op) && num(a.p)).map(a => ({ id: a.id, op: a.op, p: +a.p, at: day(a.at) ? a.at : '' })) : null,
  cap: v => num(v) ? +v : 0, hi: v => v ? 1 : 0, calc: v => isObj(v) ? { id: ID.test(v.id || '') ? v.id : '', name: str(v.name, 20), entry: +v.entry || '', stop: +v.stop || '', risk: +v.risk || 1, max: +v.max || 20 } : null,
  set: flat, pick2: flat, watch: flat, replay: v => isObj(v) ? { id: ID.test(v.id || '') ? v.id : '', date: day(v.date) ? v.date : '', price: num(v.price) ? +v.price : '' } : null,
};
const rule = k => Object.hasOwn(RULES, k) ? RULES[k] : (/^kc\.[a-z0-9]{1,10}$/.test(k) ? flat : /^ink\.[\w.^=-]{1,14}$/.test(k) ? ink : null);

export const canSave = k => !!rule(k);
export const makeBackup = (keys, get) => ({ app: 'ddstock', v: 1, at: new Date().toISOString(), data: Object.fromEntries(keys.filter(canSave).map(k => [k, get(k)])) });
// 回傳 { ok, data, count } 或 { ok: false, reason }
export function readBackup(text) {
  let o; try { o = JSON.parse(text); } catch { return { ok: false, reason: '這段文字不是完整的備份內容，請確認有全部複製到。' }; }
  if (o?.app !== 'ddstock' || !isObj(o.data)) return { ok: false, reason: '這不是本站產生的備份。' };
  const data = {}; for (const [k, v] of Object.entries(o.data)) { const f = rule(k), c = f ? f(v) : null; if (c != null) data[k] = c; }
  return { ok: true, at: str(o.at, 10), data, pos: data.pos?.length || 0, watch: data.wls ? data.wls.g.reduce((s, g) => s + g.ids.length, 0) : data.wl?.length || 0, alarms: data.al?.length || 0 };
}
