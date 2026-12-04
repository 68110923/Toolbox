/**
 * Toolbox — Application Entry Point
 */

import { router } from './core/router.js';
import state from './core/state.js';
import { toolLoader } from './loader.js?v=20261204c';
import { storage } from './utils/storage.js';
import { $, createElement } from './utils/dom.js';
import { icon } from './utils/icons.js';

class App {
  constructor() {
    this._manifest = null;
    this._unsubscribers = [];
  }

  async init() {
    const savedTheme = storage.get('theme', 'light');
    state.set('theme', savedTheme);
    document.documentElement.setAttribute('data-theme', savedTheme);

    this._hydrateIcons();
    await this._renderNavigation();
    toolLoader.setContainer('tool-app');
    this._setupThemeToggle();
    this._setupRoutes();
    router.init();
  }

  _hydrateIcons() {
    document.querySelectorAll('[data-icon]').forEach(el => {
      el.innerHTML = icon(el.dataset.icon);
    });
  }

  async _loadManifest() {
    try {
      const resp = await fetch(`/Toolbox/tools-manifest.json?v=${Date.now()}`);
      this._manifest = await resp.json();
      return this._manifest.tools;
    } catch (err) {
      console.error('[App] Failed to load manifest:', err);
      return [];
    }
  }

  async _renderNavigation() {
    const tools = await this._loadManifest();
    this._renderSidebar(tools);
    this._renderMobileTabs(tools);
    this._subscribeActiveState();
  }

  _renderSidebar(tools) {
    const nav = $('.sidebar-nav');
    if (!nav) return;

    nav.innerHTML = '';
    nav.appendChild(createElement('div', { className: 'sidebar-section-title' }, '股票工具'));

    tools.forEach(tool => {
      const iconEl = createElement('span', { className: 'sidebar-item-icon' });
      iconEl.innerHTML = icon(tool.icon);

      nav.appendChild(createElement('button', {
        className: 'sidebar-item',
        type: 'button',
        dataset: { route: `/${tool.id}` },
        title: tool.description,
        'aria-label': tool.name,
        onclick: () => router.navigate(`/${tool.id}`)
      }, [
        iconEl,
        createElement('span', { className: 'sidebar-item-label' }, tool.name)
      ]));
    });
  }

  _renderMobileTabs(tools) {
    const tabs = $('#mobile-tabs');
    if (!tabs) return;

    tabs.innerHTML = '';
    tools.forEach(tool => {
      const btn = createElement('button', {
        className: 'mobile-tab',
        type: 'button',
        dataset: { route: `/${tool.id}` },
        title: tool.name,
        onclick: () => router.navigate(`/${tool.id}`)
      });
      btn.innerHTML = icon(tool.icon);
      btn.appendChild(createElement('span', {}, tool.shortName || tool.name));
      tabs.appendChild(btn);
    });
  }

  _subscribeActiveState() {
    this._unsubscribers.push(
      state.subscribe('change:currentTool', ({ value }) => {
        document.querySelectorAll('.sidebar-item[data-route], .mobile-tab[data-route]').forEach(el => {
          const active = el.dataset.route === `/${value}`;
          el.classList.toggle('active', active);
          if (active) el.setAttribute('aria-current', 'page');
          else el.removeAttribute('aria-current');
        });

        const titleEl = $('.topbar-title');
        const toolInfo = this._manifest?.tools.find(t => t.id === value);
        if (titleEl) titleEl.textContent = value ? (toolInfo?.name || value) : 'Toolbox';
      })
    );
  }

  _setupRoutes() {
    router.on('/', async () => {
      state.set('currentTool', null);
      await toolLoader.destroy();
      await this._renderHomepage();
    });

    router.on('*', async (route) => {
      if (route.path === '/') return;
      const toolId = route.path.replace(/^\//, '');
      state.set('currentTool', toolId);
      await toolLoader.load(toolId);
    });
  }

  async _renderHomepage() {
    const container = $('#tool-app');
    if (!container) return;

    if (!this._manifest) await this._loadManifest();
    const tools = this._manifest?.tools || [];

    container.innerHTML = `
      <div class="home fade-in">
        <div class="home-header">
          <h1 class="home-title">Toolbox</h1>
          <p class="home-subtitle">A 股行情与策略工具</p>
        </div>
        <div class="home-list">
          ${tools.map(t => `
            <button class="home-card" type="button" data-tool="${t.id}">
              <span class="home-card-icon">${icon(t.icon)}</span>
              <span class="home-card-text">
                <span class="home-card-name"></span>
                <span class="home-card-desc"></span>
              </span>
              <span class="home-chevron">${icon('chevron')}</span>
            </button>
          `).join('')}
        </div>
      </div>
    `;

    container.querySelectorAll('.home-card').forEach(card => {
      const tool = tools.find(t => t.id === card.dataset.tool);
      if (!tool) return;
      card.querySelector('.home-card-name').textContent = tool.name;
      card.querySelector('.home-card-desc').textContent = tool.description;
      card.addEventListener('click', () => router.navigate(`/${tool.id}`));
    });
  }

  _setupThemeToggle() {
    const toggleBtn = $('#theme-toggle');
    const toggleTop = $('#theme-toggle-top');
    const themeIcon = $('#theme-icon');
    const themeIconTop = $('#theme-icon-top');
    const themeLabel = $('#theme-label');

    const updateUI = (theme) => {
      const isDark = theme === 'dark';
      const svg = icon(isDark ? 'sun' : 'moon');
      document.documentElement.setAttribute('data-theme', theme);
      if (themeIcon) themeIcon.innerHTML = svg;
      if (themeIconTop) themeIconTop.innerHTML = svg;
      if (themeLabel) themeLabel.textContent = isDark ? '亮色模式' : '暗色模式';

      const label = isDark ? '切换到亮色模式' : '切换到暗色模式';
      [toggleBtn, toggleTop].forEach(btn => {
        if (!btn) return;
        btn.setAttribute('aria-label', label);
        btn.setAttribute('title', label);
      });
      document.getElementById('theme-color')?.setAttribute('content', isDark ? '#000000' : '#f2f2f7');
    };

    const toggle = () => {
      const next = state.get('theme') === 'light' ? 'dark' : 'light';
      state.set('theme', next);
      storage.set('theme', next);
      updateUI(next);
    };

    [toggleBtn, toggleTop].forEach(btn => {
      if (btn) btn.addEventListener('click', toggle);
    });

    updateUI(state.get('theme'));
  }
}

const app = new App();

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => app.init());
} else {
  app.init();
}
