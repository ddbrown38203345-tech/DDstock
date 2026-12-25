// 把目前的網頁和資料打包成檔案數很少的靜態快照（dist/），方便放到有檔案數限制的地方。用法：先 npm run data，再 npm run snapshot
import { cp, mkdir, readFile, readdir, rm, writeFile } from 'node:fs/promises';
const N = 24, OUT = 'dist', packs = Array.from({ length: N }, () => ({}));
await rm(OUT, { recursive: true, force: true }); await mkdir(`${OUT}/data`, { recursive: true });
for (const f of await readdir('web')) if (!['data', 'sw.js', 'manifest.webmanifest'].includes(f)) await cp(`web/${f}`, `${OUT}/${f}`, { recursive: true });
for (const f of await readdir('web/data')) if (f.endsWith('.json')) await cp(`web/data/${f}`, `${OUT}/data/${f}`);
for (const f of await readdir('web/data/s')) { const id = f.slice(0, -5); packs[[...id].reduce((s, c) => s + c.charCodeAt(0), 0) % N][id] = JSON.parse(await readFile(`web/data/s/${f}`, 'utf8')); }
for (const [i, p] of packs.entries()) await writeFile(`${OUT}/data/pack-${i}.json`, '{\n' + Object.entries(p).map(([k, v]) => `${JSON.stringify(k)}:${JSON.stringify(v)}`).join(',\n') + '\n}\n');
const html = await readFile('web/index.html', 'utf8'); await writeFile(`${OUT}/index.html`, html.replace(/<link rel="manifest"[^>]*>\n/, '').replace('</title>', `</title>\n<meta name="dd-pack" content="${N}">`));
console.log(`快照完成：${OUT}/，個股 ${packs.reduce((s, p) => s + Object.keys(p).length, 0)} 檔，合併成 ${N} 包`);
