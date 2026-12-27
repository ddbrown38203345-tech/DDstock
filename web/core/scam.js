// 165 只公開網域。輸入在裝置比對，不連到輸入的網址，也不把整個網址交給查詢服務。
const clean = input => typeof input === 'string' && input.length <= 4096 ?
  input.trim().normalize('NFKC').replace(/[。｡]/g, '.').toLowerCase() : '';
const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
// 不能把「www.com.tw」縮成「com.tw」後把所有台灣公司都算進去。
const shared = /^(?:(?:com|net|org|edu|gov|mil|idv|game|ebiz|club|商業|組織|網路)\.tw|(?:co|com|org|net|gov|ac|edu)\.[a-z]{2})$/;
export const isDomain = s => typeof s === 'string' && s.length <= 253 && domain.test(s) && !shared.test(s);

export function hostOf(input) {
  const value = clean(input);
  if (!value || /[\u0000-\u001f\\]/.test(value)) return '';
  try {
    const u = new URL(/^https?:\/\//.test(value) ? value : 'https://' + value.replace(/^\/\//, ''));
    const host = u.hostname.replace(/\.$/, ''), root = host.replace(/^www\./, '');
    return isDomain(root) ? root : isDomain(host) ? host : '';
  } catch { return ''; }
}

// 先核對完整網域和每一層上層網域。近似字形另外提示，不能誤稱另一個站已被警政署列入。
const look = s => s.replace(/[0οо]/gu, 'o').replace(/[μм]/gu, 'm').replace(/[аα]/gu, 'a')
  .replace(/[еε]/gu, 'e').replace(/[рρ]/gu, 'p').replace(/[с]/gu, 'c').replace(/[і1]/gu, 'l');
const cache = new WeakMap();
function lookup(data) {
  if (cache.has(data)) return cache.get(data);
  const { domains, idn } = data;
  if (!domains.every(isDomain)) return null;
  const index = { exact: new Set(domains), near: new Set(domains.map(look)) };
  // 文字寫法必須對得回原名單，也只能用來提醒近似。
  if (Array.isArray(idn)) for (const alias of idn) {
    if (!index.exact.has(hostOf(alias))) continue;
    const key = hostOf(look(clean(alias)));
    if (key) index.near.add(key);
  }
  cache.set(data, index); return index;
}
function listed(host, set) {
  while (host.includes('.')) {
    if (set.has(host)) return true;
    host = host.slice(host.indexOf('.') + 1);
  }
  return false;
}

export function matchSite(input, data) {
  const text = clean(input), host = hostOf(text);
  const name = !host && /^[\p{L}\p{N}][\p{L}\p{N} -]{0,62}$/u.test(text);
  if (!host && !name) return { kind: 'invalid' };
  if (!Array.isArray(data?.domains) || !data.domains.length) return { kind: 'unavailable' };
  const index = lookup(data);
  if (!index) return { kind: 'unavailable' };
  const { exact, near } = index;
  if (name) {
    // 這份資料沒有品牌名。只比對一整節，不用一兩個字就判為同一家。
    const label = hostOf(text + '.invalid').split('.')[0];
    const close = hostOf(look(text) + '.invalid').split('.')[0];
    const part = (set, key) => {
      if (key) for (const d of set) if (d.startsWith(key + '.') || d.includes('.' + key + '.')) return true;
      return false;
    };
    return { kind: part(exact, label) ? 'name' : part(near, close) ? 'similar' : 'noName' };
  }
  if (listed(host, exact)) return { kind: 'listed' };
  // 把使用者輸入的形似字換成 ASCII 再取網域，處理瀏覽器先轉成 punycode 的情況。
  const alias = hostOf(look(text));
  if (listed(look(host), near) || (alias && listed(look(alias), near))) return { kind: 'similar' };
  return { kind: 'miss' };
}

const messages = {
  listed: '在名單上。這個網域或它的上層網域已列入，請停止操作，不要匯款。',
  similar: '近似拼字的網域在名單上。請先停下，用完整網址逐字核對。',
  name: '名稱相符的網域在名單上。名稱可能相同，請貼完整網址核對。',
  noName: '查不到相符的名稱。165 只公布網域，無法用品牌名確認，請貼完整網址。',
  miss: '不在名單上。名單有時間差，新網站或改名的網站可能還沒列入。',
  invalid: '請輸入網站名稱或正確的網頁網址，例如 morepay.invalid。',
  unavailable: '這次查不到名單，無法判斷。請直接撥 165 查證。',
};
export const guidance = '「不在名單上」不等於安全。可撥 165 查證。到金管會證期局網站查合法券商和投顧名單，再用名單上的電話核實網址。';
export const resultText = r => (messages[r?.kind] || messages.unavailable) + ' ' + guidance;

export function exampleScam(today) {
  return { demo: true, asOf: today.slice(0, 7), checked: today, stale: false, domains: ['bonusclub.invalid', 'morepay.invalid', 'vip.trade.invalid'] };
}
