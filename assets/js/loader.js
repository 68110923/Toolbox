/**
 * Toolbox — Tool Loader
 * 动态加载工具 HTML/CSS/JS，管理工具生命周期
 */

class ToolLoader {
  constructor() {
    this._currentModule = null;
    this._currentToolId = null;
    this._container = null;
    this._loadSeq = 0;
  }

  setContainer(container) {
    this._container = typeof container === 'string'
      ? document.getElementById(container)
      : container;
  }

  async load(toolId) {
    const seq = ++this._loadSeq;
    await this.destroy(false);
    if (seq !== this._loadSeq) return;

    this._currentToolId = toolId;
    const container = this._container;
    if (!container) return;

    container.innerHTML = `
      <div class="tool-loading fade-in">
        <div class="tool-loading-spinner"></div>
        <span>加载工具...</span>
      </div>
    `;

    try {
      const toolPath = `/Toolbox/tools/${toolId}`;

      const htmlResp = await fetch(`${toolPath}/index.html?v=${Date.now()}`);
      if (!htmlResp.ok) throw new Error(`HTTP ${htmlResp.status}`);
      if (seq !== this._loadSeq) return;
      const html = await htmlResp.text();
      if (seq !== this._loadSeq) return;
      container.innerHTML = html;
      container.classList.add('fade-in');

      this._loadCSS(toolId, `${toolPath}/style.css?v=${Date.now()}`);

      const module = await import(`${toolPath}/script.js?v=${Date.now()}`);
      if (seq !== this._loadSeq) return;
      this._currentModule = module;

      if (typeof module.init === 'function') {
        await module.init(container);
      }
      if (seq !== this._loadSeq) return;
    } catch (err) {
      if (seq !== this._loadSeq) return;
      console.error(`[Loader] Failed to load tool "${toolId}":`, err);
      container.innerHTML = `
        <div class="tool-error fade-in">
          <h3>⚠️ 加载失败</h3>
          <p>工具 "${toolId}" 加载出错，请稍后重试。</p>
          <p style="font-size:0.8rem;color:var(--color-text-secondary);margin-top:8px;">${err.message}</p>
        </div>
      `;
    }
  }

  async destroy(cancelPending = true) {
    if (cancelPending) this._loadSeq++;
    if (this._currentModule && typeof this._currentModule.destroy === 'function') {
      try { await this._currentModule.destroy(); } catch (e) { console.warn('[Loader] destroy error:', e); }
    }
    const existing = document.querySelectorAll('[data-tool-css]');
    existing.forEach(el => el.remove());
    this._currentModule = null;
    this._currentToolId = null;
  }

  _loadCSS(toolId, href) {
    const existing = document.querySelector(`link[data-tool-css="${toolId}"]`);
    if (existing) return;
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.dataset.toolCss = toolId;
    link.onerror = () => console.warn(`[Loader] Failed to load CSS: ${href}`);
    document.head.appendChild(link);
  }
}

export const toolLoader = new ToolLoader();
export default toolLoader;
