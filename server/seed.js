const morning = '2026-12-03T01:24:00.000Z';
const goal = '交付可用的素材导入与管理';
const phase = '资源导入与预览';

function batch(id, title, values = {}) {
  return {
    id, projectId: 'shiguang', title, goal, phase, order: Number(id.slice(2)),
    objective: '', scope: '', acceptance: [], refs: [], dependencies: [],
    status: 'queued', execution: null, createdAt: morning, updatedAt: morning,
    version: 1, ...values,
  };
}

function record(id, kind, title, body, values = {}) {
  return {
    id, kind, projectId: 'shiguang', title, body, category: '', refs: [],
    paths: [], motivation: '', design: '', url: '', file: null,
    version: 1, createdAt: morning, updatedAt: morning, actor: 'user', ...values,
  };
}

export function seed() {
  return {
    schema: 1,
    projects: [{
      id: 'shiguang', name: '拾光素材库', description: '一个用于体验任务、资源和 AI 回写的示例项目。',
      demo: true, repoPath: '', currentBatchId: 'B-012', nextBatch: 16, createdAt: morning,
    }],
    batches: [
      batch('B-010', '整理导入模块入口', {
        status: 'done', objective: '让后续工作能从架构页找到导入实现和回归测试。',
        acceptance: ['验证导入入口与测试路径'], refs: ['import-module'],
      }),
      batch('B-011', '补齐上传失败提示', {
        status: 'done', objective: '权限不足或文件过大时显示明确的提示。',
        acceptance: ['验证权限不足和文件过大两种情况'], refs: ['import-module'],
      }),
      batch('B-012', '修复图片导入后预览空白', {
        status: 'running', objective: '核对图片地址解析与预览路径，补齐回归验证。',
        scope: '限导入模块与预览模块内部。使用现有公共接口和资源字段。',
        acceptance: ['PNG、JPG 和 WebP 导入后可以正常预览', '读取失败时显示明确错误', '导入和预览回归测试通过'],
        refs: ['import-module', 'preview-decision', 'preview-interface', 'preview-mockup'],
        execution: { id: 'run-preview-demo', startedAt: morning, stage: 'reproduce' },
      }),
      batch('B-013', '补齐资源卡片键盘操作', {
        phase: '资源浏览体验', objective: '支持从键盘打开资源预览和返回资源列表。',
        scope: '资源卡片和预览弹窗内的焦点管理。', acceptance: ['Tab 和 Enter 可打开预览', 'Escape 返回卡片焦点'],
        refs: ['preview-mockup'],
      }),
      batch('B-014', '增加资源标签筛选', {
        phase: '资源浏览体验', objective: '让用户从现有标签快速找到素材。',
        scope: '使用已存在的标签字段。', acceptance: ['切换标签可筛选素材', '清空筛选恢复列表'],
      }),
      batch('B-015', '整理预览组件的调用关系', {
        objective: '梳理预览组件及其上游调用方，更新模块说明。',
        scope: '梳理依赖、路径和回归用例。', acceptance: ['记录调用入口及上下游依赖'],
        dependencies: ['B-012'], refs: ['preview-decision', 'preview-interface'],
      }),
    ],
    records: [
      record('rule-goal', 'rule', '先明确目标和验收条件', '开工前读取本批目标、可改范围、前置依赖和验收条件。日常 Bug 先复现，再定位实现。', { projectId: null, category: '开工' }),
      record('rule-evidence', 'rule', '完成后保存验证证据', '收工时记录实际改动、执行过的验证、结果和遗留项。验收通过后将批次标为完成。', { projectId: null, category: '验收' }),
      record('rule-review', 'rule', '关键变更需要确认', '改变模块职责或依赖、公共接口契约或开发规则时，先提交提案，获确认后再执行。', { projectId: null, category: '变更' }),
      record('rule-ui-design', 'rule', 'UI 先做功能布局和概念图', '新增或调整界面时，先明确用户要完成的操作、需要的功能和信息布局，出一版概念图后再实现。实现后用真实任务检查界面是否清晰、好看、好用。', { projectId: null, category: '前端设计' }),
      record('rule-import', 'rule', '导入问题先核对预览路径', '先用本地图片样本复现。沿导入模块、地址解析和预览组件核对实际数据，并覆盖失败分支。', { category: '排查' }),
      record('rule-test', 'rule', '资源改动覆盖键盘和失败状态', '涉及资源卡片或预览时，验证键盘操作、读取失败提示和关闭后的焦点位置。', { category: '回归' }),
      record('import-module', 'architecture', '导入模块', '负责识别文件类型、校验输入并构造素材记录。预览模块消费导入输出。', {
        category: '模块', motivation: '让所有导入方式共用校验和转换逻辑。',
        design: '识别文件类型 → 校验大小 → 创建素材记录 → 返回预览引用。',
        paths: ['src/import/index.ts', 'tests/import.test.ts'], refs: ['preview-interface'],
      }),
      record('preview-decision', 'architecture', '本地图片使用 Blob URL 预览', '地址由预览模块解析，预览关闭时回收。资源记录保存可恢复的来源信息。', {
        category: '决策', motivation: '让刚导入的本地图片能立即预览。',
        design: '优先使用文件对象构造临时地址，生命周期绑定到预览视图。恢复会话时重新解析来源。',
        paths: ['src/preview/resolve.ts', 'tests/preview.test.ts'], refs: ['preview-interface'],
      }),
      record('preview-interface', 'interface', '预览地址解析接口', '接收素材引用，返回可供预览组件使用的字符串地址。读取失败时抛出预览错误。', {
        category: '公共接口', design: 'resolvePreview(asset): Promise<string>',
        paths: ['src/preview/resolve.ts'], refs: ['preview-decision'],
      }),
      record('preview-mockup', 'resource', 'VibeTool 工作台概念图', '用于体验资源预览的界面概念图。', {
        category: 'UI 设计', url: '/demo/workbench.jpg',
      }),
      record('image-fixture', 'resource', '预览回归样本索引', '素材测试夹具的路径和覆盖范围。包含正常格式、无法读取、空文件等样例。', {
        category: '测试资料', paths: ['tests/fixtures/images/'], refs: ['preview-decision'],
      }),
      record('file-api', 'resource', '浏览器 File API', '文件对象和本地预览接口的参考资料。', {
        category: '接口文档', url: 'https://developer.mozilla.org/zh-CN/docs/Web/API/File',
        refs: ['import-module'],
      }),
    ],
    logs: [
      {
        id: 'log-upload', projectId: 'shiguang', batchId: 'B-011', kind: 'result',
        title: '补齐上传失败提示', summary: '为权限不足和文件大小超限补齐提示。',
        verification: '手动复现两种失败场景，均提示具体原因。', outcome: 'passed',
        files: ['src/import/errors.ts'], commit: '', remaining: '', actor: 'ai',
        createdAt: '2026-12-02T07:25:00.000Z',
      },
      {
        id: 'log-import', projectId: 'shiguang', batchId: 'B-010', kind: 'result',
        title: '整理导入模块入口', summary: '记录导入入口、预览依赖和测试路径。',
        verification: '核对导入模块和两条测试入口。', outcome: 'passed',
        files: ['src/import/index.ts', 'tests/import.test.ts'], commit: '', remaining: '', actor: 'ai',
        createdAt: '2026-12-01T06:30:00.000Z',
      },
    ],
    proposals: [{
      id: 'proposal-preview', projectId: 'shiguang', batchId: null, kind: 'interface', op: 'update',
      title: '调整预览接口的返回结构', targetId: 'preview-interface', baseVersion: 1,
      patch: { design: 'resolvePreview(asset): Promise<{ url: string; release: () => void }>' },
      reason: '由预览地址解析接口提供显式的释放方法。',
      impact: '预览组件和资源卡片需要适配新的返回字段。',
      verificationPlan: '覆盖预览打开、关闭和连续切换素材时的资源释放。',
      status: 'pending', actor: 'ai', createdAt: morning,
    }],
    receipts: {},
  };
}
