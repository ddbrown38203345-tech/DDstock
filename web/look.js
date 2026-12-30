// 外觀：在第一次畫出來之前就套用，避免先黑一下再變白。這支是一般的 <script>（不是模組），util.js 也呼叫它，規則只寫一次
self.ddLook = function (s) {
  var d = document.documentElement, day = matchMedia('(prefers-color-scheme: light)'), light = s.theme === 'light' || s.theme === 'auto' && day.matches, was = d.dataset.theme, bar = document.querySelector('meta[name="theme-color"]');
  d.dataset.theme = light ? 'light' : 'dark'; d.dataset.color = s.color === 'us' || s.color === 'cb' ? s.color : 'tw'; d.dataset.mode = s.mode === 'easy' ? 'easy' : 'pro';
  // 小和超大只差在字級，版面分別沿用標準和特大的規則
  d.dataset.size = s.size === 'l' ? 'l' : s.size === 'xl' || s.size === 'xx' ? 'xl' : 'm'; d.dataset.fs = s.size || 'm'; d.toggleAttribute('data-veil', s.veil === '1'); d.toggleAttribute('data-tight', s.tight === '1'); d.dataset.pal = s.pal === 'off' || s.pal === 'still' ? s.pal : 'on';
  if (bar) bar.content = light ? '#f4f4f6' : '#131313';
  // 手機在白天、晚上自動切換時，圖表也要跟著換色
  if (!self.ddLook.last) day.addEventListener('change', function () { self.ddLook(self.ddLook.last); });
  self.ddLook.last = s; if (was && was !== d.dataset.theme) dispatchEvent(new Event('dd:look'));
};
// 現在該讀哪一份紀錄，和 core/space.js 相同，測試會核對
self.ddSpace = function () {
  function read(k) { try { return JSON.parse(localStorage.getItem('dd.' + k)); } catch (e) { return null; } }
  if (/[?&]tour\b/.test(location.search)) return 'ddv.'; var s = read('space'), me = String(s && s.email || '').trim().toLowerCase(), base = String(read('owner') || ''); return me ? me === base ? 'dd.' : 'dd~' + me + '|' : base ? 'dd~|' : 'dd.';
};
(function () { var s = {}; try { s = JSON.parse((/[?&]tour\b/.test(location.search) ? sessionStorage : localStorage).getItem(self.ddSpace() + 'set')) || {}; } catch (e) { /* 讀不到就用預設值 */ } self.ddLook(s); })();
// 首頁要用的兩個資料檔先開始下載。上鎖的網站，只有進得來的裝置才先抓（dd.in 由 lock.js 記著），還在門口的人不抓。訪客：有鑰匙的抓真的，沒有的抓示意資料
(function () {
  var tour = /[?&]tour\b/.test(location.search), lock = document.querySelector('meta[name="dd-lock"]'), known = ''; try { known = localStorage.getItem('dd.in'); } catch (e) { /* 不給存的瀏覽器就不先抓 */ } if (lock && !tour && known !== '1') return;
  ['market', 'stocks'].forEach(function (f) { var l = document.createElement('link'); l.rel = 'preload'; l.as = 'fetch'; l.crossOrigin = 'anonymous'; l.href = (lock && tour && !known ? 'tour/' : 'data/') + f + '.json'; document.head.appendChild(l); });
})();
