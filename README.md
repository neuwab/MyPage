# 少年游

> 欲买桂花同载酒，终不似，少年游

一个持续生长的个人算法与应用收藏馆：用交互式 HTML 演示算法、论文证明和应用想法，按自定义分类整理，方便搜索、回顾和后续扩展。

## 本地预览

直接双击打开根目录的 `index.html` 即可（所有数据通过 `data/catalog.js` 加载，兼容 `file://`）。

也可以启动一个本地静态服务器：

```bash
python -m http.server 8000
# 打开 http://localhost:8000
```

## 目录结构

```text
.
├─ index.html                    # 门户首页：分类、搜索、卡片列表
├─ view.html                     # 阅读器：?slug=... 用 iframe 载入展品
├─ TEMPLATE.html                 # 交互演示模板（新增展品必读）
├─ assets/
│  ├─ site.css                   # 门户与阅读器样式
│  ├─ theme.js                   # 浅色/深色主题
│  ├─ hub.js                     # 首页筛选/搜索/渲染
│  └─ viewer.js                  # 阅读器逻辑
├─ data/
│  ├─ site.json                  # 站点信息 + 自定义分类（手工维护，源头）
│  ├─ catalog.json               # 自动生成：机器可读的完整索引
│  └─ catalog.js                 # 自动生成：catalog.json 的浏览器包装
├─ demos/
│  ├─ frequent-directions/
│  │  ├─ index.html              # 展品本体（自包含 HTML）
│  │  └─ meta.json               # 展品元数据（手工维护）
│  └─ <其他展品>/
├─ scripts/
│  └─ build_catalog.py           # 扫描 meta.json，生成 catalog.* 并做校验
├─ PAGE_GUIDE.md                 # 页面生成说明：排版、文案、交互与自检硬约束
├─ README.md
└─ .nojekyll                     # GitHub Pages：关闭 Jekyll 处理
```

数据流：

```text
data/site.json + demos/*/meta.json
        │  python scripts/build_catalog.py
        ▼
data/catalog.json（机器可读）+ data/catalog.js（浏览器可用）
        │
        ▼
index.html / view.html
```

## 新增一个展品

1. 选一个 `slug`：只能用小写字母、数字和连字符，例如 `frequent-directions`。
2. 复制模板并填入内容：

   ```bash
   mkdir -p demos/<slug>
   cp TEMPLATE.html demos/<slug>/index.html
   ```

3. 创建 `demos/<slug>/meta.json`，例如：

   ```json
   {
     "slug": "my-algorithm",
     "title": "算法名称",
     "subtitle": "一句话副标题",
     "summary": "一两句话说明这个演示讲了什么、为什么值得看。",
     "category": "algorithms",
     "tags": ["标签一", "标签二"],
     "keywords": ["英文别名", "中文别名", "作者名", "论文关键词"],
     "paper": {
       "title": "论文标题",
       "authors": ["作者"],
       "year": 2024,
       "venue": "会议/期刊",
       "url": "https://..."
     },
     "difficulty": "中等",
     "status": "已整理",
     "date": "2026-12-17",
     "featured": true
   }
   ```

4. 重新生成目录数据：

   ```bash
   python scripts/build_catalog.py
   ```

5. 打开 `index.html` 检查卡片、搜索和演示页面。只想校验数据时运行：

   ```bash
   python scripts/build_catalog.py --check
   ```

脚本会检查：`slug` 是否与目录名一致、分类是否已定义、日期格式、`entry` 指向的文件是否存在等。

## 自定义分类

分类完全由 `data/site.json` 驱动，修改后运行一次构建脚本即可，不需要改任何前端代码。

```json
{
  "id": "finance",
  "name": "金融",
  "description": "定价、风险、投资组合、市场微观结构与量化应用。",
  "color": "#12805f"
}
```

- `id`：分类的稳定标识（小写字母/数字/连字符），展品的 `category` 填它。
- `name`：门户上显示的名称。
- `description`：选中该分类时显示的说明。
- `color`：分类圆点和激活态的颜色（`#RRGGBB`）。
- 每个展品有一个主分类 `category`；跨领域的主题用 `tags` 交叉标注。
- 已经预置了「算法与理论 / 机器学习 / 金融 / 具身智能 / 其他」五个分类，可以直接改成你需要的体系。
- 未配置的分类会被构建脚本拒绝，避免拼写错误悄悄产生孤立分类。

## 元数据字段

| 字段 | 必填 | 说明 |
| --- | --- | --- |
| `slug` | 是 | 唯一标识，必须与 `demos/` 下的目录名一致 |
| `title` | 是 | 展品标题 |
| `summary` | 是 | 卡片摘要与搜索内容 |
| `category` | 是 | 主分类 id，必须在 `data/site.json` 中定义 |
| `date` | 是 | `YYYY-MM-DD`，用于排序和展示 |
| `subtitle` | 否 | 副标题 |
| `tags` | 否 | 标签数组，卡片上可点击按标签搜索 |
| `keywords` | 否 | 检索别名/中英文同义词/作者名等，专门提升搜索召回率 |
| `paper` | 否 | `{ title, authors, year, venue, url }`，结构化论文信息 |
| `difficulty` | 否 | 难度标识，留给后续筛选/展示 |
| `status` | 否 | 整理状态，例如「已整理 / 待复习」 |
| `featured` | 否 | 是否精选，留给后续首页推荐 |
| `entry` | 否 | 入口文件，默认 `demos/<slug>/index.html` |

`searchText` 字段由脚本自动生成，包含标题、副标题、摘要、分类、标签、关键词、论文信息和日期，不需要手写。

## 演示模板规范（`TEMPLATE.html`）

> 生成或改写页面前请先读根目录的 [`PAGE_GUIDE.md`](PAGE_GUIDE.md)：里面规定了字体角色、字号档位、标签与容器上限、文案口径、响应式与提交前自检清单。

所有算法的交互演示都尽量遵循同一套外壳，避免「各玩各的」：

- **单页长文结构（默认）**：`hero` → 左侧/顶部目录 → 多个 `section.step` 顺序阅读。每节自带状态面板、推导和提示，读者上下滚动即可；不再做整页分步翻页，避免每步高度不同导致按钮/内容跳动。
- **自包含、无外部 CDN 依赖**：CSS/JS 尽量全部内联；确需共享第三方库（如 KaTeX）时，放到 `assets/vendor/` 并在 demo 内用相对路径引用，不要引用公网 CDN，确保离线可用、GitHub Pages 上不会因外链失效。
- **固定小节结构**：`.step-head`（编号 + 标题）→ `.state-panel`（当前状态）→ `.step-body`（`.line` 推导行 + `.note` 提示段）。
- **目录联动**：左侧目录在桌面端 sticky，小屏自动变成顶部横向滚动条；滚动时自动高亮当前小节（IntersectionObserver）。
- **局部交互**：交互只放在单个 section 内部（例如 FD 演示里的选择 x 按钮），用事件委托更新局部 DOM，不影响其他小节高度。
- **主题**：使用同一套 CSS 变量，支持系统深浅色和阅读器同步的 `data-theme`。
- **不要写返回主页链接**：外层 `view.html` 已提供顶部栏、返回主页和新标签打开。
- **内容与渲染分离**：内容放进 `S` 数组，每节提供 `nav`、`title`、`state`、`body()`；辅助函数 `L()` 写推导行、`N()` 写提示段。
- **矩阵类证明**：可参考 `demos/frequent-directions/index.html` 里的 `M()` 矩阵渲染器。

模板文件本身是一个可运行的单页二分法示例，直接打开就能看到最终效果。

## 阅读器笔记与反馈

阅读器 `view.html` 右下角提供「笔记」抽屉（`assets/notes.js`、`assets/notes.css`），不写入 `catalog.json`，也不修改各个展品页面。

- 笔记保存在当前浏览器的 `localStorage`（键名 `algo-notes-v1`），绑定线上域名与浏览器；不在本地仓库中。
- 类型：`insight`（心得，仅本地保存）、`suggestion`（改进建议）、`bug`（问题反馈）。
- 状态：`open` / `resolved`；可编辑、删除、按类型筛选、只看未解决、查看全部展品。
- 新建笔记会自动记录当前展品 `slug`、展品标题、当前小节 `id` 与标题（通过同源 iframe 读取；`file://` 下退化为只记展品）。
- 笔记正文支持 Markdown（标题、粗体/斜体、删除线、列表、引用、代码块、行内代码、链接、分隔线）和 KaTeX 数学公式（`$...$`、`\(...\)`、`$$...$$`、`\[...\]`），编辑时可点「预览」查看渲染效果；公式依赖已本地化的 `assets/vendor/katex`，不访问外网。
- 桌面端打开时阅读器内容左移、笔记抽屉从右侧推入，不遮挡不虚化页面；可拖动抽屉左边缘调整宽度（`320–760px`，宽度保存在 `algo-notes-width`），双击恢复默认宽度，键盘方向键可微调；窄屏下抽屉全屏展开。
- 抽屉底部支持导出 / 导入 JSON 作为备份。

### 提交给模型处理

`suggestion` 和 `bug` 类型的笔记可以点击「提交到 GitHub」，在 `neuwab/MyPage` 生成预填的 Issue：

- 标题格式：`[note][bug|suggestion] <slug> · <小节标题> · <正文摘要>`
- 正文包含固定字段：`类型 / 展品 / 小节 / 页面 / 时间 / 正文`
- 提交后可在笔记上「关联 Issue」保存 Issue 链接；本地笔记会记录 `issueUrl`、`issueNumber`、`submittedAt`。

模型处理反馈时，可先拉取开放 Issue：

```bash
gh issue list --repo neuwab/MyPage --state open --search "[note] in:title" --json number,title,body
```

按正文里的 `类型`、`展品`、`小节` 定位到 `demos/<slug>/index.html` 对应位置修改，验证后关闭 Issue。心得类笔记只留在用户浏览器里，不会进入公开仓库。

## 检索地基

当前的数据设计已经为后续检索/知识库做好了准备：

- `data/catalog.json` 是结构化的完整索引，包含每个展品规范化后的元数据、分类计数和 `searchText`。
- 稳定 `slug` 可直接作为 URL 参数（`view.html?slug=...`）和未来向量库/数据库的主键。
- `keywords` 解决同义词和别名召回；`tags` 负责交叉主题；`category` 负责粗粒度分类。
- 首页搜索规则：按空白分词、支持引号短语，多个词默认 AND；匹配范围覆盖标题、摘要、标签、关键词、分类和论文信息。
- 首页搜索/分类状态会同步到 URL（`?q=...&category=...`），方便分享和定位。
- 以后要升级全文检索，可以直接引入 Pagefind / Fuse.js，或把 `catalog.json` 喂给本地脚本/大模型做 RAG；不需要改动展品本身。

## 部署到 GitHub Pages

1. 在 GitHub 创建一个公开仓库（例如 `algo-notes`）。
2. 在项目根目录初始化并推送：

   ```bash
   git init
   git add .
   git commit -m "Initial commit"
   git branch -M main
   git remote add origin https://github.com/<用户名>/<仓库名>.git
   git push -u origin main
   ```

3. 打开仓库的 **Settings → Pages**：
   - Source 选择 **Deploy from a branch**
   - Branch 选择 `main`，目录选择 `/ (root)`
   - 保存后等待 1–2 分钟
4. 访问 `https://<用户名>.github.io/<仓库名>/`。

说明：

- 页面内全部使用相对路径，仓库名作为子路径不会出问题。
- `.nojekyll` 已加入，避免 Jekyll 处理特殊文件。
- 免费账户的 GitHub Pages 需要仓库公开；不要把私人笔记或敏感信息放进这个仓库。
- 之后每次 `git push` 都会自动更新页面。
- 想用自己的域名时，在仓库根目录添加 `CNAME` 文件即可。
