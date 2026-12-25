// 共用：格式化、資料讀取、本機儲存
export const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const n = (v, d = 0) => v == null || !Number.isFinite(+v) ? '—' : (+v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
export const px = v => v == null ? '—' : n(v, v >= 1000 ? 0 : v >= 100 ? 1 : 2);
export const pc = (v, d = 1) => v == null || !Number.isFinite(+v) ? '—' : `${v > 0 ? '+' : ''}${(+v).toFixed(d)}%`;
export const cls = v => v > 0 ? 'up' : v < 0 ? 'dn' : '';
export const delta = (v, d = 2) => v == null ? '—' : `<span class="num ${cls(v)}">${v > 0 ? '▲' : v < 0 ? '▼' : ''} ${Math.abs(v).toFixed(d)}%</span>`;
export const money = (v, d = 1) => v == null ? '—' : `<span class="num ${cls(v)}">${v > 0 ? '+' : ''}${n(v, d)}</span>`;
export const ACT = { buy: '可分批', hold: '續抱／等回檔', watch: '觀察', avoid: '避開' };
export const act = a => a ? `<span class="tag ${esc(a)}">${ACT[a]}</span>` : '';
export const go = id => /^\d/.test(id) ? `#s-${id}` : `#s-us-${id}`;

const memo = {};
// 快照版（npm run snapshot）把個股資料合併成少數幾包，頁面上的 dd-pack 記錄包數
export const PACK = +(document.querySelector('meta[name="dd-pack"]')?.content || 0);
const get = f => memo[f] ??= fetch(`data/${f}.json`).then(r => { if (!r.ok) throw new Error(`讀不到 ${f}`); return r.json(); }).catch(e => { delete memo[f]; throw e; });
const packOf = id => [...id].reduce((s, c) => s + c.charCodeAt(0), 0) % PACK;
export const load = name => memo['=' + name] ??= (PACK && name.startsWith('s/') ? get(`pack-${packOf(name.slice(2))}`).then(p => { const d = p[name.slice(2)]; if (!d) throw new Error(`讀不到 ${name}`); return d; }) : get(name)).catch(e => { delete memo['=' + name]; throw e; });
export const store = { get(k, d) { try { return JSON.parse(localStorage.getItem('dd.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('dd.' + k, JSON.stringify(v)); return true; } catch { return false; } } };
let timer; export function toast(t) { $('#toast')?.remove(); clearTimeout(timer); const e = document.createElement('div'); e.id = 'toast'; e.role = 'status'; e.textContent = t; document.body.append(e); timer = setTimeout(() => e.remove(), 2600); }
export async function copy(t) { try { await navigator.clipboard.writeText(t); toast('已複製，貼到任何 AI 聊天視窗就能用'); } catch { toast('瀏覽器不允許複製，請長按文字自行選取'); } }
// 盤中即時報價：只有用 npm start 在自己電腦執行時才有
let live = null; export const canLive = () => live ??= /^(localhost|127\.|192\.168\.|10\.)/.test(location.hostname) ? fetch('api/ping').then(r => r.ok).catch(() => false) : Promise.resolve(false);
export async function quotes(ids) { if (!ids.length || !await canLive()) return {}; try { const r = await fetch('api/live?ids=' + ids.join(',')); return r.ok ? Object.fromEntries((await r.json()).map(q => [q.id, q])) : {}; } catch { return {}; } }
