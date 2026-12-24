# Windows 桌面版

从 0.4.3 起，Mac 和 Windows 使用主分支的同一提交。需要新版本时请在 [Releases](https://github.com/theincrediblewwz/VibeTool/releases/latest) 选对应系统的包。应用包不含用户项目库。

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

输出在 `release\0.5.0\VibeTool-win32-x64\`。Windows ARM64 将 `x64` 改为 `arm64`，并在相应设备上验收。开发时可用 `npm.cmd run desktop` 启动。用 Node 直接调用源码里的 `bin\vibetool.js` 也可以接入桌面后台。

## 实机复验

- 在宽窗和窄窗验证圆角窗口按钮、拖动、导航和搜索。通过系统目录对话框选择带中文和空格的目录，保存后重开项目核对。
- 在独立 Git 仓库用包内 CLI 绑定项目、领取批次、写回并在工作记录中读回。用两个项目复验同编号批次的隔离，加上重启接续。
- 在「AI 接入」导出项目数据库，用另一份应用数据目录恢复并核对项目编号、工作记录和附件。
- 关闭窗口后用 CLI 读取，双击托盘图标重开。通过托盘菜单退出，确认后台端口与 `runtime.json` 已清理。
