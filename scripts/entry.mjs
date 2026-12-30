// 產生「我的入口」：從這條連結打開的裝置就認得是使用者本人，註冊、登入都不用密碼。只在自己的電腦或對話裡執行
// 用法：node scripts/entry.mjs https://你的網址/   公開的那一半寫進 firebase/entry.json；連結只印在畫面上，不存檔
// 每執行一次就換一組，舊連結在下一次發布後作廢。連結等於鑰匙，不可以寫進檔案、提交訊息或執行紀錄
import { writeFileSync } from 'node:fs';
import { entryLink, makeEntry } from '../web/core/lock.js';

const home = process.argv[2] || ''; if (process.env.GITHUB_ACTIONS) { console.log('執行紀錄是公開的，不能在 GitHub 上產生'); process.exit(1); }
if (!/^https:\/\/[^#?]+\/$/.test(home)) { console.log('請給網站的網址，結尾要有 /'); process.exit(1); }
const { pub, secret } = await makeEntry(); writeFileSync('firebase/entry.json', JSON.stringify({ pub }) + '\n'); console.log(entryLink(home, secret));
