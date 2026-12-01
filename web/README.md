# 都是为了你好 · 纯静态网页版

把原 Godot/C# 客户端的核心规则 1:1 迁移为 TypeScript 纯静态站点：无后端、无数据库，存档与设置只保存在浏览器 `localStorage`。生产构建可直接放进任意静态目录、itch.io zip 或 GitHub Pages 子目录。

## 前置要求

- Node.js 20+
- 美术源图 `client/art/**/*.png` 已在仓库中（约 574 张）

## 本地运行

```powershell
# 1. 安装网页依赖
cd web
npm ci

# 2. 压缩美术并生成清单（仓库根目录执行；读取 client/art，输出 web/public/art 与 src/art/artManifest.generated.ts）
cd ..
node scripts/optimize-art.mjs

# 3. 类型检查 / 单元测试 / 生产构建
cd web
npm run typecheck
npm test
npm run build

# 4. 本地预览生产构建（默认 http://localhost:4173）
npm run preview
```

`web/public/art/` 是 `optimize-art.mjs` 的生成物，已在 `.gitignore` 中忽略；重新拉取仓库后必须先跑一次该脚本。

## 三条零成本发布路线

### 1. Cloudflare Pages（推荐，自动构建）

1. Cloudflare Dashboard → Workers & Pages → Create → Pages → Connect to Git，选择本仓库。
2. 构建配置：
   - **Root directory**：`web`
   - **Build command**：`npm ci && node ../scripts/optimize-art.mjs && npm run build`
   - **Build output directory**：`dist`
   - **环境变量**：`NODE_VERSION=20`
3. 保存并部署。之后每次推送都会自动重建。

### 2. itch.io（zip 上传）

```powershell
cd web
npm ci
npm run build
Compress-Archive -Path dist\* -DestinationPath afyg-web.zip -Force
```

在 itch.io 新建项目 → Uploads 上传 `afyg-web.zip` → 勾选 **This file will be played in the browser** → Embed 选项选择 `Click to launch in fullscreen`，建议视口 `1280 × 720`。`vite.config.ts` 已设置 `base: './'`，zip 解压到任意子路径都能运行。

> 注意：本地产出 `dist/` 前需先在仓库根目录执行 `node scripts/optimize-art.mjs`，否则 `web/public/art/` 为空，构建会缺少美术。

### 3. GitHub Pages（手动触发）

仓库内提供 [`.github/workflows/deploy-web.yml`](../.github/workflows/deploy-web.yml)：

1. 仓库 Settings → Pages → Source 选择 **GitHub Actions**。
2. Actions → **Deploy Web (GitHub Pages)** → Run workflow。
3. 工作流会依次执行 `npm ci`、美术压缩、类型检查、单元测试、生产构建，并把 `web/dist` 发布为 Pages 站点。

由于构建使用相对路径，无需为仓库名配置 `base`，`https://<user>.github.io/<repo>/` 子目录可直接访问。

## 目录速览

| 路径 | 说明 |
| --- | --- |
| `src/core/` | 由 C# 迁移的纯规则层（权威状态、投影、回合流、结局） |
| `src/app/` | 本地对局调度、AI 补位、存档与设置 |
| `src/screens/` | 启动、主菜单、建卡、对局、终章复盘、图鉴、设置 |
| `src/styles/` | 纸感视觉、异化滤镜、响应式布局 |
| `public/art/` | `optimize-art.mjs` 生成的 WebP 美术（不入库） |
| `tests/` | 单元测试与 10 组 C# 黄金快照对齐 |

## 存档说明

- 自动存档键：`afyg_web_autosave_v1`（种子 + 意图日志，可确定性重放）
- 结局图鉴键：`afyg_web_endings_v1`
- 设置键：`afyg_web_settings_v1`
- 存档导出/导入/清空在「设置 → 存档」中完成；导入的 JSON 会先校验 `schemaVersion` 与必要字段。
