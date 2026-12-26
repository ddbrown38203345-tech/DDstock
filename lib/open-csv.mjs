// 依欄名讀取開放資料。保留代號的前導零和資料列的空值，支援有引號的逗號與換行。
export function openCsv(text) {
  let fields, row = [], cell = '', quoted = false, closed = false; const records = [];
  const s = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n') + '\n';
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === '"') {
      if (quoted && s[i + 1] === '"') { cell += '"'; i++; }
      else if (quoted) { quoted = false; closed = true; }
      else if (closed || cell.trim()) throw new Error('CSV 引號位置錯誤');
      else quoted = true;
    } else if (!quoted && (c === ',' || c === '\n')) {
      row.push(cell.trim()); cell = ''; closed = false;
      if (c === ',') continue;
      if (row.length === 1 && !row[0]) { row = []; continue; }
      if (!fields) {
        if (row.includes('') || new Set(row).size !== row.length) throw new Error('CSV 表頭有空白或重複欄名');
        fields = row;
      } else {
        if (row.length !== fields.length) throw new Error('CSV 資料欄數和表頭不同');
        records.push(Object.fromEntries(fields.map((k, j) => [k, row[j]])));
      }
      row = [];
    } else if (closed && c.trim()) throw new Error('CSV 引號後有多餘文字');
    else cell += c;
  }
  if (quoted) throw new Error('CSV 欄位不完整');
  if (!fields) throw new Error('CSV 缺少表頭');
  return records;
}
