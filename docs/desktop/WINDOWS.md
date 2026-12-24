# Windows 桌面版

正式版可在 [Releases](https://github.com/theincrediblewwz/VibeTool/releases/latest) 选对应系统的包。应用包不含用户项目库。

## 每次本机更新

在这台已配置共用入口的 Windows 开发机上，每次交付都要完成以下步骤。PowerShell 7 和 Node.js 24 需可用。CI 打包、Mac 构建和手动下载解压均不会操作本机快捷方式。

1. 核对分支、版本和工作树。为新包使用新版本号，同时更新 `package.json` 和锁文件。在仓库根执行 `npm.cmd test`、`npm.cmd run desktop:package -- --platform=win32 --arch=x64`，再运行 `node scripts/verify-desktop.mjs`。隔离工作区的程序和包内 CLI 都要通过，真实项目不得用作写入测试。
2. 查看当前工作区，确保录屏已保存、没有语音或编辑草稿、没有正在写入的 Agent。仅在安全时从托盘正常退出。0.5.1 起还可在工作台按 `Ctrl+Shift+Q`，确认「退出 VibeTool」。0.5.2 起可以直接点击左下角「本地工作区」旁的「退出」，窄窗口先展开导航。两者使用同一个确认框，默认取消。遇到未保存提示保留现场，不选择放弃，不强停后台。
3. 执行 `npm.cmd run windows:update`。脚本先复验打包程序，再校验原有目录联接、备份三个快捷方式、保留旧版联接并将共用目录指向新版本。桌面、开始菜单、任务栏原位置的快捷方式一起更新目标、图标和工作目录。脚本验证后启动桌面。若原快捷方式缺失、有自定义参数或共用目录是普通目录，保留现场并排查，不能用空白文件冒充已固定项。
4. 执行 `npm.cmd run windows:verify` 独立复查。读取三个快捷方式并分别实启 Electron 命令行探针，核对物理路径与版本。还要检查默认程序、CLI 脚本及功能、开始菜单索引和任务栏缓存、运行时版本、PID、进程路径与本机工作区响应。另用正常桌面打开本次改动的页面确认功能。任一入口不一致或仍有旧后台均属未完成，修复后重测。
5. 记录两次命令退出码与 `release/entry-checks/版本-时间/result.json`。更新记录包含 `previous`、`rollbackLink` 和快捷方式备份，验收记录必须是 `passed: true`。本机日志、备份和项目资料留在 Git 之外。同步已获授权的分支后核对远端提交。

**旧版暂时不能退出时**　只有在旧进程均直接使用独立的旧版本目录、当前工作已经保存且已完成隔离验证时，才可执行 `pwsh -NoProfile -File scripts/windows-entries.ps1 -Apply -StageOnly` 预先切换磁盘入口。此命令不会关闭或启动工作区，即使 `entriesReady` 为真也会返回非零状态。留存此次回退路径，等旧版安全退出后继续执行第 3 至 5 步。

**回退**　安全退出后，核对更新记录中的版本与绝对路径。仅在共用目录和 `rollbackLink` 均是本库 `release` 内的版本联接时，先把当前联接改成未使用的备份名，再把旧联接改回原共用名。按需从同目录三个 `.lnk.bak` 恢复各自入口，核对旧版和 CLI 后重新启动。不要向联接中复制文件，不要递归清理联接或回写任何项目数据库。切换联接中途失败时脚本会尝试恢复原名称，后续验收失败会保留证据并以非零状态退出。

## 列表分页

0.4.1 起，架构与决策、任务路线、规则、提案、工作记录、历史批次分组、反馈和帧批注每页最多 30 条。资源和录屏每页 10 条，美术资源每页 12 张，改稿版本每页 6 条。超过一页后可用上一页、下一页和页码选择器。搜索与分类先筛选再分页。执行历史继续使用服务端分页，其余列表在界面按页显示，项目存储格式不变。

## 启动与退出

解压与设备架构匹配的完整应用包，打开 `VibeTool.exe`。Windows 圆角窗口控件位于顶栏右侧，搜索快捷键为 `Ctrl+K`。关闭窗口后，本地工作区继续服务。双击通知区域的 VibeTool 图标可以重开窗口，通过图标菜单中的「退出 VibeTool」结束应用和后台。

应用登记库和运行信息默认位于 `%APPDATA%\VibeTool`。使用隔离测试配置时，在同一 PowerShell 会话中给桌面应用和 CLI 设置相同的 `VIBETOOL_HOME`。

## 接入代码助手

`vibetool.cmd` 位于 `VibeTool.exe` 旁，使用随应用提供的运行时。打开 VibeTool，从「AI 接入」页取项目编号，在目标仓库执行下列命令。示例路径应换成实际解压位置。

```powershell
Set-Alias -Name vibetool -Value 'D:\Tools\VibeTool-win32-x64\vibetool.cmd'
vibetool link --project 项目编号 --desktop
vibetool context
```

别名只在当前 PowerShell 会话生效。也可用脚本的绝对路径直接执行。`link` 会在目标仓库写入 `.vibetool.json`，并给 `AGENTS.md` 加上开工说明。用 `vibetool write --json .\result.json` 写回时，将 JSON 保存为 UTF-8 无 BOM。

## Prompt 与项目结构

0.5.0 新增架构 Prompt、四个项目视图的思维导图与图文表格、工作台快捷要求和工作记录中的变更记录。请同时更新桌面程序和命令行。[操作与 AI 接入说明](STUDIO.md)

## 批量读取

0.4.2 起可用 `vibetool get 编号1 编号2` 一次读取多条完整记录。长列表可用 `vibetool get --json ids.json`。已有仓库可沿用原有项目绑定。请同时更新正在运行的桌面后台和命令行入口。旧版命令行可能只返回第一个编号，自动化脚本建议使用 `vibetool get-many` 并检查退出码。[示例与返回格式](BATCH-READ.md)

## 导入交接项目

1. 保留原交接 ZIP，把副本解压到可写目录。打开「新建项目」，分别登记「VibeTool」和「VibeTool macOS」。
2. 对两个项目分别选择 `project-data\vibetool` 和 `project-data\macos` 为「外部数据目录」，仓库目录留空。保存后会恢复原项目编号、批次、记录和附件。
3. 在主项目的「任务路线」打开 B-006。在「工作记录」按批次查看验收，也可以在 CLI 查询 `server\history.js`。Windows 开发记录可另建项目，绑定本机的源码仓库。

## 从源码构建

需要 Git 和 Node.js 24 或更新版本。从 GitHub 取得源码后，在仓库根目录执行下列命令。

```powershell
npm.cmd ci
npm.cmd test
npm.cmd run desktop:package -- --platform=win32 --arch=x64
```

输出在 `release\<版本号>\VibeTool-win32-x64\`。Windows ARM64 将 `x64` 改为 `arm64`，并在相应设备上验收。开发时可用 `npm.cmd run desktop` 启动。用 Node 直接调用源码里的 `bin\vibetool.js` 也可以接入桌面后台。

## 实机复验

- 在宽窗和窄窗验证圆角窗口按钮、拖动、导航和搜索。通过系统目录对话框选择带中文和空格的目录，保存后重开项目核对。
- 在独立 Git 仓库用包内 CLI 绑定项目、领取批次、写回并在工作记录中读回。用两个项目复验同编号批次的隔离，加上重启接续。
- 在「AI 接入」导出项目数据库，用另一份应用数据目录恢复并核对项目编号、工作记录和附件。
- 关闭窗口后用 CLI 读取，双击托盘图标重开。通过托盘菜单退出，确认后台端口与 `runtime.json` 已清理。
