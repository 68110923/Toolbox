# 🔧 Toolbox

> A 股行情与策略工具 — 纯前端，零依赖，浏览器中即开即用。

[![GitHub Pages](https://img.shields.io/badge/GitHub%20Pages-deployed-blue)](https://68110923.github.io/Toolbox/)

## 工具列表

| 工具 | 描述 |
|------|------|
| 📈 **股票涨幅计算** | 输入股票名称或代码，滑动查看以任意交易日为基准的涨跌幅 |
| 📅 **日期替换** | 将策略文本中的今天/昨天/前天替换为实际 A 股交易日 |

## 本地开发

无需构建工具，直接在浏览器中打开即可：

```bash
# 使用本地服务器（推荐，避免 CORS 问题）
cd Toolbox
python3 -m http.server 8080
# 或使用 npx serve .
# 或使用 VS Code Live Server
```

然后访问 `http://localhost:8080`

> ⚠️ 注意：由于代码中使用 `/Toolbox/` 作为 GitHub Pages 的根路径前缀，本地开发时如果不在 `/Toolbox` 子目录下运行，需要手动修改 `index.html`、`404.html` 和 `main.js` 中的路径前缀为 `/`。

## 添加新工具

1. 复制 `tools/_template/` 目录为 `tools/your-tool-name/`
2. 修改三个文件：
   - `index.html` — 工具 UI（使用 `.tool-{name}` 类名前缀）
   - `style.css` — 工具专属样式（`.tool-{name}` 前缀避免污染）
   - `script.js` — 工具逻辑（见下方模板）
3. 在 `tools-manifest.json` 中添加工具信息，`icon` 使用 `assets/js/utils/icons.js` 中的图标名（如 `chart`、`calendar`）

### 工具脚本模板

```javascript
export function init(container) {
  // 挂载 DOM、绑定事件、初始化状态
}

export function destroy() {
  // 清理定时器、解绑事件、重置状态
}
```

## 技术栈

- **纯 HTML + CSS + JavaScript (ES6+)** — 零外部依赖
- **哈希路由** — SPA 页面切换，支持直接 URL 访问
- **CSS Variables** — 完整的亮色/暗色主题系统
- **动态模块加载** — `import()` 按需加载工具，自动生命周期管理
- **发布-订阅状态管理** — 轻量级 Event Bus

## 项目结构

```
Toolbox/
├── index.html              # 首页
├── 404.html                # 404 错误页（含 SPA 重定向）
├── .nojekyll               # 禁用 Jekyll
├── tools-manifest.json     # 工具注册清单
├── package.json            # 仅用于本地测试
├── assets/
│   ├── css/
│   │   └── main.css        # 全局样式（主题 + 布局 + 组件）
│   └── js/
│       ├── core/
│       │   ├── router.js   # 哈希路由
│       │   └── state.js    # 状态管理
│       ├── utils/
│       │   ├── dom.js      # DOM 工具
│       │   ├── icons.js    # SVG 图标
│       │   └── storage.js  # localStorage 封装
│       ├── loader.js       # 工具动态加载器
│       └── main.js         # 入口文件
├── tests/
│   └── stock-calculator.test.js
├── tools/
│   ├── _template/          # 工具模板
│   ├── stock-calculator/   # 股票涨幅计算
│   └── date-replacer/      # 策略日期替换
└── README.md
```

## 部署

项目部署到 GitHub Pages：

1. 将代码推送到 GitHub 仓库 `68110923/Toolbox`
2. 在仓库 Settings > Pages 中设置：
   - Source: **Deploy from a branch**
   - Branch: `main`, root `/`
3. 等待几分钟，访问 `https://68110923.github.io/Toolbox/`

## 设计语言

- **风格：** iOS 风格 — 系统字体、毛玻璃侧栏与顶栏、分组卡片、系统蓝主色
- **导航：** 桌面端分组侧栏；移动端顶部胶囊分段导航，无需抽屉菜单
- **图标：** 统一使用内联 SVG，亮/暗主题切换使用太阳/月亮图标
- **响应式：** 移动端结果表格按行吸附，股票行情区至少容纳 18 行
- **字体：** system-ui / -apple-system 字体堆栈

## License

MIT
