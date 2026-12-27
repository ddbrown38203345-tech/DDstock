// 持股健檢的完整算法。速報和持股頁用同一份，兩邊的件數才會一樣。
// 要讀每一檔的 K 線，所以速報先畫出不用等的部分，算好之後再補上
import { loadK, know } from './util.js';
import { mine, holdings } from './book.js';
import { health, alike } from './core/health.js';
import { kin } from './core/co.js';
import { adjust } from './core/kbars.js';
import { beta } from './core/risk.js';
import { daily } from './core/vs.js';

// 回傳 { H 持股, C 健檢結果, B 每一檔和大盤的連動, avg 平均連動, hurt 大盤跌多少時會賠多少 }
export async function checkup(by, { themes = [], light = {} } = {}) {
  const [H, ix, T] = await Promise.all([holdings(by, { deep: true, themes }), loadK('IX_TWII').catch(() => null), know('tags').catch(() => null)]), R = H.rows, at = Object.fromEntries(H.hold.map((h, i) => [h.id, H.K[i] ? adjust(H.K[i].bars, H.K[i].factor) : null]));
  // 走勢相似度用近 120 個交易日、大盤連動用近 250 個交易日，都是還原價
  const S = R.filter(r => !r.us && at[r.id]?.length > 130), ser = daily(S.map(r => at[r.id])), like = ser.length > 1 ? alike(ser, S.map(r => r.value)) : null; if (like?.best?.r > 0.5) like.pair = `${S[like.best.i].name}和${S[like.best.j].name}`;
  if (like?.part) { const all = S.reduce((s, r) => s + r.value, 0), i = like.part.indexOf(Math.max(...like.part)), w = S[i].value / all; if (like.part[i] > w + 0.1) like.top = { name: S[i].name, part: like.part[i] * 100, w: w * 100 }; } // 一檔帶來的起伏明顯超過它占的錢，才特別講
  const total = R.reduce((s, r) => s + r.value, 0), B = ix && R.length ? R.map(r => at[r.id] && !r.us ? beta(at[r.id], ix.bars) ?? 1 : 1) : null, avg = B ? R.reduce((s, r, i) => s + r.value * B[i], 0) / (total || 1) : null, hurt = d => R.reduce((s, r, i) => s + r.value * Math.max(-1, B[i] * d), 0);
  return { H, B, avg, hurt, C: health({ rows: R, capital: mine.cap(), rules: mine.rules(), light, like, crash: B ? hurt(-0.1) : null, kin: T ? kin(R, T) : [] }) };
}
