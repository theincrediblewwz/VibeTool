# Windows 接手步骤

从 GitHub 克隆 VibeTool。使用 Node.js 24 及以上版本。在 PowerShell 进入仓库根目录，先验证与 macOS 共用的程序，再用同一打包入口构建。

```powershell
npm ci
npm test
npm run desktop
npm run desktop:package -- --platform=win32 --arch=x64
```

`npm run desktop` 会打开窗口，可以先完成界面确认再退出并运行打包。Windows ARM64 请把 `x64` 换成 `arm64`。打包输出在 `release/VibeTool-win32-x64/`，入口是同目录的 `VibeTool.exe`。发布前在目标 Windows 机器验证，不同架构的输出分别检查。

Windows 应用登记库和运行信息默认使用 `%APPDATA%\VibeTool`。若使用独立的测试配置，要给桌面应用和 CLI 同时设置相同的 `VIBETOOL_HOME`。

## 导入 macOS 工作过程

1. 解压交接文件夹。项目快照位于其中的 `project-data/project.sqlite`。文档和截图可以直接查看。
2. 打开 Windows 桌面工作台，创建「VibeTool macOS」项目。把 Windows 上的源码目录填作「仓库目录」，将解压后的 `project-data` 指定为「外部数据目录」，保存时会读入原有项目编号、批次和记录。
3. 从浏览器或桌面打开「工作记录」，读完三个批次的验证结果。查看「架构与决策」和「资源库」，沿文件路径找到共用实现及 Mac 的打包入口。
4. 如果 Windows 开发需要自己的长期记录，在工作台另建「VibeTool Windows」项目，给它单独的仓库位置或独立项目目录。通过 CLI 先领一批，再写回 Windows 的实际结果。macOS 项目记录可继续作为实现参考。

源代码对应同一套工作台、Node 后台和项目 SQLite。优先验证 Windows 专属适配点，包含安装包、目录选择、路径和托盘。

## Windows 验收

- 窗口加载工作台，中文文件名和包含空格的路径能保存，系统目录选择可以回填。
- 两个测试仓库分别用 `vibetool link --project 项目编号 --desktop` 绑定，通过一次领批、进展回填、验收回填和重启接续。
- 在「AI 接入」导出其中一个项目，再用独立应用数据目录恢复。工作记录、资源附件和项目编号一致。
- 关闭窗口后 CLI 仍可连，双击托盘图标可重新打开，托盘菜单的退出操作会结束后台。
- 记录 `VibeTool.exe` 的架构、Windows 版本与打包结果。当前 macOS 交接提供共用代码与 Windows 构建入口，Windows 实机验收由接手任务完成。
