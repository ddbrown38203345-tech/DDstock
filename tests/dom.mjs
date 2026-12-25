// 讓只在瀏覽器裡跑的模組也能在 Node 裡測試：只給它們載入時會碰到的東西，沒有真的畫面
const none = () => {};
globalThis.document ??= { querySelector: () => null, querySelectorAll: () => [], addEventListener: none, createElement: () => ({ setAttribute: none, append: none, remove: none, style: {} }), documentElement: { dataset: {}, style: {} }, body: { append: none } };
globalThis.addEventListener ??= none; globalThis.matchMedia ??= () => ({ matches: false, addEventListener: none }); globalThis.location ??= { hash: '', protocol: 'http:', hostname: 'localhost', href: 'http://localhost/' }; globalThis.innerWidth ??= 1200;
