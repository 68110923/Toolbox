/**
 * Toolbox — Stock Change Calculator
 * 查询沪深 A 股最近 30 个交易日，展示每日涨跌幅和到最新收盘的涨跌幅
 */

const DAYS = 30;
const KLINE_URL = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get';
const SEARCH_URL = 'https://smartbox.gtimg.cn/s3/';

let inputEl, submitEl, statusEl, outputEl, loading = false;

// ─── 纯函数（供 tests/stock-calculator.test.js 使用） ─────

/** 解析腾讯 smartbox 返回的 v_hint 字符串，仅保留沪深 A 股 */
export function parseSmartbox(raw) {
  if (!raw || raw === 'N') return [];
  const stocks = [];
  for (const entry of raw.split('^')) {
    const [market, code, nameEsc, , type] = entry.split('~');
    if (!/^(sh|sz)$/.test(market) || !/^GP-A/.test(type || '')) continue;
    let name = nameEsc;
    try {
      name = JSON.parse(`"${nameEsc}"`);
    } catch {
      // 保留原始名称
    }
    stocks.push({ market, code, name, secid: `${market}${code}` });
  }
  return stocks;
}

/** 优先选择名称或代码完全匹配的股票 */
export function pickStock(stocks, query) {
  return stocks.find((s) => s.name === query || s.code === query) || stocks[0] || null;
}

/**
 * 计算涨跌幅
 * rows 为腾讯 K 线数组 [日期, 开盘, 收盘, ...]，按时间升序
 */
export function buildRows(rows, days = DAYS) {
  const valid = [];
  for (const row of rows) {
    const close = Number(row[2]);
    if (Number.isFinite(close) && close > 0) valid.push({ date: row[0], close });
  }
  if (!valid.length) return [];

  const latest = valid[valid.length - 1].close;
  const start = Math.max(0, valid.length - days);
  const result = [];
  for (let i = start; i < valid.length; i++) {
    const prev = i > 0 ? valid[i - 1].close : null;
    result.push({
      date: valid[i].date,
      close: valid[i].close,
      dayPct: prev ? ((valid[i].close - prev) / prev) * 100 : null,
      toLatestPct: ((latest - valid[i].close) / valid[i].close) * 100,
    });
  }
  return result;
}

// ─── 数据请求 ────────────────────────────────────────────

/** smartbox 不支持 CORS，用 script 标签读取全局 v_hint */
function searchStock(query) {
  return new Promise((resolve, reject) => {
    window.v_hint = '';
    const script = document.createElement('script');
    const timer = setTimeout(() => {
      script.remove();
      reject(new Error('搜索超时，请稍后重试'));
    }, 8000);

    script.onload = () => {
      clearTimeout(timer);
      const raw = window.v_hint;
      script.remove();
      resolve(parseSmartbox(raw));
    };
    script.onerror = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error('搜索失败，请检查网络后重试'));
    };

    script.src = `${SEARCH_URL}?v=2&q=${encodeURIComponent(query)}&t=all&_=${Date.now()}`;
    document.head.appendChild(script);
  });
}

async function fetchKline(stock) {
  let res;
  try {
    res = await fetch(
      `${KLINE_URL}?param=${stock.secid},day,,,${DAYS + 1},qfq`,
      { signal: AbortSignal.timeout(10000) }
    );
  } catch {
    throw new Error('行情请求超时或网络错误，请稍后重试');
  }
  if (!res.ok) throw new Error(`行情接口返回 HTTP ${res.status}`);

  const json = await res.json().catch(() => null);
  const node = json?.data?.[stock.secid];
  const rows = node?.qfqday || node?.day;
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('暂无行情数据，可能已停牌或代码有误');
  }
  return { rows, name: node?.qt?.[stock.secid]?.[1] || stock.name };
}

// ─── UI ─────────────────────────────────────────────────

function setStatus(text, isError = false) {
  statusEl.textContent = text;
  statusEl.classList.toggle('sc-error', isError);
}

function addPctCell(tr, pct) {
  const td = tr.insertCell();
  if (pct == null || !Number.isFinite(pct)) {
    td.textContent = '—';
    return;
  }
  const rounded = Math.round(pct * 100) / 100;
  td.textContent = `${rounded > 0 ? '+' : ''}${rounded.toFixed(2)}%`;
  if (rounded > 0) td.className = 'sc-up';
  else if (rounded < 0) td.className = 'sc-down';
}

function render(stock, name, rows) {
  const latest = rows[rows.length - 1];

  outputEl.innerHTML = '';
  const card = document.createElement('div');
  card.className = 'sc-card';

  const head = document.createElement('div');
  head.className = 'sc-head';
  const title = document.createElement('span');
  title.textContent = `${name}（${stock.code}）`;
  const meta = document.createElement('span');
  meta.className = 'sc-meta';
  meta.textContent = `最新 ${latest.date} · 收盘 ${latest.close.toFixed(2)}`;
  head.append(title, meta);

  const table = document.createElement('table');
  table.className = 'sc-table';
  const headerRow = table.createTHead().insertRow();
  ['日期', '收盘(前复权)', '当日涨跌幅', '至最新'].forEach((text) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = text;
    headerRow.appendChild(th);
  });

  const tbody = table.createTBody();
  for (let i = rows.length - 1; i >= 0; i--) {
    const row = rows[i];
    const tr = tbody.insertRow();
    tr.insertCell().textContent = row.date;
    tr.insertCell().textContent = row.close.toFixed(2);
    addPctCell(tr, row.dayPct);
    addPctCell(tr, row.toLatestPct);
  }

  card.append(head, table);
  outputEl.appendChild(card);
}

async function query() {
  if (loading) return;
  const q = inputEl.value.trim();
  if (!q) {
    setStatus('⚠️ 请输入股票名称或代码', true);
    return;
  }

  loading = true;
  submitEl.disabled = true;
  outputEl.innerHTML = '';
  setStatus('⏳ 正在查询…');

  try {
    let candidates;
    try {
      candidates = await searchStock(q);
    } catch (err) {
      setStatus(`⚠️ ${err.message}`, true);
      return;
    }

    const stock = pickStock(candidates, q);
    if (!stock) {
      setStatus('⚠️ 未找到该股票，请尝试输入完整名称或 6 位代码', true);
      return;
    }

    let data;
    try {
      data = await fetchKline(stock);
    } catch (err) {
      setStatus(`⚠️ ${err.message}`, true);
      return;
    }

    const rows = buildRows(data.rows);
    if (!rows.length) {
      setStatus('⚠️ 暂无有效行情数据', true);
      return;
    }

    render(stock, data.name, rows);
    setStatus('');
  } finally {
    loading = false;
    submitEl.disabled = false;
  }
}

// ─── 生命周期 ────────────────────────────────────────────

export function init(container) {
  inputEl = container.querySelector('#sc-input');
  submitEl = container.querySelector('#sc-submit');
  statusEl = container.querySelector('#sc-status');
  outputEl = container.querySelector('#sc-output');

  submitEl.addEventListener('click', query);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      query();
    }
  });
}

export function destroy() {
  inputEl = null;
  submitEl = null;
  statusEl = null;
  outputEl = null;
  loading = false;
}
