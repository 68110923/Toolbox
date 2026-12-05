/**
 * Toolbox — Stock Change Calculator
 * 查询沪深 A 股历史行情，滑动时以窗口内最新日期为基准重算涨跌幅
 */

const HISTORY = 640; // 腾讯 K 线接口单次请求上限
const WINDOW = 30; // 参与计算的窗口最多 30 个交易日
const MOBILE_MIN_ROWS = 18; // 手机端结果区至少容纳 18 行

const KLINE_URL = 'https://web.ifzq.gtimg.cn/appstock/app/fqkline/get';
const SEARCH_URL = 'https://smartbox.gtimg.cn/s3/';

let inputEl, submitEl, statusEl, outputEl, loading = false;
let scrollEl, tableEl, tbodyEl, baselineDateEl, baselineCloseEl;
let viewRows = [], rowHeight = 34, baseIndex = -1, scrollRaf = 0, toastTimer = 0;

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
 * rows 为腾讯 K 线数组 [日期, 开盘, 收盘, ...]，按时间升序
 * 返回全部有效行，并计算当日涨跌幅
 */
export function buildRows(rows) {
  const valid = [];
  for (const row of rows) {
    const close = Number(row[2]);
    if (Number.isFinite(close) && close > 0) valid.push({ date: row[0], close });
  }
  return valid.map((row, i) => ({
    ...row,
    dayPct: i > 0 ? ((row.close - valid[i - 1].close) / valid[i - 1].close) * 100 : null,
  }));
}

/** close 到 baseClose 的涨跌幅 */
export function changeToBase(close, baseClose) {
  return baseClose > 0 && close > 0 ? ((baseClose - close) / close) * 100 : null;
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
      `${KLINE_URL}?param=${stock.secid},day,,,${HISTORY},qfq`,
      { signal: AbortSignal.timeout(15000) }
    );
  } catch {
    throw new Error('行情请求超时或网络错误，请稍后重试');
  }
  if (!res.ok) throw new Error(`行情接口返回 HTTP ${res.status}`);

  const json = await res.json().catch(() => null);
  const node = json?.data?.[stock.secid];
  const rows = node?.qfqday?.length ? node.qfqday : node?.day;
  if (!Array.isArray(rows) || rows.length === 0) {
    throw new Error('暂无行情数据，可能已停牌或代码有误');
  }
  return { rows, name: node?.qt?.[stock.secid]?.[1] || stock.name };
}

// ─── UI ─────────────────────────────────────────────────

function setStatus(text, isError = false) {
  if (!statusEl) return;
  statusEl.textContent = text;
  statusEl.classList.toggle('sc-error', isError);
}

/** 单元格文字统一包一层 span，点击文字复制、点击空白区域滚动 */
function cellSpan(td) {
  let span = td.querySelector('.sc-cell-text');
  if (!span) {
    td.textContent = '';
    span = document.createElement('span');
    span.className = 'sc-cell-text';
    td.appendChild(span);
  }
  return span;
}

function setPctCell(td, pct) {
  const span = cellSpan(td);
  if (pct == null || !Number.isFinite(pct)) {
    span.textContent = '—';
    td.className = '';
    return;
  }
  const rounded = Math.round(pct * 100) / 100;
  span.textContent = `${rounded > 0 ? '+' : ''}${rounded.toFixed(2)}%`;
  td.className = rounded > 0 ? 'sc-up' : rounded < 0 ? 'sc-down' : '';
}

function showToast(message) {
  let toast = document.querySelector('.sc-toast');
  if (!toast) {
    toast = document.createElement('div');
    toast.className = 'sc-toast';
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1200);
}

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  showToast('已复制');
}

/** 手机端让结果区填满剩余视口，并保证至少 18 行 */
function fitMobileHeight() {
  if (!scrollEl || !tableEl) return;

  if (!window.matchMedia('(max-width: 768px)').matches) {
    scrollEl.style.height = '';
    scrollEl.style.maxHeight = '';
    return;
  }

  const headH = tableEl.tHead?.getBoundingClientRect().height || 0;
  const minHeight = MOBILE_MIN_ROWS * rowHeight + headH;
  const vv = window.visualViewport;
  const viewportHeight = vv ? vv.height : window.innerHeight;
  const top = scrollEl.getBoundingClientRect().top - (vv ? vv.offsetTop : 0);
  const available = viewportHeight - top - 8;
  scrollEl.style.height = `${Math.max(available, minHeight)}px`;
  scrollEl.style.maxHeight = 'none';
  updateBaseline(true);
}

/** 滑动后以列表顶部（窗口内最新）的收盘价为基准重算 */
function updateBaseline(force = false) {
  if (!scrollEl || !tbodyEl || !viewRows.length) return;

  const index = Math.min(
    viewRows.length - 1,
    Math.max(0, Math.ceil(scrollEl.scrollTop / rowHeight))
  );
  if (!force && index === baseIndex) return;

  const baseClose = viewRows[index].close;
  const end = Math.min(viewRows.length, index + WINDOW);
  for (let i = Math.max(0, index - 1); i < end; i++) {
    const tr = tbodyEl.rows[i];
    cellSpan(tr.cells[3]).textContent = i >= index ? String(i - index + 1) : '';
    setPctCell(tr.cells[4], changeToBase(viewRows[i].close, baseClose));
  }

  if (baseIndex >= 0) tbodyEl.rows[baseIndex]?.classList.remove('sc-base');
  tbodyEl.rows[index].classList.add('sc-base');
  baseIndex = index;
  baselineDateEl.textContent = viewRows[index].date;
  baselineCloseEl.textContent = baseClose.toFixed(2);
}

function render(stock, name, rows) {
  if (!outputEl) return;
  const display = rows.slice().reverse(); // 最新在前，向下滑动查看更早日期
  viewRows = display;
  baseIndex = -1;
  if (scrollRaf) {
    cancelAnimationFrame(scrollRaf);
    scrollRaf = 0;
  }

  outputEl.innerHTML = '';
  const card = document.createElement('div');
  card.className = 'sc-card';

  const head = document.createElement('div');
  head.className = 'sc-head';
  const title = document.createElement('span');
  title.textContent = `${name}（${stock.code}）`;
  const meta = document.createElement('span');
  meta.className = 'sc-meta';
  meta.textContent = `最新 ${display[0].date} · 收盘 ${display[0].close.toFixed(2)}`;
  head.append(title, meta);

  const baseline = document.createElement('div');
  baseline.className = 'sc-baseline';
  const baselineText = document.createElement('span');
  baselineText.append('基准日 ');
  baselineDateEl = document.createElement('strong');
  baselineCloseEl = document.createElement('strong');
  baselineText.append(baselineDateEl, ' · 收盘 ', baselineCloseEl);
  const hint = document.createElement('span');
  hint.className = 'sc-baseline-hint';
  hint.textContent = '上下滑动切换基准';
  baseline.append(baselineText, hint);

  scrollEl = document.createElement('div');
  scrollEl.className = 'sc-scroll';
  scrollEl.tabIndex = 0;
  scrollEl.setAttribute('role', 'region');
  scrollEl.setAttribute('aria-label', '行情列表，上下滚动切换基准日');

  const table = document.createElement('table');
  table.className = 'sc-table';
  tableEl = table;
  const headerRow = table.createTHead().insertRow();
  ['日期', '收盘(前复权)', '当日涨跌幅', '编号', '较基准'].forEach((text) => {
    const th = document.createElement('th');
    th.scope = 'col';
    th.textContent = text;
    headerRow.appendChild(th);
  });

  tbodyEl = table.createTBody();
  for (const row of display) {
    const tr = tbodyEl.insertRow();
    cellSpan(tr.insertCell()).textContent = row.date;
    cellSpan(tr.insertCell()).textContent = row.close.toFixed(2);
    setPctCell(tr.insertCell(), row.dayPct);
    tr.insertCell(); // 编号会在基准变化时写入
    cellSpan(tr.insertCell()).textContent = '—';
  }

  tbodyEl.addEventListener('click', (e) => {
    const tr = e.target.closest('tr');
    if (!tr || tr.parentElement !== tbodyEl) return;

    const textEl = e.target.closest('.sc-cell-text');
    if (textEl) {
      copyText(textEl.textContent);
      return;
    }
    scrollEl.scrollTo({ top: tr.sectionRowIndex * rowHeight, behavior: 'smooth' });
  });

  scrollEl.appendChild(table);
  card.append(head, baseline, scrollEl);
  outputEl.appendChild(card);

  rowHeight = tbodyEl.rows[0]?.getBoundingClientRect().height || 34;
  updateBaseline(true);
  fitMobileHeight();

  // 手机端把结果滚到视口内，滚动区域才能正常触摸滑动
  if (window.matchMedia('(max-width: 768px)').matches) {
    inputEl?.blur();
    setTimeout(() => {
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
      setTimeout(fitMobileHeight, 500);
    }, 80);
  }

  scrollEl.addEventListener('scroll', () => {
    if (scrollRaf) return;
    scrollRaf = requestAnimationFrame(() => {
      scrollRaf = 0;
      updateBaseline();
    });
  });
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
    if (submitEl) submitEl.disabled = false;
  }
}

// ─── 生命周期 ────────────────────────────────────────────

export function init(container) {
  inputEl = container.querySelector('#sc-input');
  submitEl = container.querySelector('#sc-submit');
  statusEl = container.querySelector('#sc-status');
  outputEl = container.querySelector('#sc-output');

  // 兼容浏览器缓存里的旧版 HTML，并避免 iOS 聚焦输入框时自动放大
  container.querySelector('.tool-subtitle')?.remove();
  if (window.matchMedia('(max-width: 768px)').matches) inputEl.style.fontSize = '16px';

  submitEl.addEventListener('click', query);
  inputEl.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      query();
    }
  });
  window.addEventListener('resize', fitMobileHeight);
  window.visualViewport?.addEventListener('resize', fitMobileHeight);
}

export function destroy() {
  window.removeEventListener('resize', fitMobileHeight);
  window.visualViewport?.removeEventListener('resize', fitMobileHeight);
  if (scrollRaf) cancelAnimationFrame(scrollRaf);
  scrollRaf = 0;
  clearTimeout(toastTimer);
  toastTimer = 0;
  document.querySelector('.sc-toast')?.remove();
  inputEl = null;
  submitEl = null;
  statusEl = null;
  outputEl = null;
  scrollEl = null;
  tableEl = null;
  tbodyEl = null;
  baselineDateEl = null;
  baselineCloseEl = null;
  viewRows = [];
  baseIndex = -1;
  loading = false;
}
