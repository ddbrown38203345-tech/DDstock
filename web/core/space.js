// 同一台裝置，每個 Gmail 各有一份紀錄。這裡只決定「現在該讀哪一份」：瀏覽器裡的紀錄用字首分開，look.js 也照同一套規則
// SHARED：不屬於任何一個 Gmail、整台共用的項目（登入憑證、登入過哪些 Gmail、現在看哪一個、小精靈帶過哪些路）
export const SHARED = new Set(['auth', 'oauth', 'cloud', 'accts', 'space', 'owner', 'in', 'tips']);
export const mailOf = s => String(s?.email || '').trim().toLowerCase();
// space：現在是哪一個 Gmail；owner：這台最早那一份（還沒登入時就記的）歸哪一個 Gmail。第一個登入的接手原本的紀錄，後來的都從空白開始
// 用「|」收尾：信箱裡不會有這個字，a@example.com 才不會讀到 a@example.com.tw 的
export function prefix(space, owner) { const me = mailOf(space), base = String(owner || ''); return me ? me === base ? 'dd.' : `dd~${me}|` : base ? 'dd~|' : 'dd.'; }
