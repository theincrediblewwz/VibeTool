# 素材与改稿 · Windows 0.3.0

## 操作

1. 在「资源库 → 添加资源」选分类或输入自己的分类。在标签组中点选标签，或用中英文逗号分隔输入。分类、标签和关键词筛选可以组合。自定义标签由本项目当前素材汇总，移除最后一次使用后会从候选列表消失。预设词库保持不变。
2. 本地 PNG、JPEG、GIF、WebP 可直接查看与批注。外链图片请先保存为本地附件。动画截取静帧。单个附件上限 8 MiB。
3. 桌面端支持单个 HTML 和包含相对路径依赖的静态目录。选择只含交付文件的目录并指定入口，目录最多 500 个支持的文件、合计 6 MB。相对引用必须在目录内。预览在临时隔离会话中运行，不能依赖外部 CDN、开发服务器或在线接口。仅打开可信稿件。交互到目标状态，用菜单或 Ctrl+Shift+S 截取当前可见画面。
4. 用画笔、荧光笔、橡皮、箭头和文字作画。文字工具先输入，再点击落点。手掌拖动画布，百分比按钮回到原始比例。对照原稿只隐藏笔迹。橡皮仅擦除批注。修改说明和关联批次可选。
5. 「保存新版本」保留原附件及所有旧版。继续编辑从选中版本读回底图和笔迹。画布长边最多 4096 像素，较大图片会缩小。底图和合成图优先使用 PNG，必要时转 JPEG，每张上限 8 MiB。改稿保存的是画面和意见，HTML 源文件不会被改写。

## AI 接入

在已绑定项目的仓库中运行新版包内的 vibetool.cmd 或源码 bin/vibetool.js。先用 `vibetool tags` 读取词库，再用 `vibetool write --json -` 写资源。示例为更新一条已有素材，编号与版本应从 `vibetool get 资源编号` 取得。tags 为完整的新列表，省略该字段可保留旧标签。

```json
{"action":"change","op":"update","kind":"resource","id":"资源编号","version":1,"data":{"category":"界面设计","tags":["背包","弹窗","横屏","待评审","装备对照"]}}
```

新建用 op=create，省略 id 和 version，在 data 内提供 title，可带 attachment 对象，含 name、mime 和不带数据 URI 前缀的 base64。目录包 MIME 为 application/vnd.vibetool.prototype+json，内容是 UTF-8 JSON，含入口路径 entry 和 files 数组，每项为 path、base64。

- `vibetool search 背包` 可搜索标签与修改说明。
- `vibetool context --batch B-001` 包含批次关联改稿。用 `vibetool review 资源编号 新目录 [改稿编号]` 导出底图 base、合成图 composite、strokes.json 和 review.json，省略改稿编号时取最新版。输出目录必须尚未存在。
- 本机 POST /api/agent 的 tags 和 get 操作分别返回词库、含 reviews 的资源。原附件位于 /api/media/{project}/{id}，版本文件追加 /{reviewId}/{base|composite|strokes}。本地工具自行读取，应用不会自动把图像传给第三方模型。

## macOS 同步

从 Windows 分支对照 0.2.3。共享界面在 src/library.jsx、dialogs.jsx、review.jsx 和 styles.css。server/art.js、domain.js、validation.js、index.js 和 bin/vibetool.js 处理标签、改稿与命令行。沿用现有记录 JSON 和 media 表，无需改旧库结构。旧版缺少新功能，回退前先导出项目备份。

Electron 需同步 desktop/preview.js、main.js、preload.cjs 和打包文件清单。保留 Mac 窗口交通灯，右上角自绘控件只在 Windows 启用。Mac 上需复验 Command+Shift+S、Retina 截图坐标、预览窗口关闭、项目导入导出和签名打包。测试使用独立 VIBETOOL_HOME 和旧项目副本。
