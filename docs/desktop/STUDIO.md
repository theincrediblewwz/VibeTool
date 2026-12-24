# Prompt、项目结构与图文表格 · 0.5.0

## 使用路径

1. 在「AI 接入」下方打开「Prompt」。新建文本、从预设开始或新建架构 Prompt。预设以副本编辑。正文和已保存列表里的复制按钮都会按顺序附加已勾选的快捷要求。
2. 在白板右键添加节点，从节点底边的加号拖到空白处创建下级，拖到另一节点则调整它的上级。可以拖动、滚轮缩放、平移、折叠、搜索并定位。右侧提供上级选择和节点说明。整理会清除手动坐标，保留层级。移除自由节点时下级上移。关联原条目的节点不能在图中直接删除。
3. 「交给 AI 生成」把白板标为待处理。已接入的 Agent 下次读取任务单或文档索引时取图，按节点关系和说明生成正文并写回。也可复制层级和生成要求，交给正在使用的会话。VibeTool 不会启动付费模型或自动给聊天窗口发消息。
4. 任务路线、架构与决策、资源库和美术资源都可切换列表、思维导图和表格。原条目详情显示所属路径和批注，可跳回节点。视图上的别名和批注只影响视图，正式改动仍从原条目编辑。新增分组或构想先保留在图和节点表中，成为正式任务或决策时走原创建或提案流程。
5. 表格可在节点表之外独立新建。在下拉框切换表格，点列名修改表头。文字和图片可共存，可选字体、字号、字色、底色、粗斜体与对齐，支持贴图和点击放大。行按 30 条分页。属于项目内的图文表格，不执行 Excel 公式、宏或双向工作簿同步。
6. 工作台右侧的快捷要求按勾选顺序从上到下追加。可拖动把手或聚焦把手后按上下方向键排序，点文字即可编辑。选项按项目保留，取消勾选后停用。只有用户能改动快捷要求，涉及发布、审批的既有边界仍有效。
7. 编辑停顿约 1.6 秒后自动保存，也可手动保存。变更记录在工作记录顶部，记录作者、时间、差异和版本。打开单份文档的「历史」可恢复为新版本。遇到并发冲突时先复制草稿，再重读、合并和保存。

## Agent 接入

沿用本机 `POST /api/agent` 和仓库原有绑定。任务单继续携带规则、批次和关联资料。新增的 `studio.position` 是当前批次已保存的分支，`studio.requests` 是待生成的 Prompt，`studio.changes` 是最近 5 次人工改动。`quickRequirements` 是已选要求。Markdown 的最后一节按顺序附加这些要求。

| 命令 | 本地 action | 用途 |
| --- | --- | --- |
| `vibetool studio` | studio | 项目视图、文档元数据和最近人工变更 |
| `vibetool studio architecture` | studio | 获取当前架构树，含全部可见引用 |
| `vibetool studio ID [版本号]` | studio | 完整 document、version、changes |
| `vibetool changes [页码] [文档ID]` | studio-history | 历史索引，每页 30 项。HTTP 可加 actor=user |
| `vibetool diff ID [版本号]` | studio-diff | 只取某个版本的变更，不重复读取整份表格 |
| `vibetool studio-image 图片ID 新文件` | GET /api/studio-image/项目ID/图片ID | 按需读取单元格原图，不覆盖现有文件 |
| `vibetool write --json -` | studio-save | 写入整份文档，必须带最新版本，首次写入使用 0 |

### 生成和回填 Prompt

```json
{
  "action": "studio-save",
  "version": 0,
  "requestId": "combat-outline-1",
  "document": {
    "type": "map",
    "id": "combat-outline",
    "title": "战斗结构",
    "nodes": [
      {"id": "main", "title": "战斗系统"},
      {"id": "hit", "parent": "main", "title": "伤害结算", "note": "先扣护盾"}
    ],
    "pending": true,
    "text": ""
  }
}
```

读取最新版本后，按完整层级梳理职责、约束、依赖和验收。将生成结果填入同一 document 的 text，保留节点、说明和位置，将 pending 改成 false。用读到的版本号和新的 requestId 保存。相同请求可用原 requestId 重试。409 表示版本或引用发生冲突，重新读取并合并，不能强行覆盖。普通文本 Prompt 采用 type=prompt，保留 id、title、text。

### 旧项目和新增记录

四个视图的保留编号为 batches、architecture、resources、art。还没保存时 version 为 0。先读整张视图，对需要核查的 ref 用 `vibetool get ID1 ID2` 分批读取原文。保留现有人工意见、单元格和引用，按内容归类，不能确认的关系保留为待核对。节点 id 在文档内唯一，parent 指向上级节点 id，根节点省略或为空。禁止环路，最大深度 100。每个视图内原条目至多引用一次，跨项目或归档引用不可新建。旧记录改动后再次读取会刷新标题与版本，缺少位置的新条目从原有目标、阶段、标签等推导默认位置。完成正式写入后，核对相应视图的 parent 和表格，必要时按正确分支调整。

### 图文表格

```json
{
  "action": "studio-save",
  "version": 0,
  "document": {
    "id": "checklist",
    "type": "sheet",
    "scope": "resources",
    "title": "验收反馈",
    "columns": ["场景", "进度", "修改意见"],
    "nodes": [
      {"id": "case-1", "cells": [{"text": "首轮战斗"}, {"text": "待验", "fill": "#FFF0C3", "bold": true}, {"text": ""}]}
    ]
  }
}
```

scope 为四个视图之一。行使用稳定 id。cells 还支持 font、size（8 到 72）、italic、color 和 align。新图在 image 使用 PNG、JPEG、WebP 或 GIF 的 base64 data URL，每张不超过 8 MB。服务按项目去重，返回 imageId，后续保存请原样保留。单次 HTTP 请求上限 28 MB。每份文档至多 10,000 个节点和 60 列。原始表格的参考副本只反映生成时的数据，原工作簿继续独立维护。

## 数据与 macOS 交接

- 在项目 SQLite 中首次保存时创建 studio_versions，首张图片写入时创建 studio_images。只读打开旧库不会新建这两张表。旧 workspace 和 media 的结构和内容不随视图编辑变化。导出、重连和更换数据目录保留独立版本与图片。
- 后端代码在 server/studio.js、server/studio-store.js、server/artwork.js。同步引入 store、workspace、domain、index 的接入改动以及 bin/vibetool.js。界面复用 src 下的 React 组件和样式。打包须同时包含 server、bin 和最新 dist。Mac 应保留本地窗口按钮和应用路径设置。
- Mac 构建可用 Node 24 或更高版本，执行 `npm ci`、`npm test`、`npm run desktop:package -- --platform=darwin`。用副本测试窗口拖动、紧凑顶栏、触控板缩放、粘贴图片、历史恢复、并发冲突和旧库。该版仅在 Windows 验收。
- 回退时关闭新版，切回保留的旧版及配套命令行。旧版不展示新增的表，但可继续读取原条目。不要用旧备份覆盖仍在使用的数据库，避免抹掉备份之后的工作。
