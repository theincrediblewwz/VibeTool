# VibeTool

本地项目工作台。把任务批次、设计决策、资源和实际验证记录关联起来，供后续的人和代码助手查找。

## 启动

在设备上从 GitHub 克隆仓库，进入项目目录。需要 Node.js 24 或更新版本。

```sh
npm ci
npm run dev
```

打开 [工作台](http://127.0.0.1:4173/)。初次启动带一个「拾光素材库」示例项目。用侧栏的项目切换菜单创建自己的项目。常规启动可运行 `npm run build` 和 `npm start`。运行 `npm test` 可以检查批次流转、写回和重启接续。

每台设备有独立的本地数据。批次、记录和附件保存在项目目录的 `.vibetool/workspace.sqlite`。可通过 `VIBETOOL_DB` 和 `VIBETOOL_PORT` 指定存储路径和端口。

## 接入代码助手

在 VibeTool 目录运行一次 `npm link`。到目标仓库运行 `vibetool link --project 项目编号`。编号在「AI 接入」页可以复制。接入命令会写入 `.vibetool.json`，并在目标仓库的 `AGENTS.md` 追加开工说明。任意目录也可用 `vibetool start --project 项目编号` 领取对应项目的任务。

| 操作 | 命令 |
| --- | --- |
| 领取一批 | `vibetool start` |
| 指定批次 | `vibetool start --batch B-001` |
| 查看任务单 | `vibetool context` |
| 搜索 | `vibetool search "报错或路径"` |
| 读取详情和版本 | `vibetool get 条目编号` |
| 写回验证或变更 | `vibetool write --json -` |
| 查看数据格式 | `vibetool help` |

默认领取当前批次。当前批次结束后，下次领取会按队列顺序寻找前置条件满足的任务。批次大小由目标和验收条件决定。一次提交可以包含多个改动和验证步骤。

通用法则适用于每个项目。项目流程补充仓库的具体做法。规则冲突可以写为反馈。资源库支持链接、文件路径、图片预览和最多 8 MB 的本地附件。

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
