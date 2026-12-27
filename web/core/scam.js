// 165 只公開網域。輸入在裝置比對，不連到輸入的網址，也不把整個網址交給查詢服務。
// 大小寫交給 URL 處理。整段先轉小寫會把字尾的 Σ 轉成不同的網域。
const clean = input => typeof input === 'string' && input.length <= 4096 ?
  input.trim().normalize('NFKC').replace(/[。｡]/g, '.') : '';
const domain = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+(?:[a-z]{2,63}|xn--[a-z0-9-]{1,59})$/;
// 不能把「www.com.tw」縮成「com.tw」後把所有台灣公司都算進去。
const shared = /^(?:(?:com|net|org|edu|gov|mil|idv|game|ebiz|club|商業|組織|網路)\.tw|(?:co|com|org|net|gov|ac|edu)\.[a-z]{2})$/;
export const isDomain = s => typeof s === 'string' && s.length <= 253 && domain.test(s) && !shared.test(s);

export function hostOf(input) {
  const value = clean(input);
  if (!value || /[\u0000-\u001f\\]/.test(value)) return '';
  try {
    const u = new URL(/^https?:\/\//i.test(value) ? value : 'https://' + value.replace(/^\/\//, ''));
    const host = u.hostname.replace(/\.$/, ''), root = host.replace(/^www\./, '');
    return isDomain(root) ? root : isDomain(host) ? host : '';
  } catch { return ''; }
}

// 參照 Unicode 18.0.0 confusables.txt（UTS #39），只選常見的單字元對照。
// 網域解析時已轉小寫，兩側一起轉，例如 Κ → K 記為 κ → k。小寫另有明確對照時優先。
// 保留原有的 ε → e 提示。
// 只用於近似提醒，不合併英文 i 和 l、rn 和 m，也不刪重音。
const shapes = new Map(Object.entries({
  a: 'ɑαа', b: 'βв', c: 'ᴄс', d: 'ԁ', e: 'еҽε', f: 'ƒ', g: 'ɡ', h: 'һηн',
  i: 'ıɪɩιі', j: 'ȷϳј', k: 'κк', l: '1ӏ', m: 'μм', o: '0ᴏοσо', p: 'ρр', q: 'ԛ',
  r: 'г', s: 'ꜱѕ', t: 'τт', u: 'ᴜʋυ', v: 'ᴠνѵ', w: 'ᴡѡԝ', x: 'χх', y: 'ɣʏγуү', z: 'ᴢζ',
}).flatMap(([plain, variants]) => [...variants].map(ch => [ch, plain])));
const look = s => s.replace(/[01\P{ASCII}]/gu, ch => shapes.get(ch) ?? ch);

// RFC 3492 §6.1、§6.2。URL 只會回傳編碼後的主機名，逐節還原後才比字形。
// 每節至多 63 字元，超出 Unicode 或轉回去不符的編碼原樣保留。
function nearLabel(label) {
  if (!label.startsWith('xn--')) return look(label);
  if (label.length > 63) return label;
  const src = label.slice(4), split = src.lastIndexOf('-');
  const points = split < 0 ? [] : [...src.slice(0, split)].map(c => c.charCodeAt(0));
  let pos = split + 1, n = 128, i = 0, bias = 72;
  while (pos < src.length) {
    const old = i, size = points.length + 1;
    for (let k = 36, weight = 1; ; k += 36) {
      if (pos >= src.length) return label;
      const c = src.charCodeAt(pos++);
      const digit = c >= 97 && c <= 122 ? c - 97 : c >= 48 && c <= 57 ? c - 22 : 36;
      if (digit >= 36) return label;
      i += digit * weight;
      if (i >= (0x110000 - n) * size) return label;
      const threshold = Math.max(1, Math.min(26, k - bias));
      if (digit < threshold) break;
      weight *= 36 - threshold;
    }
    let delta = Math.floor((i - old) / (old ? 2 : 700));
    delta += Math.floor(delta / size);
    bias = 0;
    while (delta > 455) { delta = Math.floor(delta / 35); bias += 36; }
    bias += Math.floor(36 * delta / (delta + 38));
    n += Math.floor(i / size);
    if (n >= 0xd800 && n <= 0xdfff) return label;
    i %= size;
    points.splice(i++, 0, n);
  }
  const text = String.fromCodePoint(...points);
  return hostOf(text + '.invalid') === label + '.invalid' ? look(text) : label;
}
const nearHost = host => host.includes('xn--') ? host.split('.').map(nearLabel).join('.') : look(host);
const cache = new WeakMap();
function lookup(data) {
  if (cache.has(data)) return cache.get(data);
  const { domains } = data;
  if (!domains.every(isDomain)) return null;
  // 名單和輸入共用同一套還原方式，舊檔也能反向核對，不必另存外文拼法。
  const index = { exact: new Set(domains), near: new Set(domains.map(nearHost)) };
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
    const close = nearLabel(label);
    const part = (set, key) => {
      if (key) for (const d of set) if (d.startsWith(key + '.') || d.includes('.' + key + '.')) return true;
      return false;
    };
    return { kind: part(exact, label) ? 'name' : part(near, close) ? 'similar' : 'noName' };
  }
  if (listed(host, exact)) return { kind: 'listed' };
  // 只處理已取出的網域，埠號、路徑和查詢參數都不參與比對。
  if (listed(nearHost(host), near)) return { kind: 'similar' };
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
