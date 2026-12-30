// 上鎖的資料：先壓縮，再用密碼換來的金鑰加密（AES-256-GCM）。瀏覽器和打包程式（scripts/lock.mjs）共用
// 加密後的檔案誰都下載得到，擋住別人的只有鑰匙，所以密碼要夠長，換成金鑰時也故意算很多次
export const ROUNDS = 600000;
const HEAD = [68, 68, 76, 49], enc = new TextEncoder(); // 檔案開頭的記號 DDL1
const through = async (b, s) => new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(s)).arrayBuffer());
export const toB64 = b => btoa(String.fromCharCode(...b)), fromB64 = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));

const clean = s => String(s ?? '').normalize('NFKC').trim();
// 密碼哪裡不行；可以用就回傳空字串
export const weak = s => { const p = clean(s); return [...p].length < 12 ? '太短，至少要 12 個字' : /[^\x20-\x7e]/.test(p) ? '只能用英文、數字和符號，因為密碼欄通常打不出中文' : /^[\d\s-]+$/.test(p) ? '不能只有數字，太容易猜' : new Set(p).size < 6 ? '重複的字太多，太容易猜' : ''; };
// 金鑰的內容（32 個位元組）。只有要把「看盤的鑰匙」放上雲端時才需要，平常用下面的 keyOf，拿到的金鑰讀不出內容
export async function bitsOf(password, salt, rounds = ROUNDS) {
  const raw = await crypto.subtle.importKey('raw', enc.encode(clean(password)), 'PBKDF2', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, raw, 256));
}
export const toKey = bits => crypto.subtle.importKey('raw', bits, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
export const keyOf = async (password, salt, rounds) => toKey(await bitsOf(password, salt, rounds));
// 同一個密碼有兩把鑰匙：一把打開看盤資料，會放上自己的雲端；另一把鎖手機推播的設定（裡面有停損和持股），用不同的鹽算，拿到第一把的人推不出來
export const ownSalt = async salt => new Uint8Array(await crypto.subtle.digest('SHA-256', new Uint8Array([...enc.encode('ddstock-own:'), ...salt]))).slice(0, 16);
// name：檔名也一起核對，檔案被調換或改過都打不開
export async function seal(key, text, name) {
  const iv = crypto.getRandomValues(new Uint8Array(12)), body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: enc.encode(name) }, key, await through(enc.encode(text), new CompressionStream('gzip'))));
  const out = new Uint8Array(16 + body.length); out.set(HEAD); out.set(iv, 4); out.set(body, 16); return out;
}
export const sealed = b => b.length > 32 && HEAD.every((v, i) => b[i] === v);
export async function unseal(key, bytes, name) {
  const b = new Uint8Array(bytes); if (!sealed(b)) throw new Error('不是上鎖的檔案'); let plain;
  try { plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b.subarray(4, 16), additionalData: enc.encode(name) }, key, b.subarray(16)); } catch { throw new Error('密碼不對'); }
  return new TextDecoder().decode(await through(plain, new DecompressionStream('gzip')));
}

// 寫在 index.html 的鎖頭：鹽、次數，和一小段用來核對密碼的內容
export const makeLock = async (key, salt, rounds = ROUNDS) => [toB64(salt), rounds, toB64(await seal(key, 'ok', 'lock'))].join(':');
export function readLock(s) { const [salt, rounds, check] = (s || '').split(':'); return check ? { salt: fromB64(salt), rounds: +rounds, check: fromB64(check) } : null; }
export const fits = async (key, lock) => { try { return await unseal(key, lock.check, 'lock') === 'ok'; } catch { return false; } };
// 專用連結：把打開看盤資料的鑰匙放在網址 # 後面。inLink 從整條連結或 location.hash 找出鑰匙，不是就回傳空字串
export const linkOf = (home, text) => `${home}#k=${text.replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')}`;
const tail = k => s => { const m = new RegExp(`#${k}=([\\w-]{43})(?![\\w-])`).exec(s || ''); return m ? m[1] : ''; }, inK = tail('k');
export const inLink = s => { const m = inK(s); return m && m.replaceAll('-', '+').replaceAll('_', '/') + '='; };

// 我的入口：另一種連結，# 後面是一把私鑰（P-256）。專案和網站裡只有公開的那一半，打包時用它把看盤的鑰匙包起來，只有這條連結拆得開
// 和專用連結不同：不必先進得來才拿得到，換網站密碼之後也還能用。要作廢就換一組（scripts/entry.mjs）
export const inEntry = tail('f'), entryLink = (home, secret) => `${home}#f=${secret}`, isLink = s => !!(inLink(s) || inEntry(s));
const EC = { name: 'ECDH', namedCurve: 'P-256' }, jwk = (pub, d) => { const [x, y] = pub.split('.'); return { kty: 'EC', crv: 'P-256', x, y, ...d && { d } }; };
export const makeEntry = async () => { const k = await crypto.subtle.generateKey(EC, true, ['deriveBits']), { x, y, d } = await crypto.subtle.exportKey('jwk', k.privateKey); return { pub: `${x}.${y}`, secret: d }; };
// 兩邊各拿對方公開的那一半，算出同一把金鑰
async function meet(pub, mine, secret) {
  const a = await crypto.subtle.importKey('jwk', jwk(mine, secret), EC, false, ['deriveBits']), b = await crypto.subtle.importKey('jwk', jwk(pub), EC, false, []), bits = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: b }, a, 256));
  return toKey(await crypto.subtle.digest('SHA-256', new Uint8Array([...enc.encode('ddstock-entry:'), ...bits])));
}
// 包起來的樣子：入口公開的那一半:這次臨時用的公開那一半:上了鎖的內容
export async function wrap(pub, text) { const once = await makeEntry(); return [pub, once.pub, toB64(await seal(await meet(pub, once.pub, once.secret), text, 'entry'))].join(':'); }
// 拆不開（連結作廢、打錯）就回傳空字串
export async function unwrap(secret, s) { try { const [pub, once, box] = s.split(':'); return await unseal(await meet(once, pub, secret), fromB64(box), 'entry'); } catch { return ''; } }
