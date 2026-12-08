# Inkdown

单文档 Markdown 编辑器。启动后直接写作，编辑区即时排版，点击「预览」查看完整渲染，再点「返回编辑」继续写作。预览支持表格、任务列表、代码高亮和数学公式。

桌面版支持新建、打开、保存和另存为 Markdown 文件。更改需要手动保存。浏览器版可以打开文件并下载编辑后的副本。

运行 `pnpm install` 后，使用 `pnpm desktop` 启动桌面版，或使用 `pnpm dev` 启动浏览器版。使用 `pnpm test` 运行测试，`pnpm build` 构建前端。

## 目录结构

- `src/`：共享前端（React + CodeMirror），两套桌面壳复用同一份代码
- `desktop/electron/`：Electron 壳（主进程、preload）
- `desktop/tauri/`：Tauri 壳（Rust 后端、配置与图标）
- `desktop/scripts/`：桌面端开发与打包脚本

`pnpm desktop` 启动 Electron 开发壳（端口 5173），`pnpm desktop:tauri` 启动 Tauri 开发壳（端口 5174），`pnpm desktop:tauri:build` 打包 Tauri 正式版。
