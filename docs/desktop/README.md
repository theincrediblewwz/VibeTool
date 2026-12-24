# VibeTool 桌面版交接

VibeTool 0.2.0 增加桌面入口。macOS 与 Windows 从同一份源码构建。网页的 React 界面、Node 服务和任务写回逻辑共用一套实现。

- [macOS 实施过程与验收](MACOS.md)
- [Windows 构建与接手](WINDOWS.md)

## 0.5.2 工作台与长列表

工作台显示当前批次的状态和待确认数。任务路线可按编号、标题、长期目标或阶段筛选，回车定位到完整目录，Esc 清空。待确认提案留在首屏，已确认的方案折叠后保留页码。目录和详情的展开行支持左右方向键、空格和回车。全局搜索可用上下方向键定位结果。

架构、资源说明和执行记录支持标题、列表、强调与代码块的阅读排版，可在同一页切回原文。用户原话保持逐字显示。美术资源按项目内的类别数量排列，其他类别在“更多分类”里，旧标签仍可筛选。“仅看缩略图”只显示有本机图片或合成图的资源。

导图中点击缩略总览的节点可放大操作。图文表格按宽度固定行号、首列及适用的名称列，翻页从首行开始。工作记录切换到按批次浏览时保留选中的详情。AI 接入的两个 JSON 示例可直接复制。

本次没有数据库迁移，CLI 和 AI 写入格式不变。[Mac 同步与复验](MACOS.md)

## 0.5.1 用户原话与 Windows 升级

两端共用[用户原话](../../README.md#用户原话)的界面、项目库和 CLI。在 Mac 获取 Windows 分支提交后，复跑 `npm test`、`npm run desktop:package` 与 `node scripts/verify-desktop.mjs`，并在工作记录里验证复制长文与恢复归档。Windows 的[本机入口检查](WINDOWS.md#每次本机更新)只用于本机安装，不在 Mac 或 CI 中运行。

## 0.5.0 开发版

[Prompt、项目白板、图文表格与 AI 协作](STUDIO.md) 基于 0.4.3 的双端代码。尚未合入主分支时，Mac 端请取 `codex/windows-v0.3.0` 的对应提交复验。Windows 本地验收不会触发主分支的发布。

## 双端构建与复验

0.4.3 整合了 `codex/windows-v0.3.0` 上截至 `fff81c6` 的六次改动。跨设备继续开发时取最新 `main`，或取同一个发布标签。功能、数据库、CLI 和版本号由两端共用。Windows 保留托盘和自绘窗口按钮，Mac 保留 Dock 和原生窗口按钮。快捷键见[使用说明](../../README.md)。

[Desktop parity](../../.github/workflows/desktop.yml) 在主分支推送、拉取请求和手动触发时分别构建 macOS arm64 和 Windows x64。两端分别运行自动测试，再用 `node scripts/verify-desktop.mjs` 启动打包后的程序，在临时目录用包内 CLI 验证版本、单读、批量读取和部分失败。构建产物由对应任务保存。屏幕录制授权、真实快捷键、听写和高分屏交互仍需本机验收。

- [美术资源与交互稿](ART-REVIEW.md)
- [录屏与反馈](FEEDBACK.md)
- [批量读取](BATCH-READ.md)

## 架构与源文件

| 职责 | 入口 |
| --- | --- |
| 工作台、任务路线、架构、资源与记录的界面 | `src/app.jsx`、`src/dialogs.jsx`、`src/operations.jsx` |
| 本地 HTTP、任务及审批逻辑 | `server/index.js`、`server/domain.js` |
| 项目登记、独立数据库、旧库迁移与附件 | `server/workspace.js`、`server/store.js` |
| 命令行绑定和发现桌面后台 | `bin/vibetool.js`、`server/local-paths.js` |
| 交互稿、录屏、反馈草稿与对话 | `desktop/preview.js`、`desktop/feedback.js`、`desktop/codex.js`、`src/recorder.js`、`src/player.jsx` |
| 系统窗口、目录选择和后台生命周期 | `desktop/main.js`、`desktop/preload.cjs` |
| macOS 与 Windows 打包入口、图标 | `desktop/package.js`、`desktop/icon.*` |

Electron 主进程创建桌面窗口和一个后台进程。后台运行与网页版相同的服务器，监听本机地址。应用写出运行信息，CLI 的 `--desktop` 通过它找到后台。关闭窗口后后台继续服务，退出应用时清理运行信息并关闭后台。

应用目录里的 `catalog.sqlite` 保存项目登记、通用法则和针对通用法则的提案。每个项目的 `.vibetool/project.sqlite` 保存独立的任务、流程、架构、工作记录、资源和附件。项目也可以指定已有的外部数据目录。服务读取时按编号选择项目库。含项目登记和项目数据的操作使用一个 SQLite 事务提交。

桌面打包仅装入已构建的网页、公共服务代码、CLI 和桌面入口。项目数据库和本机运行配置随使用者的文件夹管理。需要传给另一设备的项目数据，通过「AI 接入 → 导出项目数据库」生成快照。

## 设计依据

- 桌面窗口启用隔离和沙箱，系统目录选择仅开放给本机工作台。 [Electron 安全指南](https://www.electronjs.org/docs/latest/tutorial/security)
- 后台使用 Electron 的独立 Node 进程入口。 [Electron Utility Process](https://www.electronjs.org/docs/latest/api/utility-process)
- 跨 SQLite 文件提交采用回滚日志。项目导出用 SQLite 创建一致快照。 [SQLite 附加数据库](https://www.sqlite.org/lang_attach.html) · [SQLite 备份机制](https://sqlite.org/backup.html)
