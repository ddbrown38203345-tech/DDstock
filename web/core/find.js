// 找股票：代號、名稱、俗名、英文都認得。搜尋框和每一個「輸入代號」的格子共用同一套，結果才會一致。純函式。
// 臺＝台、全形＝半形、不分大小寫，去掉 .TW／.TWO
export const norm = s => String(s ?? '').normalize('NFKC').toUpperCase().replace(/臺/g, '台').replace(/\.(TW|TWO)\b/g, '').replace(/[、，,。]+/g, ' ').replace(/\s+/g, ' ').trim();
// 常見的俗名與英文名稱 → 代號（指數寫 i-代號，族群寫 t-代號）
const ALIAS = {
  2330: 'TSMC 台積 台灣積體電路 護國神山', 2317: 'FOXCONN HONHAI 鴻海精密', 2454: 'MEDIATEK MTK 發哥', 2303: 'UMC 聯華電子', 2308: 'DELTA 台達', 3711: 'ASE 日月光', 2382: 'QUANTA 廣達電腦', 2357: 'ASUS', 2353: 'ACER', 2376: 'GIGABYTE', 2377: 'MSI', 2498: 'HTC 宏達', 3231: 'WISTRON', 6669: 'WIWYNN', 2324: 'COMPAL', 2356: 'INVENTEC', 4938: 'PEGATRON', 3008: 'LARGAN', 6488: 'GLOBALWAFERS', 2344: 'WINBOND', 2408: 'NANYA', 2337: 'MACRONIX 旺宏電子', 2379: 'REALTEK', 3034: 'NOVATEK 聯詠科技', 2327: 'YAGEO', 2603: 'EVERGREEN 長榮海運', 2609: '陽明海運', 2615: '萬海航運', 2618: 'EVA 長榮航空', 2610: '華航', 2412: 'CHT 中華電信', 2002: '中國鋼鐵', 1301: '台灣塑膠 台塑化學', '0050': '台灣50 元大50 五零', '0056': '高股息', '006208': '富邦50',
  NVDA: 'NVIDIA 輝達 黃仁勳', TSLA: 'TESLA 特斯拉', AAPL: 'APPLE 蘋果', MSFT: 'MICROSOFT 微軟', GOOGL: 'GOOGLE GOOG 谷歌', AMZN: 'AMAZON 亞馬遜', META: 'FACEBOOK FB 臉書', AVGO: 'BROADCOM 博通', MU: 'MICRON 美光', INTC: 'INTEL 英特爾', TSM: 'TSMC 台積電ADR', ORCL: 'ORACLE 甲骨文', SMCI: 'SUPERMICRO', QCOM: 'QUALCOMM', MRVL: 'MARVELL', JPM: 'JPMORGAN 小摩', COST: 'COSTCO', KO: 'COCACOLA', V: 'VISA', LLY: 'LILLY', SPY: 'S&P500ETF', QQQ: 'NASDAQ100', SPCX: 'SPACEX 太空探索 馬斯克 星鏈 STARLINK', SNDK: 'SANDISK 晟碟', NBIS: 'NEBIUS', MSTR: 'MICROSTRATEGY STRATEGY 微策略 比特幣', AXTI: 'AXT', AAOI: 'APPLIED OPTOELECTRONICS 應用光電', RKLB: 'ROCKETLAB 火箭實驗室',
  AMAT: 'APPLIEDMATERIALS 應材', LRCX: 'LAMRESEARCH 柯林研發', KLAC: 'KLA', TXN: 'TEXASINSTRUMENTS', ADI: 'ANALOGDEVICES', MPWR: 'MONOLITHICPOWER MPS', ON: 'ONSEMI', TER: 'TERADYNE', GFS: 'GLOBALFOUNDRIES 格芯', ACMR: 'ACMRESEARCH', CSCO: 'CISCO', GLW: 'CORNING', WDC: 'WESTERNDIGITAL WD', STX: 'SEAGATE', CRM: 'SALESFORCE', NFLX: 'NETFLIX 網飛', ETN: 'EATON', VRT: 'VERTIV 維諦', GEV: 'GEVERNOVA 奇異', LMT: 'LOCKHEEDMARTIN 洛馬', RTX: 'RAYTHEON 雷神', BA: 'BOEING', GE: 'GEAEROSPACE 奇異', ISRG: 'INTUITIVESURGICAL 達文西', 'BRK-B': 'BERKSHIRE BRKB BRK.B 巴菲特', BAC: 'BANKOFAMERICA 美銀', GS: 'GOLDMANSACHS', MA: 'MASTERCARD', NVO: 'NOVONORDISK', JNJ: 'JOHNSON&JOHNSON', ABBV: 'ABBVIE', UNH: 'UNITEDHEALTH', WMT: 'WALMART', HD: 'HOMEDEPOT', PEP: 'PEPSICO', PG: 'P&G PROCTER&GAMBLE 寶潔', MCD: 'MCDONALDS', SBUX: 'STARBUCKS', NKE: 'NIKE', DIS: 'DISNEY', CAT: 'CATERPILLAR 卡特彼勒', XOM: 'EXXONMOBIL', CVX: 'CHEVRON', TLT: '美債', GLD: 'GOLD', DELL: 'DELL', ASML: '艾斯摩爾', AXTX: 'AXTI2X',
  'i-TWII': '大盤 加權 台股 台股大盤 加權指數 台指 台指期 台指期貨 期指 TAIEX TWSE', 'i-TPEX': '櫃買 上櫃 櫃檯 OTC TPEX 中小型股', 'i-SOX': '費半 費城半導體 SOX PHLX', 'i-IXIC': '那斯達克 納斯達克 納指 NASDAQ', 'i-SPX': '標普 標普500 史坦普 S&P500 S&P', 'i-DJI': '道瓊 道指 DOW 道瓊工業', 'i-VIX': 'VIX 恐慌 恐慌指數', 'i-N225': '日經 日股 NIKKEI', 'i-KS11': '韓股 韓國 KOSPI', 'i-TWD': '匯率 美元 台幣 美金 USD 新台幣', 'i-TNX': '美債 公債 殖利率 十年期 美債殖利率 10年期公債',
  't-mem': 'DRAM 記憶體族群', 't-fin': '金融股 金控股', 't-ship': '航運股 貨櫃', 't-abf': '載板', 't-optic': '矽光子 CPO', 't-cool': '水冷 液冷', 't-server': 'AI伺服器', 't-mil': '軍工 無人機', 't-grid': '重電', 't-icd': 'IC設計',
};
const words = Object.fromEntries(Object.entries(ALIAS).map(([k, v]) => [k, v.split(' ').map(norm)]));
// 一筆：{ id, name, amt 成交金額, kind: 'tw' | 'us' | 'index' | 'theme' | 'page' | 'rule', key 別名用的代號, more 其他關鍵字 }
const RANK = { tw: 5, us: 4, index: 3, theme: 2, rule: 1, page: 1 };
// 兩個詞有多像：依序相同的字占多少（0～1）
function like(a, b) { const A = [...a], B = [...b], d = Array(B.length + 1).fill(0); for (const x of A) { let p = 0; for (let j = 1; j <= B.length; j++) { const t = d[j]; d[j] = x === B[j - 1] ? p + 1 : Math.max(d[j], d[j - 1]); p = t; } } return 2 * d[B.length] / (A.length + B.length || 1); }

export function finder(list) {
  const L = list.map(x => ({ ...x, I: norm(x.id), N: norm(x.name), A: [...(words[x.key || x.id] || []), ...(x.more ? x.more.split(' ').map(norm) : [])] })), by = (a, b) => b[0] - a[0] || (RANK[b[1].kind] || 0) - (RANK[a[1].kind] || 0) || (b[1].amt || 0) - (a[1].amt || 0) || (a[1].I < b[1].I ? -1 : 1);
  // 完全相同最優先，其次開頭相同，再來是包含
  const one = (x, t) => x.I === t || x.N === t ? 100 : x.A.includes(t) ? 95 : x.N.startsWith(t) ? 70 : x.I.startsWith(t) ? 65 : t.length > 1 && x.A.some(a => a.startsWith(t)) ? 60 : x.N.includes(t) ? 50 : x.N.length > 1 && t.length > x.N.length && t.startsWith(x.N) ? 44 + Math.min(5, x.N.length) : 0;
  const score = (x, t) => { const s = one(x, t); if (!t.includes(' ')) return s; const p = t.split(' ').map(w => one(x, w)), low = Math.min(...p); return Math.max(s, low < 50 ? low : Math.max(...p)); }; // 「元大台灣50反1 00632R」整句也像 0050，所以每個詞都要再各比一次；有一個詞只是勉強像，就不能算找到
  return {
    // 回傳 { hits, near }：near 是完全找不到時，最接近的幾個
    search(q, { limit = 12, kinds = null } = {}) {
      const t = norm(q), P = kinds ? L.filter(x => kinds.includes(x.kind)) : L; if (!t) return { hits: [], near: [] };
      const hits = P.map(x => [score(x, t), x]).filter(x => x[0]).sort(by).slice(0, limit).map(x => x[1]); if (hits.length) return { hits, near: [] };
      const near = /^\d+$/.test(t) ? P.filter(x => t.length > 2 && x.I.startsWith(t.slice(0, 3))).sort((a, b) => (b.amt || 0) - (a.amt || 0)) : P.map(x => [Math.max(like(t, x.N), ...x.A.map(a => like(t, a) * 0.95)), x]).filter(x => x[0] >= 0.5).sort(by).map(x => x[1]); return { hits, near: near.slice(0, 3) };
    },
    // 輸入框：完全相同才直接採用；只有一個可能時也採用；其他回傳 null，由畫面列出最接近的讓使用者選
    pick(q) {
      const t = norm(q); if (!t) return null; const S = L.filter(x => x.kind === 'tw' || x.kind === 'us'), r = S.map(x => [score(x, t), x]).filter(x => x[0]).sort(by), w = t.split(' ');
      if (!r.length || !(r[0][0] >= 95 || r.length === 1 && r[0][0] >= 45 || r[0][0] < 50 && r[0][0] > r[1][0])) return null;
      // 名稱和代號寫的是兩檔不同的股票（台積電 2454）：不猜，請使用者選
      return w.length > 1 && S.some(x => x !== r[0][1] && w.includes(x.I)) ? null : r[0][1];
    },
  };
}
