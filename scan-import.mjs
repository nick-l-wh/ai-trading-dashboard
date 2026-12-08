import { addIndicators } from './indicators.mjs';

const utf8 = new TextDecoder('utf-8', { fatal: true });
const maxFileBytes = 4 * 1024 * 1024;
const maxArchiveBytes = 32 * 1024 * 1024;
const scanFrames = new Map([
  ['adx', 'A'], ['pullback', 'A'], ['weak adx', 'A'], ['young trend', 'A'],
  ['turtle soup plus one', 'B'], ['turtle soup plus 1', 'B'],
]);

export function scanFrame(scan) {
  return scanFrames.get(scan.trim().toLowerCase().replace(/\s+/g, ' ')) ?? null;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, index) => {
  let value = index;
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1;
  return value;
});

function archiveEntries(buffer) {
  if (buffer.byteLength > maxArchiveBytes) throw new Error('ZIP 檔超過 32 MB。');
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const u16 = (offset) => view.getUint16(offset, true);
  const u32 = (offset) => view.getUint32(offset, true);
  const firstEnd = Math.max(0, bytes.length - 65557);
  let end = bytes.length - 22;
  while (end >= firstEnd && (u32(end) !== 0x06054b50 || end + 22 + u16(end + 20) !== bytes.length)) end--;
  if (end < firstEnd) throw new Error('找不到 ZIP 目錄。');
  const count = u16(end + 10);
  const start = u32(end + 16);
  if (u16(end + 4) || u16(end + 6) || u16(end + 8) !== count || count > 1024 || start + u32(end + 12) !== end) {
    throw new Error('ZIP 目錄格式不受支援。');
  }

  const entries = new Map();
  for (let cursor = start, index = 0; index < count; index++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) throw new Error('ZIP 目錄有缺漏。');
    const nameLength = u16(cursor + 28);
    const next = cursor + 46 + nameLength + u16(cursor + 30) + u16(cursor + 32);
    if (next > end) throw new Error('ZIP 檔名不完整。');
    const name = utf8.decode(bytes.subarray(cursor + 46, cursor + 46 + nameLength));
    const flags = u16(cursor + 8);
    const method = u16(cursor + 10);
    const crc = u32(cursor + 16);
    const compressed = u32(cursor + 20);
    const size = u32(cursor + 24);
    const local = u32(cursor + 42);
    cursor = next;
    if (!/^(?:scan_results_\d{4}-\d{2}-\d{2}\.csv|prices\/(?:us|jp)\/[\w.^-]+\.csv|smm\.csv)$/.test(name)) continue;
    if (entries.has(name) || (flags & 1) || ![0, 8].includes(method) || size > maxFileBytes || local + 30 > start || u32(local) !== 0x04034b50) {
      throw new Error(`無法讀取 ZIP 成員 ${name}。`);
    }
    const offset = local + 30 + u16(local + 26) + u16(local + 28);
    if (offset + compressed > start) throw new Error(`ZIP 成員 ${name} 有缺漏。`);
    entries.set(name, { name, size, method, crc, data: bytes.subarray(offset, offset + compressed) });
  }
  const total = [...entries.values()].reduce((sum, entry) => sum + entry.size, 0);
  if (total > maxArchiveBytes) throw new Error('ZIP 內的 CSV 資料超過 32 MB。');
  return entries;
}

async function entryText(entry) {
  if (!entry) throw new Error('ZIP 缺少必要的 CSV。');
  let bytes = entry.data;
  if (entry.method === 8) {
    let decompressor;
    try { decompressor = new DecompressionStream('deflate-raw'); }
    catch { throw new Error('這個瀏覽器無法直接解開 ZIP。請用支援 ZIP 解壓縮的瀏覽器開啟。'); }
    bytes = new Uint8Array(entry.size);
    const reader = new Blob([entry.data]).stream().pipeThrough(decompressor).getReader();
    let offset = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.length > bytes.length) {
        await reader.cancel();
        throw new Error(`ZIP 成員 ${entry.name} 長度不符。`);
      }
      bytes.set(value, offset);
      offset += value.length;
    }
    if (offset !== entry.size) throw new Error(`ZIP 成員 ${entry.name} 有缺漏。`);
  }
  let crc = 0xffffffff;
  for (const byte of bytes) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  if (bytes.length !== entry.size || ((crc ^ 0xffffffff) >>> 0) !== entry.crc) throw new Error(`ZIP 成員 ${entry.name} 校驗失敗。`);
  return utf8.decode(bytes);
}

function csvRecords(text, columns) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  let closed = false;
  for (let index = 0; index <= text.length; index++) {
    const character = text[index];
    if (quoted) {
      if (character === undefined) throw new Error('CSV 引號未關閉。');
      if (character === '"' && text[index + 1] === '"') { field += '"'; index++; }
      else if (character === '"') { quoted = false; closed = true; }
      else field += character;
    } else if (character === ',' || character === '\n' || character === '\r' || character === undefined) {
      row.push(field);
      field = '';
      closed = false;
      if (character !== ',') {
        if (row.length > 1 || row[0].trim()) rows.push(row);
        row = [];
        if (character === '\r' && text[index + 1] === '\n') index++;
      }
    } else if (!closed && !field && character === '"') quoted = true;
    else if (closed || character === '"') throw new Error('CSV 引號格式錯誤。');
    else field += character;
  }
  const header = rows.shift()?.map((value) => value.trim()) ?? [];
  if (new Set(header).size !== header.length || columns.some((column) => !header.includes(column))) throw new Error(`找不到 CSV 欄位 ${columns.join('、')}。`);
  return rows.map((values) => {
    if (values.length !== header.length) throw new Error('CSV 某列的欄位數目與表頭不符。');
    return Object.fromEntries(header.map((key, index) => [key, values[index].trim()]));
  });
}

function validDate(value) {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && new Date(value).toJSON()?.slice(0, 10) === value;
}

function optionalNumber(value) {
  if (!value) return null;
  const number = Number(value);
  if (!Number.isFinite(number) || number < 0) throw new Error(`擴充欄位有無效數值（${value}）。`);
  return number;
}

async function readBreadth(entry) {
  const breadth = { US: {}, JP: {} };
  if (!entry) return breadth;
  const rows = csvRecords(await entryText(entry), ['market', 'date', 'quarter_up_25', 'quarter_down_25', 'daily_up_4', 'ten_day_ratio', 't2108', 'phase']);
  for (const row of rows) {
    if (!['US', 'JP'].includes(row.market) || !validDate(row.date) || breadth[row.market][row.date] || !['', 'normal', 'range', 'late_stage'].includes(row.phase)) {
      throw new Error('SMM 有無效或重複的市場、日期或市況。');
    }
    breadth[row.market][row.date] = {
      quarterUp25: optionalNumber(row.quarter_up_25), quarterDown25: optionalNumber(row.quarter_down_25),
      dailyUp4: optionalNumber(row.daily_up_4), tenDayRatio: optionalNumber(row.ten_day_ratio),
      t2108: optionalNumber(row.t2108), phase: row.phase,
    };
  }
  return breadth;
}

async function readBars(entry, date, lastDate) {
  const rows = csvRecords(await entryText(entry), ['Date', 'Open', 'High', 'Low', 'Close', 'Volume']);
  const seen = new Set();
  const bars = [];
  for (const row of rows) {
    if (!validDate(row.Date) || seen.has(row.Date)) throw new Error(`行情日期有誤或重複 ${entry.name}。`);
    seen.add(row.Date);
    if (row.Date > date) continue;
    const number = (key) => row[key] === '' ? NaN : Number(row[key]);
    const [open, high, low, close, volume] = ['Open', 'High', 'Low', 'Close', 'Volume'].map(number);
    if (![open, high, low, close, volume].every(Number.isFinite) || low <= 0 || high < Math.max(open, close) || low > Math.min(open, close) || volume < 0) {
      throw new Error(`行情數值有誤 ${entry.name}（${row.Date}）。`);
    }
    bars.push({ date: row.Date, open, high, low, close, volume });
  }
  bars.sort((a, b) => a.date.localeCompare(b.date));
  if (bars.length < 2 || (lastDate && bars.at(-1).date !== lastDate)) throw new Error(`行情日期與掃描清單不符 ${entry.name}。`);
  return bars;
}

export async function loadScanZip(file) {
  if (file.size > maxArchiveBytes) throw new Error('ZIP 檔超過 32 MB。');
  const entries = archiveEntries(await file.arrayBuffer());
  const manifests = [...entries.keys()].filter((name) => name.startsWith('scan_results_'));
  if (manifests.length !== 1) throw new Error('ZIP 應包含一份 scan_results_YYYY-MM-DD.csv。');
  const scan = csvRecords(await entryText(entries.get(manifests[0])), ['market', 'scan', 'ticker', 'name', 'as_of', 'price_file']);
  if (!scan.length) throw new Error('掃描清單沒有候選。');
  const breadth = await readBreadth(entries.get('smm.csv'));
  const stocks = new Map();
  const dates = {};
  for (const row of scan) {
    const { market, ticker, as_of: asOf, price_file: priceFile } = row;
    if (!['US', 'JP'].includes(market) || !/^[A-Z0-9][A-Z0-9.^-]{0,19}$/.test(ticker) || !validDate(asOf) || !row.scan) {
      throw new Error('掃描清單含無效的市場、代號、策略或日期。');
    }
    if ((dates[market] && dates[market] !== asOf) || (row.last_date && (!validDate(row.last_date) || row.last_date > asOf))) {
      throw new Error(`掃描日期不一致（${market}）。`);
    }
    dates[market] = asOf;
    if (!priceFile.startsWith(`prices/${market.toLowerCase()}/`) || !entries.has(priceFile)) throw new Error(`找不到 ${ticker} 的行情檔。`);
    const id = `${market}:${ticker}`;
    const ti65 = optionalNumber(row.ti65_ratio);
    let stock = stocks.get(id);
    if (!stock) {
      const bars = await readBars(entries.get(priceFile), asOf, row.last_date);
      stock = {
        id, market, symbol: ticker, name: row.name || ticker, exchange: market, currency: market === 'JP' ? 'JPY' : 'USD',
        close: bars.at(-1).close, previous: bars.at(-2).close, date: asOf,
        history: addIndicators(bars).slice(-180), strategies: [], hits: [], frame: null, plan: null,
        priceFile, priceDate: bars.at(-1).date, ti65,
      };
      stocks.set(id, stock);
    } else if (priceFile !== stock.priceFile || (row.last_date && row.last_date !== stock.priceDate)) throw new Error(`${ticker} 有不一致的行情檔或日期。`);
    if (ti65 !== null) {
      if (stock.ti65 !== null && stock.ti65 !== ti65) throw new Error(`${ticker} 有不一致的 TI65 比率。`);
      stock.ti65 = ti65;
    }
    if (!stock.strategies.includes(row.scan)) stock.strategies.push(row.scan);
    stock.hits.push({ scan: row.scan, frame: scanFrame(row.scan), rank: row.technical_rank || null, status: row.diff_status || null, notice: row.data_notice || null });
  }
  return { stocks: [...stocks.values()], dates, breadth, hitCount: scan.length };
}
