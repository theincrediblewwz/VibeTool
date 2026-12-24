#!/usr/bin/env node
import { spawnSync } from 'node:child_process';
import { mkdirSync, existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { ignoreVibeToolFiles } from '../server/git-files.js';
import { desktopOrigin } from '../server/local-paths.js';

const defaultUrl = 'http://127.0.0.1:4173';
const entry = '<!-- vibetool:start -->\n## VibeTool\n\n开工时，继续队列用 `vibetool start`，点名批次用 `vibetool start --batch ID`。临时任务用 `vibetool start --json -` 提交目标、范围和验收条件，创建修复批次。按任务单里的通用法则、项目流程和验收条件执行。用 `vibetool search` 或 `vibetool get` 查找相关资料，并用 `vibetool write --json -` 保存进展、实际验证结果和反馈。改架构、公共接口或开发规则时先提交提案，等用户确认对应方案后继续。运行 `vibetool help` 可查看数据格式。\n<!-- vibetool:end -->';
const json = (value) => JSON.stringify(value, null, 2);
const print = (value) => process.stdout.write(String(value) + '\n');
const fail = (message) => { throw new Error(message); };

const help = `VibeTool

vibetool link --project ID          连接当前仓库并写入 AI 开工说明
vibetool start [--batch B-001]      领取一批并输出 Markdown 任务单
vibetool context                   查看任务单
vibetool search "预览空白"          搜索任务、模块、资源和记录
vibetool quotes [关键词]             用户原话摘要，每页 30 条，可加 --batch B-001 --source voice --page 2
vibetool get Q-编号                  读取原话全文，可与其他记录一起批量取回
用 vibetool write --json - 追加项目用户的原话，不代写、不纠错，说明放 note。来源 voice 为语音转写，text 为打字，无法确定用 unknown。batchId 可省略。重试沿用同一 requestId。
{"action":"quote-add","requestId":"消息唯一编号","source":"unknown","body":"用户的逐字原话","title":"可选标题","note":"可选备注","batchId":"B-001"}
vibetool get ID                    读取单条详情，输出一个记录对象
vibetool get ID1 ID2 ...           一次读取 1 至 200 条，按首次出现顺序去重
vibetool get-many ID ...           始终输出批量结果，含 entries、failed、duplicates
vibetool get --json -              从 stdin 读取 {"ids":["ID1","ID2"]}，也可用文件名替代 -
批量读取有未命中项时仍输出结果，退出码为 2。整次请求失败时退出码为 1。
vibetool studio                    列出项目视图、表格、Prompt、近期人工变更和待生成请求
vibetool studio ID [版本号]         读取最新或指定版本的 document 和 changes，未保存的投影视图版本为 0
vibetool studio-image 图片ID 新文件   导出表格图片。读取时 imageId 引用原图，写回原样保留
vibetool diff ID [版本号]           仅读取一次变更前后对比，完整内容用 studio 读取
vibetool changes [页码] [文档ID]    读取变更历史，每页 30 条，按时间倒序
vibetool write --json -            保存结构、图文表格和 Prompt，传最新版本号防止覆盖
{"action":"studio-save","version":0,"document":{"id":"combat-plan","type":"map","title":"战斗","nodes":[{"id":"root","title":"战斗"},{"id":"hit","parent":"root","title":"受击","note":"核对硬直"}],"text":"请实现战斗反馈","pending":false}}
{"action":"studio-save","version":0,"document":{"id":"combat-table","type":"sheet","scope":"architecture","title":"反馈表","columns":["意见"],"nodes":[{"id":"row1","cells":[{"text":"请复验","fill":"#FFF0C3","bold":true}]}]}}
type=prompt 用 title 和 text。sheet 单元格可含 text、image（图片 data URL）、font、size、bold、italic、fill、color、align。
type=view 用 studio batches|architecture|resources|art 先取全量 document，再按节点 id 与 parent 整理，原条目以 ref 引用，改名用 alias，说明用 note。原文仍走 change 或批次接口。
整份写回 document（含未改节点和单元格）。收到 409 请重读合并。待生成 map 请读取完整层级、按说明写 text，保留节点并将 pending 设为 false。
vibetool tags                      读取预设及项目自定义标签
vibetool video 资源编号 输出目录     导出原片和全部帧批注，frameIndex 从 0 开始
vibetool review 资源编号 输出目录 [改稿编号]  保存底图、改稿、笔迹和说明（默认最新）
素材标签  change 操作的 resource 数据可带 tags 字符串数组，更新时提供 id 和 version
vibetool write --json -            从 stdin 接收一条 JSON 操作
vibetool write --json result.json  读取文件内的一条 JSON 操作

通用选项  --project ID   --url URL   --desktop   --format json
连接桌面  vibetool link --project ID --desktop
临时任务  vibetool start --json quick.json   文件中提供 { "quick": { "title", "objective", "scope", "acceptance": [] } }

验证通过的回写
  {"action":"finish","batchId":"B-001","executionId":"任务单中的执行编号","outcome":"passed","summary":"实际改动","verification":"执行的验证及结果","files":["src/app.js"]}
保存进展
  {"action":"progress","batchId":"B-001","executionId":"任务单中的执行编号","stage":"verify","summary":"当前进展","remaining":"遗留项"}
写入反馈或资源
  {"action":"change","op":"create","kind":"feedback","data":{"title":"反馈主题","body":"发现与建议"}}
  {"action":"change","op":"create","kind":"resource","data":{"title":"背包","category":"界面设计","tags":["交互稿","背包","待评审"]}}
更新或归档
  {"action":"change","op":"update","kind":"resource","id":"条目编号","version":1,"data":{"body":"新的内容"}}
  {"action":"change","op":"archive","kind":"resource","id":"条目编号","version":1}
提出规则变更
  {"action":"change","op":"create","kind":"rule","scope":"project","batchId":"B-001","reason":"原因","impact":"影响","verificationPlan":"验收","data":{"title":"规则","body":"流程"}}
关键变更会返回待确认提案。重复发送同一写入时可带上同一个 requestId。`;

function repository() {
  const result = spawnSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' });
  return realpathSync(result.status === 0 ? result.stdout.trim() : process.cwd());
}

function readConfig() {
  let directory = process.cwd();
  while (true) {
    const file = join(directory, '.vibetool.json');
    if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8'));
    const parent = dirname(directory);
    if (directory === parent) return {};
    directory = parent;
  }
}

function readInput(file) {
  const raw = readFileSync(file === '-' ? 0 : file, 'utf8');
  const value = JSON.parse(raw);
  if (!value || typeof value !== 'object' || Array.isArray(value)) fail('输入须为一个 JSON 对象。');
  return value;
}

async function send(url, data) {
  let endpoint;
  try { endpoint = new URL('/api/agent', url); }
  catch { fail('VibeTool 地址格式无效。'); }
  if (endpoint.protocol !== 'http:' || !['127.0.0.1', 'localhost'].includes(endpoint.hostname)) {
    fail('请使用本机 VibeTool 的 HTTP 地址。');
  }
  let res;
  try {
    res = await fetch(endpoint, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    fail(`无法连接 VibeTool（${url}）。请确认本地工作台正在运行。`);
  }
  const result = await res.json();
  if (data.action === 'get-many' && !res.ok && result.error === '未知的写入操作。') {
    fail('当前后台不支持批量读取，请退出旧版 VibeTool 并启动新版。');
  }
  if (!res.ok) fail(result.error ?? `请求失败（${res.status}）。`);
  return result;
}

function renderContext(context) {
  const batch = context.batch;
  const lines = [`# ${context.project.name} · AI 任务单`, '', context.ruleGuidance];
  if (context.quoteGuidance) lines.push('', context.quoteGuidance);
  if (context.project.demo) lines.push('示例项目');
  if (batch) {
    lines.push('', `## ${batch.id} ${batch.title}`,
      `目标：${batch.objective}`, `改动范围：${batch.scope}`, '',
      `执行编号：${batch.execution?.id ?? '领取后生成'}`);
    if (batch.missing.length) lines.push(`等待前置批次：${batch.missing.join('、')}`);
    if (batch.steps?.length) lines.push('', '### 执行步骤', ...batch.steps.map((line, index) => (index + 1) + '. ' + line));
    lines.push('', '### 验收条件', ...batch.acceptance.map((line) => '- ' + line));
  } else {
    lines.push('', '当前没有可领取的批次。打开工作台查看任务队列和依赖。');
    for (const item of context.queueBlockers) {
      const waiting = [...item.missing.map((id) => '前置批次 ' + id), ...item.pending];
      lines.push('- ' + item.id + ' ' + item.title + (waiting.length ? ' · 等待 ' + waiting.join('、') : ''));
    }
  }
  for (const [title, rules] of [['通用法则', context.globalRules], ['项目流程', context.projectRules]]) {
    lines.push('', `### ${title}`, ...rules.map((rule) => `- ${rule.title}：${rule.body}`));
  }
  const previous = context.latestProgress;
  if (previous) lines.push('', '### 最近进展', previous.summary, previous.verification, previous.remaining);
  if (context.references.length) lines.push('', '### 关联资料',
    ...context.references.map((reference) => `- ${reference.title}（${reference.id}）${reference.paths.length ? ' · ' + reference.paths.join('、') : ''}`));
  for (const ref of context.references) {
    if (ref.tags?.length) lines.push(ref.title + ' · 标签 ' + ref.tags.join('、'));
    if (ref.reviews?.some(r => r.frameIndex != null)) lines.push('读取完整录屏：vibetool video ' + ref.id + ' 新目录');
    for (const review of ref.reviews ?? []) lines.push((review.frameIndex == null ? '改稿' : '第 ' + (review.frameIndex + 1) + ' 帧 · ' +
      review.timeMs + ' ms') + ' · ' + ref.title + ' · ' + review.note,
      '读取画面和笔迹：vibetool review ' + ref.id + ' 新目录 ' + review.id);
  }
  if (context.pendingProposals.length) lines.push('', '### 待确认的变更',
    ...context.pendingProposals.map((item) => `- ${item.title}（${item.id}）：${item.reason}`));
  if (context.approvedProposals.length) lines.push('', '### 已确认的方案',
    ...context.approvedProposals.map((item) => `- ${item.title}（${item.id}）：${item.reason}。方案：${JSON.stringify(item.patch)}。验证：${item.verificationPlan}`));
  if (context.studio) {
    lines.push('', '### 项目白板与表格', 'vibetool studio · ' + context.studio.counts + ' 份已保存文档');
    if (context.studio.position) {
      const {path,note} = context.studio.position;
      lines.push('当前批次位置：' + path.join(' / '));
      if (note) lines.push('节点批注：' + note);
    }
    for (const item of context.studio.requests) lines.push('- 待生成 Prompt：' + item.title + ' · vibetool studio ' + item.id + ' · v' + item.version);
    for (const item of context.studio.changes) lines.push('- 人工变更：' + item.title + ' · ' + item.summary + ' · vibetool diff ' + item.id + ' ' + item.version);
  }
  if (context.quickRequirements?.length) lines.push('', '### 本次快捷要求', ...context.quickRequirements.map((s,i) => (i+1) + '. ' + s));
  return lines.join('\n');
}

async function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      project: { type: 'string', short: 'p' }, url: { type: 'string' }, batch: { type: 'string' },
      source: { type: 'string' }, page: { type: 'string' },
      json: { type: 'string' }, format: { type: 'string' }, replace: { type: 'boolean' }, desktop: { type: 'boolean' },
      help: { type: 'boolean', short: 'h' },
    },
  });
  const [command = 'help', ...args] = positionals;
  if (values.help || command === 'help') return print(help);
  if (command !== 'quotes' && (values.page != null || values.source != null)) fail('--page 与 --source 仅用于 quotes。');
  const config = readConfig();
  const project = values.project ?? config.project;
  if (values.url && values.desktop) fail('请选择 --url 或 --desktop。');
  const configuredUrl = values.url ?? (values.desktop ? undefined : process.env.VIBETOOL_URL || config.url);
  const desktop = configuredUrl ? null : desktopOrigin();
  if (!configuredUrl && !desktop && (values.desktop || config.desktop)) fail('请打开 VibeTool 桌面应用，再运行此命令。');
  const url = configuredUrl ?? desktop ?? defaultUrl;
  const repo = project && command !== 'link' ? undefined : repository();
  const scope = project ? { project } : { repo };
  if (command === 'link') {
    if (!values.project) fail('请用 --project 指定工作台里的项目编号。');
    const result = await send(url, { action: 'project', project });
    const file = join(repo, '.vibetool.json');
    if (existsSync(file) && config.project !== project && !values.replace) fail('仓库已经连接。确认切换时带上 --replace。');
    const instructions = join(repo, 'AGENTS.md');
    ignoreVibeToolFiles(repo);
    const current = existsSync(instructions) ? readFileSync(instructions, 'utf8') : '';
    if (!current.includes('<!-- vibetool:start -->')) {
      writeFileSync(instructions, [current.trimEnd(), entry].filter(Boolean).join('\n\n') + '\n', 'utf8');
    }
    writeFileSync(file, json(desktop ? { project, desktop: true } : { project, url }) + '\n', 'utf8');
    return print(`已连接 ${result.project.name}。固定开工说明已写入 ${instructions}。`);
  }
  if (['start', 'context'].includes(command)) {
    const input = values.json ? readInput(values.json) : {};
    const result = await send(url, { ...input, ...scope, action: command, batchId: values.batch ?? input.batchId });
    return print(values.format === 'json' ? json(result) : renderContext(result));
  }
  if (command === 'quotes') {
    if (values.page != null && !/^[1-9]\d*$/.test(values.page)) fail('请指定正整数页码。');
    return print(json(await send(url, { ...scope, action: 'quotes', query: args.join(' '),
      batchId: values.batch, source: values.source, page: values.page && Number(values.page) })));
  }
  if (command === 'studio-image') {
    const [hash, target] = args;
    if (!/^[a-f0-9]{64}$/.test(hash) || !target) fail('请提供表格图片编号和新的文件路径。');
    const { project: owner } = await send(url, { ...scope, action:'project' });
    const response = await fetch(new URL('/api/studio-image/' + owner.id + '/' + hash, url),
      { redirect:'error', signal:AbortSignal.timeout(15000) });
    if (!response.ok) fail('读取单元格图片失败。');
    writeFileSync(target, Buffer.from(await response.arrayBuffer()), { flag:'wx' });
    return print(json({file:target,mime:response.headers.get('content-type')}));
  }
  if (['studio','changes','diff'].includes(command)) {
    if (command === 'diff' && !args.length) fail('请指定文档编号。');
    if (args.length > 2) fail('参数过多。运行 vibetool help 查看格式。');
    const read = command !== 'changes';
    const value = read ? args[1] : args[0];
    if (value !== undefined && !/^[1-9]\d*$/.test(value)) fail('版本或页码应为正整数。');
    const query = read ? { action: command === 'diff' ? 'studio-diff' : 'studio', id: args[0], version: value && Number(value) }
      : { action: 'studio-history', page: value && Number(value), id: args[1] };
    return print(json(await send(url, { ...scope, ...query })));
  }
  if (command === 'tags') return print(json((await send(url, { ...scope, action: 'tags' })).groups));
  if (command === 'video') {
    const [id, directory] = args;
    if (!id || !directory) fail('请指定录屏编号和新的输出目录。');
    const { entry } = await send(url, { ...scope, action: 'get', id, kind: 'resource' });
    if (!entry.clipId) fail('请选择录屏资源。');
    const read = async (suffix, path) => {
      const response = await fetch(new URL('/api/media/' + entry.projectId + '/' + entry.id + suffix, url),
        { redirect: 'error', signal: AbortSignal.timeout(60000) });
      if (!response.ok) fail('无法读取录屏文件。');
      const ext = { 'image/jpeg': '.jpg', 'image/png': '.png', 'video/webm': '.webm', 'application/json': '.json' };
      const file = path + ext[response.headers.get('content-type')];
      writeFileSync(join(directory, file), Buffer.from(await response.arrayBuffer()), { flag: 'wx' });
      return file;
    };
    mkdirSync(directory);
    const video = await read('', 'video');
    const frames = [];
    for (const review of entry.reviews ?? []) {
      const files = {};
      for (const part of ['base', 'composite', 'strokes']) {
        files[part] = await read('/' + review.id + '/' + part, (frames.length + 1) + '-' + part);
      }
      frames.push({ ...review, files });
    }
    const manifest = { video, id, project: entry.projectId, title: entry.title, frames };
    writeFileSync(join(directory, 'timeline.json'), json(manifest), { flag: 'wx' });
    return print(json(manifest));
  }
  if (command === 'review') {
    const [id, directory, reviewId] = args;
    if (!id || !directory) fail('请指定资源编号和新的输出目录。');
    const { entry } = await send(url, { ...scope, action: 'get', id, kind: 'resource' });
    const review = reviewId ? entry.reviews?.find(item => item.id === reviewId) : entry.reviews?.at(-1);
    if (!review) fail('找不到该改稿。');
    const files = await Promise.all(['base', 'composite', 'strokes'].map(async part => {
      const response = await fetch(new URL('/api/media/' + [entry.projectId, id, review.id, part].join('/'), url),
        { redirect: 'error', signal: AbortSignal.timeout(15000) });
      if (!response.ok) fail('无法读取改稿文件。');
      const suffix = part === 'strokes' ? '.json' : response.headers.get('content-type') === 'image/jpeg' ? '.jpg' : '.png';
      return [part + suffix, Buffer.from(await response.arrayBuffer())];
    }));
    mkdirSync(directory);
    for (const [name, bytes] of files) writeFileSync(join(directory, name), bytes, { flag: 'wx' });
    writeFileSync(join(directory, 'review.json'), json({ project: entry.projectId, id, title: entry.title, ...review }), { flag: 'wx' });
    return print(json({ directory, ...review }));
  }
  if (command === 'search') {
    const { results } = await send(url, { ...scope, action: 'search', query: args.join(' ') });
    if (values.format === 'json') return print(json(results));
    return print(results.length ? results.map((item) => `${item.id}\t${item.title}\t${item.description}`).join('\n') : '没有匹配的记录。');
  }
  if (command === 'get-many' || (command === 'get' && (args.length > 1 || values.json !== undefined))) {
    if (args.length && values.json !== undefined) fail('编号参数与 --json 只能选择一种输入方式。');
    // Only take IDs from the input. The connection and project always come from the CLI scope.
    const ids = values.json === undefined ? args : readInput(values.json).ids;
    if (!Array.isArray(ids) || !ids.length) fail('请提供记录编号或包含 ids 数组的 JSON 对象。');
    const result = await send(url, { ...scope, action: 'get-many', ids });
    print(json(result));
    if (result.failed.length) process.exitCode = 2;
    return;
  }
  if (command === 'get') {
    if (!args[0]) fail('请提供记录编号。');
    const { entry: result } = await send(url, { ...scope, action: 'get', id: args[0] });
    return print(json(result));
  }
  if (command === 'write') {
    if (!values.json) fail('请用 --json 指定 JSON 文件，或用 --json - 从 stdin 读取。');
    return print(json(await send(url, { ...readInput(values.json), ...scope })));
  }
  fail('未知命令。运行 vibetool help 查看用法。');
}

try { await main(); }
catch (error) {
  process.stderr.write(error.message + '\n');
  process.exitCode = 1;
}
