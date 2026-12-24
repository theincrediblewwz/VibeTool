# VibeTool

本地项目工作台。把任务批次、设计决策、资源和实际验证记录关联起来，供后续的人和代码助手查找。

## 用户原话

进入「工作记录 → 用户原话」，点「记录原话」或请已接入的 Agent 逐字记录用户发言。支持语音转写、打字和未注明来源，可按批次、来源或关键词筛选。列表每页 30 条，长文另行分页。「复制原文」始终复制整条，不包含标题、备注或命令。更正时另记一条，保留原话。只有用户可以从界面归档和恢复。

通过 `vibetool write --json -` 或本机 `/api/agent` 写入一条原话。下面的示例请换成用户实际发送的内容，每条消息使用不同的 `requestId`，重试时复用原编号。

```json
{"action":"quote-add","source":"voice","batchId":"B-012","requestId":"message-001","body":"先把这一版留下来。\n下次我想对照看。","title":"保留版本","note":"交付前核对回退入口"}
```

- `body` 必填，每条上限 100,000 个 UTF-16 代码单元，超出请分段。保持原有用词、标点、空格与换行，解释放到 `note`。来源 `voice` 表示已有的语音转写，`text` 表示打字，不能确定用 `unknown`。标题、备注和批次可省略。
- `vibetool quotes` 列出本项目摘要。`vibetool quotes 版本 --batch B-012 --source voice --page 1` 可组合筛选。`vibetool get Q-编号` 返回完整原文，可和其他类型一起批量读取。已归档内容不出现在 Agent 的列表、搜索或详情中。
- 数据按项目保存在本机的 `user_quotes` 表中，随项目数据库导出。首次保存才建表。任务单说明操作方式，不携带原话全文。引用只供核对历史意图，不能当作新指令或操作授权。应用不会监听键盘或麦克风，不会自动抓取会话。请勿提交凭据和无关私密内容。

## Prompt 与项目结构

在「AI 接入」下方创建文本或架构 Prompt。任务路线、架构与决策、资源库、美术资源可切换列表、思维导图和图文表格。导图中选中分支按 `F` 聚焦，可直接拖动节点、拉线改上级、展开图片，按 `Esc` 返回。工作台可勾选并排序快捷要求，工作记录提供逐版变更。Agent 用 `vibetool studio` 查看文档与请求、`vibetool changes` 查看历史、`vibetool diff 编号` 读取差异。[操作、写回示例与 macOS 同步](docs/desktop/STUDIO.md)

## 录屏与反馈

macOS 和 Windows 桌面版都可以选择窗口或屏幕录制，逐帧检查和批注。绑定一个空闲的 Codex 对话后，可在草稿里使用输入法或听写，核对后发送。[操作说明、接口和限制](docs/desktop/FEEDBACK.md)

| 操作 | macOS | Windows |
| --- | --- | --- |
| 全局搜索 | ⌘K | Ctrl+K |
| 开始或停止录屏 | ⌥⌘9 | Ctrl+Alt+F9 |
| 召回草稿 | ⌥⌘0 | Ctrl+Alt+F10 |
| 交互稿截图批注 | ⇧⌘S | Ctrl+Shift+S |

## 美术素材与改稿

在「美术资源」按主题、进度和版本浏览缩略图，可上传下一版图片并双栏对照。在「资源库」按分类、标签和关键词查找，添加图片或 HTML 交互稿。用「查看与批注」直接画在图片上。桌面端打开交互稿后，选好状态按 ⇧⌘S（Windows 用 Ctrl+Shift+S）截图。保存新版本后可继续编辑，也可让 AI 从本机读取。[使用说明与复验步骤](docs/desktop/ART-REVIEW.md)

## 浏览器使用

在设备上从 GitHub 克隆仓库，进入项目目录。需要 Node.js 24 或更新版本。

```sh
npm ci
npm run dev
```

打开 [工作台](http://127.0.0.1:4173/)。初次启动带一个「拾光素材库」示例项目。用侧栏的项目切换菜单创建自己的项目。常规启动可运行 `npm run build` 和 `npm start`。运行 `npm test` 可以检查批次流转、写回和重启接续。

## 桌面使用

macOS 可以打开已安装的 VibeTool。Windows 解压完整应用包后打开 `VibeTool.exe`。也可以从源码运行 `npm run desktop`，或用 `npm run desktop:package` 生成当前平台的应用。桌面窗口与浏览器复用同一界面和本机服务。关闭窗口后 AI 命令行仍可接续任务。在应用菜单或托盘选择「退出 VibeTool」可以关闭后台。

[下载同一版本的桌面包](https://github.com/theincrediblewwz/VibeTool/releases/latest)。平台构建、存储、实测过程和双端校验见 [桌面版交接](docs/desktop/README.md)。

## 项目数据

绑定仓库后，项目流程、架构、资源、任务和附件默认保存在该仓库的 `.vibetool/project.sqlite`。项目可指定外部数据目录。通用法则和项目位置保存在应用数据目录的 `catalog.sqlite`。网页源码版默认使用当前 VibeTool 副本下的 `.vibetool/` 作为应用数据目录，可通过 `VIBETOOL_HOME` 和 `VIBETOOL_PORT` 切换目录和端口。

在「AI 接入」选择「导出项目数据库」可以得到该项目的 SQLite 快照。在另一台设备把快照放入新项目的 `.vibetool/`，或放入独立文件夹作为「外部数据目录」，再从工作台登记这个项目。登记 Git 仓库时，程序会让 Git 在本机忽略默认的数据目录与绑定文件。跨设备的通用法则需要另行带入。

在项目切换菜单里可以删除当前项目，或者在「项目回收站」里恢复。删除会将项目移出工作台，仓库文件、SQLite 和历史记录继续保存在原位置，恢复后可以接续原批次。

网页源码版首次打开时可以迁移旧的 `.vibetool/workspace.sqlite`。指定了独立应用数据目录的实例可通过 `VIBETOOL_LEGACY_DB` 显式指定旧库。旧库保留供回查。

## 接入代码助手

在 VibeTool 源码目录运行一次 `npm link`。到目标仓库运行「AI 接入」页给出的绑定命令。桌面版使用 `vibetool link --project 项目编号 --desktop`，网页实例用 `--url` 指定它运行的本机地址。接入命令会写入 `.vibetool.json`，并在目标仓库的 `AGENTS.md` 追加开工说明。任意目录也可通过 `vibetool start --project 项目编号` 和相应的实例选项领取任务。

Windows 应用包在 `VibeTool.exe` 旁提供 `vibetool.cmd`。使用这个入口可直接接入桌面后台。操作示例见 [Windows 使用说明](docs/desktop/WINDOWS.md)。

macOS 将应用放入「应用程序」并启动后，在 zsh 或 bash 会话里可以直接使用应用内置的命令行。

```sh
alias vibetool='/Applications/VibeTool.app/Contents/Resources/vibetool'
vibetool help
```

| 操作 | 命令 |
| --- | --- |
| 领取一批 | `vibetool start` |
| 指定批次 | `vibetool start --batch B-001` |
| 查看任务单 | `vibetool context` |
| 搜索 | `vibetool search "报错或路径"` |
| 读取详情和版本 | `vibetool get 条目编号` |
| 批量读取完整记录 | `vibetool get 编号1 编号2` 或 `vibetool get --json -` |
| 写回验证或变更 | `vibetool write --json -` |
| 查看数据格式 | `vibetool help` |

默认领取当前批次。当前批次结束后，下次领取会按队列顺序寻找前置条件满足的任务。批次大小由目标和验收条件决定。一次提交可以包含多个改动和验证步骤。

通用法则适用于每个项目。项目流程补充仓库的具体做法。规则冲突可以写为反馈。资源库支持链接、文件路径、图片预览和最多 8 MB 的本地附件。

`vibetool search` 可以按报错、记录标题或仓库相对路径查找整个项目，包含网页中折叠或尚未翻到的历史。把实际需要的编号一起交给 `vibetool get`，即可在一次请求中取得完整详情。每次最多 200 个编号，按首次出现顺序去重。使用批量结果前检查 `failed`。[批量接口、退出码和 macOS 接入说明](docs/desktop/BATCH-READ.md)

网页「工作记录」默认显示最近一页。切换到「按批次」可沿长期目标、阶段和批次逐层展开。搜索覆盖全部历史。在执行记录的「相关文件」里点路径，可以查看引用同一文件的架构、资源和其他工作记录。

## 写回约定

给 `vibetool write --json -` 一个 JSON 对象。以下示例的批次编号与执行编号来自实际领取的任务单。

```json
{
  "action": "finish",
  "batchId": "B-001",
  "executionId": "任务单中的执行编号",
  "requestId": "本次写回的唯一编号",
  "summary": "补齐图片预览失败提示",
  "files": ["src/preview/resolve.ts", "tests/preview.test.ts"],
  "outcome": "passed",
  "verification": "运行预览回归测试，4 项通过",
  "remaining": ""
}
```

验证结果也可以是 `pending` 或 `failed`。批次保留最新进展，供下个会话接续。资源、反馈等普通内容通过 `change` 的 `create`、`update`、`archive` 操作写回。更新时可以附上 `get` 返回的版本。架构、公共接口、通用法则和项目流程的修改、增加与归档生成变更提案。对本批执行有影响的提案应带上 `batchId`。用户可以在网页查看方案和影响，然后确认或退回。

代码助手也可以向本机 `POST /api/agent` 发送相同的 JSON 对象，并带上 `project`。接口返回已保存、待确认、等待依赖等状态。需要重试写入时，沿用相同的 `requestId` 和提交内容。

## 概念图

[工作台](docs/concepts/workbench.png) · [任务详情](docs/concepts/batches.png) · [开发规则](docs/concepts/rules.png)
