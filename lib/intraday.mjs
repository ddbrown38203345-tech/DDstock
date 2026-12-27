// 當天每 5 分鐘的走勢：Yahoo 一次可以查 20 檔。官方說明寫台股慢 20 分鐘：https://help.yahoo.com/kb/SLN2310.html
import { getJSON } from './http.mjs';
import { parseDay } from '../web/core/day.js';

const YAHOO = process.env.YAHOO_URL || 'https://query1.finance.yahoo.com', EACH = 20;
// list：[[代號, Yahoo 的代號], …]。某一批失敗就跳過，下次再補；全部失敗才算錯
export async function dayOfAll(list, { get = getJSON, stop = () => false } = {}) {
  const q = {}; let bad = null, miss = 0;
  for (let i = 0; i < list.length && !stop(); i += EACH) {
    try { Object.assign(q, parseDay(await get(`${YAHOO}/v7/finance/spark?symbols=${list.slice(i, i + EACH).map(x => encodeURIComponent(x[1])).join(',')}&range=1d&interval=5m`, { tries: 2, timeout: 20000 }))); miss = 0; }
    catch (e) { if (/404/.test(e.message)) continue; bad = e; if (++miss >= 4) break; } // 一批都查不到時 Yahoo 回 404；連續四批失敗就先停，不要一直撞
  }
  if (!Object.keys(q).length && bad) throw bad; return q;
}
export const symOf = (id, otc) => /^\d/.test(id) ? `${id}.${otc ? 'TWO' : 'TW'}` : id;
