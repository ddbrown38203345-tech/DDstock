// 找「用了沒宣告的名字」「重複的鍵」這類單元測試抓不到的錯。用法：npm run lint（第一次會從 npm 下載 ESLint，不會裝進專案）
// 新用到瀏覽器或 Node 內建的名字時，加進下面的清單
const BROWSER = 'AbortController Blob CompressionStream CustomEvent DecompressionStream Event IntersectionObserver MutationObserver NodeFilter Notification Request ResizeObserver Response WebSocket addEventListener atob btoa caches crypto dispatchEvent document File getSelection getComputedStyle history indexedDB innerHeight innerWidth localStorage location matchMedia navigator removeEventListener requestAnimationFrame scrollTo scrollY self sessionStorage window';
const BOTH = 'AbortSignal Buffer TextDecoder TextEncoder URL URLSearchParams clearInterval clearTimeout console fetch process queueMicrotask setInterval setTimeout structuredClone';
export default [
  { ignores: ['web/vendor/', 'web/data*/', 'cache/', 'dist/', 'site/', 'shots/'] },
  {
    files: ['**/*.js', '**/*.mjs'], languageOptions: { ecmaVersion: 2025, sourceType: 'module', globals: Object.fromEntries(`${BROWSER} ${BOTH}`.split(' ').map(k => [k, 'readonly'])) },
    rules: { 'no-undef': 'error', 'no-dupe-keys': 'error', 'no-const-assign': 'error', 'no-redeclare': 'error', 'no-dupe-args': 'error', 'no-unreachable': 'error', 'no-use-before-define': ['error', { functions: false, classes: false, variables: false }], 'no-self-assign': 'error', 'no-unsafe-negation': 'error', 'no-dupe-else-if': 'error' },
  },
];
