# 批量读取 · VibeTool 0.4.2

## 选择要读取的内容

先用 `vibetool context` 查看批次、规则和进度。已知编号时直接批量读取，需要查找时先用 `vibetool search 关键词 --format json` 获取最多 25 条摘要。只把需要正文的编号交给下一步，避免把无关内容送进 AI 上下文。

下列示例使用「拾光素材库」示例项目的编号。已绑定的项目请换成自己的编号。

```sh
vibetool get B-012 preview-interface log-import --project shiguang
vibetool get-many preview-interface --project shiguang
vibetool get --json ids.json --project shiguang
```

`ids.json` 为 UTF-8 JSON 对象。使用 `--json -` 可从标准输入读取同样的内容，适合在 Windows 上传入长列表。编号参数和 JSON 输入二选一。命令行只从输入对象提取 ids，项目由原来的命令参数或仓库绑定确定。

```json
{"ids":["B-012","preview-interface","B-012","missing"]}
```

- `get ID` 保留单条输出，直接返回记录对象。
- `get ID1 ID2`、`get-many ID ...` 和 `get --json ...` 使用批量输出。脚本可固定使用 `get-many`，即使只有一个编号也返回相同结构。
- 退出码 0 表示全部命中，2 表示有未命中项且标准输出仍有完整 JSON，1 表示请求或输入失败。退出码 2 时先检查结果，无需重读成功项。
- 原有逐条发送 HTTP 请求的脚本需要主动改用批量命令或下面的接口，才能减少请求。一次进程调用不一定只有一次请求。

## 本机接口

向当前后台的 `POST /api/agent` 提交 JSON。单次请求使用一个项目和一次工作区状态读取，沿用 `get` 的项目可见范围、通用规则、归档过滤和类型转换。可指定与单条查询相同的 `kind` 限制全部结果。

```json
{"action":"get-many","project":"shiguang","ids":["B-012","preview-interface","B-012","missing"]}
```

返回 HTTP 200 并提供以下字段。

| 字段 | 内容 |
| --- | --- |
| project | 实际项目编号 |
| entries | 按首次出现顺序排列的完整记录，与逐条 get 的 entry 一致。保留记录已有的版本号。附件、录屏等二进制数据仍用各自的读取命令获取 |
| failed | 每个未命中编号一项，形如 `{"id":"missing","error":"找不到这条记录。"}`。已归档、跨项目和不存在的编号使用相同提示 |
| duplicates | 重复出现的编号，每个只列一次 |

ids 必须为 1 至 200 个字符串组成的数组。数量在去重前校验。每个编号去掉首尾空白后须有 1 至 150 个字符。输入非法整批返回 HTTP 400。超过 200 项时先分组，服务端不会静默截断。项目不存在或已删除时整批失败。该操作不改变数据库结构，也不会生成写入回执。

## macOS 同步与复验

共享代码在 `server/domain.js` 和 `bin/vibetool.js`。两端应同时更新命令行和本机服务。已有 `/api/agent` 路由会将该操作交给 dispatch。AI 任务单包含批量读取提示，连接页的示例在 `src/operations.jsx`。此功能无需引入 Windows 窗口逻辑，也无需重新绑定旧仓库。

在包含这些更新的源码目录运行以下命令。Mac 上合入独立分支时，保留当地的打包版本号和应用路径。

```sh
node --test test/get-many.test.js test/cli-workflow.test.js
npm test
npm run build
npm run desktop:package -- --platform=darwin
```

启动新包，使用包内命令行和独立测试项目，确认单条输出不变，再批量请求两个有效编号、一个重复编号和一个缺失编号。预期收到两条完整记录、一个重复项和一个失败项，退出码为 2。旧版客户端可能忽略多余参数，因此应确认 `vibetool help` 列出 `get-many`。
