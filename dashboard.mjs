import { createCharts } from './chart.mjs';
import { evaluateCriteria } from './criteria.mjs';
import { candidates, evaluationTime, makeDemoHistory, strategies } from './demo-data.mjs';
import { loadScanZip } from './scan-import.mjs';
import { loadPublishedSnapshot } from './published-snapshot.mjs';

const $ = (id) => document.getElementById(id);
const requested = new URLSearchParams(window.location.hash.slice(1)).get('ticker');
let stock = candidates.find((item) => item.symbol === requested) ?? candidates[0];
let history = makeDemoHistory(stock);
let universe = candidates;
let market = 'all';
let strategy = 'all';
let frame = stock.frame ?? 'A';
let marketBreadth = {};
let publication = null;
let view = 'workbench';
let reportMarket = 'US';
let days = 66;
let mode = 'volume';
const overlays = new Set(['ema', 'kc']);
const charts = createCharts($('price-chart'), $('indicator-chart'), $('plot-info'));
const integers = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 });
const yenPrices = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const decimals = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 3 });
const formatPrice = (value) => (stock.currency === 'JPY' ? yenPrices : decimals).format(value);
const formatRatio = (value) => value === null ? '—' : `${value.toFixed(2)}×`;
const frameLabels = { A: 'A · 順勢', B: 'B · 反轉' };
const checkLabels = { pass: '通過', fail: '未達', blocked: '停止', limited: '限制', missing: '資料不足', review: '待確認', info: '參考' };

function updatePressed(id, key, isActive) {
  for (const button of $(id).querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(isActive(button.dataset[key])));
  }
}

function refreshCharts() {
  const showEma = overlays.has('ema');
  const showChannel = overlays.has('kc');
  $('legend-ema5').hidden = $('legend-ema10').hidden = $('legend-ema50').hidden = !showEma;
  $('legend-ema20').hidden = $('overlay-legend').hidden = !showEma && !showChannel;
  $('legend-kc').hidden = !showChannel;
  $('legend-center').textContent = showChannel ? '20 EMA／Keltner 中線' : '20 EMA';
  charts({ stock, bars: history.slice(-days), overlays, mode, format: formatPrice });
  $('indicator-chart').setAttribute('aria-label', { volume: '成交量副圖', adx: 'ADX 及方向指標副圖', macd: '週線 MACD 副圖' }[mode]);
}

function matching() {
  return universe.filter((item) => (market === 'all' || item.market === market) && (strategy === 'all' || item.strategies.includes(strategy)));
}

function makeElement(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}

const scanNames = Object.fromEntries(['adx', 'pullback', 'squeeze', 'turtle', 'weak', 'young'].map((id, index) => [id, strategies[index]]));
const scanNotes = {
  adx: '指數內技術排名及方向強度', pullback: 'ULCER(10) 由高至低', squeeze: '全部條件同時成立，毋須市值門檻',
  turtle: '全部條件同時成立，依市場套用價格條件', weak: '指數內技術排名，毋須市值門檻', young: 'ROC(3) 由高至低',
};

function showView(next) {
  if (next !== view) window.scrollTo(0, 0);
  view = next;
  document.body.dataset.view = next;
  $('scan-sheet').hidden = next === 'workbench';
  if (next !== 'workbench') $('view-heading').textContent = next === 'overview' ? 'Your Scans' : 'Scan Results';
  for (const name of ['overview', 'results', 'workbench']) $(`${name}-view`).hidden = next !== name;
  updatePressed('view-controls', 'view', (name) => name === next);
  if (next === 'workbench') refreshCharts();
  else renderReports();
}

function reportRow(values) {
  const row = makeElement('tr', '');
  for (const value of values) {
    const cell = makeElement('td', '');
    if (typeof value === 'string') cell.textContent = value;
    else cell.append(value);
    row.append(cell);
  }
  return row;
}

function reportButton(text, key, value) {
  const button = makeElement('button', text);
  button.type = 'button';
  button.dataset[key] = value;
  return button;
}

function renderReports() {
  if (view === 'workbench') return;
  const stocks = universe.filter((item) => item.market === reportMarket);
  const counts = Object.entries(scanNames).map(([id, name]) => {
    const count = publication?.scans[id]?.markets[reportMarket]?.count ?? stocks.filter((stock) => stock.strategies.includes(name)).length;
    return { id, name, count };
  });
  const date = publication?.markets[reportMarket]?.date ?? stocks[0]?.date;
  $('screen-date').textContent = `${reportMarket} 日期：${date ?? '—'}`;
  $('screen-market-name').textContent = reportMarket === 'US' ? '美國市場 (USD)' : '日本市場 (JPY)';
  updatePressed('screen-market', 'market', (value) => value === reportMarket);
  const total = counts.reduce((sum, scan) => sum + scan.count, 0);
  const top = counts.reduce((best, scan) => scan.count > best.count ? scan : best);
  const summary = [`已使用 ${counts.length} 組掃描`, `${integers.format(total)} 筆命中 · ${stocks.length} 隻去重候選`];
  if (top.count) summary.push(`最多命中：${top.name}（${top.count}）`);
  $('scan-totals').replaceChildren(makeElement('strong', summary[0]), makeElement('span', summary.slice(1).join('  ｜  ')));
  const coverage = publication?.markets[reportMarket]?.coverage;
  $('coverage').hidden = coverage == null;
  $('scan-universe').textContent = coverage == null ? '' : `${reportMarket === 'US' ? 'Russell 1000（IWB 持股代理）' : 'TOPIX 500'} · 本次計算 ${integers.format(coverage)} 檔 · 技術排名在各指數內計算（非官方）`;
  $('scan-overview').replaceChildren(...counts.map(({ id, name, count }) => reportRow([
    reportButton(name, 'scan', id), integers.format(count), publication ? scanNotes[id] : '—',
  ])));

  const id = $('result-scan').value || 'adx';
  const source = publication?.scans[id]?.markets[reportMarket];
  const fallback = stocks.filter((stock) => stock.strategies.includes(scanNames[id]));
  const items = source ? source.rows.map((row) => ({ ...row, stock: stocks.find((item) => item.symbol === row.symbol) })).filter((row) => row.stock)
    : fallback.map((stock) => ({ stock, rank: stock.hits?.find((hit) => hit.scan === scanNames[id])?.rank, volume: stock.history?.at(-1)?.volume }));
  const query = $('result-search').value.trim().toLowerCase();
  const filtered = items.filter(({ stock }) => `${stock.symbol} ${stock.name}`.toLowerCase().includes(query));
  const sort = $('result-sort').value;
  if (sort === 'rank' || sort === 'volume') filtered.sort((a, b) => (b[sort] ?? -Infinity) - (a[sort] ?? -Infinity));
  $('results-count').textContent = `${date ?? '—'} · ${filtered.length} 筆命中`;
  const clauses = source?.rows[0]?.clauses ?? [];
  const labels = [...new Set(clauses.map(([, label]) => label.replace(/(?:大型|中型|所屬)族群技術排名/g, '指數內技術排名')))];
  if (publication) labels.unshift(scanNotes[id]);
  $('result-rules').replaceChildren(...(labels.length ? labels : ['這份匯入沒有附掃描條件。']).map((label) => makeElement('li', label)));
  $('scan-results').replaceChildren(...(filtered.length ? filtered.map(({ stock, volume, rank }) => reportRow([
    reportButton(stock.symbol, 'symbol', stock.symbol), stock.name, volume == null ? '—' : integers.format(volume), rank == null ? '—' : Number(rank).toFixed(1),
  ])) : [reportRow(['—', '沒有符合的候選', '—', '—'])]));
}

function renderWatch() {
  const items = matching();
  $('watch-count').textContent = `${items.length} 隻候選`;
  if (!items.length) {
    const empty = makeElement('p', '這個市場沒有符合所選策略的候選。', 'empty');
    empty.setAttribute('role', 'status');
    $('watch-list').replaceChildren(empty);
    return;
  }
  const rows = items.map((item) => {
    const row = makeElement('button', '', 'watch-row');
    row.type = 'button';
    row.dataset.ticker = `${item.market}:${item.symbol}`;
    row.setAttribute('aria-pressed', String(item === stock));
    const name = makeElement('span', '', 'watch-symbol');
    name.append(makeElement('b', item.symbol), makeElement('small', item.strategies.join(' · ')));
    const expired = item.plan && Date.parse(item.plan.expiresAt) <= evaluationTime;
    const hits = item.hits?.filter((hit) => strategy === 'all' || hit.scan === strategy);
    const rank = hits?.find((hit) => hit.rank)?.rank;
    const frames = hits ? [...new Set(hits.map((hit) => hit.frame).filter(Boolean))].sort() : [item.frame].filter(Boolean);
    const frameBadge = makeElement('span', frames.join(' / ') || '—', 'tag');
    if (frames.length) frameBadge.title = frames.map((key) => frameLabels[key]).join('／');
    const rr = item.plan ? (item.plan.target - item.plan.entry) / (item.plan.entry - item.plan.stop) : null;
    const metric = item.plan ? expired ? '已過期' : formatRatio(rr) : rank ?? '—';
    row.append(name, frameBadge, makeElement('span', metric, `watch-rr${expired || !item.plan ? ' unavailable' : ''}`));
    return row;
  });
  $('watch-list').replaceChildren(...rows);
}

function renderScanHits() {
  const hits = stock.hits ?? [];
  const rows = hits.map(({ scan, frame: hitFrame, rank, status }) => {
    const row = makeElement('div', '', 'criteria-row imported-hit');
    const state = { new: '新增', retained: '保留', removed: '剔除' }[status] ?? (status || '—');
    row.append(makeElement('b', scan), makeElement('span', frameLabels[hitFrame] ?? '—', 'tag'), makeElement('span', rank ?? '—', 'criterion-value'), makeElement('span', state, 'criterion-status na'));
    return row;
  });
  const notices = [...new Set(hits.map((hit) => hit.notice).filter(Boolean))];
  $('scan-hits').replaceChildren(...rows, ...notices.map((notice) => makeElement('p', notice, 'empty source-detail')));
}

function renderCriteria() {
  updatePressed('frame-controls', 'frame', (value) => value === frame);
  $('criteria-date').textContent = `依 ${history.at(-1).date} 收市日線檢核`;
  $('playbook-a').hidden = frame !== 'A';
  $('playbook-b').hidden = frame !== 'B';
  const checks = evaluateCriteria({ frame, history, breadth: marketBreadth[stock.market], ti65: stock.ti65, direction: stock.direction, format: formatPrice });
  const rows = checks.map(({ label, detail, status }) => {
    const row = makeElement('div', '', 'check-row');
    row.append(makeElement('b', label), makeElement('span', checkLabels[status], `check-tag ${status}`), makeElement('p', detail));
    return row;
  });
  $('criteria-list').replaceChildren(...rows);
}

function renderStock() {
  $('ticker').textContent = stock.symbol;
  $('exchange').textContent = stock.exchange;
  $('instrument-date').textContent = stock.date;
  $('instrument-date').dateTime = stock.date;
  $('company').textContent = stock.name;
  $('last-price').textContent = formatPrice(stock.close);
  $('quote-currency').textContent = stock.currency;
  const change = stock.close - stock.previous;
  const sign = change >= 0 ? '+' : '−';
  $('price-change').textContent = `${sign}${formatPrice(Math.abs(change))} (${sign}${Math.abs(change / stock.previous * 100).toFixed(2)}%)`;
  $('price-change').classList.toggle('negative', change < 0);
  $('chart-meta').textContent = stock.history
    ? `${stock.priceDate} · ${stock.priceFile}${publication ? '' : ' · 原始 OHLCV'}`
    : `${stock.market === 'US' ? '美股' : '日股'}交易日 ${stock.date} · 合成行情`;
  renderScanHits();
  renderCriteria();
  $('plan-legend').hidden = !stock.plan;
  refreshCharts();
}

function selectStock(next) {
  if (next === stock) return;
  stock = next;
  history = stock.history ?? makeDemoHistory(stock);
  frame = stock.frame ?? stock.hits?.find((hit) => hit.frame)?.frame ?? 'A';
  const url = new URL(window.location.href);
  url.hash = new URLSearchParams({ ticker: stock.symbol }).toString();
  window.history.replaceState(null, '', url);
  renderStock();
}

function changeFilter() {
  const items = matching();
  if (items.length && !items.includes(stock)) selectStock(items[0]);
  renderWatch();
}

function group(id, key, select) {
  $(id).addEventListener('click', (event) => {
    const button = event.target.closest(`button[data-${key}]`);
    if (button) select(button.dataset[key]);
  });
}

function strategyOptions() {
  const names = new Set([...strategies, ...universe.flatMap((item) => item.strategies)]);
  $('strategy-filter').replaceChildren(new Option('全部策略', 'all'), ...[...names].map((name) => new Option(name, name)));
}

function dataStatus(tone, title, message) {
  $('data-note').className = `demo-note ${tone}`;
  $('data-mode').textContent = title;
  $('data-message').textContent = message;
}

async function importArchive(file) {
  $('scan-zip').disabled = true;
  dataStatus('', '讀取中', file.name ?? '掃描 ZIP');
  try {
    const dataset = file.name.endsWith('.json.gz') ? loadPublishedSnapshot(await new Response(file.stream().pipeThrough(new DecompressionStream('gzip'))).json())
      : file.name.endsWith('.json') ? loadPublishedSnapshot(JSON.parse(await file.text())) : await loadScanZip(file);
    const { stocks, breadth, hitCount } = dataset;
    publication = dataset.publication ?? null;
    universe = stocks;
    marketBreadth = breadth;
    market = 'all';
    strategy = 'all';
    updatePressed('market-controls', 'market', (key) => key === market);
    strategyOptions();
    $('watch-metric').textContent = '技術排名';
    const ticker = new URLSearchParams(window.location.hash.slice(1)).get('ticker');
    selectStock(stocks.find((item) => item.symbol === ticker) ?? stocks[0]);
    renderWatch();
    renderReports();
    if (publication && !ticker) showView('overview');
    dataStatus('imported', publication ? '已公布快照' : '已匯入', `${stocks.length} 隻股票 · ${hitCount} 筆掃描命中 · ${publication?.id ?? file.name}`);
  } catch (error) {
    dataStatus('error', '匯入失敗', error.message);
  } finally {
    $('scan-zip').disabled = false;
    $('scan-zip').value = '';
  }
}

strategyOptions();
$('result-scan').replaceChildren(...Object.entries(scanNames).map(([id, name]) => new Option(name, id)));
group('view-controls', 'view', showView);
group('screen-market', 'market', (value) => { reportMarket = value; renderReports(); });
$('back-to-results').addEventListener('click', () => { reportMarket = stock.market; showView('results'); });
for (const id of ['result-scan', 'result-sort', 'result-search']) $(id).addEventListener('input', renderReports);
group('scan-overview', 'scan', (id) => { $('result-scan').value = id; $('result-search').value = ''; showView('results'); });
group('scan-results', 'symbol', (symbol) => {
  const next = universe.find((item) => item.market === reportMarket && item.symbol === symbol);
  if (!next) return;
  market = reportMarket;
  strategy = 'all';
  $('strategy-filter').value = 'all';
  updatePressed('market-controls', 'market', (key) => key === market);
  selectStock(next);
  renderWatch();
  showView('workbench');
});
$('scan-zip').addEventListener('change', (event) => {
  const [file] = event.target.files;
  if (file) void importArchive(file);
});
$('strategy-filter').addEventListener('change', (event) => { strategy = event.target.value; changeFilter(); });
group('market-controls', 'market', (value) => {
  market = value;
  updatePressed('market-controls', 'market', (key) => key === market);
  changeFilter();
});
group('watch-list', 'ticker', (symbol) => {
  selectStock(universe.find((item) => `${item.market}:${item.symbol}` === symbol));
  renderWatch();
  [...$('watch-list').children].find((item) => item.dataset.ticker === symbol)?.focus({ preventScroll: true });
});
group('frame-controls', 'frame', (value) => { frame = value; renderCriteria(); });
group('range-controls', 'range', (value) => {
  days = Number(value);
  updatePressed('range-controls', 'range', (key) => Number(key) === days);
  refreshCharts();
});
group('overlay-controls', 'overlay', (value) => {
  if (overlays.has(value)) overlays.delete(value);
  else overlays.add(value);
  updatePressed('overlay-controls', 'overlay', (key) => overlays.has(key));
  refreshCharts();
});
group('pane-controls', 'pane', (value) => {
  mode = value;
  updatePressed('pane-controls', 'pane', (key) => key === mode);
  refreshCharts();
});
renderWatch();
renderStock();
showView(requested ? 'workbench' : 'overview');
const embeddedZip = $('embedded-scan-zip');
if (embeddedZip) {
  const bytes = Uint8Array.from(atob(embeddedZip.textContent.trim()), (character) => character.charCodeAt(0));
  void importArchive(new File([bytes], embeddedZip.dataset.name, { type: 'application/zip' }));
}
