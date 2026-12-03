# VibeTool 桌面版交接

VibeTool 0.2.0 增加桌面入口。macOS 与 Windows 从同一份源码构建。网页的 React 界面、Node 服务和任务写回逻辑共用一套实现。

- [macOS 实施过程与验收](MACOS.md)
- [Windows 构建与接手](WINDOWS.md)

## 架构与源文件

| 职责 | 入口 |
| --- | --- |
| 工作台、任务路线、架构、资源与记录的界面 | `src/app.jsx`、`src/dialogs.jsx`、`src/operations.jsx` |
| 本地 HTTP、任务及审批逻辑 | `server/index.js`、`server/domain.js` |
| 项目登记、独立数据库、旧库迁移与附件 | `server/workspace.js`、`server/store.js` |
| 命令行绑定和发现桌面后台 | `bin/vibetool.js`、`server/local-paths.js` |
| 系统窗口、目录选择和后台生命周期 | `desktop/main.js`、`desktop/preload.cjs` |
| macOS 与 Windows 打包入口、图标 | `desktop/package.js`、`desktop/icon.*` |

Electron 主进程创建桌面窗口和一个后台进程。后台运行与网页版相同的服务器，监听本机地址。应用写出运行信息，CLI 的 `--desktop` 通过它找到后台。关闭窗口后后台继续服务，退出应用时清理运行信息并关闭后台。

应用目录里的 `catalog.sqlite` 保存项目登记、通用法则和针对通用法则的提案。每个项目的 `.vibetool/project.sqlite` 保存独立的任务、流程、架构、工作记录、资源和附件。项目也可以指定已有的外部数据目录。服务读取时按编号选择项目库。含项目登记和项目数据的操作使用一个 SQLite 事务提交。

桌面打包仅装入已构建的网页、公共服务代码、CLI 和桌面入口。项目数据库和本机运行配置随使用者的文件夹管理。需要传给另一设备的项目数据，通过「AI 接入 → 导出项目数据库」生成快照。

## 设计依据

- 桌面窗口启用隔离和沙箱，系统目录选择仅开放给本机工作台。 [Electron 安全指南](https://www.electronjs.org/docs/latest/tutorial/security)
- 后台使用 Electron 的独立 Node 进程入口。 [Electron Utility Process](https://www.electronjs.org/docs/latest/api/utility-process)
- 跨 SQLite 文件提交采用回滚日志。项目导出用 SQLite 创建一致快照。 [SQLite 附加数据库](https://www.sqlite.org/lang_attach.html) · [SQLite 备份机制](https://sqlite.org/backup.html)
