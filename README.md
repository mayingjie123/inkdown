# Inkdown

一个 **本地优先** 的 Markdown 桌面编辑器：打开任意文件夹，直接读写磁盘上的 `.md` 文件。没有账号、没有云端、没有私有格式。

![Inkdown 截图](docs/screenshot.png)

## 快速开始

```bash
pnpm install
pnpm desktop      # 启动桌面客户端（Vite + Electron）
```

或直接打开已打包的应用 / 安装包：

```bash
open release/mac-arm64/Inkdown.app       # 免安装运行
open release/Inkdown-1.1.0-arm64.dmg     # 挂载 DMG 后拖入「应用程序」
open release/Inkdown-1.1.0-arm64-mac.zip # 解压即用的应用副本
```

浏览器预览（仅用于查看界面，不能读写本地文件）：

```bash
pnpm dev          # http://127.0.0.1:5173
```

## 文件如何工作

- **打开文件夹**：递归读取其中的 `.md` / `.markdown` / `.txt`，自动忽略 `node_modules`、`.git`、`dist` 等目录。
- **自动保存**：停止输入约 700ms 后写回原文件；`⌘S` 可立即保存。
- **原子写入**：先写临时文件再重命名，避免中途崩溃损坏原文件。
- **外部修改**：文件被其他程序改动时自动同步；若本地也有未保存修改，会提示选择载入磁盘版本或用本地版本覆盖。
- **删除**：文件移入系统废纸篓，可在 Finder 中恢复，而不是永久删除。
- **重命名**：直接编辑顶部标题，即重命名磁盘文件。
- **关闭保护**：窗口关闭前会同步刷写未保存内容。
- 所有文件以 UTF-8 保存，保持标准 Markdown。

## 功能

- 编辑 / 分栏 / 预览三种视图，可拖动分栏、同步滚动
- 实时预览：GFM 表格、任务列表、代码高亮、KaTeX 数学公式
- 文件树、文件搜索、标题大纲、任务勾选
- 格式工具栏与快捷键：加粗、斜体、标题、列表、链接、图片、表格、代码块
- 导出 Markdown 副本、独立 HTML 网页，或通过系统打印为 PDF
- 深色模式、macOS 原生标题栏、拖拽文件 / 文件夹打开
- 最近文件夹、启动时恢复上次工作区与文件

## 快捷键

| 功能 | 快捷键 |
| --- | --- |
| 新建文件 | `⌘N` |
| 打开文件 | `⌘O` |
| 打开文件夹 | `⇧⌘O` |
| 保存 | `⌘S` |
| 另存为 | `⇧⌘S` |
| 切换侧栏 | `⌘\` |
| 编辑 / 分栏 / 预览 | `⌘1` / `⌘2` / `⌘3` |
| 搜索文件 | `⇧⌘F` |
| 在文档中查找 | `⌘F` |
| 深色模式 | `⇧⌘D` |

## 开发命令

```bash
pnpm test         # 渲染层单测 + 真实文件系统测试
pnpm typecheck    # TypeScript 检查
pnpm build        # 生产构建
pnpm desktop:build # 打包 .dmg 与 .zip 到 release/
pnpm pack         # 仅生成 .app（不生成安装包）
```

## 目录结构

```
electron/
  main.cjs            主进程：窗口、原生菜单、文件对话框、文件监听
  preload.cjs         安全的 contextBridge API（contextIsolation + sandbox）
  fs-utils.cjs        文件遍历、原子写入、唯一文件名
src/
  App.tsx             工作区状态、文件读写、自动保存、冲突处理
  components/         侧栏文件树、编辑器、预览、工具栏、启动页
  lib/desktop.ts      渲染层桌面 API 类型与桥接
  lib/workspace.ts    文件树构建、路径与标题工具
```

## 安全

- 渲染进程启用 `contextIsolation` 与 `sandbox`，禁用 Node 集成。
- 仅通过预加载脚本暴露必要的文件操作；外部链接交给系统浏览器打开。
- 预览默认不渲染原始 HTML，避免文档中的脚本注入。

## 数据与隐私

Inkdown 不包含任何网络上报逻辑。你的 Markdown 文件始终留在本机；应用只会在系统 `userData` 目录保存最近打开的文件夹列表和界面偏好（主题、视图模式）。

## 打包说明

应用未签名，因此首次打开时 macOS 可能提示“无法验证开发者”。可在“系统设置 → 隐私与安全性”中选择“仍要打开”，或使用本地开发命令 `pnpm desktop` 运行。
